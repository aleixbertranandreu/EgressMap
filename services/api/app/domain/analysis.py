"""Turn the stored observations of one scan into the numbers the product shows.

Everything here is derived from rows that came from the probe, RIPEstat or GLEIF. Nothing is
estimated: if a fact is missing the field is None / counted as incomplete.
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

from app.domain.first_party import is_first_party_tracking
from app.domain.regions import (
    country_centroid,
    is_eea,
    is_eu_targeted_domain,
    is_gdpr_adequate,
)
from app.domain.reputation import (
    ROLE_RISK_WEIGHT,
    ServiceRole,
    assess_coherence,
    classify_service_role,
    is_cmp_host,
)
from app.domain.scoring import (
    Category,
    Grade,
    ScorePillars,
    classify,
    consent_pillar_score,
    endpoint_score,
    grade,
    shares,
)

Phase = Literal["pre_consent", "post_reject"]
RejectOutcome = Literal["clicked", "no_banner", "failed", "not_attempted"]


@dataclass(frozen=True, slots=True)
class Connection:
    """One (host, IP) endpoint seen in a phase, joined with its ASN holder and GLEIF parent."""

    phase: Phase
    host: str
    ip: str
    asn: int | None
    holder: str | None
    country: str | None
    city: str | None
    lat: float | None
    lon: float | None
    requests: int
    cookies: int
    initiator: str | None
    lei: str | None
    parent_name: str | None
    parent_country: str | None
    gleif_match: str | None  # exact | alias | public_eu | unresolved | None (never looked up)
    scanned_at: datetime
    geo_source: str | None = None
    rtt_ms: float | None = None
    edge_pop: str | None = None
    parent_city: str | None = None
    parent_region: str | None = None

    @property
    def located(self) -> bool:
        """Resolved to a city. A country-only fix is MaxMind's fallback to the block's registered
        country (e.g. Wikimedia's Amsterdam servers come back as the US centroid), so it says
        where the owner is registered, not where the server is: it is reported, never scored."""
        return bool(self.country and self.city)

    @property
    def approximate(self) -> bool:
        return bool(self.country and not self.city)

    @property
    def precision(self) -> Literal["city", "country", "none"]:
        if self.located and self.lat is not None and self.lon is not None:
            return "city"
        return "country" if self.approximate and country_centroid(self.country) else "none"

    @property
    def confirmed_parent_country(self) -> str | None:
        """The parent's country only when GLEIF actually resolved it."""
        return self.parent_country if self.parent_known else None

    @property
    def category(self) -> Category | None:
        return classify(self.country, self.confirmed_parent_country) if self.located else None

    @property
    def parent_known(self) -> bool:
        return (
            self.gleif_match in {"exact", "alias", "public_eu"} and self.parent_country is not None
        )


def is_first_party(host: str, domain: str) -> bool:
    return host == domain or host.endswith("." + domain)


def provider_key(c: Connection) -> str:
    """Group multiple subdomains/IPs belonging to the same legal operator."""
    if c.parent_known and c.parent_name:
        return f"parent:{c.parent_name}"
    if c.asn:
        return f"asn:{c.asn}"
    return f"host:{c.host}"


def role_of(domain: str, c: Connection) -> ServiceRole:
    return classify_service_role(
        domain,
        c.host,
        cookies=c.cookies,
        gleif_match=c.gleif_match,
        parent_name=c.parent_name,
        holder=c.holder,
    )


def coherence_of(domain: str, sector: str, c: Connection) -> bool:
    role = role_of(domain, c)
    return assess_coherence(
        domain,
        sector,
        physical_country=c.country,
        parent_country=c.confirmed_parent_country,
        parent_known=c.parent_known,
        role=role,
    )


def _weighted_provider_mean(domain: str, sector: str, endpoints: list[Connection]) -> float | None:
    """Deduplicate by legal operator and weight providers by their highest functional risk role."""
    by_provider: dict[str, list[tuple[float, float]]] = defaultdict(list)
    for c in endpoints:
        role = role_of(domain, c)
        coherent = assess_coherence(
            domain,
            sector,
            physical_country=c.country,
            parent_country=c.confirmed_parent_country,
            parent_known=c.parent_known,
            role=role,
        )
        val = endpoint_score(
            physical_country=c.country,
            parent_country=c.confirmed_parent_country,
            parent_known=c.parent_known,
            role=role,
            coherent=coherent,
        )
        if val is not None:
            by_provider[provider_key(c)].append((val, ROLE_RISK_WEIGHT[role]))
    if not by_provider:
        return None

    weighted_sum = 0.0
    total_weight = 0.0
    for items in by_provider.values():
        mean_val = sum(v for v, _ in items) / len(items)
        provider_weight = max(w for _, w in items)
        weighted_sum += mean_val * provider_weight
        total_weight += provider_weight
    return weighted_sum / total_weight if total_weight > 0 else None


def _coherence_note(domain: str, sector: str, fp: list[Connection], tp: list[Connection]) -> str:
    eu_site = is_eu_targeted_domain(domain, sector)
    adequate = sum(1 for c in fp + tp if is_gdpr_adequate(c.country))
    incoherent_fp = any(not coherence_of(domain, sector, c) for c in fp)
    coherent_non_eu_fp = any(
        c.country and not is_eea(c.country) and coherence_of(domain, sector, c) for c in fp
    )
    if incoherent_fp and eu_site:
        return "European site hosting core servers outside EEA/GDPR-adequate jurisdictions."
    if coherent_non_eu_fp and not eu_site:
        return "Non-EU site: its own servers outside the EU are not counted as incoherent."
    if adequate > 0:
        noun = "server" if adequate == 1 else "servers"
        return f"Includes {adequate} {noun} in GDPR Art. 45 adequate countries."
    return "Servers align with European data-residency expectations."


def domain_score_pillars(
    domain: str,
    pre_connections: list[Connection],
    *,
    sector: str = "Other",
    post_connections: list[Connection] | None = None,
    reject_outcome: RejectOutcome = "not_attempted",
) -> ScorePillars | None:
    """Compute the 3-pillar score (35% Own Infra + 40% Third Parties + 25% Consent)."""
    located = [c for c in pre_connections if c.located and c.category is not None]
    if not located:
        return None

    fp_located = [c for c in located if is_first_party(c.host, domain)]
    tp_located = [c for c in located if not is_first_party(c.host, domain)]
    fp_mean = _weighted_provider_mean(domain, sector, fp_located)
    tp_mean = _weighted_provider_mean(domain, sector, tp_located)

    # Consent & cookie pillar (25% of total score)
    pre_tp = [c for c in pre_connections if not is_first_party(c.host, domain)]
    pre_cookie_hosts = {c.host for c in pre_tp if c.cookies > 0 and not is_cmp_host(c.host)}
    pre_tp_roles = {c.host: role_of(domain, c) for c in pre_tp}
    # The site's own subdomains named for tracking (adtk-eu.temu.com) collect data like a
    # third-party tracker does, so the consent pillar counts them as one.
    own_trackers = {c.host for c in pre_connections if is_first_party_tracking(c.host, domain)}
    has_trackers = bool(own_trackers) or any(
        r == "analytics_tracker" and not is_cmp_host(h) for h, r in pre_tp_roles.items()
    )

    persisting_hosts: set[str] = set()
    persisting_own: set[str] = set()
    if reject_outcome == "clicked" and post_connections is not None:
        post_tp_hosts = {c.host for c in post_connections if not is_first_party(c.host, domain)}
        # Exempt CMP hosts strictly required to remember the user's Reject All choice on reload.
        persisting_hosts = {h for h in (set(pre_tp_roles) & post_tp_hosts) if not is_cmp_host(h)}
        persisting_own = own_trackers & {c.host for c in post_connections}

    persisting_trackers = len(persisting_own) + sum(
        1 for h in persisting_hosts if pre_tp_roles.get(h) == "analytics_tracker"
    )
    persisting_cdn_infra = sum(1 for h in persisting_hosts if pre_tp_roles.get(h) == "cdn_infra")
    consent = consent_pillar_score(
        # Trackers seen before consent: cookie-setting third parties plus own tracking hosts.
        pre_cookie_third_parties=len(pre_cookie_hosts) + len(own_trackers),
        reject_outcome=reject_outcome,
        persisting_third_parties=len(persisting_hosts) + len(persisting_own),
        persisting_trackers=persisting_trackers,
        has_third_party_trackers=has_trackers,
        persisting_cdn_infra=persisting_cdn_infra,
    )

    if fp_mean is not None and tp_mean is not None:
        raw = 0.35 * fp_mean + 0.40 * tp_mean + 0.25 * consent
    elif fp_mean is not None:
        raw = 0.75 * fp_mean + 0.25 * consent
    elif tp_mean is not None:
        raw = 0.75 * tp_mean + 0.25 * consent
    else:
        return None

    adequate_count = sum(1 for c in located if is_gdpr_adequate(c.country))
    return ScorePillars(
        total=round(100 * max(0.0, min(1.0, raw))),
        infrastructure=round(100 * fp_mean) if fp_mean is not None else None,
        third_parties=round(100 * tp_mean) if tp_mean is not None else None,
        consent=round(100 * consent),
        gdpr_adequate_endpoints=adequate_count,
        coherence_note=_coherence_note(domain, sector, fp_located, tp_located),
    )


def domain_score(
    domain: str,
    pre_connections: list[Connection],
    *,
    sector: str = "Other",
    post_connections: list[Connection] | None = None,
    reject_outcome: RejectOutcome = "not_attempted",
) -> int | None:
    """0-100 calibrated sovereignty & privacy score, or None when nothing is located."""
    pillars = domain_score_pillars(
        domain,
        pre_connections,
        sector=sector,
        post_connections=post_connections,
        reject_outcome=reject_outcome,
    )
    return pillars.total if pillars is not None else None


@dataclass(frozen=True, slots=True)
class DomainAnalysis:
    domain: str
    sector: str
    score: int | None
    grade: Grade | None
    pre_consent_third_parties: int
    post_reject_persisting: int | None  # None: reject was not evaluated
    physical_eu_pct: int | None
    legal_eu_pct: int | None
    anycast_illusion_pct: int | None
    eu_edge_unconfirmed_pct: int | None
    non_eu_direct_pct: int | None
    eu_sovereign_pct: int | None
    cloud_act_exposed: bool
    cmp_name: str | None
    reject_outcome: RejectOutcome
    scanned_at: datetime | None
    unlocated: int
    approximate: int  # located to country level only: shown, not scored
    unresolved_parents: int
    infrastructure_score: int | None = None
    third_party_score: int | None = None
    consent_score: int | None = None
    gdpr_adequate_endpoints: int = 0
    coherence_note: str | None = None
    incomplete: list[str] = field(default_factory=list)


def analyse(
    domain: str,
    sector: str,
    connections: list[Connection],
    *,
    cmp_name: str | None,
    reject_outcome: RejectOutcome,
) -> DomainAnalysis:
    pre = [c for c in connections if c.phase == "pre_consent"]
    post = [c for c in connections if c.phase == "post_reject"]
    located = [c for c in pre if c.located]
    pillars = domain_score_pillars(
        domain,
        pre,
        sector=sector,
        post_connections=post,
        reject_outcome=reject_outcome,
    )
    value = pillars.total if pillars is not None else None
    sh = shares((c.country, c.confirmed_parent_country) for c in located)

    third_pre = {c.host for c in pre if not is_first_party(c.host, domain)}
    persisting = (
        len(third_pre & {c.host for c in post if not is_first_party(c.host, domain)})
        if reject_outcome == "clicked"
        else None
    )
    unlocated = len({(c.host, c.ip) for c in pre if not c.country})
    approximate = len({(c.host, c.ip) for c in pre if c.approximate})
    unresolved = len({c.asn for c in located if c.asn and not c.parent_known})
    incomplete = []
    if unlocated or approximate:
        incomplete.append("ripestat")
    if unresolved:
        incomplete.append("gleif")
    return DomainAnalysis(
        domain=domain,
        sector=sector,
        score=value,
        grade=grade(value) if value is not None else None,
        pre_consent_third_parties=len(third_pre),
        post_reject_persisting=persisting,
        physical_eu_pct=sh.physical_eu if sh else None,
        legal_eu_pct=sh.legal_eu if sh else None,
        anycast_illusion_pct=sh.anycast_illusion if sh else None,
        eu_edge_unconfirmed_pct=sh.eu_edge_unconfirmed if sh else None,
        non_eu_direct_pct=sh.non_eu_direct if sh else None,
        eu_sovereign_pct=sh.eu_sovereign if sh else None,
        # US CLOUD Act reach: an endpoint operated by a US-parented entity (GLEIF-evidenced only).
        cloud_act_exposed=any(c.parent_known and c.parent_country == "US" for c in pre),
        cmp_name=cmp_name,
        reject_outcome=reject_outcome,
        scanned_at=max((c.scanned_at for c in connections), default=None),
        unlocated=unlocated,
        approximate=approximate,
        unresolved_parents=unresolved,
        infrastructure_score=pillars.infrastructure if pillars else None,
        third_party_score=pillars.third_parties if pillars else None,
        consent_score=pillars.consent if pillars else None,
        gdpr_adequate_endpoints=pillars.gdpr_adequate_endpoints if pillars else 0,
        coherence_note=pillars.coherence_note if pillars else None,
        incomplete=incomplete,
    )


def origin_of(domain: str, connections: list[Connection]) -> Connection | None:
    """The site's own server: city-resolved endpoint first, else country-resolved fallback."""
    for host in (domain, f"www.{domain}"):
        for c in connections:
            if c.host == host and c.located and c.lat is not None and c.lon is not None:
                return c
    for host in (domain, f"www.{domain}"):
        for c in connections:
            if c.host == host and c.precision == "country":
                return c
    return None


def origin_coords_of(origin: Connection | None) -> tuple[float, float] | None:
    if origin is None:
        return None
    if origin.located and origin.lon is not None and origin.lat is not None:
        return (origin.lon, origin.lat)
    return country_centroid(origin.country) if origin.precision == "country" else None


def group_by_sector(items: list[DomainAnalysis]) -> dict[str, list[DomainAnalysis]]:
    groups: dict[str, list[DomainAnalysis]] = defaultdict(list)
    for item in items:
        groups[item.sector].append(item)
    return dict(groups)


__all__ = [
    "Phase",
    "RejectOutcome",
    "Connection",
    "DomainAnalysis",
    "analyse",
    "coherence_of",
    "domain_score",
    "domain_score_pillars",
    "group_by_sector",
    "is_eea",
    "is_first_party",
    "origin_coords_of",
    "origin_of",
    "role_of",
]
