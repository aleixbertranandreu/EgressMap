"""Module F REST router: async QAOA Max-Cut job submission and result retrieval."""

import asyncio
import uuid
from dataclasses import asdict
from typing import Annotated, Literal, cast

from egressmap_db.models import QuantumJob
from fastapi import APIRouter, Query, Request, status

from app.deps import AdminUser, DbSession
from app.domain.analysis import is_first_party
from app.errors import ApiError
from app.logging import get_logger
from app.quantum.solver import solve_qaoa_max_cut
from app.repositories import analytics as analytics_repo
from app.repositories import quantum as quantum_repo
from app.schemas.quantum import (
    QuantumEdge,
    QuantumJobAccepted,
    QuantumJobCreate,
    QuantumJobResponse,
)

router = APIRouter(prefix="/quantum", tags=["quantum"])
log = get_logger("egressmap.api.quantum")

# Keep strong references to background tasks so GC never cancels an active job
_BACKGROUND_TASKS: set[asyncio.Task[None]] = set()


def _to_response(job: QuantumJob) -> QuantumJobResponse:
    req = job.request or {}
    res = job.result or {}
    raw_edges = res.get("edges") or []
    edges = [QuantumEdge(**e) for e in raw_edges if isinstance(e, dict)]
    job_status = cast(Literal["queued", "running", "done", "failed"], job.status)
    return QuantumJobResponse(
        job_id=str(job.id),
        status=job_status,
        backend=job.backend or res.get("backend"),
        domains=list(req.get("domains") or []),
        group_a=list(res.get("group_a") or []),
        group_b=list(res.get("group_b") or []),
        exact_group_a=list(res.get("exact_group_a") or []),
        exact_group_b=list(res.get("exact_group_b") or []),
        qaoa_cut_value=float(res.get("qaoa_cut_value") or 0.0),
        exact_optimum=float(res.get("exact_optimum") or 0.0),
        approximation_ratio=float(res.get("approximation_ratio") or 0.0),
        depth=int(req.get("depth") or 1),
        shots=int(req.get("shots") or 2048),
        degraded_to_simulator=bool(res.get("degraded_to_simulator") or False),
        degradation_reason=res.get("degradation_reason"),
        execution_time_seconds=res.get("execution_time_seconds"),
        edges=edges,
        interpretation=res.get("interpretation"),
        error=res.get("error"),
        created_at=job.created_at,
        finished_at=job.finished_at,
    )


async def _run_job_background(
    session_factory,
    job_id: uuid.UUID,
    domains: list[str],
    depth: int,
    shots: int,
    enable_ibm_quantum: bool,
) -> None:
    try:
        async with session_factory.begin() as db:
            await quantum_repo.mark_running(db, job_id)
            scans = await analytics_repo.latest_scans(db)
            selected_scans = {d: scans[d] for d in domains if d in scans}
            conns = await analytics_repo.connections_for(db, selected_scans)

        signatures: dict[str, set[str]] = {}
        for d in domains:
            sig: set[str] = set()
            for c in conns.get(d, []):
                if c.phase != "pre_consent" or is_first_party(c.host, d):
                    continue
                if c.parent_known and c.parent_name:
                    sig.add(f"ORG:{c.parent_name}")
                elif c.asn:
                    sig.add(f"AS{c.asn}")
            signatures[d] = sig

        degraded = enable_ibm_quantum
        reason = (
            "IBM Quantum hardware disabled or credentials absent; "
            "degraded safely to Qiskit local simulator."
            if enable_ibm_quantum
            else None
        )
        solved = await asyncio.to_thread(
            solve_qaoa_max_cut,
            domains,
            signatures,
            depth=depth,
            shots=shots,
            degraded_to_simulator=degraded,
            degradation_reason=reason,
        )
        payload = asdict(solved)
        async with session_factory.begin() as db:
            await quantum_repo.mark_done(db, job_id, solved.backend, payload)
        log.info(
            "quantum_job_done",
            job_id=str(job_id),
            domains=len(domains),
            ratio=solved.approximation_ratio,
            seconds=solved.execution_time_seconds,
        )
    except Exception as exc:
        log.error("quantum_job_failed", job_id=str(job_id), error=str(exc))
        async with session_factory.begin() as db:
            await quantum_repo.mark_failed(db, job_id, f"{type(exc).__name__}: {exc}")


@router.post("/jobs", status_code=status.HTTP_202_ACCEPTED, response_model=QuantumJobAccepted)
async def submit_quantum_job(
    body: QuantumJobCreate,
    request: Request,
    _admin: AdminUser,
    db: DbSession,
) -> QuantumJobAccepted:
    """Queue an asynchronous QAOA Max-Cut infrastructure diversification job (4..10 domains).

    Admins only: a job holds a worker for seconds and, with hardware enabled, spends a quota
    shared by the whole project. Finished jobs stay readable by everyone.
    """
    job = await quantum_repo.create_job(db, body.model_dump())
    job_id = job.id
    await db.commit()

    task = asyncio.create_task(
        _run_job_background(
            request.app.state.session_factory,
            job_id,
            body.domains,
            body.depth,
            body.shots,
            request.app.state.settings.enable_ibm_quantum,
        )
    )
    _BACKGROUND_TASKS.add(task)
    task.add_done_callback(_BACKGROUND_TASKS.discard)

    return QuantumJobAccepted(
        job_id=str(job_id),
        status="queued",
        domains=body.domains,
        depth=body.depth,
        shots=body.shots,
    )


@router.get("/jobs", response_model=list[QuantumJobResponse])
async def list_quantum_jobs(
    db: DbSession,
    limit: Annotated[int, Query(ge=1, le=50)] = 15,
) -> list[QuantumJobResponse]:
    jobs = await quantum_repo.list_jobs(db, limit=limit)
    return [_to_response(j) for j in jobs]


@router.get("/jobs/{job_id}", response_model=QuantumJobResponse)
async def get_quantum_job(
    job_id: str,
    db: DbSession,
) -> QuantumJobResponse:
    try:
        parsed = uuid.UUID(job_id)
    except ValueError as exc:
        raise ApiError(400, "INVALID_JOB_ID", "Job ID must be a valid UUID.") from exc
    job = await quantum_repo.get_job(db, parsed)
    if job is None:
        raise ApiError(404, "JOB_NOT_FOUND", f"Quantum job {job_id} not found.")
    return _to_response(job)
