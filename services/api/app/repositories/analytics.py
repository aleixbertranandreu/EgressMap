"""Read-side queries. One round trip returns every connection of the latest good scan per domain."""

from collections import defaultdict
from datetime import date
from typing import cast

from egressmap_db.models import Asn, Domain, GleifEntity, Scan, ScanObservation
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.domain.analysis import Connection, Phase

_COLUMNS = (
    ScanObservation.domain,
    ScanObservation.scan_bucket_date,
    ScanObservation.phase,
    ScanObservation.target_domain,
    ScanObservation.ip,
    ScanObservation.asn,
    Asn.holder,
    ScanObservation.physical_country,
    ScanObservation.physical_city,
    ScanObservation.lat,
    ScanObservation.lon,
    ScanObservation.geo_source,
    ScanObservation.rtt_ms,
    ScanObservation.edge_pop,
    ScanObservation.requests,
    ScanObservation.cookies_set,
    ScanObservation.js_initiator,
    GleifEntity.lei,
    GleifEntity.parent_name,
    GleifEntity.parent_country,
    GleifEntity.parent_city,
    GleifEntity.parent_region,
    GleifEntity.match,
    ScanObservation.scanned_at,
)


def _joined(stmt):
    return stmt.outerjoin(Asn, Asn.asn == ScanObservation.asn).outerjoin(
        GleifEntity, GleifEntity.holder_key == Asn.holder_key
    )


def _to_connection(row) -> Connection:
    return Connection(
        phase=cast(Phase, row.phase),
        host=row.target_domain,
        ip=row.ip,
        asn=row.asn,
        holder=row.holder,
        country=row.physical_country,
        city=row.physical_city,
        lat=row.lat,
        lon=row.lon,
        requests=row.requests,
        cookies=row.cookies_set,
        initiator=row.js_initiator,
        lei=row.lei,
        parent_name=row.parent_name,
        parent_country=row.parent_country,
        gleif_match=row.match,
        scanned_at=row.scanned_at,
        geo_source=row.geo_source,
        rtt_ms=row.rtt_ms,
        edge_pop=row.edge_pop,
        parent_city=row.parent_city,
        parent_region=row.parent_region,
    )


async def watched_domains(db: AsyncSession) -> dict[str, str]:
    """domain -> sector for every domain the platform shows (watchlist + on-demand scans)."""
    rows = (await db.execute(select(Domain.domain, Domain.sector))).all()
    return {d: s for d, s in rows}


async def latest_scans(db: AsyncSession, only: str | None = None) -> dict[str, Scan]:
    latest = (
        select(Scan.domain, func.max(Scan.scan_bucket_date).label("bucket"))
        .where(Scan.status == "ok")
        .group_by(Scan.domain)
        .subquery()
    )
    stmt = select(Scan).join(
        latest, (Scan.domain == latest.c.domain) & (Scan.scan_bucket_date == latest.c.bucket)
    )
    if only:
        stmt = stmt.where(Scan.domain == only)
    return {s.domain: s for s in (await db.execute(stmt)).scalars()}


async def connections_for(db: AsyncSession, scans: dict[str, Scan]) -> dict[str, list[Connection]]:
    """Connections of each given scan (matched on domain + bucket date)."""
    if not scans:
        return {}
    result: dict[str, list[Connection]] = defaultdict(list)
    wanted = {(s.domain, s.scan_bucket_date) for s in scans.values()}
    stmt = _joined(select(*_COLUMNS).select_from(ScanObservation)).where(
        ScanObservation.domain.in_({d for d, _ in wanted})
    )
    for row in await db.execute(stmt):
        if (row.domain, row.scan_bucket_date) in wanted:
            result[row.domain].append(_to_connection(row))
    return dict(result)


async def history(
    db: AsyncSession, since: date
) -> dict[tuple[str, date], tuple[Scan, list[Connection]]]:
    """Every ok scan since a date with its connections, keyed by (domain, bucket)."""
    scans = {
        (s.domain, s.scan_bucket_date): s
        for s in (
            await db.execute(
                select(Scan).where(Scan.status == "ok", Scan.scan_bucket_date >= since)
            )
        ).scalars()
    }
    grouped: dict[tuple[str, date], list[Connection]] = defaultdict(list)
    stmt = _joined(select(*_COLUMNS).select_from(ScanObservation)).where(
        ScanObservation.scan_bucket_date >= since
    )
    for row in await db.execute(stmt):
        key = (row.domain, row.scan_bucket_date)
        if key in scans:
            grouped[key].append(_to_connection(row))
    return {k: (scans[k], grouped.get(k, [])) for k in scans}
