"""ETL 1 (`ripestat`): probe each site in a real browser, then enrich every server IP."""

import asyncio
import contextlib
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
from app.probe.geo_hints import GeoFix, is_rtt_contradicting_country, resolve_pop_code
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


def resolve_observation_geo(
    info: IpInfo | None,
    *,
    edge_pop: str | None = None,
    rtt_ms: float | None = None,
    rdns_fix: GeoFix | None = None,
    geoloc_fix: tuple[str | None, str | None, float | None, float | None] | None = None,
) -> tuple[str | None, str | None, float | None, float | None, str | None]:
    """Fuse multi-signal physical server location in strict reliability order:
    1. Live CDN HTTP PoP header (direct server-reported edge PoP)
    2. Reverse DNS datacenter PTR (Google 1e100, AWS regions, OVH, Hetzner)
    3. RIPEstat OpenIPMap (`/geoloc`, active latency geolocation)
    4. RIPEstat MaxMind city (only when not contradicted by speed-of-light RTT)
    5. Anycast RTT speed-of-light guard (rejects impossible intercontinental MaxMind claims)
    6. MaxMind country-only fallback
    """
    # 1. Live CDN edge PoP header observed directly by Playwright
    if (pop_fix := resolve_pop_code(edge_pop)) is not None:
        return pop_fix.country, pop_fix.city, pop_fix.lat, pop_fix.lon, "cdn_pop"

    mm_country = info.country if info else None
    mm_city = info.city if info else None
    mm_lat = info.lat if info else None
    mm_lon = info.lon if info else None
    mm_contradicted = is_rtt_contradicting_country(rtt_ms, mm_country)

    # 2. Reverse DNS PTR hint (especially strong for Google, AWS, OVH, Hetzner anycast)
    if rdns_fix is not None and not is_rtt_contradicting_country(rtt_ms, rdns_fix.country):
        return rdns_fix.country, rdns_fix.city, rdns_fix.lat, rdns_fix.lon, "rdns"

    # 3. RIPEstat `/geoloc` (OpenIPMap) city when MaxMind lacks city or contradicts RTT
    if geoloc_fix is not None:
        g_country, g_city, g_lat, g_lon = geoloc_fix
        if (
            g_country
            and g_city
            and not is_rtt_contradicting_country(rtt_ms, g_country)
            and (not mm_city or mm_contradicted)
        ):
            return g_country, g_city, g_lat, g_lon, "ripestat_geoloc"

    # 4. Speed-of-light guard: refuse impossible intercontinental MaxMind claims under <50 ms RTT
    if mm_contradicted:
        return None, None, None, None, "anycast_rtt"

    # 5. MaxMind city or country fallback
    if mm_country and mm_city:
        return mm_country, mm_city, mm_lat, mm_lon, "maxmind_city"
    if mm_country:
        return mm_country, None, mm_lat, mm_lon, "maxmind_country"
    return None, None, None, None, None


def _rows(
    capture: PhaseCapture | None,
    domain: str,
    bucket: date,
    infos: dict[str, IpInfo | None],
    scanned_at: datetime,
    *,
    rdns_fixes: dict[str, GeoFix | None] | None = None,
    geoloc_fixes: dict[str, tuple[str | None, str | None, float | None, float | None]]
    | None = None,
) -> list[dict]:
    if capture is None:
        return []
    rdns_map = rdns_fixes or {}
    geoloc_map = geoloc_fixes or {}
    rows = []
    for host in capture.contacted:
        for ip in sorted(host.ips):
            info = infos.get(ip)
            edge_pop = host.edge_pops.get(ip)
            rtt_ms = host.rtt_ms.get(ip)
            country, city, lat, lon, geo_source = resolve_observation_geo(
                info,
                edge_pop=edge_pop,
                rtt_ms=rtt_ms,
                rdns_fix=rdns_map.get(ip),
                geoloc_fix=geoloc_map.get(ip),
            )
            rows.append(
                {
                    "domain": domain,
                    "scan_bucket_date": bucket,
                    "phase": capture.phase,
                    "target_domain": host.host,
                    "ip": ip,
                    "asn": info.asn if info else None,
                    "physical_country": country,
                    "physical_city": city,
                    "lat": lat,
                    "lon": lon,
                    "geo_source": geo_source,
                    "rtt_ms": rtt_ms,
                    "edge_pop": edge_pop,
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
        all_ips = {ip for x in captures for h in x.contacted for ip in h.ips}
        edge_pops: dict[str, str] = {}
        rtts: dict[str, float] = {}
        for cap in captures:
            for host in cap.contacted:
                for ip, pop in host.edge_pops.items():
                    edge_pops.setdefault(ip, pop)
                for ip, rtt in host.rtt_ms.items():
                    prev = rtts.get(ip)
                    if prev is None or rtt < prev:
                        rtts[ip] = rtt

        infos, rdns_fixes, geoloc_fixes, failures = await self._enrich(
            all_ips, edge_pops=edge_pops, rtts=rtts
        )
        c.errors += failures

        now = datetime.now(UTC)
        bucket = now.date()
        rows = [
            r
            for x in captures
            for r in _rows(
                x,
                domain,
                bucket,
                infos,
                now,
                rdns_fixes=rdns_fixes,
                geoloc_fixes=geoloc_fixes,
            )
        ]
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

    async def _enrich(
        self,
        ips: set[str],
        *,
        edge_pops: dict[str, str] | None = None,
        rtts: dict[str, float] | None = None,
    ) -> tuple[
        dict[str, IpInfo | None],
        dict[str, GeoFix | None],
        dict[str, tuple[str | None, str | None, float | None, float | None]],
        int,
    ]:
        infos: dict[str, IpInfo | None] = {}
        rdns_fixes: dict[str, GeoFix | None] = {}
        geoloc_fixes: dict[str, tuple[str | None, str | None, float | None, float | None]] = {}
        failures = 0
        pops = edge_pops or {}
        rtt_map = rtts or {}
        lookup_rdns = getattr(self._ripe, "lookup_rdns", None)
        lookup_geoloc = getattr(self._ripe, "lookup_geoloc", None)

        async def lookup(ip: str) -> None:
            nonlocal failures
            try:
                info = await self._ripe.lookup_ip(ip)
                infos[ip] = info
            except (UpstreamError, CircuitOpenError) as exc:
                infos[ip] = None  # stored unenriched: reported as incomplete, never dropped
                failures += 1
                log.warning("ripestat_lookup_failed", ip=ip, error=str(exc))
                return

            # Skip extra RIPEstat geo calls when Playwright already observed a verified CDN PoP.
            if resolve_pop_code(pops.get(ip)) is not None:
                return

            # Refine with rDNS + RIPEstat OpenIPMap when MaxMind lacks a city, claims US anycast,
            # or is contradicted by the observed speed-of-light RTT.
            needs_refine = (
                info is None
                or not info.city
                or info.country == "US"
                or is_rtt_contradicting_country(rtt_map.get(ip), info.country)
            )
            if not needs_refine:
                return

            if callable(lookup_rdns):
                try:
                    rdns_fixes[ip] = await lookup_rdns(ip)
                except UpstreamError, CircuitOpenError:
                    rdns_fixes[ip] = None
            if rdns_fixes.get(ip) is None and callable(lookup_geoloc):
                with contextlib.suppress(UpstreamError, CircuitOpenError):
                    geoloc_fixes[ip] = await lookup_geoloc(ip)

        await asyncio.gather(*(lookup(ip) for ip in sorted(ips)))
        await self._store_holders({i.asn for i in infos.values() if i and i.asn})
        return infos, rdns_fixes, geoloc_fixes, failures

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
