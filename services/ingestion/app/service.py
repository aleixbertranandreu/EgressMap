"""IngestionService: the single entry point for everything the gRPC layer needs.

The gRPC servicer (and the CLI) only translate transport concerns; all behaviour lives here:
idempotent runs keyed by `request_key`, background execution with live events, health.
"""

import asyncio
import uuid
from collections.abc import AsyncIterator, Awaitable, Callable
from dataclasses import dataclass
from datetime import UTC, datetime, timedelta

import structlog
from egressmap_db.models import EtlRun
from egressmap_db.session import create_engine, create_session_factory
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker

from app.cache import JsonCache, create_valkey
from app.clients.gleif import JSONAPI, GleifClient
from app.clients.ripestat import RipeStatClient
from app.config import Settings
from app.etl import repository as repo
from app.etl.events import RunEvent, RunEventBus
from app.etl.gleif import GleifEtl
from app.etl.ripestat import Counters, Prober, RipeStatEtl
from app.etl.watchlist import load_watchlist
from app.net.ssrf import SsrfBlockedError, validate_public_url
from app.probe.browser import ProbeRunner
from app.resilience.breaker import CircuitBreaker
from app.resilience.http import ResilientClient
from app.resilience.ratelimit import TokenBucket

log = structlog.get_logger("egressmap.ingestion.service")

SOURCES = ("ripestat", "gleif")


def is_stale(last_finished: datetime | None, interval_minutes: int, now: datetime) -> bool:
    """A source needs a run on start when it never finished one or the last is older than its
    interval. An interval of 0 disables the schedule, and with it the start-up run."""
    if interval_minutes <= 0:
        return False
    return last_finished is None or now - last_finished > timedelta(minutes=interval_minutes)


Work = Callable[[Counters], Awaitable[None]]


class InvalidRequestError(ValueError):
    """Unknown source, malformed or blocked URL."""


class RunNotFoundError(LookupError):
    pass


class RunConflictError(RuntimeError):
    """Another run of the same source is already in progress."""


@dataclass(frozen=True, slots=True)
class RunView:
    run_id: str
    request_key: str
    source: str
    status: str
    fetched: int
    stored: int
    errors: int
    error_summary: str
    started_at: str
    finished_at: str


@dataclass(frozen=True, slots=True)
class SourceHealthView:
    source: str
    circuit_state: str
    last_success_at: str
    last_error: str


def _view(run: EtlRun) -> RunView:
    return RunView(
        run_id=str(run.run_id),
        request_key=run.request_key,
        source=run.source,
        status=run.status,
        fetched=run.fetched,
        stored=run.stored,
        errors=run.errors,
        error_summary=run.error_summary or "",
        started_at=run.started_at.isoformat() if run.started_at else "",
        finished_at=run.finished_at.isoformat() if run.finished_at else "",
    )


def _final_status(c: Counters) -> str:
    if c.errors == 0:
        return "completed"
    return "partial" if c.stored > 0 else "failed"


class IngestionService:
    def __init__(
        self,
        *,
        settings: Settings,
        engine: AsyncEngine,
        sessions: async_sessionmaker[AsyncSession],
        prober: Prober,
        ripe_etl: RipeStatEtl,
        gleif_etl: GleifEtl,
        breakers: dict[str, CircuitBreaker],
        bus: RunEventBus,
        closers: list,
    ) -> None:
        self.settings, self._engine, self._sessions = settings, engine, sessions
        self._prober, self._ripe_etl, self._gleif_etl = prober, ripe_etl, gleif_etl
        self._breakers, self.bus, self._closers = breakers, bus, closers
        self._busy: set[str] = set()
        self._tasks: set[asyncio.Task] = set()

    # ---- lifecycle ------------------------------------------------------------------------
    @classmethod
    async def create(cls, settings: Settings) -> IngestionService:
        engine = create_engine(settings.database_url)
        sessions = create_session_factory(engine)
        valkey = create_valkey(settings.valkey_url)
        cache = JsonCache(valkey, settings.cache_enabled)
        bus = RunEventBus()

        ripe_breaker, gleif_breaker = CircuitBreaker("ripestat"), CircuitBreaker("gleif")
        ripe_http = ResilientClient(
            "ripestat",
            settings.ripestat_base_url,
            breaker=ripe_breaker,
            headers={"Accept": "application/json"},
            max_concurrency=settings.ripestat_max_concurrency,
        )
        gleif_http = ResilientClient(
            "gleif",
            settings.gleif_base_url,
            breaker=gleif_breaker,
            headers=JSONAPI,
            limiter=TokenBucket(settings.gleif_rate_limit_per_min),
        )
        ripe = RipeStatClient(
            ripe_http,
            cache,
            sourceapp=settings.ripestat_sourceapp,
            ip_ttl=settings.ip_cache_ttl,
            asn_ttl=settings.asn_cache_ttl,
        )
        gleif = GleifClient(
            gleif_http,
            cache,
            ttl=settings.gleif_cache_ttl,
            negative_ttl=settings.gleif_negative_ttl,
        )
        prober = ProbeRunner(settings)
        return cls(
            settings=settings,
            engine=engine,
            sessions=sessions,
            prober=prober,
            ripe_etl=RipeStatEtl(prober=prober, ripe=ripe, sessions=sessions, bus=bus),
            gleif_etl=GleifEtl(
                gleif=gleif,
                sessions=sessions,
                bus=bus,
                resolved_max_age=timedelta(seconds=settings.gleif_cache_ttl),
                unresolved_max_age=timedelta(seconds=settings.gleif_negative_ttl),
            ),
            breakers={"ripestat": ripe_breaker, "gleif": gleif_breaker},
            bus=bus,
            closers=[ripe_http.aclose, gleif_http.aclose, valkey.aclose, engine.dispose],
        )

    async def start(self) -> None:
        if isinstance(self._prober, ProbeRunner):
            await self._prober.start()
        async with self._sessions.begin() as db:
            added = await repo.ensure_domains(db, load_watchlist())
        log.info("service_started", watchlist_added=added)

    async def warm_start(self, now: datetime | None = None) -> list[str]:
        """Start the ETLs whose last full run is older than their interval: RIPEstat first, then
        GLEIF once RIPEstat has finished (GLEIF resolves the network holders RIPEstat found).

        Returns the sources started. A run already in progress is left alone.
        """
        now = now or datetime.now(UTC)
        started: list[str] = []
        for source, minutes in (
            ("ripestat", self.settings.etl_ripestat_interval_minutes),
            ("gleif", self.settings.etl_gleif_interval_minutes),
        ):
            async with self._sessions() as db:
                last = await repo.last_full_run_finished(db, source)
            if not is_stale(last, minutes, now):
                continue
            try:
                run = await self.start_run(source, f"startup:{source}:{now:%Y%m%dT%H%M}", "startup")
            except RunConflictError:
                continue
            started.append(source)
            log.info("startup_run_started", source=source, run_id=run.run_id, last_finished=last)
            async for event in self.watch_run(run.run_id):
                if event.finished:
                    break
        return started

    async def stop(self) -> None:
        for task in list(self._tasks):
            task.cancel()
        if isinstance(self._prober, ProbeRunner):
            await self._prober.stop()
        for close in self._closers:
            await close()

    # ---- API used by the gRPC layer -------------------------------------------------------
    async def start_run(self, source: str, request_key: str, trigger: str = "manual") -> RunView:
        if source not in SOURCES:
            raise InvalidRequestError(f"unknown source '{source}' (expected ripestat or gleif)")
        if not request_key.strip():
            raise InvalidRequestError("request_key is required")
        async with self._sessions.begin() as db:
            existing = await repo.get_run_by_key(db, request_key)
            if existing is None and source in self._busy:
                raise RunConflictError(f"a '{source}' run is already in progress")
            run, created = await repo.get_or_create_run(
                db, request_key=request_key, source=source, trigger=trigger or "manual"
            )
        if created:
            self._launch(run, self._execute_source(run), lock=source)
        return _view(run)

    async def scan_domain(self, url: str, request_key: str) -> RunView:
        try:
            target = await validate_public_url(url)
        except SsrfBlockedError as exc:
            raise InvalidRequestError(str(exc)) from exc
        domain = target.host.removeprefix("www.")
        async with self._sessions.begin() as db:
            run, created = await repo.get_or_create_run(
                db, request_key=request_key, source="ripestat", trigger="on-demand"
            )
            if created:
                await repo.ensure_on_demand_domain(db, domain)
        if created:
            self._launch(run, self._execute_scan(run, domain, target.url))
        return _view(run)

    async def get_run(self, run_id: str) -> RunView:
        try:
            parsed = uuid.UUID(run_id)
        except ValueError as exc:
            raise InvalidRequestError("run_id must be a UUID") from exc
        async with self._sessions() as db:
            run = await repo.get_run(db, parsed)
        if run is None:
            raise RunNotFoundError(run_id)
        return _view(run)

    async def watch_run(self, run_id: str) -> AsyncIterator[RunEvent]:
        view = await self.get_run(run_id)
        if view.finished_at and not self.bus._history.get(run_id):  # finished before we subscribed
            yield RunEvent(
                run_id, view.source, view.status, "finished", "run already finished",
                view.fetched, view.stored, view.errors, finished=True,
            )  # fmt: skip
            return
        async for event in self.bus.subscribe(run_id):
            yield event

    async def health(self) -> tuple[str, list[SourceHealthView]]:
        sources = [
            SourceHealthView(
                source=name,
                circuit_state=str(b.state),
                last_success_at=b.last_success_at.isoformat() if b.last_success_at else "",
                last_error=b.last_error,
            )
            for name, b in self._breakers.items()
        ]
        try:
            async with self._sessions() as db:
                await db.execute(select(func.now()))
            status = "ok" if all(s.circuit_state == "closed" for s in sources) else "degraded"
        except Exception:
            status = "down"
        return status, sources

    # ---- execution ------------------------------------------------------------------------
    def _launch(self, run: EtlRun, work: Work, *, lock: str | None = None) -> None:
        if lock:
            self._busy.add(lock)
        task = asyncio.create_task(self._guarded(run, work, lock), name=f"run-{run.run_id}")
        self._tasks.add(task)
        task.add_done_callback(self._tasks.discard)

    async def _guarded(self, run: EtlRun, work: Work, lock: str | None) -> None:
        counters = Counters()
        try:
            async with self._sessions.begin() as db:
                await repo.update_run(db, run.run_id, status="running")
            run.status = "running"
            await work(counters)
        except Exception as exc:  # last line of defence: a run never crashes the service
            log.error("run_crashed", run_id=str(run.run_id), error=str(exc))
            counters.errors += 1
            await self._finish(run, counters, "failed", f"{type(exc).__name__}: {exc}"[:300])
        finally:
            if lock:
                self._busy.discard(lock)

    async def _finish(
        self, run: EtlRun, c: Counters, status: str | None = None, summary: str = ""
    ) -> None:
        status = status or _final_status(c)
        summary = summary or (f"{c.errors} error(s)" if c.errors else "")
        async with self._sessions.begin() as db:
            await repo.update_run(
                db,
                run.run_id,
                status=status,
                fetched=c.fetched,
                stored=c.stored,
                errors=c.errors,
                error_summary=summary or None,
                finished_at=datetime.now(UTC),
            )
        self.bus.publish(
            RunEvent(
                str(run.run_id),
                run.source,
                status,
                "finished",
                summary or f"run {status}",
                c.fetched,
                c.stored,
                c.errors,
                finished=True,
            )  # fmt: skip
        )

    def _execute_source(self, run: EtlRun) -> Work:
        async def work(c: Counters) -> None:
            if run.source == "ripestat":
                async with self._sessions() as db:
                    domains = await repo.active_domains(db)
                await self._ripe_etl.run(run, [(d, f"https://{d}/") for d in domains], c)
            else:
                await self._gleif_etl.run(run, await self._gleif_etl.pending(), c)
            await self._finish(run, c)

        return work

    def _execute_scan(self, run: EtlRun, domain: str, url: str) -> Work:
        async def work(c: Counters) -> None:
            await self._ripe_etl.run(run, [(domain, url)], c)
            # Complete the legal side so the on-demand result is whole when the user sees it.
            await self._gleif_etl.run(run, await self._gleif_etl.pending(), c)
            await self._finish(run, c)

        return work
