"""Bridge between this process and the @duckduckgo/autoconsent content script.

The content script is injected into every frame and talks to us through the
`autoconsentSendMessage` binding. We answer `init` with the rules and a config WITHOUT an
auto-action (detect only), so the page is observed untouched until we explicitly ask it to
reject. See docs/api.md in the autoconsent package for the message flow.
"""

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

import structlog

log = structlog.get_logger("egressmap.ingestion.consent")

Send = Callable[[dict[str, Any]], Awaitable[None]]
EvalMain = Callable[[str], Awaitable[Any]]

CONFIG: dict[str, Any] = {
    "enabled": True,
    "autoAction": None,  # detect only; we trigger the opt-out ourselves
    "disabledCmps": [],
    "enablePrehide": False,
    "enableCosmeticRules": False,  # never hide banners: we observe, we do not alter pages
    "detectRetries": 20,
    "visualTest": False,
}


class ConsentBridge:
    def __init__(self, compact_rules: dict[str, Any]) -> None:
        self._rules = {"compact": compact_rules}
        self.cmp_name: str | None = None
        self.popup_found = asyncio.Event()
        self.opt_out_finished = asyncio.Event()
        self.opt_out_result: bool | None = None
        self._popup_sender: Send | None = None

    async def handle(self, message: dict[str, Any], send: Send, eval_main: EvalMain) -> None:
        match message.get("type"):
            case "init":
                await send({"type": "initResp", "config": CONFIG, "rules": self._rules})
            case "eval":
                try:
                    result = await eval_main(message["code"])
                except Exception:  # frame navigated or detached mid-rule
                    result = False
                await send({"type": "evalResp", "id": message["id"], "result": result})
            case "cmpDetected":
                self.cmp_name = message.get("cmp") or self.cmp_name
            case "popupFound":
                self.cmp_name = message.get("cmp") or self.cmp_name
                self._popup_sender = send
                self.popup_found.set()
            case "optOutResult":
                self.opt_out_result = bool(message.get("result"))
                self.opt_out_finished.set()
            case "autoconsentDone":
                self.opt_out_finished.set()
            case "autoconsentError":
                log.debug("autoconsent_error", details=str(message.get("details"))[:200])
            case _:
                return

    async def opt_out(self) -> bool | None:
        """Ask the frame that showed the popup to click 'reject'. None if no popup was found."""
        if self._popup_sender is None:
            return None
        self.opt_out_finished.clear()
        await self._popup_sender({"type": "optOut"})
        return self.opt_out_result
