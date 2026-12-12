from datetime import UTC, datetime, timedelta
from typing import Annotated

from egressmap_db.models import UsageEvent
from fastapi import APIRouter, Query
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
