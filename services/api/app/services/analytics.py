"""Analytics use-cases: compute every number from stored observations, never from constants."""

from collections import defaultdict
from collections.abc import Iterable
from dataclasses import asdict
from datetime import UTC, date, datetime, timedelta
from typing import cast

from egressmap_db.models import Scan
from sqlalchemy.ext.asyncio import AsyncSession

from app.config import Settings
from app.domain.advice import advice_for
from app.domain.analysis import (
    Connection,
    DomainAnalysis,
    Phase,
    RejectOutcome,
    analyse,
    coherence_of,
    domain_score,
    group_by_sector,
    is_first_party,
    origin_coords_of,
    origin_of,
    role_of,
)
from app.domain.first_party import is_first_party_tracking
from app.domain.labels import build_status, build_summary
from app.domain.regions import country_centroid, hq_coords, is_eea, jurisdiction_tier
from app.domain.scoring import grade
from app.repositories import analytics as repo
from app.schemas.analytics import (
    AnalyticsSummary,
    AnycastGap,
    AnycastGapPoint,
    Concentration,
    ConcentrationEntry,
    DataMeta,
    DataStatus,
    DomainDossier,
    DomainSummaryRow,
    DossierSummary,
    EgressArc,
    FlowEdge,
    Flows,
    ScoreBreakdown,
    TrendPoint,
    Trends,
    UnlocatedEndpoint,
)

SOURCES = ["probe", "ripestat", "gleif"]
FORMULA = (
    "35% own infrastructure + 40% role-weighted third-party companies + 25% consent & cookie "
    "hygiene (75%/25% when only own servers or third parties are located); recognises GDPR Art. 45 "
    "adequacy countries, neutral EU unconfirmed owners, cookieless CDN vs. adtech roles, and "
    "origin coherence."
)


def _mean(values: Iterable[int | None]) -> int | None:
    present = [v for v in values if v is not None]
    return round(sum(present) / len(present)) if present else None


class AnalyticsService:
    def __init__(self, db: AsyncSession, settings: Settings) -> None:
        self._db, self._settings = db, settings

    # ---- shared ----------------------------------------------------------------------------
    async def _load(
        self, only: str | None = None
    ) -> tuple[list[DomainAnalysis], dict[str, list[Connection]], dict[str, Scan]]:
        sectors = await repo.watched_domains(self._db)
        scans = await repo.latest_scans(self._db, only)
        conns = await repo.connections_for(self._db, scans)
        analyses = [
            analyse(
                d,
                sectors.get(d, "Other"),
                conns.get(d, []),
                cmp_name=s.cmp_name,
                reject_outcome=cast(RejectOutcome, s.reject_outcome),
            )
            for d, s in scans.items()
        ]
        return analyses, conns, scans

    def _meta(self, analyses: list[DomainAnalysis]) -> DataMeta:
        scanned = [a.scanned_at for a in analyses if a.scanned_at]
        age = int((datetime.now(UTC) - max(scanned)).total_seconds()) if scanned else None
        incomplete = sorted({src for a in analyses for src in a.incomplete})
        return DataMeta(
            stale=age is None or age > self._settings.stale_after_seconds,
            data_age_seconds=age,
            incomplete_sources=incomplete,
            sources=SOURCES,
        )

    # ---- endpoints -------------------------------------------------------------------------
    async def summary(self) -> AnalyticsSummary:
        analyses, _, _ = await self._load()
        total = len(await repo.watched_domains(self._db))
        return AnalyticsSummary(
            **self._meta(analyses).model_dump(),
            total_domains=total,
            scanned_domains=len(analyses),
            avg_score=_mean(a.score for a in analyses),
            eu_sovereign_pct=_mean(a.eu_sovereign_pct for a in analyses),
            anycast_illusion_pct=_mean(a.anycast_illusion_pct for a in analyses),
            eu_edge_unconfirmed_pct=_mean(a.eu_edge_unconfirmed_pct for a in analyses),
            non_eu_direct_pct=_mean(a.non_eu_direct_pct for a in analyses),
        )

    async def ranking(
        self,
        *,
        sector: str | None,
        grade_filter: str | None,
        q: str | None,
        sort: str,
        page: int,
        limit: int,
    ) -> tuple[list[DomainSummaryRow], int]:
        analyses, _, _ = await self._load()
        rows = [
            a
            for a in analyses
            if (not sector or a.sector == sector)
            and (not grade_filter or a.grade == grade_filter)
            and (not q or q.lower() in a.domain)
        ]
        keys = {
            "score": lambda a: (a.score is None, -(a.score or 0), a.domain),
            "-score": lambda a: (a.score is None, a.score or 0, a.domain),
            "domain": lambda a: (a.domain,),
        }
        rows.sort(key=keys.get(sort, keys["score"]))
        total = len(rows)
        window = rows[(page - 1) * limit : page * limit]
        return [self._row(a) for a in window], total

    @staticmethod
    def _row(a: DomainAnalysis) -> DomainSummaryRow:
        return DomainSummaryRow(
            domain=a.domain,
            sector=a.sector,
            score=a.score,
            grade=a.grade,
            pre_consent_third_parties=a.pre_consent_third_parties,
            post_reject_persisting=a.post_reject_persisting,
            physical_eu_pct=a.physical_eu_pct,
            legal_eu_pct=a.legal_eu_pct,
            cloud_act_exposed=a.cloud_act_exposed,
            cmp_name=a.cmp_name,
            reject_outcome=a.reject_outcome,
            last_scanned_at=a.scanned_at,
        )

    @staticmethod
    def _arc(domain: str, sector: str, src: tuple[float, float] | None, c: Connection) -> EgressArc:
        """One contact. City-resolved contacts sit at the server; country-only contacts sit at the
        country centre and are flagged so the map can draw them as approximate."""
        target = (c.lon, c.lat) if c.precision == "city" else country_centroid(c.country)
        owner_country = c.parent_country if c.parent_known else None
        owner_city = c.parent_city if c.parent_known else None
        owner_region = c.parent_region if c.parent_known else None
        owner_pt, owner_approx = hq_coords(owner_country, owner_region, owner_city)
        category = c.category  # None for country-only fixes: reported, never classified
        if c.precision == "none" or target is None or c.country is None:
            raise ValueError(f"{c.host} has no drawable location")
        if target[0] is None or target[1] is None:
            raise ValueError(f"{c.host} has no coordinates")
        role = role_of(domain, c)
        return EgressArc(
            id=f"{c.phase}:{c.host}:{c.ip}",
            source_domain=domain,
            target_domain=c.host,
            phase=c.phase,
            source_coords=src,
            target_coords=(target[0], target[1]),
            ip=c.ip,
            asn=f"AS{c.asn}" if c.asn else None,
            asn_holder=c.holder,
            physical_city=c.city if c.precision == "city" else None,
            physical_country=c.country,
            precision=c.precision,
            geo_source=c.geo_source,
            rtt_ms=c.rtt_ms,
            edge_pop=c.edge_pop,
            owner_country=owner_country,
            owner_city=owner_city,
            owner_region=owner_region,
            owner_coords=owner_pt,
            owner_coords_approximate=owner_approx,
            legal_parent=c.parent_name if c.parent_known else None,
            legal_jurisdiction=owner_country,
            lei=c.lei if c.parent_known else None,
            category=category,
            jurisdiction_tier=jurisdiction_tier(c.country),
            service_role=role,
            first_party_tracking=is_first_party_tracking(c.host, domain),
            coherent=coherence_of(domain, sector, c),
            requests=c.requests,
            cookies_set=c.cookies,
            js_initiator=c.initiator,
            advice=advice_for(domain, c),
        )

    async def dossier(self, domain: str) -> DomainDossier | None:
        analyses, conns, _ = await self._load(only=domain)
        if not analyses:
            return None
        a, connections = analyses[0], conns.get(domain, [])
        origin = origin_of(domain, connections)
        src = origin_coords_of(origin)
        ordered = sorted(connections, key=lambda c: (c.phase, -c.requests, c.host))
        arcs = [self._arc(domain, a.sector, src, c) for c in ordered if c.precision != "none"]
        unlocated = [
            UnlocatedEndpoint(phase=c.phase, host=c.host, ip=c.ip, requests=c.requests)
            for c in ordered
            if c.precision == "none"
        ]
        pre_cats = [c.category for c in connections if c.phase == "pre_consent" and c.located]
        meta = self._meta(analyses)
        return DomainDossier(
            **meta.model_dump(),
            domain=domain,
            sector=a.sector,
            origin_city=origin.city if origin and origin.located else None,
            origin_country=origin.country if origin else None,
            origin_coords=src,
            score=a.score,
            grade=a.grade,
            breakdown=ScoreBreakdown(
                located_endpoints=len(pre_cats),
                eu_sovereign=pre_cats.count("EU_SOVEREIGN"),
                eu_edge_us_parent=pre_cats.count("EU_EDGE_US_PARENT"),
                eu_edge_unconfirmed=pre_cats.count("EU_EDGE_UNCONFIRMED"),
                non_eu_direct=pre_cats.count("NON_EU_DIRECT"),
                unlocated_endpoints=a.unlocated,
                approximate_endpoints=a.approximate,
                gdpr_adequate_endpoints=a.gdpr_adequate_endpoints,
                infrastructure_score=a.infrastructure_score,
                third_party_score=a.third_party_score,
                consent_score=a.consent_score,
                coherence_note=a.coherence_note,
                formula=FORMULA,
            ),
            cmp_name=a.cmp_name,
            reject_outcome=a.reject_outcome,
            last_scanned_at=a.scanned_at,
            arcs=arcs,
            unlocated=unlocated,
            summary=DossierSummary(
                **asdict(build_summary(a, connections, origin.country if origin else None))
            ),
            status=DataStatus(**asdict(build_status(a, meta.data_age_seconds, meta.stale))),
        )

    async def anycast_gap(self) -> AnycastGap:
        analyses, _, _ = await self._load()
        points = []
        for sector, items in sorted(group_by_sector(analyses).items()):
            usable = [
                a for a in items if a.physical_eu_pct is not None and a.legal_eu_pct is not None
            ]
            phys, legal = (
                _mean(a.physical_eu_pct for a in usable),
                _mean(a.legal_eu_pct for a in usable),
            )
            if phys is None or legal is None:
                continue
            points.append(
                AnycastGapPoint(
                    sector=sector, domains=len(usable), physical_eu_pct=phys,
                    legal_eu_pct=legal, gap_pct=phys - legal,
                )
            )  # fmt: skip
        return AnycastGap(**self._meta(analyses).model_dump(), points=points)

    async def concentration(self, phase: Phase = "pre_consent", limit: int = 12) -> Concentration:
        """Who receives the traffic: requests grouped by legal operator (GLEIF parent, falling back
        to the RIPEstat ASN holder, flagged unconfirmed) and by the operator's jurisdiction."""
        analyses, conns, _ = await self._load()
        ops: dict[str, dict] = {}
        countries: dict[str, dict] = {}
        total = confirmed = eu = non_eu = 0
        for domain, items in conns.items():
            for c in items:
                if c.phase != phase or c.country is None:
                    continue
                total += c.requests
                if c.parent_known and c.parent_name:
                    key, label, country = f"lei:{c.parent_name}", c.parent_name, c.parent_country
                elif c.holder:
                    key, label, country = f"asn:{c.holder}", c.holder, None
                else:
                    continue
                op = ops.setdefault(
                    key,
                    {"label": label, "country": country, "confirmed": country is not None,
                     "domains": set(), "requests": 0},
                )  # fmt: skip
                op["domains"].add(domain)
                op["requests"] += c.requests
                if country is None:
                    continue
                confirmed += c.requests
                in_eu = is_eea(country)
                eu, non_eu = eu + c.requests * in_eu, non_eu + c.requests * (not in_eu)
                ct = countries.setdefault(country, {"domains": set(), "requests": 0})
                ct["domains"].add(domain)
                ct["requests"] += c.requests

        def pct(n: int) -> float:
            return round(100 * n / total, 1) if total else 0.0

        operators = sorted(
            (
                ConcentrationEntry(
                    key=k,
                    label=v["label"],
                    country=v["country"],
                    eu=is_eea(v["country"]) if v["country"] else None,
                    confirmed=v["confirmed"],
                    domains=len(v["domains"]),
                    requests=v["requests"],
                    share_pct=pct(v["requests"]),
                )
                for k, v in ops.items()
            ),
            key=lambda e: (-e.domains, -e.requests, e.label),
        )
        by_country = sorted(
            (
                ConcentrationEntry(
                    key=k,
                    label=k,
                    country=k,
                    eu=is_eea(k),
                    confirmed=True,
                    domains=len(v["domains"]),
                    requests=v["requests"],
                    share_pct=pct(v["requests"]),
                )
                for k, v in countries.items()
            ),
            key=lambda e: (-e.requests, e.label),
        )
        top3 = sum(e.requests for e in sorted(operators, key=lambda e: -e.requests)[:3])
        return Concentration(
            **self._meta(analyses).model_dump(),
            phase=phase,
            scanned_domains=len(analyses),
            total_requests=total,
            confirmed_requests=confirmed,
            top3_share_pct=pct(top3),
            eu_share_pct=pct(eu),
            non_eu_share_pct=pct(non_eu),
            unconfirmed_share_pct=pct(total - confirmed),
            operators=operators[:limit],
            countries=by_country[:limit],
        )

    async def flows(self, phase: Phase = "pre_consent", limit: int = 400) -> Flows:
        """Every city-resolved contact of every site, folded into origin-city to server-city edges
        so the globe can show the whole watchlist at once without loading each dossier."""
        analyses, conns, _ = await self._load()
        edges: dict[tuple, dict] = {}
        located = 0
        for domain, items in conns.items():
            src = origin_coords_of(origin_of(domain, items))
            if src is None:
                continue
            for c in items:
                category = c.category
                if c.phase != phase or category is None or c.lon is None or c.lat is None:
                    continue
                located += 1
                s = (round(src[0], 1), round(src[1], 1))
                t = (round(c.lon, 1), round(c.lat, 1))
                if s == t:
                    continue
                edge = edges.setdefault((s, t, category), {"requests": 0, "domains": set()})
                edge["requests"] += c.requests
                edge["domains"].add(domain)
        ranked = sorted(
            (
                FlowEdge(
                    source_coords=s,
                    target_coords=t,
                    category=cat,
                    requests=v["requests"],
                    domains=len(v["domains"]),
                )
                for (s, t, cat), v in edges.items()
            ),
            key=lambda e: (-e.domains, -e.requests, e.target_coords),
        )
        return Flows(
            **self._meta(analyses).model_dump(),
            phase=phase,
            scanned_domains=len(analyses),
            connections=located,
            edges=ranked[:limit],
        )

    async def trends(self, days: int = 30) -> Trends:
        analyses, _, _ = await self._load()
        since = date.today() - timedelta(days=days)
        by_day: dict[date, list[tuple[int | None, int, set[int]]]] = defaultdict(list)
        sectors = await repo.watched_domains(self._db)
        for (domain, bucket), (scan, conns) in (await repo.history(self._db, since)).items():
            pre = [c for c in conns if c.phase == "pre_consent"]
            post = [c for c in conns if c.phase == "post_reject"]
            value = domain_score(
                domain,
                pre,
                sector=sectors.get(domain, "Other"),
                post_connections=post,
                reject_outcome=cast(RejectOutcome, scan.reject_outcome),
            )
            third = {c.host for c in pre if not is_first_party(c.host, domain)}
            by_day[bucket].append((value, len(third), {c.asn for c in pre if c.asn}))
        points = []
        for day in sorted(by_day):
            scored = [v for v, _, _ in by_day[day] if v is not None]
            if not scored:
                continue
            points.append(
                TrendPoint(
                    date=day.isoformat(),
                    avg_score=round(sum(scored) / len(scored)),
                    domains=len(by_day[day]),
                    pre_consent_third_parties=sum(t for _, t, _ in by_day[day]),
                    unique_asns=len(set().union(*(a for _, _, a in by_day[day]))),
                )
            )
        return Trends(**self._meta(analyses).model_dump(), points=points)


__all__ = ["AnalyticsService", "grade"]
