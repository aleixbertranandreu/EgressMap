"""In-process pub/sub so every `WatchRun` subscriber sees live progress and a clean finish."""

import asyncio
from collections.abc import AsyncIterator
from dataclasses import dataclass, field
from datetime import UTC, datetime

from egressmap_db.models import EtlRun


@dataclass(frozen=True, slots=True)
class RunEvent:
    run_id: str
    source: str
    status: str
    stage: str
    message: str
    fetched: int = 0
    stored: int = 0
    errors: int = 0
    finished: bool = False
    timestamp: str = field(default_factory=lambda: datetime.now(UTC).isoformat())


def event_from_run(run: EtlRun, stage: str, message: str, *, finished: bool = False) -> RunEvent:
    return RunEvent(
        run_id=str(run.run_id),
        source=run.source,
        status=run.status,
        stage=stage,
        message=message,
        fetched=run.fetched,
        stored=run.stored,
        errors=run.errors,
        finished=finished,
    )


class RunEventBus:
    def __init__(self, history: int = 200) -> None:
        self._subscribers: dict[str, set[asyncio.Queue[RunEvent]]] = {}
        self._history: dict[str, list[RunEvent]] = {}
        self._max_history = history

    def publish(self, event: RunEvent) -> None:
        past = self._history.setdefault(event.run_id, [])
        past.append(event)
        del past[: -self._max_history]
        for queue in self._subscribers.get(event.run_id, set()):
            queue.put_nowait(event)

    async def subscribe(self, run_id: str) -> AsyncIterator[RunEvent]:
        """Replays what already happened, then streams live until the run finishes."""
        queue: asyncio.Queue[RunEvent] = asyncio.Queue()
        replay = list(self._history.get(run_id, []))
        self._subscribers.setdefault(run_id, set()).add(queue)
        try:
            for event in replay:
                yield event
                if event.finished:
                    return
            while True:
                event = await queue.get()
                yield event
                if event.finished:
                    return
        finally:
            self._subscribers.get(run_id, set()).discard(queue)

    def forget(self, run_id: str) -> None:
        self._history.pop(run_id, None)
