"""Async gRPC client for the internal ingestion service (never exposed publicly)."""

from collections.abc import AsyncGenerator
from dataclasses import dataclass
from typing import Literal

import grpc
import grpc.aio

from app.grpc.stubs import pb, pb_grpc

RunStatus = Literal["queued", "running", "completed", "partial", "failed"]

STATUS_NAMES: dict[int, RunStatus] = {
    pb.RUN_STATUS_QUEUED: "queued",
    pb.RUN_STATUS_RUNNING: "running",
    pb.RUN_STATUS_COMPLETED: "completed",
    pb.RUN_STATUS_PARTIAL: "partial",
    pb.RUN_STATUS_FAILED: "failed",
}


@dataclass(frozen=True, slots=True)
class RunDTO:
    run_id: str
    request_key: str
    source: str
    status: RunStatus
    fetched: int
    stored: int
    errors: int
    error_summary: str
    started_at: str
    finished_at: str


@dataclass(frozen=True, slots=True)
class EventDTO:
    run_id: str
    source: str
    status: RunStatus
    stage: str
    message: str
    fetched: int
    stored: int
    errors: int
    finished: bool
    timestamp: str


@dataclass(frozen=True, slots=True)
class SourceHealthDTO:
    source: str
    circuit_state: str
    last_success_at: str
    last_error: str


@dataclass(frozen=True, slots=True)
class HealthDTO:
    status: str
    sources: list[SourceHealthDTO]


def _run(m) -> RunDTO:
    return RunDTO(
        m.run_id, m.request_key, m.source, STATUS_NAMES.get(m.status, "queued"),
        m.fetched, m.stored, m.errors, m.error_summary, m.started_at, m.finished_at,
    )  # fmt: skip


class IngestionClient:
    def __init__(self, target: str, secret: str, deadline_seconds: float = 5.0) -> None:
        self._channel = grpc.aio.insecure_channel(target)
        self._stub = pb_grpc.IngestionStub(self._channel)
        self._metadata = (("x-internal-secret", secret),)
        self._deadline = deadline_seconds

    async def close(self) -> None:
        await self._channel.close()

    async def start_run(self, source: str, request_key: str, trigger: str = "manual") -> RunDTO:
        reply = await self._stub.StartRun(
            pb.StartRunRequest(source=source, request_key=request_key, trigger=trigger),
            timeout=self._deadline,
            metadata=self._metadata,
        )
        return _run(reply)

    async def scan_domain(self, url: str, request_key: str) -> RunDTO:
        reply = await self._stub.ScanDomain(
            pb.ScanDomainRequest(url=url, request_key=request_key),
            timeout=self._deadline,
            metadata=self._metadata,
        )
        return _run(reply)

    async def get_run(self, run_id: str) -> RunDTO:
        reply = await self._stub.GetRun(
            pb.GetRunRequest(run_id=run_id), timeout=self._deadline, metadata=self._metadata
        )
        return _run(reply)

    async def watch_run(self, run_id: str) -> AsyncGenerator[EventDTO]:
        """Streams until the run finishes. No deadline: a run may legitimately take minutes."""
        call = self._stub.WatchRun(pb.GetRunRequest(run_id=run_id), metadata=self._metadata)
        try:
            async for e in call:
                yield EventDTO(
                    e.run_id, e.source, STATUS_NAMES.get(e.status, "running"), e.stage,
                    e.message, e.fetched, e.stored, e.errors, e.finished, e.timestamp,
                )  # fmt: skip
        finally:
            call.cancel()

    async def health(self) -> HealthDTO:
        reply = await self._stub.HealthCheck(
            pb.HealthCheckRequest(), timeout=self._deadline, metadata=self._metadata
        )
        return HealthDTO(
            reply.status,
            [
                SourceHealthDTO(s.source, s.circuit_state, s.last_success_at, s.last_error)
                for s in reply.sources
            ],
        )
