import json

from egressmap_db.dialect import CockroachDialect_psycopg, normalize_database_url

from app.logging import _redact


async def test_request_id_is_generated_and_echoed(client):
    r = await client.get("/ok")
    assert r.status_code == 200
    assert r.headers["x-request-id"].startswith("req_")


async def test_incoming_request_id_is_propagated(client):
    r = await client.get("/ok", headers={"X-Request-ID": "trace-123"})
    assert r.headers["x-request-id"] == "trace-123"


async def test_api_error_uses_unified_envelope(client):
    r = await client.get("/boom")
    body = r.json()
    assert r.status_code == 409
    assert set(body) == {"error"}
    assert body["error"]["code"] == "SOME_CONFLICT"
    assert body["error"]["details"] == {"k": 1}
    assert body["error"]["request_id"] == r.headers["x-request-id"]


async def test_validation_error_uses_unified_envelope(client):
    r = await client.get("/typed/not-a-number")
    assert r.status_code == 422
    assert r.json()["error"]["code"] == "VALIDATION_ERROR"
    assert r.json()["error"]["details"][0]["loc"] == ["path", "n"]


async def test_unknown_route_uses_unified_envelope(client):
    r = await client.get("/missing")
    assert r.status_code == 404
    assert r.json()["error"]["code"] == "HTTP_404"


async def test_unhandled_exception_does_not_leak_internals(client):
    r = await client.get("/crash")
    assert r.status_code == 500
    assert r.json()["error"]["code"] == "INTERNAL_ERROR"
    assert "secret internals" not in json.dumps(r.json())


async def test_usage_telemetry_is_recorded_with_route_template(client, sink):
    await client.get("/typed/7")
    method, endpoint, status, duration, user_id = sink.events[-1]
    assert (method, endpoint, status, user_id) == ("GET", "/typed/{n}", 200, None)
    assert duration >= 0


def test_log_redaction_hides_secrets():
    event = _redact(None, "info", {"authorization": "Bearer x", "event": "e", "password": "p"})
    assert event["authorization"] == "[redacted]"
    assert event["password"] == "[redacted]"
    assert event["event"] == "e"


def test_cockroach_dialect_reports_pg_compatible_version():
    assert CockroachDialect_psycopg()._get_server_version_info(None) == (13, 0)


def test_database_url_is_routed_to_cockroach_dialect():
    assert normalize_database_url("postgresql+psycopg://r@h/db").startswith("cockroachdb+psycopg")
