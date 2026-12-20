from datetime import UTC, datetime, timedelta
from typing import Annotated

from egressmap_db.models import Asn, GleifEntity, ScanObservation, UsageEvent
from fastapi import APIRouter, Query, Response
from sqlalchemy import case, func, select

from app.deps import AdminUser, DbSession
from app.errors import ERROR_RESPONSES
from app.schemas.base import ApiModel

router = APIRouter(prefix="/admin", tags=["admin"], responses=ERROR_RESPONSES)


class EndpointUsageStat(ApiModel):
    endpoint: str
    requests: int
    error_rate_pct: float
    p95_ms: float


@router.get(
    "/usage",
    response_model=list[EndpointUsageStat],
    summary="Per-endpoint request volume, error rate and p95 latency (admin)",
    description="Computed from the API's own usage events; no estimates.",
)
async def usage(
    db: DbSession,
    _: AdminUser,
    hours: Annotated[int, Query(ge=1, le=24 * 30)] = 24,
    limit: Annotated[int, Query(ge=1, le=50)] = 12,
) -> list[EndpointUsageStat]:
    since = datetime.now(UTC) - timedelta(hours=hours)
    errors = func.sum(case((UsageEvent.status_code >= 500, 1), else_=0))
    rows = await db.execute(
        select(
            UsageEvent.method,
            UsageEvent.endpoint,
            func.count().label("n"),
            errors.label("errors"),
            func.percentile_cont(0.95).within_group(UsageEvent.duration_ms).label("p95"),
        )
        .where(UsageEvent.ts >= since)
        .group_by(UsageEvent.method, UsageEvent.endpoint)
        .order_by(func.count().desc())
        .limit(limit)
    )
    return [
        EndpointUsageStat(
            endpoint=f"{r.method} {r.endpoint}",
            requests=r.n,
            error_rate_pct=round(100 * (r.errors or 0) / r.n, 1),
            p95_ms=round(float(r.p95), 1),
        )
        for r in rows
    ]


class RawObservation(ApiModel):
    """One stored row exactly as the ETL wrote it, with its RIPEstat and GLEIF joins."""

    domain: str
    scan_date: str
    phase: str
    host: str
    ip: str
    asn: int | None
    asn_holder: str | None
    physical_country: str | None
    physical_city: str | None
    geo_source: str | None
    rtt_ms: float | None
    requests: int
    cookies_set: int
    lei: str | None
    legal_parent: str | None
    parent_country: str | None
    gleif_match: str | None
    scanned_at: datetime


@router.get(
    "/raw/observations",
    response_model=list[RawObservation],
    summary="Raw retrieved data: stored probe observations with RIPEstat/GLEIF joins (admin)",
    description="Newest first. The total is returned in the `X-Total-Count` header.",
)
async def raw_observations(
    db: DbSession,
    _: AdminUser,
    response: Response,
    domain: Annotated[str | None, Query(max_length=253)] = None,
    phase: Annotated[str | None, Query(pattern="^(pre_consent|post_reject)$")] = None,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=200)] = 50,
) -> list[RawObservation]:
    filters = []
    if domain:
        filters.append(ScanObservation.domain == domain.lower().strip())
    if phase:
        filters.append(ScanObservation.phase == phase)
    total = (
        await db.execute(select(func.count()).select_from(ScanObservation).where(*filters))
    ).scalar_one()
    rows = await db.execute(
        select(ScanObservation, Asn.holder, GleifEntity)
        .outerjoin(Asn, Asn.asn == ScanObservation.asn)
        .outerjoin(GleifEntity, GleifEntity.holder_key == Asn.holder_key)
        .where(*filters)
        .order_by(ScanObservation.scanned_at.desc(), ScanObservation.domain, ScanObservation.ip)
        .offset((page - 1) * limit)
        .limit(limit)
    )
    response.headers["X-Total-Count"] = str(total)
    return [
        RawObservation(
            domain=o.domain,
            scan_date=o.scan_bucket_date.isoformat(),
            phase=o.phase,
            host=o.target_domain,
            ip=o.ip,
            asn=o.asn,
            asn_holder=holder,
            physical_country=o.physical_country,
            physical_city=o.physical_city,
            geo_source=o.geo_source,
            rtt_ms=o.rtt_ms,
            requests=o.requests,
            cookies_set=o.cookies_set,
            lei=g.lei if g else None,
            legal_parent=g.parent_name if g else None,
            parent_country=g.parent_country if g else None,
            gleif_match=g.match if g else None,
            scanned_at=o.scanned_at,
        )
        for o, holder, g in rows.all()
    ]
