import asyncio

from egressmap_db.models import Base
from egressmap_db.session import create_engine
from sqlalchemy.ext.asyncio import AsyncEngine

from alembic import context
from app.config import get_settings

target_metadata = Base.metadata


def _run(connection) -> None:
    context.configure(connection=connection, target_metadata=target_metadata)
    with context.begin_transaction():
        context.run_migrations()


async def _run_async(engine: AsyncEngine) -> None:
    async with engine.connect() as connection:
        await connection.run_sync(_run)
    await engine.dispose()


def run_migrations_online() -> None:
    asyncio.run(_run_async(create_engine(get_settings().database_url)))


run_migrations_online()
