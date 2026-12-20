"""Fire-and-forget usage telemetry: requests are queued in memory and batch-inserted."""

import asyncio
import contextlib

import structlog
from egressmap_db.models import UsageEvent
from sqlalchemy import insert
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

log = structlog.get_logger("egressmap.api.usage")


class UsageSink:
    def __init__(self, factory: async_sessionmaker[AsyncSession], max_queue: int = 5000) -> None:
        self._factory = factory
        self._queue: asyncio.Queue[dict] = asyncio.Queue(maxsize=max_queue)
        self._task: asyncio.Task | None = None

    def record(
        self, method: str, endpoint: str, status: int, duration_ms: float, user_id: str | None
    ) -> None:
        with contextlib.suppress(asyncio.QueueFull):  # telemetry must never block a request
            self._queue.put_nowait(
                {
                    "method": method,
                    "endpoint": endpoint,
                    "status_code": status,
                    "duration_ms": duration_ms,
                    "user_id": user_id,
                }
            )

    def start(self) -> None:
        self._task = asyncio.create_task(self._run(), name="usage-flush")

    async def stop(self) -> None:
        if self._task:
            self._task.cancel()
            with contextlib.suppress(asyncio.CancelledError):
                await self._task
        await self._flush()

    async def _run(self) -> None:
        while True:
            await asyncio.sleep(2.0)
            await self._flush()

    async def _flush(self) -> None:
        batch: list[dict] = []
        while not self._queue.empty() and len(batch) < 500:
            batch.append(self._queue.get_nowait())
        if not batch:
            return
        try:
            async with self._factory.begin() as session:
                await session.execute(insert(UsageEvent), batch)
        except Exception as exc:
            log.warning("usage_flush_failed", error=str(exc), dropped=len(batch))
