"""Idempotent persistence for runs, scans, observations, ASNs and GLEIF entities."""

import uuid
from datetime import UTC, date, datetime, timedelta

from egressmap_db.models import Asn, Domain, EtlRun, GleifEntity, Scan, ScanObservation
from sqlalchemy import and_, delete, func, or_, select, update
from sqlalchemy.dialects.postgresql import insert
from sqlalchemy.ext.asyncio import AsyncSession


def holder_key(holder: str) -> str:
    return " ".join(holder.casefold().split())


# ---- watchlist ----------------------------------------------------------------------------
async def ensure_domains(db: AsyncSession, entries: list[dict[str, str]]) -> int:
    """Insert watchlist entries that are missing; never overwrites admin edits."""
    if not entries:
        return 0
    stmt = (
        insert(Domain)
        .values(entries)
        .on_conflict_do_nothing(index_elements=["domain"])
        .returning(Domain.domain)
    )
    return len((await db.execute(stmt)).all())


async def active_domains(db: AsyncSession, only: str | None = None) -> list[str]:
    stmt = select(Domain.domain).where(Domain.active.is_(True)).order_by(Domain.domain)
    if only:
        stmt = stmt.where(Domain.domain == only)
    return list((await db.execute(stmt)).scalars())


async def ensure_on_demand_domain(db: AsyncSession, domain: str) -> None:
    """Domains scanned on request are kept (for the dossier) but stay out of the watchlist."""
    stmt = insert(Domain).values(domain=domain, sector="On-demand", active=False)
    await db.execute(stmt.on_conflict_do_nothing(index_elements=["domain"]))


# ---- runs ---------------------------------------------------------------------------------
async def get_or_create_run(
    db: AsyncSession, *, request_key: str, source: str, trigger: str
) -> tuple[EtlRun, bool]:
    """Idempotent on `request_key`: repeating it returns the existing run."""
    stmt = (
        insert(EtlRun)
        .values(request_key=request_key, source=source, trigger=trigger, status="queued")
        .on_conflict_do_nothing(index_elements=["request_key"])
        .returning(EtlRun.run_id)
    )
    created = (await db.execute(stmt)).first() is not None
    run = (await db.execute(select(EtlRun).where(EtlRun.request_key == request_key))).scalar_one()
    return run, created


async def get_run_by_key(db: AsyncSession, request_key: str) -> EtlRun | None:
    stmt = select(EtlRun).where(EtlRun.request_key == request_key)
    return (await db.execute(stmt)).scalar_one_or_none()


async def get_run(db: AsyncSession, run_id: uuid.UUID) -> EtlRun | None:
    return (await db.execute(select(EtlRun).where(EtlRun.run_id == run_id))).scalar_one_or_none()


async def last_full_run_finished(db: AsyncSession, source: str) -> datetime | None:
    """When the last watchlist-wide run of `source` that stored data finished.

    Single-site scans from the UI also run as `ripestat` (trigger `on-demand`): they refresh
    one site, not the watchlist, so they do not count.
    """
    stmt = select(func.max(EtlRun.finished_at)).where(
        EtlRun.source == source,
        EtlRun.trigger != "on-demand",
        EtlRun.status.in_(("completed", "partial")),
    )
    return (await db.execute(stmt)).scalar_one_or_none()


async def update_run(db: AsyncSession, run_id: uuid.UUID, **values: object) -> None:
    await db.execute(update(EtlRun).where(EtlRun.run_id == run_id).values(**values))


# ---- scans --------------------------------------------------------------------------------
async def replace_scan(
    db: AsyncSession,
    *,
    domain: str,
    bucket: date,
    status: str,
    cmp_name: str | None,
    reject_outcome: str,
    error: str | None,
    run_id: uuid.UUID | None,
    observations: list[dict],
) -> int:
    """Store one scan as a snapshot: the day's previous observations are replaced atomically."""
    now = datetime.now(UTC)
    scan = insert(Scan).values(
        domain=domain,
        scan_bucket_date=bucket,
        status=status,
        cmp_name=cmp_name,
        reject_outcome=reject_outcome,
        error=error,
        run_id=run_id,
        started_at=now,
        finished_at=now,
    )
    await db.execute(
        scan.on_conflict_do_update(
            index_elements=["domain", "scan_bucket_date"],
            set_={
                "status": scan.excluded.status,
                "cmp_name": scan.excluded.cmp_name,
                "reject_outcome": scan.excluded.reject_outcome,
                "error": scan.excluded.error,
                "run_id": scan.excluded.run_id,
                "finished_at": scan.excluded.finished_at,
            },
        )
    )
    await db.execute(
        delete(ScanObservation).where(
            ScanObservation.domain == domain, ScanObservation.scan_bucket_date == bucket
        )
    )
    if observations:
        await db.execute(insert(ScanObservation).values(observations))
    return len(observations)


# ---- ASNs and GLEIF -----------------------------------------------------------------------
async def upsert_asn(db: AsyncSession, asn: int, holder: str) -> None:
    stmt = insert(Asn).values(asn=asn, holder=holder, holder_key=holder_key(holder))
    await db.execute(
        stmt.on_conflict_do_update(
            index_elements=["asn"],
            set_={
                "holder": stmt.excluded.holder,
                "holder_key": stmt.excluded.holder_key,
                "updated_at": datetime.now(UTC),
            },
        )
    )


async def holders_needing_gleif(
    db: AsyncSession, *, resolved_max_age: timedelta, unresolved_max_age: timedelta
) -> list[tuple[str, str]]:
    """(holder_key, holder) for ASN holders with no GLEIF row or a stale one.

    Resolved entities are refreshed rarely; negative results are retried sooner because the
    alias table may have improved.
    """
    now = datetime.now(UTC)
    unresolved = GleifEntity.match == "unresolved"
    stale_negative = and_(unresolved, GleifEntity.updated_at < now - unresolved_max_age)
    stale_positive = and_(~unresolved, GleifEntity.updated_at < now - resolved_max_age)
    stmt = (
        select(Asn.holder_key, Asn.holder)
        .outerjoin(GleifEntity, GleifEntity.holder_key == Asn.holder_key)
        .where(or_(GleifEntity.holder_key.is_(None), stale_negative, stale_positive))
        .distinct()
        .order_by(Asn.holder_key)
    )
    return [(row[0], row[1]) for row in (await db.execute(stmt)).all()]


async def upsert_gleif(db: AsyncSession, key: str, values: dict) -> None:
    stmt = insert(GleifEntity).values(holder_key=key, **values)
    await db.execute(
        stmt.on_conflict_do_update(
            index_elements=["holder_key"],
            set_={**{k: stmt.excluded[k] for k in values}, "updated_at": datetime.now(UTC)},
        )
    )
