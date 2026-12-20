"""APScheduler: recurring ETL runs that never block RPCs and never overlap themselves."""

from datetime import UTC, datetime

import structlog
from apscheduler.schedulers.asyncio import AsyncIOScheduler

from app.service import IngestionService, RunConflictError

log = structlog.get_logger("egressmap.ingestion.scheduler")


def build_scheduler(service: IngestionService) -> AsyncIOScheduler:
    settings = service.settings
    scheduler = AsyncIOScheduler(timezone="UTC")

    async def fire(source: str) -> None:
        # One key per (source, minute): a duplicate firing returns the same run (idempotent).
        key = f"scheduled:{source}:{datetime.now(UTC):%Y%m%dT%H%M}"
        try:
            run = await service.start_run(source, key, trigger="scheduled")
            log.info("scheduled_run_started", source=source, run_id=run.run_id)
        except RunConflictError:
            log.info("scheduled_run_skipped", source=source, reason="previous run still active")

    for source, minutes in (
        ("ripestat", settings.etl_ripestat_interval_minutes),
        ("gleif", settings.etl_gleif_interval_minutes),
    ):
        if minutes > 0:
            scheduler.add_job(
                fire, "interval", minutes=minutes, args=[source], id=f"etl-{source}",
                max_instances=1, coalesce=True,
            )  # fmt: skip
    return scheduler
