import re
from typing import Annotated, cast

from fastapi import APIRouter, Query, Request, Response
from pydantic import BaseModel

from app.deps import AppSettings, Cache, DbSession
from app.domain.analysis import Phase
from app.errors import ERROR_RESPONSES, ApiError
from app.schemas.analytics import (
    AnalyticsSummary,
    AnycastGap,
    Concentration,
    DomainDossier,
    DomainSummaryRow,
    Flows,
    Trends,
    ViewerLocation,
)
from app.services.analytics import AnalyticsService
from app.services.trial import client_ip
from app.services.viewer import resolve_viewer_location

router = APIRouter(prefix="/analytics", tags=["analytics"], responses=ERROR_RESPONSES)

CACHE_PREFIX = "analytics:"
_DOMAIN = re.compile(r"^(?=.{1,253}$)([a-z0-9-]{1,63}\.)+[a-z]{2,63}$")


async def _cached[T: BaseModel](cache: Cache, ttl: int, key: str, model: type[T], build) -> T:
    """Read-through cache; the ETL invalidates `analytics:*` when new data lands."""
    hit = await cache.get(CACHE_PREFIX + key)
    if hit is not None:
        return model.model_validate(hit)
    value = await build()
    if value is not None:
        await cache.set(CACHE_PREFIX + key, value.model_dump(mode="json", by_alias=True), ttl)
    return value


@router.get("/summary", response_model=AnalyticsSummary, summary="Platform-wide figures")
async def summary(db: DbSession, cache: Cache, settings: AppSettings) -> AnalyticsSummary:
    svc = AnalyticsService(db, settings)
    return await _cached(
        cache, settings.analytics_cache_ttl_seconds, "summary", AnalyticsSummary, svc.summary
    )


@router.get(
    "/domains",
    response_model=list[DomainSummaryRow],
    summary="Ranked domains",
    description="Filter by sector/grade/substring; the total is in the `X-Total-Count` header.",
)
async def domains(
    db: DbSession,
    settings: AppSettings,
    response: Response,
    page: Annotated[int, Query(ge=1)] = 1,
    limit: Annotated[int, Query(ge=1, le=100)] = 25,
    sector: Annotated[str | None, Query(max_length=64)] = None,
    grade: Annotated[str | None, Query(pattern="^[SABCDF]$")] = None,
    q: Annotated[str | None, Query(max_length=100)] = None,
    sort: Annotated[str, Query(pattern="^-?(score)$|^domain$")] = "score",
) -> list[DomainSummaryRow]:
    rows, total = await AnalyticsService(db, settings).ranking(
        sector=sector, grade_filter=grade, q=q, sort=sort, page=page, limit=limit
    )
    response.headers["X-Total-Count"] = str(total)
    return rows


@router.get(
    "/domains/{domain}/map",
    response_model=DomainDossier,
    summary="Per-domain dossier: score breakdown and every located connection",
)
async def domain_map(
    domain: str, db: DbSession, cache: Cache, settings: AppSettings
) -> DomainDossier:
    domain = domain.lower().strip()
    if not _DOMAIN.match(domain):
        raise ApiError(422, "INVALID_DOMAIN", "Not a valid domain name.")
    svc = AnalyticsService(db, settings)

    async def build() -> DomainDossier:
        found = await svc.dossier(domain)
        if found is None:
            raise ApiError(404, "NOT_SCANNED", f"{domain} has not been scanned yet.")
        return found

    return await _cached(
        cache, settings.analytics_cache_ttl_seconds, f"map:{domain}", DomainDossier, build
    )


@router.get(
    "/correlation/anycast-gap",
    response_model=AnycastGap,
    summary="Physical vs legal EU share per sector",
)
async def anycast_gap(db: DbSession, cache: Cache, settings: AppSettings) -> AnycastGap:
    svc = AnalyticsService(db, settings)
    return await _cached(
        cache, settings.analytics_cache_ttl_seconds, "gap", AnycastGap, svc.anycast_gap
    )


@router.get(
    "/concentration",
    response_model=Concentration,
    summary="Who receives the traffic: requests by legal operator and jurisdiction",
    description="Joins probe requests with RIPEstat ASN holders and GLEIF legal parents.",
)
async def concentration(
    db: DbSession,
    cache: Cache,
    settings: AppSettings,
    phase: Annotated[str, Query(pattern="^(pre_consent|post_reject)$")] = "pre_consent",
    limit: Annotated[int, Query(ge=1, le=50)] = 12,
) -> Concentration:
    svc = AnalyticsService(db, settings)

    async def build() -> Concentration:
        return await svc.concentration(cast(Phase, phase), limit)

    return await _cached(
        cache,
        settings.analytics_cache_ttl_seconds,
        f"concentration:{phase}:{limit}",
        Concentration,
        build,
    )


@router.get(
    "/flows",
    response_model=Flows,
    summary="Origin-to-server flows of every monitored site, for the globe's overview",
    description="Folds every city-resolved probe contact (RIPEstat location, GLEIF-aware "
    "category) into origin-city to server-city edges.",
)
async def flows(
    db: DbSession,
    cache: Cache,
    settings: AppSettings,
    phase: Annotated[str, Query(pattern="^(pre_consent|post_reject)$")] = "pre_consent",
    limit: Annotated[int, Query(ge=1, le=1000)] = 400,
) -> Flows:
    svc = AnalyticsService(db, settings)

    async def build() -> Flows:
        return await svc.flows(cast(Phase, phase), limit)

    return await _cached(
        cache, settings.analytics_cache_ttl_seconds, f"flows:{phase}:{limit}", Flows, build
    )


@router.get("/trends", response_model=Trends, summary="Daily averages over stored scans")
async def trends(
    db: DbSession,
    cache: Cache,
    settings: AppSettings,
    days: Annotated[int, Query(ge=1, le=365)] = 30,
) -> Trends:
    svc = AnalyticsService(db, settings)

    async def build() -> Trends:
        return await svc.trends(days)

    return await _cached(
        cache, settings.analytics_cache_ttl_seconds, f"trends:{days}", Trends, build
    )


@router.get(
    "/viewer",
    response_model=ViewerLocation,
    summary="Approximate city/country of the caller IP for the map's first hop",
)
async def viewer(request: Request, cache: Cache, settings: AppSettings) -> ViewerLocation:
    ip = client_ip(request, settings.trusted_proxy_hops)
    return await resolve_viewer_location(ip, cache, settings)
