"""Request-ID propagation, JSON access logs and usage telemetry (feeds the C2 admin panel)."""

import time
import uuid

import structlog
from starlette.types import ASGIApp, Message, Receive, Scope, Send

log = structlog.get_logger("egressmap.api.access")


class RequestContextMiddleware:
    """Pure-ASGI middleware (no BaseHTTPMiddleware overhead; safe with SSE streaming)."""

    def __init__(self, app: ASGIApp) -> None:
        self.app = app

    async def __call__(self, scope: Scope, receive: Receive, send: Send) -> None:
        if scope["type"] != "http":
            await self.app(scope, receive, send)
            return

        headers = dict(scope["headers"])
        incoming = headers.get(b"x-request-id", b"").decode()[:64]
        request_id = incoming or f"req_{uuid.uuid4().hex[:20]}"
        structlog.contextvars.clear_contextvars()
        structlog.contextvars.bind_contextvars(request_id=request_id)

        start = time.perf_counter()
        status = 500

        async def send_wrapper(message: Message) -> None:
            nonlocal status
            if message["type"] == "http.response.start":
                status = message["status"]
                message.setdefault("headers", []).append((b"x-request-id", request_id.encode()))
            await send(message)

        try:
            await self.app(scope, receive, send_wrapper)
        finally:
            duration_ms = round((time.perf_counter() - start) * 1000, 2)
            route = scope.get("route")
            endpoint = getattr(route, "path", scope["path"])
            user_id = scope.get("state", {}).get("user_id")
            log.info(
                "request",
                method=scope["method"],
                path=scope["path"],
                endpoint=endpoint,
                status_code=status,
                duration_ms=duration_ms,
                user_id=user_id,
            )
            sink = getattr(scope["app"].state, "usage_sink", None) if "app" in scope else None
            if sink is not None and scope["path"] not in {"/health", "/docs", "/openapi.json"}:
                sink.record(scope["method"], endpoint, status, duration_ms, user_id)
