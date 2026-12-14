"""Turn the stored observations of one scan into the numbers the product shows.

Everything here is derived from rows that came from the probe, RIPEstat or GLEIF. Nothing is
estimated: if a fact is missing the field is None / counted as incomplete.
"""

from collections import defaultdict
from dataclasses import dataclass, field
from datetime import datetime
from typing import Literal

from app.domain.regions import country_centroid, is_eea
from app.domain.scoring import WEIGHTS, Category, Grade, classify, grade, shares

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


def _provider_mean(endpoints: list[Connection]) -> float | None:
    by_provider: dict[str, list[float]] = defaultdict(list)
    for c in endpoints:
        if c.category is not None:
            by_provider[provider_key(c)].append(WEIGHTS[c.category])
    if not by_provider:
        return None
    means = [sum(scores) / len(scores) for scores in by_provider.values()]
    return sum(means) / len(means)


def domain_score(domain: str, pre_connections: list[Connection]) -> int | None:
    """50% own servers + 50% average across unique third-party companies (0-100).

    Falls back to 100% own servers when no third party has a city-level location, or 100%
    third parties when the site's own server has no city-level location.
    """
    located = [c for c in pre_connections if c.located and c.category is not None]
    if not located:
        return None
    fp = _provider_mean([c for c in located if is_first_party(c.host, domain)])
    tp = _provider_mean([c for c in located if not is_first_party(c.host, domain)])
    if fp is not None and tp is not None:
        return round(100 * (0.5 * fp + 0.5 * tp))
    only = fp if fp is not None else tp
    return round(100 * only) if only is not None else None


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
    value = domain_score(domain, pre)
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
    "domain_score",
    "group_by_sector",
    "is_eea",
    "is_first_party",
    "origin_coords_of",
    "origin_of",
]
