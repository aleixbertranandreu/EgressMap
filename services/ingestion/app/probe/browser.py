"""Two-phase Playwright probe: what a page contacts BEFORE consent and AFTER rejecting it.

Flow per domain (fresh, isolated BrowserContext):
  1. Load the page untouched and capture every host contacted (`pre_consent`).
  2. If @duckduckgo/autoconsent finds a banner, ask it to click "reject".
  3. Reload with the rejection stored and capture again (`post_reject`): whatever is still
     contacted is a third party that ignores the user's choice.
Every sub-request is re-validated against the anti-SSRF guard, and the context is always closed.
"""

import asyncio
import contextlib
import json
from collections.abc import Awaitable, Callable, Mapping
from pathlib import Path
from typing import Any

import structlog
from playwright.async_api import (
    Browser,
    BrowserContext,
    CDPSession,
    Frame,
    Page,
    Playwright,
    Request,
    Response,
    Route,
    async_playwright,
)
from playwright.async_api import (
    Error as PlaywrightError,
)

from app.config import Settings
from app.net.ssrf import SafeTarget, SsrfBlockedError, validate_public_url
from app.probe.capture import NetworkCollector, attribute_cookies, host_of
from app.probe.consent import ConsentBridge
from app.probe.models import Phase, PhaseCapture, ProbeResult, RejectOutcome

log = structlog.get_logger("egressmap.ingestion.probe")

# A regular desktop Chrome identity: we measure what an ordinary visitor sees, not a bot variant.
USER_AGENT = (
    "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) "
    "Chrome/150.0.0.0 Safari/537.36"
)
OPT_OUT_TIMEOUT_S = 12.0
POPUP_WAIT_S = 6.0

Validator = Callable[[str], Awaitable[SafeTarget]]


class ProbeRunner:
    def __init__(
        self,
        settings: Settings,
        *,
        validator: Validator = validate_public_url,
        assets_dir: Path | None = None,
    ) -> None:
        self._settings = settings
        self._validate = validator
        assets = assets_dir or Path(settings.autoconsent_dir)
        self._script = assets / "autoconsent.playwright.js"
        self._rules_path = assets / "compact-rules.json"
        self._rules: dict[str, Any] | None = None
        self._pw: Playwright | None = None
        self._browser: Browser | None = None
        self._slots = asyncio.Semaphore(settings.probe_concurrency)

    async def start(self) -> None:
        for asset in (self._script, self._rules_path):
            if not asset.exists():
                raise FileNotFoundError(f"{asset} missing: run scripts/fetch_autoconsent.sh")
        self._rules = json.loads(self._rules_path.read_text())
        self._pw = await async_playwright().start()
        self._browser = await self._pw.chromium.launch(
            headless=self._settings.probe_headless,
            chromium_sandbox=self._settings.probe_sandbox,
        )

    async def stop(self) -> None:
        if self._browser:
            await self._browser.close()
        if self._pw:
            await self._pw.stop()
        self._browser = self._pw = None

    async def probe(self, domain: str, url: str) -> ProbeResult:
        assert self._browser is not None and self._rules is not None, "call start() first"
        try:
            await self._validate(url)
        except SsrfBlockedError as exc:
            return ProbeResult(domain, url, "failed", error=f"blocked: {exc}")
        async with self._slots:
            return await self._probe(domain, url)

    # ------------------------------------------------------------------------------------
    async def _probe(self, domain: str, url: str) -> ProbeResult:
        assert self._browser is not None and self._rules is not None
        result = ProbeResult(domain, url, "failed")
        context = await self._browser.new_context(
            user_agent=USER_AGENT,
            locale="en-GB",
            timezone_id="Europe/Madrid",
            viewport={"width": 1366, "height": 900},
            ignore_https_errors=False,
        )
        bridge = ConsentBridge(self._rules)
        collector = NetworkCollector()
        try:
            page = await self._prepare(context, bridge, collector)
            await self._load(page, url)
            await self._settle(bridge)
            result.pre = await self._capture("pre_consent", page, context, collector)
            result.status = "ok"
            result.reject_outcome = await self._reject(bridge)
            if result.reject_outcome == "clicked":
                collector.reset()
                await self._load(page, page.url, reload=True)
                await self._settle(bridge, wait_for_popup=False)
                result.post = await self._capture("post_reject", page, context, collector)
        except (PlaywrightError, TimeoutError) as exc:
            result.error = f"{type(exc).__name__}: {str(exc).splitlines()[0][:200]}"
            result.status = "partial" if result.pre and result.pre.contacted else "failed"
            log.warning("probe_error", domain=domain, error=result.error)
        finally:
            result.cmp_name = bridge.cmp_name
            await context.close()
        return result

    async def _prepare(
        self, context: BrowserContext, bridge: ConsentBridge, collector: NetworkCollector
    ) -> Page:
        host_cache: dict[str, bool] = {}

        async def guard(route: Route, request: Request) -> None:
            host = host_of(request.url)
            if host is None:
                await route.continue_()
                return
            if host not in host_cache:
                try:
                    await self._validate(request.url)
                    host_cache[host] = True
                except SsrfBlockedError:
                    host_cache[host] = False
                    log.warning("subrequest_blocked", host=host)
            if host_cache[host]:
                await route.continue_()
            else:
                await route.abort("blockedbyclient")

        async def on_message(source: Mapping[str, Any], message: dict[str, Any]) -> None:
            frame: Frame = source["frame"]

            async def send(payload: dict[str, Any]) -> None:
                with contextlib.suppress(PlaywrightError):  # frame may be gone
                    await frame.evaluate(f"autoconsentReceiveMessage({json.dumps(payload)})")

            async def eval_main(code: str) -> Any:
                return await frame.evaluate(code)

            await bridge.handle(message, send, eval_main)

        await context.expose_binding("autoconsentSendMessage", on_message)
        await context.add_init_script(path=str(self._script))
        await context.route("**/*", guard)

        page = await context.new_page()
        cdp: CDPSession = await context.new_cdp_session(page)
        await cdp.send("Network.enable")
        cdp.on(
            "Network.requestWillBeSent",
            lambda event: collector.request(event["request"]["url"], event.get("initiator")),
        )

        async def on_response(response: Response) -> None:
            with contextlib.suppress(PlaywrightError):
                address = await response.server_addr()
                if not address or not address.get("ipAddress"):
                    return
                headers: dict[str, str] | None = None
                with contextlib.suppress(PlaywrightError):
                    headers = await response.all_headers()
                rtt_ms: float | None = None
                with contextlib.suppress(PlaywrightError, KeyError, TypeError):
                    timing = response.request.timing
                    c_start = timing.get("connectStart", -1)
                    s_start = timing.get("secureConnectionStart", -1)
                    c_end = timing.get("connectEnd", -1)
                    # Prefer pure TCP 1-RTT (connectStart -> secureConnectionStart) on HTTPS so
                    # TLS handshake overhead does not inflate the speed-of-light RTT guard.
                    if c_start >= 0 and s_start > c_start:
                        rtt_ms = float(s_start - c_start)
                    elif c_start >= 0 and c_end > c_start:
                        rtt_ms = float(c_end - c_start)
                collector.response(
                    response.url,
                    address["ipAddress"],
                    headers=headers,
                    rtt_ms=rtt_ms,
                )

        page.on("response", lambda response: asyncio.ensure_future(on_response(response)))
        return page

    async def _load(self, page: Page, url: str, *, reload: bool = False) -> None:
        timeout_ms = self._settings.probe_navigation_timeout_s * 1000
        if reload:
            try:
                await page.reload(wait_until="domcontentloaded", timeout=timeout_ms)
            except PlaywrightError as exc:
                # Many consent managers reload or redirect the page themselves right after the
                # choice; that navigation aborts ours. It is the post-reject load we want, so wait
                # for it instead of losing the whole second phase.
                if not _navigation_superseded(exc):
                    raise
                log.info("probe_reload_superseded", url=page.url)
                await page.wait_for_load_state("domcontentloaded", timeout=timeout_ms)
        else:
            await page.goto(url, wait_until="domcontentloaded", timeout=timeout_ms)

    async def _settle(self, bridge: ConsentBridge, *, wait_for_popup: bool = True) -> None:
        """Let late trackers fire; if a CMP is present give its banner time to appear."""
        await asyncio.sleep(self._settings.probe_settle_seconds)
        if wait_for_popup and bridge.cmp_name and not bridge.popup_found.is_set():
            with contextlib.suppress(TimeoutError):
                await asyncio.wait_for(bridge.popup_found.wait(), POPUP_WAIT_S)

    async def _capture(
        self, phase: Phase, page: Page, context: BrowserContext, collector: NetworkCollector
    ) -> PhaseCapture:
        hosts = collector.snapshot()
        attribute_cookies(hosts, await context.cookies(), host_of(page.url))
        return PhaseCapture(phase=phase, hosts=hosts)

    async def _reject(self, bridge: ConsentBridge) -> RejectOutcome:
        """Outcome of trying to reject all consent.

        clicked    a banner autoconsent recognises was shown and rejected
        failed     a banner was recognised but rejecting it did not complete
        no_banner  autoconsent recognised no banner. This is NOT proof that none exists: custom
                   banners and pay-or-consent walls without a reject option are not recognised.
                   Consumers must present it as "reject flow not evaluated".
        """
        if not bridge.popup_found.is_set():
            return "no_banner"
        await bridge.opt_out()
        try:
            await asyncio.wait_for(bridge.opt_out_finished.wait(), OPT_OUT_TIMEOUT_S)
        except TimeoutError:
            return "failed"
        return "clicked" if bridge.opt_out_result else "failed"


def _navigation_superseded(exc: Exception) -> bool:
    """Our navigation was cut short by one the page started itself (not a network failure)."""
    text = str(exc)
    return "ERR_ABORTED" in text or "frame was detached" in text
