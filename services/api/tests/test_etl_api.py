"""ETL proxy + health against a real in-process gRPC server (fake ingestion servicer)."""

import asyncio
import uuid

import grpc
import grpc.aio
import pytest

from app.grpc.client import IngestionClient
from app.grpc.stubs import pb, pb_grpc

SECRET = "test-internal-secret"  # noqa: S105
RUN_ID = str(uuid.uuid4())


class FakeIngestion(pb_grpc.IngestionServicer):
    def __init__(self) -> None:
        self.runs: dict[str, str] = {}
        self.calls: list[tuple] = []

    async def _check(self, context) -> None:
        md = dict(context.invocation_metadata())
        if md.get("x-internal-secret") != SECRET:
            await context.abort(grpc.StatusCode.UNAUTHENTICATED, "bad secret")

    def _run(self, key, source="ripestat", status=pb.RUN_STATUS_RUNNING):
        return pb.Run(run_id=RUN_ID, request_key=key, source=source, status=status, started_at="t0")

    async def StartRun(self, request, context):
        await self._check(context)
        self.calls.append(("start", request.source, request.request_key))
        if request.source == "busy":
            await context.abort(grpc.StatusCode.FAILED_PRECONDITION, "already running")
        return self._run(request.request_key, request.source)

    async def ScanDomain(self, request, context):
        await self._check(context)
        if "169.254" in request.url:
            await context.abort(grpc.StatusCode.INVALID_ARGUMENT, "blocked: non-public address")
        self.calls.append(("scan", request.url, request.request_key))
        return self._run(request.request_key)

    async def GetRun(self, request, context):
        await self._check(context)
        if request.run_id != RUN_ID:
            await context.abort(grpc.StatusCode.NOT_FOUND, "no such run")
        return self._run("k", status=pb.RUN_STATUS_COMPLETED)

    async def WatchRun(self, request, context):
        await self._check(context)
        if request.run_id != RUN_ID:
            await context.abort(grpc.StatusCode.NOT_FOUND, "no such run")
        for i, (stage, done) in enumerate([("probe:a.com", False), ("finished", True)]):
            yield pb.RunEvent(
                run_id=RUN_ID, source="ripestat", status=pb.RUN_STATUS_RUNNING, stage=stage,
                message=f"step {i}", fetched=i, stored=i, finished=done, timestamp=f"t{i}",
            )  # fmt: skip

    async def HealthCheck(self, request, context):
        await self._check(context)
        return pb.HealthCheckResponse(
            status="degraded",
            sources=[
                pb.SourceHealth(source="ripestat", circuit_state="closed", last_success_at="t"),
                pb.SourceHealth(source="gleif", circuit_state="open", last_error="HTTP 503"),
            ],
        )


@pytest.fixture
async def fake():
    servicer = FakeIngestion()
    server = grpc.aio.server()
    pb_grpc.add_IngestionServicer_to_server(servicer, server)
    port = server.add_insecure_port("127.0.0.1:0")
    await server.start()
    servicer.port = port  # type: ignore[attr-defined]
    yield servicer
    await server.stop(None)


@pytest.fixture
async def wired(live_app, fake):
    await live_app.state.ingestion.close()
    client = IngestionClient(f"127.0.0.1:{fake.port}", SECRET, 2.0)  # type: ignore[attr-defined]
    live_app.state.ingestion = client
    from app.main import _ingestion_probe

    live_app.state.ingestion_health = _ingestion_probe(client)
    yield live_app
    await client.close()


async def test_start_run_requires_admin(wired, api):
    assert (await api.post("/etl/ripestat/run")).status_code == 401


async def test_start_run_is_accepted_and_forwards_the_idempotency_key(
    wired, api, admin_headers, fake
):
    h = {**admin_headers, "Idempotency-Key": "abcdefgh-1234"}
    r = await api.post("/etl/ripestat/run", headers=h)
    assert r.status_code == 202 and r.json() == {"runId": RUN_ID, "status": "running"}
    assert ("start", "ripestat", "api:abcdefgh-1234") in fake.calls


async def test_without_a_key_each_request_is_a_new_run(wired, api, admin_headers, fake):
    await api.post("/etl/gleif/run", headers=admin_headers)
    await api.post("/etl/gleif/run", headers=admin_headers)
    keys = {c[2] for c in fake.calls}
    assert len(keys) == 2


async def test_bad_source_and_bad_key_are_validation_errors(wired, api, admin_headers):
    assert (await api.post("/etl/nasa/run", headers=admin_headers)).status_code == 422
    r = await api.post("/etl/gleif/run", headers={**admin_headers, "Idempotency-Key": "x y"})
    assert r.status_code == 422 and r.json()["error"]["code"] == "INVALID_IDEMPOTENCY_KEY"


async def test_grpc_failures_use_the_error_envelope(wired, api, admin_headers, live_app):
    r = await api.get(f"/etl/runs/{uuid.uuid4()}", headers=admin_headers)
    assert r.status_code == 404 and r.json()["error"]["code"] == "NOT_FOUND"
    # wrong secret surfaces as a generic upstream error, never leaking transport details
    live_app.state.ingestion._metadata = (("x-internal-secret", "wrong"),)
    r = await api.get(f"/etl/runs/{RUN_ID}", headers=admin_headers)
    assert r.status_code == 502 and "secret" not in r.text.lower()


async def test_scan_surfaces_validation_text(wired, api, admin_headers):
    ok = await api.post(
        "/analytics/scan", json={"url": "https://example.com"}, headers=admin_headers
    )
    assert ok.status_code == 202
    bad = await api.post(
        "/analytics/scan", json={"url": "http://169.254.169.254/"}, headers=admin_headers
    )
    assert bad.status_code == 422 and "non-public" in bad.json()["error"]["message"]


async def test_a_bad_token_is_a_401_not_a_guest(wired, api):
    r = await api.post(
        "/analytics/scan",
        json={"url": "https://example.com"},
        headers={"Authorization": "Bearer not-a-token"},
    )
    assert r.status_code == 401


async def test_stream_emits_sse_progress_until_finished(wired, api, admin_headers):
    async with api.stream("GET", f"/etl/runs/{RUN_ID}/stream", headers=admin_headers) as r:
        assert r.status_code == 200 and r.headers["content-type"].startswith("text/event-stream")
        body = "".join([chunk async for chunk in r.aiter_text()])
    assert body.count("event: progress") == 2 and '"finished": true' in body


async def test_stream_for_unknown_run_is_a_clean_404_not_a_broken_stream(wired, api, admin_headers):
    r = await api.get(f"/etl/runs/{uuid.uuid4()}/stream", headers=admin_headers)
    assert r.status_code == 404


async def test_stream_end_invalidates_analytics_cache(wired, api, admin_headers, live_app):
    await live_app.state.cache.set("analytics:summary", {"x": 1}, 60)
    async with api.stream("GET", f"/etl/runs/{RUN_ID}/stream", headers=admin_headers) as r:
        _ = [c async for c in r.aiter_text()]
    assert await live_app.state.valkey.exists("analytics:summary") == 0


async def test_health_reports_ingestion_and_circuit_states(wired, api):
    body = (await api.get("/health")).json()
    by_name = {s["name"]: s for s in body["services"]}
    assert body["status"] == "degraded"
    assert by_name["gleif"]["circuitState"] == "open" and by_name["gleif"]["status"] == "degraded"
    assert by_name["ripestat"]["circuitState"] == "closed"


async def test_health_marks_ingestion_down_when_unreachable(live_app, api):
    await live_app.state.ingestion.close()
    from app.main import _ingestion_probe

    dead = IngestionClient("127.0.0.1:1", SECRET, 0.5)
    live_app.state.ingestion_health = _ingestion_probe(dead)
    body = (await api.get("/health")).json()
    ing = next(s for s in body["services"] if s["name"] == "ingestion")
    assert ing["status"] == "down" and body["status"] == "degraded"
    await dead.close()
    await asyncio.sleep(0)


async def test_usage_stats_are_admin_only_and_computed_from_events(live_app, api, admin_headers):
    assert (await api.get("/admin/usage")).status_code == 401
    for _ in range(3):
        await api.get("/analytics/summary")
    await live_app.state.usage_sink.stop()  # flush buffered events
    live_app.state.usage_sink.start()
    r = await api.get("/admin/usage", headers=admin_headers)
    assert r.status_code == 200
    stat = next(s for s in r.json() if s["endpoint"] == "GET /analytics/summary")
    assert stat["requests"] >= 3 and stat["errorRatePct"] == 0 and stat["p95Ms"] > 0


# --- Free trial for anonymous visitors ---------------------------------------------------------

SCAN = {"url": "https://example.com"}


async def test_guest_gets_one_free_scan_then_is_asked_to_sign_in(wired, api):
    quota = (await api.get("/analytics/scan/quota")).json()
    assert quota["authenticated"] is False and quota["limit"] == 1 and quota["remaining"] == 1

    assert (await api.post("/analytics/scan", json=SCAN)).status_code == 202
    again = await api.post("/analytics/scan", json=SCAN)
    assert again.status_code == 403 and again.json()["error"]["code"] == "TRIAL_EXHAUSTED"
    assert again.json()["error"]["details"]["resetsInSeconds"] > 0

    quota = (await api.get("/analytics/scan/quota")).json()
    assert quota["remaining"] == 0 and quota["resetsInSeconds"] > 0


async def test_signed_in_users_are_not_limited(wired, api, admin_headers):
    for _ in range(3):
        r = await api.post("/analytics/scan", json=SCAN, headers=admin_headers)
        assert r.status_code == 202
    quota = (await api.get("/analytics/scan/quota", headers=admin_headers)).json()
    assert quota == {
        "authenticated": True,
        "limit": None,
        "remaining": None,
        "resetsInSeconds": None,
    }


async def test_a_refused_scan_does_not_burn_the_free_try(wired, api):
    bad = await api.post("/analytics/scan", json={"url": "http://169.254.169.254/"})
    assert bad.status_code == 422
    assert (await api.get("/analytics/scan/quota")).json()["remaining"] == 1
    assert (await api.post("/analytics/scan", json=SCAN)).status_code == 202


async def test_guest_can_follow_only_their_own_run(wired, api, live_app):
    started = await api.post("/analytics/scan", json=SCAN)
    run_id = started.json()["runId"]
    async with api.stream("GET", f"/etl/runs/{run_id}/stream") as r:
        assert r.status_code == 200
        body = "".join([c async for c in r.aiter_text()])
    assert '"finished": true' in body
    assert (await api.get(f"/etl/runs/{run_id}")).status_code == 200

    # a run the guest did not start (e.g. an admin ETL) is not theirs to read
    await live_app.state.valkey.delete(f"trial:run:{run_id}")
    assert (await api.get(f"/etl/runs/{run_id}")).status_code == 401
    assert (await api.get(f"/etl/runs/{uuid.uuid4()}/stream")).status_code == 401


async def test_forwarded_for_is_ignored_unless_proxies_are_trusted(wired, api, live_app):
    assert (await api.post("/analytics/scan", json=SCAN)).status_code == 202
    spoofed = {"X-Forwarded-For": "203.0.113.9"}
    # a forged header must not grant a fresh trial...
    assert (await api.post("/analytics/scan", json=SCAN, headers=spoofed)).status_code == 403

    # ...but behind one trusted proxy, the address that proxy saw is the visitor
    live_app.state.settings.trusted_proxy_hops = 1
    assert (await api.post("/analytics/scan", json=SCAN, headers=spoofed)).status_code == 202
    assert (await api.post("/analytics/scan", json=SCAN, headers=spoofed)).status_code == 403
    other = {"X-Forwarded-For": "198.51.100.7"}
    assert (await api.post("/analytics/scan", json=SCAN, headers=other)).status_code == 202


async def test_trial_has_a_platform_wide_daily_cap(wired, api, live_app):
    live_app.state.settings.guest_scans_per_day_global = 0
    r = await api.post("/analytics/scan", json=SCAN)
    assert r.status_code == 429 and r.json()["error"]["code"] == "TRIAL_CAPACITY"
    assert r.headers["retry-after"] == "3600"
    assert (await api.get("/analytics/scan/quota")).json()["remaining"] == 1  # not charged


async def test_trial_can_be_disabled(wired, api, live_app):
    live_app.state.settings.guest_scan_limit = 0
    r = await api.post("/analytics/scan", json=SCAN)
    assert r.status_code == 403 and r.json()["error"]["code"] == "TRIAL_EXHAUSTED"
