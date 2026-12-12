"""Async engine/session factory and the CockroachDB serialization-retry helper."""

import asyncio
import random
from collections.abc import Awaitable, Callable

from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)

from egressmap_db.dialect import normalize_database_url, register_dialect


def create_engine(database_url: str, *, pool_size: int = 10, max_overflow: int = 20) -> AsyncEngine:
    register_dialect()
    return create_async_engine(
        normalize_database_url(database_url),
        pool_size=pool_size,
        max_overflow=max_overflow,
        pool_pre_ping=True,
    )


def create_session_factory(engine: AsyncEngine) -> async_sessionmaker[AsyncSession]:
    return async_sessionmaker(engine, expire_on_commit=False)


def _is_serialization_failure(exc: BaseException) -> bool:
    return isinstance(exc, DBAPIError) and getattr(exc.orig, "sqlstate", None) == "40001"


async def run_transaction[T](
    factory: async_sessionmaker[AsyncSession],
    fn: Callable[[AsyncSession], Awaitable[T]],
    *,
    retries: int = 3,
) -> T:
    """Run `fn` in a transaction, retrying CockroachDB `40001` contention errors with backoff."""
    for attempt in range(retries + 1):
        try:
            async with factory.begin() as session:
                return await fn(session)
        except DBAPIError as exc:
            if not _is_serialization_failure(exc) or attempt == retries:
                raise
            await asyncio.sleep((0.05 * 2**attempt) * (0.5 + random.random()))  # noqa: S311
    raise RuntimeError("unreachable")
