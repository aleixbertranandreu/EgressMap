"""Classification and multi-pillar sovereignty & privacy scoring. Pure functions, no I/O.

The calibrated 0-100 score blends three transparent pillars:

    1. Own Infrastructure (35%) — physical location (RIPEstat/PoP/rDNS) × legal parent (GLEIF)
       with GDPR Art. 45 adequacy recognition and origin coherence.
    2. Third-Party Ecosystem (40%) — deduplicated by legal operator and weighted by functional role
       (cookieless CDN/infrastructure vs. adtech/cookie trackers), jurisdiction tier, and coherence.
    3. Consent & Cookie Hygiene (25%) — measured directly from pre-consent third-party cookies
       and whether third parties still receive data after clicking "Reject all".

When a site has no located third parties, Own Infrastructure scales to 75% (+ 25% Consent).
Endpoints with only a country-level MaxMind fallback (no city, no PoP, no rDNS) or rejected by
the speed-of-light RTT guard are reported as incomplete rather than guessed.
"""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Literal, cast

from app.domain.regions import is_eea, is_gdpr_adequate, jurisdiction_tier, verified_client
from app.domain.reputation import ServiceRole

Category = Literal["EU_SOVEREIGN", "EU_EDGE_US_PARENT", "EU_EDGE_UNCONFIRMED", "NON_EU_DIRECT"]
Grade = Literal["S", "A", "B", "C", "D", "F"]

# Base weights kept for direct category-only proportion helper (`sovereignty_score`).
WEIGHTS: dict[Category, float] = {
    "EU_SOVEREIGN": 1.0,
    "EU_EDGE_UNCONFIRMED": 0.78,
    "EU_EDGE_US_PARENT": 0.55,
    "NON_EU_DIRECT": 0.0,
}

GRADE_THRESHOLDS: tuple[tuple[int, Grade], ...] = (
    (95, "S"),
    (85, "A"),
    (70, "B"),
    (55, "C"),
    (35, "D"),
)


def classify(physical_country: str | None, parent_country: str | None) -> Category | None:
    """Physical server location × legal jurisdiction of the ultimate parent (GLEIF).

    Returns None when the server location is unknown: no claim is made. `parent_country` must be
    None unless GLEIF confirmed it.
    """
    if not physical_country:
        return None
    if not is_eea(physical_country):
        return "NON_EU_DIRECT"
    if parent_country is None:
        return "EU_EDGE_UNCONFIRMED"
    return "EU_SOVEREIGN" if is_eea(parent_country) else "EU_EDGE_US_PARENT"


def endpoint_score(
    *,
    physical_country: str | None,
    parent_country: str | None,
    parent_known: bool,
    role: ServiceRole,
    coherent: bool,
) -> float | None:
    """Calibrated 0.0-1.0 score for a single city-located endpoint.

    Distinguishes:
    - EEA direct GDPR scope (1.00 when parent is also EEA)
    - GDPR Art. 45 adequacy countries (CH, GB, CA, JP, KR, NZ, ...) — never collapsed to 0.0
    - Unconfirmed owner on an EEA server (0.78 neutral presumption vs. confirmed CLOUD Act)
    - Functional role & coherence (cookieless CDN / coherent native host vs. adtech tracker)
    """
    if not physical_country:
        return None
    if (client := verified_client()) is not None:
        return cast(
            float | None,
            client.endpoint_score(
                physical_country=physical_country,
                parent_country=parent_country,
                parent_known=parent_known,
                role=role,
                coherent=coherent,
            ),
        )

    phys_tier = jurisdiction_tier(physical_country)
    parent_cc = parent_country if parent_known else None

    if phys_tier == "eea":
        if parent_cc is None:
            return 0.78
        if is_eea(parent_cc):
            return 1.00
        if is_gdpr_adequate(parent_cc):
            return 0.88
        if role == "public_academic":
            return 0.80
        if role == "cdn_infra":
            return 0.62
        if role == "analytics_tracker":
            return 0.35
        return 0.50

    if phys_tier == "gdpr_adequate":
        if parent_cc is None:
            return 0.75
        if is_eea(parent_cc) or is_gdpr_adequate(parent_cc):
            return 0.85
        if role == "analytics_tracker":
            return 0.40
        if role in ("first_party", "cdn_infra", "public_academic"):
            return 0.65
        return 0.55

    if phys_tier == "transfer_framework":  # US (DPF + CLOUD Act risk)
        if role == "first_party":
            return 0.55 if coherent else 0.20
        if role == "public_academic":
            return 0.65
        if role == "cdn_infra":
            return 0.42
        if role == "analytics_tracker":
            return 0.10
        return 0.25

    # Third country without GDPR adequacy decision
    if role == "first_party":
        return 0.40 if coherent else 0.10
    if role == "public_academic":
        return 0.55
    if role == "cdn_infra":
        return 0.25
    if role == "analytics_tracker":
        return 0.00
    return 0.12


def consent_pillar_score(
    *,
    pre_cookie_third_parties: int,
    reject_outcome: str,
    persisting_third_parties: int,
    persisting_trackers: int,
    has_third_party_trackers: bool,
    persisting_cdn_infra: int = 0,
) -> float:
    """0.0-1.0 score measuring real consent & cookie compliance.

    - Pre-consent trackers (cookie-setting third parties + first-party tracking subdomains)
      deduct 0.12 each.
    - After 'Reject all' (`clicked`), CMP hosts are exempted by the caller; cookieless CDN/font
      hosts deduct 0.05, generic third parties deduct 0.18, and persisting trackers deduct 0.28.
    - Failed or undetected banners with active trackers deduct 0.15.
    """
    if (client := verified_client()) is not None:
        return float(
            client.consent_pillar_score(
                pre_cookie_third_parties=pre_cookie_third_parties,
                reject_outcome=reject_outcome,
                persisting_third_parties=persisting_third_parties,
                persisting_trackers=persisting_trackers,
                has_third_party_trackers=has_third_party_trackers,
                persisting_cdn_infra=persisting_cdn_infra,
            )
        )
    score = 1.0
    score -= 0.12 * pre_cookie_third_parties

    if reject_outcome == "clicked":
        non_tracker = max(0, persisting_third_parties - persisting_trackers)
        cdn_count = min(max(0, persisting_cdn_infra), non_tracker)
        generic_other = non_tracker - cdn_count
        score -= 0.05 * cdn_count
        score -= 0.18 * generic_other
        score -= 0.28 * persisting_trackers
    elif reject_outcome == "failed" and has_third_party_trackers:
        score -= 0.15
    elif reject_outcome == "no_banner" and pre_cookie_third_parties > 0:
        # Setting third-party cookies / own trackers with no consent banner at all
        score -= 0.15

    return max(0.0, min(1.0, score))


def sovereignty_score(categories: Iterable[Category | None]) -> int | None:
    """Category-only 0-100 baseline proportion, or None when nothing is located."""
    known = [c for c in categories if c is not None]
    if not known:
        return None
    return round(100 * sum(WEIGHTS[c] for c in known) / len(known))


def grade(value: int) -> Grade:
    if (client := verified_client()) is not None:
        return cast(Grade, client.grade(value))
    for threshold, letter in GRADE_THRESHOLDS:
        if value >= threshold:
            return letter
    return "F"


@dataclass(frozen=True, slots=True)
class ScorePillars:
    """Decomposed 0-100 score across the three audited pillars."""

    total: int
    infrastructure: int | None
    third_parties: int | None
    consent: int
    gdpr_adequate_endpoints: int
    coherence_note: str


@dataclass(frozen=True, slots=True)
class Shares:
    """Percentages over located endpoints (each 0-100, integers)."""

    physical_eu: int
    legal_eu: int
    anycast_illusion: int  # EEA server, parent confirmed outside the EEA
    eu_edge_unconfirmed: int  # EEA server, parent not resolved
    non_eu_direct: int
    eu_sovereign: int


def shares(rows: Iterable[tuple[str | None, str | None]]) -> Shares | None:
    """`rows` are (physical_country, parent_country). Legal share counts only known parents."""
    located = [(p, g) for p, g in rows if p]
    if not located:
        return None
    n = len(located)
    categories = [classify(p, g) for p, g in located]
    physical_eu = sum(1 for p, _ in located if is_eea(p))
    legal_eu = sum(1 for _, g in located if is_eea(g))
    pct = lambda count: round(100 * count / n)  # noqa: E731
    return Shares(
        physical_eu=pct(physical_eu),
        legal_eu=pct(legal_eu),
        anycast_illusion=pct(categories.count("EU_EDGE_US_PARENT")),
        eu_edge_unconfirmed=pct(categories.count("EU_EDGE_UNCONFIRMED")),
        non_eu_direct=pct(categories.count("NON_EU_DIRECT")),
        eu_sovereign=pct(categories.count("EU_SOVEREIGN")),
    )
