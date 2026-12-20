import asyncio
import time
from typing import Literal

from fastapi import APIRouter, Request
from sqlalchemy import text

from app.schemas.base import ApiModel

router = APIRouter(tags=["health"])

Status = Literal["healthy", "degraded", "down"]


class ServiceHealth(ApiModel):
    name: str
    status: Status
    detail: str
    circuit_state: Literal["closed", "open", "half_open"] | None = None
    latency_ms: float | None = None


class HealthResponse(ApiModel):
    status: Status
    services: list[ServiceHealth]


async def _timed(name: str, fn) -> ServiceHealth:
    start = time.perf_counter()
    try:
        detail = await asyncio.wait_for(fn(), timeout=2.0)
        status: Status = "healthy"
    except Exception as exc:
        detail, status = f"{type(exc).__name__}: {exc}"[:200], "down"
    return ServiceHealth(
        name=name,
        status=status,
        detail=detail,
        latency_ms=round((time.perf_counter() - start) * 1000, 1),
    )


@router.get(
    "/health",
    response_model=HealthResponse,
    summary="Liveness and dependency health",
    description=(
        "Reports CockroachDB, Valkey and the internal ingestion service, plus the state of the "
        "RIPEstat and GLEIF circuit breakers. `degraded` means the API still serves stored "
        "data but at least one dependency is impaired (N1)."
    ),
)
async def health(request: Request) -> HealthResponse:
    state = request.app.state

    async def check_db() -> str:
        async with state.engine.connect() as conn:
            await conn.execute(text("SELECT 1"))
        return "SELECT 1 ok"

    async def check_valkey() -> str:
        await state.valkey.ping()
        return "PING ok"

    db, cache = await asyncio.gather(
        _timed("cockroachdb", check_db), _timed("valkey", check_valkey)
    )
    ingestion = await state.ingestion_health()
    services = [db, cache, *ingestion]
    if db.status == "down":
        overall: Status = "down"
    elif any(s.status != "healthy" for s in services):
        overall = "degraded"
    else:
        overall = "healthy"
    return HealthResponse(status=overall, services=services)
