"""ETL 1 (`ripestat`): probe each site in a real browser, then enrich every server IP."""

import asyncio
import uuid
from dataclasses import dataclass
from datetime import UTC, date, datetime
from typing import Protocol

import structlog
from egressmap_db.models import EtlRun
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.clients.ripestat import IpInfo
from app.etl import repository as repo
from app.etl.events import RunEvent, RunEventBus
from app.probe.models import PhaseCapture, ProbeResult
from app.resilience.breaker import CircuitOpenError
from app.resilience.http import UpstreamError

log = structlog.get_logger("egressmap.ingestion.etl.ripestat")


class Enricher(Protocol):
    async def lookup_ip(self, ip: str) -> IpInfo | None: ...
    async def asn_holder(self, asn: int) -> str | None: ...


class Prober(Protocol):
    async def probe(self, domain: str, url: str) -> ProbeResult: ...


@dataclass(slots=True)
class Counters:
    fetched: int = 0
    stored: int = 0
    errors: int = 0


def _rows(
    capture: PhaseCapture | None,
    domain: str,
    bucket: date,
    infos: dict[str, IpInfo | None],
    scanned_at: datetime,
) -> list[dict]:
    if capture is None:
        return []
    rows = []
    for host in capture.contacted:
        for ip in sorted(host.ips):
            info = infos.get(ip)
            rows.append(
                {
                    "domain": domain,
                    "scan_bucket_date": bucket,
                    "phase": capture.phase,
                    "target_domain": host.host,
                    "ip": ip,
                    "asn": info.asn if info else None,
                    "physical_country": info.country if info else None,
                    "physical_city": info.city if info else None,
                    "lat": info.lat if info else None,
                    "lon": info.lon if info else None,
                    "requests": host.requests,
                    "cookies_set": host.cookies,
                    "js_initiator": host.initiator,
                    "scanned_at": scanned_at,
                }
            )
    return rows


class RipeStatEtl:
    def __init__(
        self,
        *,
        prober: Prober,
        ripe: Enricher,
        sessions: async_sessionmaker[AsyncSession],
        bus: RunEventBus,
    ) -> None:
        self._prober, self._ripe, self._sessions, self._bus = prober, ripe, sessions, bus

    def _emit(self, run: EtlRun, c: Counters, stage: str, message: str, *, finished=False) -> None:
        self._bus.publish(
            RunEvent(
                run_id=str(run.run_id),
                source=run.source,
                status="completed" if finished else "running",
                stage=stage,
                message=message,
                fetched=c.fetched,
                stored=c.stored,
                errors=c.errors,
                finished=finished,
            )
        )

    async def run(self, run: EtlRun, targets: list[tuple[str, str]], c: Counters) -> None:
        """`targets` are (domain, url). A failing site is counted and skipped, never fatal."""
        semaphore = asyncio.Semaphore(2)

        async def one(domain: str, url: str) -> None:
            async with semaphore:
                try:
                    await self._scan(run, domain, url, c)
                except Exception as exc:  # isolation: one broken site must not abort the run
                    c.errors += 1
                    log.error("scan_failed", run_id=str(run.run_id), domain=domain, error=str(exc))
                    self._emit(run, c, f"scan:{domain}", f"{domain} failed: {type(exc).__name__}")

        await asyncio.gather(*(one(d, u) for d, u in targets))

    async def _scan(self, run: EtlRun, domain: str, url: str, c: Counters) -> None:
        self._emit(run, c, f"probe:{domain}", f"probing {url}")
        result = await self._prober.probe(domain, url)
        if result.status == "failed" or result.pre is None:
            c.errors += 1
            self._emit(run, c, f"probe:{domain}", f"{domain} unreachable: {result.error}")
            return
        captures = [x for x in (result.pre, result.post) if x is not None]
        c.fetched += sum(len(x.contacted) for x in captures)

        self._emit(run, c, f"enrich:{domain}", f"resolving {domain} servers (RIPEstat)")
        infos, failures = await self._enrich(
            {ip for x in captures for h in x.contacted for ip in h.ips}
        )
        c.errors += failures

        now = datetime.now(UTC)
        bucket = now.date()
        rows = [r for x in captures for r in _rows(x, domain, bucket, infos, now)]
        async with self._sessions.begin() as db:
            c.stored += await repo.replace_scan(
                db,
                domain=domain,
                bucket=bucket,
                status=result.status,
                cmp_name=result.cmp_name,
                reject_outcome=result.reject_outcome,
                error=result.error,
                run_id=run.run_id,
                observations=rows,
            )
        self._emit(
            run, c, f"stored:{domain}",
            f"{domain}: {len(rows)} observations, banner={result.reject_outcome}",
        )  # fmt: skip

    async def _enrich(self, ips: set[str]) -> tuple[dict[str, IpInfo | None], int]:
        infos: dict[str, IpInfo | None] = {}
        failures = 0

        async def lookup(ip: str) -> None:
            nonlocal failures
            try:
                infos[ip] = await self._ripe.lookup_ip(ip)
            except (UpstreamError, CircuitOpenError) as exc:
                infos[ip] = None  # stored unenriched: reported as incomplete, never dropped
                failures += 1
                log.warning("ripestat_lookup_failed", ip=ip, error=str(exc))

        await asyncio.gather(*(lookup(ip) for ip in sorted(ips)))
        await self._store_holders({i.asn for i in infos.values() if i and i.asn})
        return infos, failures

    async def _store_holders(self, asns: set[int]) -> None:
        for asn in sorted(asns):
            try:
                holder = await self._ripe.asn_holder(asn)
            except UpstreamError, CircuitOpenError:
                continue
            if holder:
                async with self._sessions.begin() as db:
                    await repo.upsert_asn(db, asn, holder)


def new_request_key(prefix: str) -> str:
    return f"{prefix}:{uuid.uuid4().hex[:16]}"
