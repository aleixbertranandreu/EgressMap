"""Shared fixtures. Core tests are hermetic: no CockroachDB, Valkey or network required."""

import pytest
from fastapi import FastAPI
from httpx import ASGITransport, AsyncClient

from app.errors import ApiError, install_error_handlers
from app.middleware import RequestContextMiddleware


class RecordingSink:
    def __init__(self) -> None:
        self.events: list[tuple] = []

    def record(self, *args) -> None:
        self.events.append(args)


@pytest.fixture
def sink() -> RecordingSink:
    return RecordingSink()


@pytest.fixture
def mini_app(sink: RecordingSink) -> FastAPI:
    """A tiny app wired with the real middleware and error handlers."""
    app = FastAPI()
    app.state.usage_sink = sink
    app.add_middleware(RequestContextMiddleware)
    install_error_handlers(app)

    @app.get("/ok")
    async def ok() -> dict[str, bool]:
        return {"ok": True}

    @app.get("/boom")
    async def boom() -> None:
        raise ApiError(409, "SOME_CONFLICT", "nope", details={"k": 1})

    @app.get("/crash")
    async def crash() -> None:
        raise RuntimeError("secret internals")

    @app.get("/typed/{n}")
    async def typed(n: int) -> int:
        return n

    return app


@pytest.fixture
async def client(mini_app: FastAPI):
    transport = ASGITransport(app=mini_app, raise_app_exceptions=False)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


# --------------------------------------------------------------------------------------------
# Integration fixtures: real CockroachDB + Valkey from `docker compose up crdb-1 valkey`.
# They use a throw-away database and Valkey db 15, and skip cleanly when the stack is absent.
# --------------------------------------------------------------------------------------------
import asyncio  # noqa: E402
import os  # noqa: E402

from egressmap_db.models import Base  # noqa: E402
from egressmap_db.session import create_engine  # noqa: E402
from sqlalchemy import text  # noqa: E402

ADMIN_URL = os.environ.get(
    "TEST_ADMIN_DATABASE_URL",
    "cockroachdb+psycopg://root@localhost:26257/defaultdb?sslmode=disable",
)
TEST_DB = "egressmap_test"
TEST_URL = ADMIN_URL.replace("/defaultdb", f"/{TEST_DB}")
TEST_VALKEY = os.environ.get("TEST_VALKEY_URL", "valkey://localhost:6390/15")
ADMIN_PASSWORD = "admin-test-password"  # noqa: S105


async def _prepare_database() -> None:
    admin = create_engine(ADMIN_URL)
    async with admin.connect() as conn:
        await conn.execution_options(isolation_level="AUTOCOMMIT")
        await conn.execute(text(f"DROP DATABASE IF EXISTS {TEST_DB} CASCADE"))
        await conn.execute(text(f"CREATE DATABASE {TEST_DB}"))
    await admin.dispose()
    engine = create_engine(TEST_URL)
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    await engine.dispose()


@pytest.fixture(scope="session")
def database() -> str:
    try:
        asyncio.run(_prepare_database())
    except Exception as exc:  # stack not running
        pytest.skip(f"CockroachDB test database unavailable: {exc.__class__.__name__}")
    return TEST_URL


@pytest.fixture
async def live_app(database, monkeypatch):
    """The real application (lifespan included) wired to the throw-away database."""
    from app.config import get_settings
    from app.main import create_app

    monkeypatch.setenv("DATABASE_URL", database)
    monkeypatch.setenv("VALKEY_URL", TEST_VALKEY)
    monkeypatch.setenv("BOOTSTRAP_ADMIN_PASSWORD", ADMIN_PASSWORD)
    monkeypatch.setenv("JWT_SECRET_KEY", "test-secret-test-secret-test-secret-123")
    get_settings.cache_clear()
    app = create_app()
    async with app.router.lifespan_context(app):
        try:
            await app.state.valkey.ping()
        except Exception as exc:
            pytest.skip(f"Valkey unavailable: {exc.__class__.__name__}")
        await app.state.valkey.flushdb()
        async with app.state.engine.begin() as conn:
            await conn.execute(text("DELETE FROM users WHERE email <> 'admin@egressmap.local'"))
        yield app
    get_settings.cache_clear()


@pytest.fixture
async def api(live_app):
    transport = ASGITransport(app=live_app)
    async with AsyncClient(transport=transport, base_url="http://test") as c:
        yield c


@pytest.fixture
async def admin_headers(api) -> dict[str, str]:
    r = await api.post(
        "/auth/login", json={"email": "admin@egressmap.local", "password": ADMIN_PASSWORD}
    )
    return {"Authorization": f"Bearer {r.json()['access_token']}"}
