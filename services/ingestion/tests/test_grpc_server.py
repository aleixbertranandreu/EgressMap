"""The gRPC adapter over a real in-process server: auth, status mapping, streaming."""

import grpc
import grpc.aio
import pytest

from app.config import Settings
from app.etl.events import RunEvent
from app.grpc.stubs import pb, pb_grpc
from app.server import build_server
from app.service import (
    InvalidRequestError,
    RunConflictError,
    RunNotFoundError,
    RunView,
    SourceHealthView,
)

SECRET = "s3cret-value"  # noqa: S105
VIEW = RunView("r1", "k", "ripestat", "running", 1, 2, 0, "", "t0", "")


class StubService:
    async def start_run(self, source, request_key, trigger="manual"):
        if source == "busy":
            raise RunConflictError("a 'busy' run is already in progress")
        if source == "bad":
            raise InvalidRequestError("unknown source 'bad'")
        if source == "boom":
            raise RuntimeError("db password=hunter2 leaked?")
        return VIEW

    async def scan_domain(self, url, request_key):
        return VIEW

    async def get_run(self, run_id):
        if run_id != "r1":
            raise RunNotFoundError(run_id)
        return VIEW

    async def watch_run(self, run_id):
        await self.get_run(run_id)
        yield RunEvent("r1", "ripestat", "running", "probe:a.com", "go", 0, 0, 0)
        yield RunEvent("r1", "ripestat", "completed", "finished", "done", 1, 1, 0, finished=True)

    async def health(self):
        return "degraded", [SourceHealthView("gleif", "open", "", "HTTP 503")]


@pytest.fixture
async def channel():
    server = build_server(StubService(), Settings(internal_grpc_secret=SECRET))
    port = server.add_insecure_port("127.0.0.1:0")
    await server.start()
    async with grpc.aio.insecure_channel(f"127.0.0.1:{port}") as ch:
        yield ch
    await server.stop(None)


def auth(secret=SECRET):
    return (("x-internal-secret", secret),)


async def code_of(awaitable) -> grpc.StatusCode:
    with pytest.raises(grpc.aio.AioRpcError) as err:
        await awaitable
    return err.value.code()


async def test_calls_without_or_with_wrong_secret_are_unauthenticated(channel):
    stub = pb_grpc.IngestionStub(channel)
    req = pb.GetRunRequest(run_id="r1")
    assert await code_of(stub.GetRun(req)) == grpc.StatusCode.UNAUTHENTICATED
    assert await code_of(stub.GetRun(req, metadata=auth("nope"))) == grpc.StatusCode.UNAUTHENTICATED


async def test_streaming_call_is_also_protected(channel):
    stub = pb_grpc.IngestionStub(channel)

    async def consume():
        async for _ in stub.WatchRun(pb.GetRunRequest(run_id="r1")):
            pass

    assert await code_of(consume()) == grpc.StatusCode.UNAUTHENTICATED


async def test_authenticated_call_maps_the_run(channel):
    stub = pb_grpc.IngestionStub(channel)
    run = await stub.StartRun(
        pb.StartRunRequest(source="ripestat", request_key="k"), metadata=auth()
    )
    assert (run.run_id, run.status, run.fetched, run.stored) == ("r1", pb.RUN_STATUS_RUNNING, 1, 2)


@pytest.mark.parametrize(
    ("source", "code"),
    [
        ("bad", grpc.StatusCode.INVALID_ARGUMENT),
        ("busy", grpc.StatusCode.FAILED_PRECONDITION),
        ("boom", grpc.StatusCode.INTERNAL),
    ],
)
async def test_domain_errors_become_grpc_statuses(channel, source, code):
    stub = pb_grpc.IngestionStub(channel)
    call = stub.StartRun(pb.StartRunRequest(source=source, request_key="k"), metadata=auth())
    with pytest.raises(grpc.aio.AioRpcError) as err:
        await call
    assert err.value.code() == code
    assert "hunter2" not in (err.value.details() or "")  # internals never cross the wire


async def test_unknown_run_is_not_found(channel):
    stub = pb_grpc.IngestionStub(channel)
    assert await code_of(stub.GetRun(pb.GetRunRequest(run_id="zzz"), metadata=auth())) == (
        grpc.StatusCode.NOT_FOUND
    )


async def test_watch_streams_events_until_finished(channel):
    stub = pb_grpc.IngestionStub(channel)
    events = [e async for e in stub.WatchRun(pb.GetRunRequest(run_id="r1"), metadata=auth())]
    assert [e.stage for e in events] == ["probe:a.com", "finished"]
    assert events[-1].finished and events[-1].status == pb.RUN_STATUS_COMPLETED


async def test_health_reports_circuit_state(channel):
    stub = pb_grpc.IngestionStub(channel)
    reply = await stub.HealthCheck(pb.HealthCheckRequest(), metadata=auth())
    assert reply.status == "degraded" and reply.sources[0].circuit_state == "open"
