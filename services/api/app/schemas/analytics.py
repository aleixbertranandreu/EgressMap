from datetime import datetime
from typing import Literal

from app.domain.analysis import Phase, RejectOutcome
from app.domain.regions import JurisdictionTier
from app.domain.reputation import ServiceRole
from app.domain.scoring import Category, Grade
from app.schemas.base import ApiModel


class DataMeta(ApiModel):
    """Freshness and completeness of whatever the response was computed from."""

    stale: bool
    data_age_seconds: int | None
    incomplete_sources: list[str]
    sources: list[str]


class AnalyticsSummary(DataMeta):
    total_domains: int
    scanned_domains: int
    avg_score: int | None
    eu_sovereign_pct: int | None
    anycast_illusion_pct: int | None
    eu_edge_unconfirmed_pct: int | None
    non_eu_direct_pct: int | None


class DomainSummaryRow(ApiModel):
    domain: str
    sector: str
    score: int | None
    grade: Grade | None
    pre_consent_third_parties: int
    post_reject_persisting: int | None
    physical_eu_pct: int | None
    legal_eu_pct: int | None
    cloud_act_exposed: bool
    cmp_name: str | None
    reject_outcome: RejectOutcome
    last_scanned_at: datetime | None


class ScoreBreakdown(ApiModel):
    """How the score was computed, so the number is never a black box."""

    located_endpoints: int
    eu_sovereign: int
    eu_edge_us_parent: int
    eu_edge_unconfirmed: int
    non_eu_direct: int
    unlocated_endpoints: int
    # Located to country level only (MaxMind fallback to the registered country): not scored.
    approximate_endpoints: int
    gdpr_adequate_endpoints: int = 0
    infrastructure_score: int | None = None
    third_party_score: int | None = None
    consent_score: int | None = None
    coherence_note: str | None = None
    formula: str


Precision = Literal["city", "country"]


class UnlocatedEndpoint(ApiModel):
    phase: Phase
    host: str
    ip: str
    requests: int


class EgressArc(ApiModel):
    id: str
    source_domain: str
    target_domain: str
    phase: Phase
    source_coords: tuple[float, float] | None
    target_coords: tuple[float, float]
    ip: str
    asn: str | None
    asn_holder: str | None
    physical_city: str | None
    physical_country: str
    precision: Precision
    geo_source: str | None = None
    rtt_ms: float | None = None
    edge_pop: str | None = None
    owner_country: str | None
    owner_city: str | None = None
    owner_region: str | None = None
    owner_coords: tuple[float, float] | None
    owner_coords_approximate: bool
    legal_parent: str | None
    legal_jurisdiction: str | None
    lei: str | None
    category: Category | None  # None when only the country is known
    jurisdiction_tier: JurisdictionTier | None = None
    service_role: ServiceRole | None = None
    # One of the site's own subdomains whose name says it collects data (display only)
    first_party_tracking: bool = False
    coherent: bool = True
    requests: int
    cookies_set: int
    js_initiator: str | None
    advice: str | None


class DossierSummary(ApiModel):
    headline: str
    contacted: int
    eu_owned: int
    non_eu_owned: int
    unconfirmed_owner: int
    approximate: int
    unlocated: int
    persisting_count: int | None
    persisting_hosts: list[str]
    after_reject: str
    first_party_tracking: list[str] = []


class DataStatus(ApiModel):
    kind: Literal["complete", "partial", "stale"]
    reason: str
    data_age_hours: int | None


class DomainDossier(DataMeta):
    domain: str
    sector: str
    origin_city: str | None
    origin_country: str | None
    origin_coords: tuple[float, float] | None
    score: int | None
    grade: Grade | None
    breakdown: ScoreBreakdown
    cmp_name: str | None
    reject_outcome: RejectOutcome
    last_scanned_at: datetime | None
    arcs: list[EgressArc]
    unlocated: list[UnlocatedEndpoint]
    summary: DossierSummary
    status: DataStatus


class AnycastGapPoint(ApiModel):
    sector: str
    domains: int
    physical_eu_pct: int
    legal_eu_pct: int
    gap_pct: int


class AnycastGap(DataMeta):
    points: list[AnycastGapPoint]


class TrendPoint(ApiModel):
    date: str
    avg_score: int
    domains: int
    pre_consent_third_parties: int
    unique_asns: int


class Trends(DataMeta):
    points: list[TrendPoint]


class ConcentrationEntry(ApiModel):
    """One legal operator (GLEIF parent, else the RIPEstat ASN holder) or one jurisdiction."""

    key: str
    label: str
    country: str | None
    eu: bool | None  # None: jurisdiction not confirmed by GLEIF
    confirmed: bool  # True when GLEIF resolved the legal parent
    domains: int  # monitored sites that contact it
    requests: int
    share_pct: float  # share of all located requests in the phase


class Concentration(DataMeta):
    phase: Phase
    scanned_domains: int
    total_requests: int
    confirmed_requests: int
    top3_share_pct: float
    eu_share_pct: float
    non_eu_share_pct: float
    unconfirmed_share_pct: float
    operators: list[ConcentrationEntry]
    countries: list[ConcentrationEntry]


class FlowEdge(ApiModel):
    """Requests from one site-origin city to one server city, summed over every monitored site."""

    source_coords: tuple[float, float]
    target_coords: tuple[float, float]
    category: Category
    requests: int
    domains: int  # monitored sites whose traffic follows this edge


class Flows(DataMeta):
    phase: Phase
    scanned_domains: int
    connections: int  # located (host, IP) contacts behind the edges
    edges: list[FlowEdge]


class ViewerLocation(ApiModel):
    source: Literal["ip", "network", "local"]
    city: str | None
    country: str | None
    coords: tuple[float, float] | None
    approximate: bool
