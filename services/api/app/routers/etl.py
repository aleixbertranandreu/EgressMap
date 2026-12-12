import json
import re
import uuid
from collections.abc import AsyncIterator
from typing import Annotated, Literal, cast

import grpc
from egressmap_db.models import EtlRun
from fastapi import APIRouter, Header, Query, Request, Response, status
from fastapi.responses import StreamingResponse
from pydantic import BaseModel, Field
from sqlalchemy import select

from app.deps import AdminUser, Cache, CurrentUser, DbSession
from app.errors import ERROR_RESPONSES, ApiError
from app.grpc.client import IngestionClient, RunDTO, RunStatus
from app.grpc.errors import to_api_error
from app.routers.analytics import CACHE_PREFIX
from app.schemas.base import ApiModel

router = APIRouter(tags=["etl"], responses=ERROR_RESPONSES)

Source = Literal["ripestat", "gleif"]
_KEY = re.compile(r"^[A-Za-z0-9_.:-]{8,128}$")


class EtlRunRecord(ApiModel):
    run_id: str
    source: str
    status: RunStatus
    fetched: int
    stored: int
    errors: int
    error_summary: str | None
    started_at: str
    finished_at: str | None


class RunAccepted(ApiModel):
    run_id: str
    status: str


class ScanRequest(BaseModel):
    url: str = Field(min_length=3, max_length=2048, examples=["https://example.com"])


def _record(r: RunDTO) -> EtlRunRecord:
    return EtlRunRecord(
        run_id=r.run_id,
        source=r.source,
        status=r.status,
        fetched=r.fetched,
        stored=r.stored,
        errors=r.errors,
        error_summary=r.error_summary or None,
        started_at=r.started_at,
        finished_at=r.finished_at or None,
    )


def ingestion(request: Request) -> IngestionClient:
    return request.app.state.ingestion


def _idempotency_key(value: str | None) -> str:
    if value is None:
        return f"api:{uuid.uuid4().hex}"
    if not _KEY.match(value):
        raise ApiError(
            422, "INVALID_IDEMPOTENCY_KEY", "Idempotency-Key must be 8-128 URL-safe chars."
        )
    return f"api:{value}"


@router.post(
    "/etl/{source}/run",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=RunAccepted,
    summary="Start an ETL run (admin)",
    description=(
        "Returns immediately. Repeating the same `Idempotency-Key` returns the same run. "
        "Follow progress with `GET /etl/runs/{run_id}/stream`."
    ),
)
async def start_run(
    source: Source,
    request: Request,
    _: AdminUser,
    idempotency_key: Annotated[str | None, Header()] = None,
) -> RunAccepted:
    try:
        run = await ingestion(request).start_run(source, _idempotency_key(idempotency_key))
    except grpc.RpcError as exc:
        raise to_api_error(exc) from exc
    return RunAccepted(run_id=run.run_id, status=run.status)


@router.post(
    "/analytics/scan",
    status_code=status.HTTP_202_ACCEPTED,
    response_model=RunAccepted,
    tags=["analytics"],
    summary="Scan one URL on demand (signed-in users)",
    description="Two-phase browser probe (before consent / after rejecting). The URL is checked "
    "against SSRF rules by the ingestion service.",
)
async def scan(
    body: ScanRequest,
    request: Request,
    _: CurrentUser,
    idempotency_key: Annotated[str | None, Header()] = None,
) -> RunAccepted:
    try:
        run = await ingestion(request).scan_domain(
            body.url.strip(), _idempotency_key(idempotency_key)
        )
    except grpc.RpcError as exc:
        raise to_api_error(exc) from exc
    return RunAccepted(run_id=run.run_id, status=run.status)


@router.get("/etl/runs/{run_id}", response_model=EtlRunRecord, summary="State of one run")
async def get_run(run_id: uuid.UUID, request: Request, _: CurrentUser) -> EtlRunRecord:
    try:
        return _record(await ingestion(request).get_run(str(run_id)))
    except grpc.RpcError as exc:
        raise to_api_error(exc) from exc


@router.get(
    "/etl/runs/{run_id}/stream",
    summary="Live run progress (Server-Sent Events)",
    response_class=StreamingResponse,
    responses={200: {"content": {"text/event-stream": {}}}},
)
async def stream_run(
    run_id: uuid.UUID, request: Request, cache: Cache, _: CurrentUser
) -> StreamingResponse:
    client = ingestion(request)
    events = client.watch_run(str(run_id))
    try:  # fail with a proper HTTP error *before* the 200 is committed
        first = await anext(events, None)
    except grpc.RpcError as exc:
        raise to_api_error(exc) from exc

    async def sse() -> AsyncIterator[str]:
        try:
            pending = [first] if first is not None else []
            async for e in _chain(pending, events):
                payload = {
                    "id": f"{e.run_id}:{e.timestamp}", "timestamp": e.timestamp, "stage": e.stage,
                    "message": e.message, "status": e.status, "fetched": e.fetched,
                    "stored": e.stored, "errors": e.errors, "finished": e.finished,
                }  # fmt: skip
                yield f"event: progress\ndata: {json.dumps(payload)}\n\n"
                if e.finished:
                    await cache.invalidate_prefix(CACHE_PREFIX)  # new data: drop stale analytics
                    return
        except grpc.RpcError:
            yield 'event: error\ndata: {"message": "ingestion stream interrupted"}\n\n'
        finally:
            await events.aclose()

    return StreamingResponse(
        sse(),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )


async def _chain(head: list, tail: AsyncIterator) -> AsyncIterator:
    for item in head:
        yield item
    async for item in tail:
        yield item


@router.get(
    "/etl/{source}/history",
    response_model=list[EtlRunRecord],
    summary="Recent runs of a source (admin)",
)
async def history(
    source: Source,
    db: DbSession,
    response: Response,
    _: AdminUser,
    limit: Annotated[int, Query(ge=1, le=100)] = 20,
) -> list[EtlRunRecord]:
    rows = (
        await db.execute(
            select(EtlRun)
            .where(EtlRun.source == source)
            .order_by(EtlRun.started_at.desc())
            .limit(limit)
        )
    ).scalars()
    return [
        EtlRunRecord(
            run_id=str(r.run_id),
            source=r.source,
            status=cast(RunStatus, r.status),
            fetched=r.fetched,
            stored=r.stored,
            errors=r.errors,
            error_summary=r.error_summary,
            started_at=r.started_at.isoformat(),
            finished_at=r.finished_at.isoformat() if r.finished_at else None,
        )
        for r in rows
    ]
