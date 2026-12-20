"""Internal gRPC server (Module E). Reachable only on the Docker internal network.

A thin transport adapter: every behaviour lives in `IngestionService`.
"""

import asyncio
import hmac
import signal
from collections.abc import AsyncIterator
from typing import Protocol

import grpc
import grpc.aio
import structlog

from app.config import Settings, get_settings
from app.etl.events import RunEvent
from app.grpc.stubs import pb, pb_grpc
from app.logging import configure_logging
from app.scheduler import build_scheduler
from app.service import (
    IngestionService,
    InvalidRequestError,
    RunConflictError,
    RunNotFoundError,
    RunView,
    SourceHealthView,
)

log = structlog.get_logger("egressmap.ingestion.grpc")

STATUS = {
    "queued": pb.RUN_STATUS_QUEUED,
    "running": pb.RUN_STATUS_RUNNING,
    "completed": pb.RUN_STATUS_COMPLETED,
    "partial": pb.RUN_STATUS_PARTIAL,
    "failed": pb.RUN_STATUS_FAILED,
}


def _run(v: RunView):
    return pb.Run(
        run_id=v.run_id, request_key=v.request_key, source=v.source,
        status=STATUS.get(v.status, pb.RUN_STATUS_UNSPECIFIED), fetched=v.fetched,
        stored=v.stored, errors=v.errors, error_summary=v.error_summary,
        started_at=v.started_at, finished_at=v.finished_at,
    )  # fmt: skip


class SecretInterceptor(grpc.aio.ServerInterceptor):
    """Rejects any call without the shared `x-internal-secret` (constant-time compare)."""

    def __init__(self, secret: str) -> None:
        self._secret = secret.encode()

    async def intercept_service(self, continuation, handler_call_details):
        supplied = dict(handler_call_details.invocation_metadata or ()).get("x-internal-secret", "")
        if not hmac.compare_digest(str(supplied).encode(), self._secret):
            return grpc.unary_unary_rpc_method_handler(_deny)
        return await continuation(handler_call_details)


async def _deny(_request, context: grpc.aio.ServicerContext):
    await context.abort(grpc.StatusCode.UNAUTHENTICATED, "invalid internal credentials")


class ServicePort(Protocol):
    """What the transport needs from the application layer (satisfied by IngestionService)."""

    async def start_run(self, source: str, request_key: str, trigger: str = ...) -> RunView: ...
    async def scan_domain(self, url: str, request_key: str) -> RunView: ...
    async def get_run(self, run_id: str) -> RunView: ...
    def watch_run(self, run_id: str) -> AsyncIterator[RunEvent]: ...
    async def health(self) -> tuple[str, list[SourceHealthView]]: ...


class IngestionServicer(pb_grpc.IngestionServicer):
    def __init__(self, service: ServicePort) -> None:
        self._service = service

    @staticmethod
    async def _fail(context: grpc.aio.ServicerContext, exc: Exception):
        mapping = {
            InvalidRequestError: grpc.StatusCode.INVALID_ARGUMENT,
            RunNotFoundError: grpc.StatusCode.NOT_FOUND,
            RunConflictError: grpc.StatusCode.FAILED_PRECONDITION,
        }
        code = mapping.get(type(exc))
        if code is None:
            log.error("rpc_failed", error=str(exc), kind=type(exc).__name__)
            await context.abort(grpc.StatusCode.INTERNAL, "internal error")
        await context.abort(code, str(exc))

    async def StartRun(self, request, context):
        try:
            return _run(
                await self._service.start_run(request.source, request.request_key, request.trigger)
            )
        except Exception as exc:
            await self._fail(context, exc)

    async def ScanDomain(self, request, context):
        try:
            return _run(await self._service.scan_domain(request.url, request.request_key))
        except Exception as exc:
            await self._fail(context, exc)

    async def GetRun(self, request, context):
        try:
            return _run(await self._service.get_run(request.run_id))
        except Exception as exc:
            await self._fail(context, exc)

    async def WatchRun(self, request, context):
        try:
            async for e in self._service.watch_run(request.run_id):
                yield pb.RunEvent(
                    run_id=e.run_id, source=e.source,
                    status=STATUS.get(e.status, pb.RUN_STATUS_RUNNING), stage=e.stage,
                    fetched=e.fetched, stored=e.stored, errors=e.errors, message=e.message,
                    finished=e.finished, timestamp=e.timestamp,
                )  # fmt: skip
        except Exception as exc:
            await self._fail(context, exc)

    async def HealthCheck(self, request, context):
        status, sources = await self._service.health()
        return pb.HealthCheckResponse(
            status=status,
            sources=[
                pb.SourceHealth(
                    source=s.source, circuit_state=s.circuit_state,
                    last_success_at=s.last_success_at, last_error=s.last_error,
                )
                for s in sources
            ],
        )  # fmt: skip


def build_server(service: ServicePort, settings: Settings) -> grpc.aio.Server:
    server = grpc.aio.server(interceptors=[SecretInterceptor(settings.internal_grpc_secret)])
    pb_grpc.add_IngestionServicer_to_server(IngestionServicer(service), server)
    return server


async def serve() -> None:
    settings = get_settings()
    configure_logging(settings.log_level)
    if not settings.internal_grpc_secret:
        raise SystemExit("INTERNAL_GRPC_SECRET must be set: refusing to serve without auth")
    service = await IngestionService.create(settings)
    await service.start()
    scheduler = build_scheduler(service)
    scheduler.start()
    warm_start = (
        asyncio.create_task(service.warm_start(), name="etl-warm-start")
        if settings.etl_run_on_start
        else None
    )
    server = build_server(service, settings)
    server.add_insecure_port(settings.ingestion_grpc_bind)
    await server.start()
    log.info("grpc_listening", bind=settings.ingestion_grpc_bind)

    stop = asyncio.Event()
    loop = asyncio.get_running_loop()
    for sig in (signal.SIGINT, signal.SIGTERM):
        loop.add_signal_handler(sig, stop.set)
    await stop.wait()
    log.info("shutting_down")
    scheduler.shutdown(wait=False)
    if warm_start and not warm_start.done():
        warm_start.cancel()
    await server.stop(grace=10)
    await service.stop()


if __name__ == "__main__":
    asyncio.run(serve())
