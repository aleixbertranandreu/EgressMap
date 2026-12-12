"""Integration fixtures: real CockroachDB (throw-away database); external APIs/browser faked."""

import asyncio
import os

import pytest
from egressmap_db.models import Base
from egressmap_db.session import create_engine, create_session_factory
from sqlalchemy import text

ADMIN_URL = os.environ.get(
    "TEST_ADMIN_DATABASE_URL",
    "cockroachdb+psycopg://root@localhost:26257/defaultdb?sslmode=disable",
)
TEST_DB = "egressmap_ingestion_test"
TEST_URL = ADMIN_URL.replace("/defaultdb", f"/{TEST_DB}")


async def _prepare() -> None:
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
        asyncio.run(_prepare())
    except Exception as exc:
        pytest.skip(f"CockroachDB unavailable: {exc.__class__.__name__}")
    return TEST_URL


@pytest.fixture
async def sessions(database):
    engine = create_engine(database)
    factory = create_session_factory(engine)
    async with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            await conn.execute(table.delete())
    yield factory
    await engine.dispose()
