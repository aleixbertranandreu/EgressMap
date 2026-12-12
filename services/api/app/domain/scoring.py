"""Classification and the sovereignty score. Pure functions, no I/O.

The score is a *proportion*, so every point can be traced to observed connections:

    score = 100 × Σ weight(category) / N      over connection endpoints (host, IP) seen
                                               before any consent, with a known location

    weight: EU_SOVEREIGN = 1.0   server in the EEA and ultimate parent in the EEA
            EU_EDGE_US_PARENT = 0.5   server in the EEA but parent outside the EEA (or unknown)
            NON_EU_DIRECT = 0.0   server outside the EEA

Endpoints whose location could not be determined are excluded and reported as incomplete data
instead of being guessed. Consent behaviour is *not* folded into the score: it is reported as its
own measured quantity (third parties that persist after "Reject all").
"""

from collections.abc import Iterable
from dataclasses import dataclass
from typing import Literal

from app.domain.regions import is_eea

Category = Literal["EU_SOVEREIGN", "EU_EDGE_US_PARENT", "NON_EU_DIRECT"]
# The UI scale is S..F; "S" is the top bucket (early drafts called it "A+").
Grade = Literal["S", "A", "B", "C", "D", "F"]

WEIGHTS: dict[Category, float] = {
    "EU_SOVEREIGN": 1.0,
    "EU_EDGE_US_PARENT": 0.5,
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
    """Physical server location (RIPEstat) × legal jurisdiction of the ultimate parent (GLEIF).

    Returns None when the server location is unknown: no claim is made. An unknown *parent* with
    an EEA server is conservatively not sovereign (we cannot claim it without evidence).
    """
    if not physical_country:
        return None
    if not is_eea(physical_country):
        return "NON_EU_DIRECT"
    return "EU_SOVEREIGN" if is_eea(parent_country) else "EU_EDGE_US_PARENT"


def sovereignty_score(categories: Iterable[Category | None]) -> int | None:
    """0–100, or None when there is nothing located to score."""
    known = [c for c in categories if c is not None]
    if not known:
        return None
    return round(100 * sum(WEIGHTS[c] for c in known) / len(known))


def grade(value: int) -> Grade:
    for threshold, letter in GRADE_THRESHOLDS:
        if value >= threshold:
            return letter
    return "F"


@dataclass(frozen=True, slots=True)
class Shares:
    """Percentages over located endpoints (each 0–100, integers)."""

    physical_eu: int
    legal_eu: int
    anycast_illusion: int  # EEA server, non-EEA parent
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
        non_eu_direct=pct(categories.count("NON_EU_DIRECT")),
        eu_sovereign=pct(categories.count("EU_SOVEREIGN")),
    )
