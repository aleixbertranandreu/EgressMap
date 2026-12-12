"""Real Chromium against local servers (`*.localhost` resolves to loopback in Chromium).

Skipped automatically when the browser or the vendored autoconsent assets are missing.
"""

import threading
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

import pytest

from app.config import Settings
from app.net.ssrf import SafeTarget
from app.probe.browser import ProbeRunner

ASSETS = Path(__file__).resolve().parents[1] / "vendor" / "autoconsent"


class _Quiet(BaseHTTPRequestHandler):
    def log_message(self, format: str, *args: object) -> None:  # noqa: A002
        return


def _serve(handler: type[BaseHTTPRequestHandler]) -> tuple[HTTPServer, int]:
    server = HTTPServer(("127.0.0.1", 0), handler)
    threading.Thread(target=server.serve_forever, daemon=True).start()
    return server, server.server_address[1]


@pytest.fixture
def sites():
    class Tracker(_Quiet):
        def do_GET(self) -> None:
            self.send_response(200)
            self.send_header("Content-Type", "image/gif")
            self.end_headers()
            self.wfile.write(b"GIF89a")

    tracker, tracker_port = _serve(Tracker)

    class Site(_Quiet):
        def do_GET(self) -> None:
            body = (
                f"<html><body><script>document.cookie='sid=1; path=/';</script>"
                f"<img src='http://ads.localhost:{tracker_port}/px.gif'></body></html>"
            ).encode()
            self.send_response(200)
            self.send_header("Content-Type", "text/html")
            self.end_headers()
            self.wfile.write(body)

    site, site_port = _serve(Site)
    yield f"http://shop.localhost:{site_port}/", tracker_port
    site.shutdown()
    tracker.shutdown()


async def allow_everything(url: str) -> SafeTarget:  # tests only: the real guard blocks loopback
    return SafeTarget(url=url, host="x", ips=())


@pytest.fixture
async def runner():
    if not (ASSETS / "autoconsent.playwright.js").exists():
        pytest.skip("run scripts/fetch_autoconsent.sh first")
    r = ProbeRunner(
        Settings(
            probe_settle_seconds=0.4, probe_navigation_timeout_s=10, autoconsent_dir=str(ASSETS)
        ),
        validator=allow_everything,
    )
    try:
        await r.start()
    except Exception as exc:
        pytest.skip(f"Chromium unavailable: {exc.__class__.__name__}")
    yield r
    await r.stop()


async def test_probe_observes_real_hosts_ips_requests_and_cookies(runner, sites):
    url, _ = sites
    result = await runner.probe("shop.localhost", url)
    assert result.status == "ok" and result.error is None
    assert result.reject_outcome == "no_banner"  # no CMP on the page: reported honestly
    assert result.post is None  # nothing was rejected, so nothing is claimed about post_reject
    assert result.pre is not None
    hosts = {h.host: h for h in result.pre.contacted}
    assert {"shop.localhost", "ads.localhost"} <= set(hosts)
    assert hosts["ads.localhost"].ips and all(
        ip in {"127.0.0.1", "::1"} for ip in hosts["ads.localhost"].ips
    )
    assert hosts["ads.localhost"].requests >= 1
    assert hosts["shop.localhost"].cookies >= 1


async def test_default_guard_refuses_loopback_targets():
    r = ProbeRunner(Settings(autoconsent_dir=str(ASSETS)))
    r._browser, r._rules = object(), {}  # ty: ignore[invalid-assignment]  # never reached
    result = await r.probe("localhost", "http://127.0.0.1/")
    assert result.status == "failed" and result.error and result.error.startswith("blocked:")
