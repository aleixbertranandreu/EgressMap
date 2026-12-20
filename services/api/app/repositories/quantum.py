"""Database persistence for Module F Quantum QAOA jobs."""

import uuid
from datetime import UTC, datetime

from egressmap_db.models import QuantumJob
from sqlalchemy import desc, select
from sqlalchemy.ext.asyncio import AsyncSession


async def create_job(db: AsyncSession, request_payload: dict) -> QuantumJob:
    job = QuantumJob(
        status="queued",
        request=request_payload,
        backend="qiskit_statevector_simulator",
    )
    db.add(job)
    await db.flush()
    return job


async def get_job(db: AsyncSession, job_id: uuid.UUID) -> QuantumJob | None:
    return await db.get(QuantumJob, job_id)


async def list_jobs(db: AsyncSession, limit: int = 20) -> list[QuantumJob]:
    stmt = select(QuantumJob).order_by(desc(QuantumJob.created_at)).limit(limit)
    return list((await db.execute(stmt)).scalars().all())


async def mark_running(db: AsyncSession, job_id: uuid.UUID) -> None:
    if (job := await db.get(QuantumJob, job_id)) is not None:
        job.status = "running"


async def mark_done(
    db: AsyncSession, job_id: uuid.UUID, backend: str, result_payload: dict
) -> None:
    if (job := await db.get(QuantumJob, job_id)) is not None:
        job.status = "done"
        job.backend = backend
        job.result = result_payload
        job.finished_at = datetime.now(UTC)


async def mark_failed(db: AsyncSession, job_id: uuid.UUID, error: str) -> None:
    if (job := await db.get(QuantumJob, job_id)) is not None:
        job.status = "failed"
        job.result = {"error": error}
        job.finished_at = datetime.now(UTC)
