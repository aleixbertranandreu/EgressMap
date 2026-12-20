"""Plain-English sentences and counts the UI shows. Built here so the frontend interprets nothing.

Only facts present in the stored observations are stated: unresolved owners are reported as
unconfirmed, never as foreign, and country-only locations are never counted as server locations.
"""

from dataclasses import dataclass, field
from typing import Literal

from app.domain.analysis import Connection, DomainAnalysis, RejectOutcome, is_first_party
from app.domain.first_party import is_first_party_tracking
from app.domain.regions import country_name, is_eea

MAX_NAMED = 3


@dataclass(frozen=True, slots=True)
class Summary:
    headline: str
    contacted: int  # distinct third-party hosts contacted before consent
    eu_owned: int
    non_eu_owned: int
    unconfirmed_owner: int
    approximate: int
    unlocated: int
    persisting_count: int | None
    persisting_hosts: list[str]
    after_reject: str
    # The site's own subdomains that look like tracking, contacted before consent
    first_party_tracking: list[str] = field(default_factory=list)


@dataclass(frozen=True, slots=True)
class Status:
    kind: Literal["complete", "partial", "stale"]  # complete | partial | stale
    reason: str
    data_age_hours: int | None


def _names(names: list[str]) -> str:
    shown = names[:MAX_NAMED]
    extra = len(names) - len(shown)
    return ", ".join(shown) + (f" and {extra} more" if extra > 0 else "")


def _plural(n: int, word: str) -> str:
    return f"{n} {word}{'' if n == 1 else 's'}"


def _third_party(connections: list[Connection], domain: str, phase: str) -> list[Connection]:
    return [c for c in connections if c.phase == phase and not is_first_party(c.host, domain)]


def _after_reject(outcome: RejectOutcome, persisting: list[str], cmp: str | None = None) -> str:
    if outcome == "no_banner" and cmp:
        # The consent manager's script loaded, but no banner appeared to the automated browser.
        return (
            f"The site loads the {cmp} consent manager, but no banner appeared to the automated "
            "browser, so rejecting cookies could not be tested."
        )
    if outcome == "no_banner":
        return (
            "The automated browser did not detect a consent banner, "
            "so rejecting cookies could not be tested."
        )
    if outcome in ("failed", "not_attempted"):
        return "The cookie banner could not be rejected automatically, so this was not tested."
    if not persisting:
        return "After rejecting cookies, no third-party service was contacted."
    return (
        f"You rejected cookies, but {_plural(len(persisting), 'service')} "
        f"still received data: {_names(persisting)}."
    )


def _origin_phrase(
    connections: list[Connection], domain: str, origin_country: str | None
) -> tuple[str, bool]:
    """Describe where the site's own servers are and whether a non-EU company runs them."""
    if not origin_country:
        return "", False
    first_party = [
        c
        for c in connections
        if c.phase == "pre_consent" and is_first_party(c.host, domain) and c.located
    ]
    non_eu_hosts = [c for c in first_party if c.parent_known and not is_eea(c.parent_country)]
    if non_eu_hosts:
        owners = sorted({c.parent_name or "an unnamed company" for c in non_eu_hosts})
        some = "some of " if len(non_eu_hosts) < len(first_party) else ""
        return (
            f"{some}its own servers are in {country_name(origin_country)} "
            f"but run by {_names(owners)}",
            True,
        )
    if first_party and all(not c.parent_known for c in first_party):
        return f"its own servers are in {country_name(origin_country)} (owner unconfirmed)", False
    return f"its own servers are in {country_name(origin_country)}", False


def build_summary(
    a: DomainAnalysis, connections: list[Connection], origin_country: str | None
) -> Summary:
    pre = _third_party(connections, a.domain, "pre_consent")
    post_hosts = {c.host for c in _third_party(connections, a.domain, "post_reject")}
    hosts = {c.host for c in pre}
    located = {c.host: c for c in pre if c.located}.values()
    non_eu = {c.host: c for c in located if c.parent_known and not is_eea(c.parent_country)}
    eu = {c.host for c in located if c.parent_known and is_eea(c.parent_country)}
    unconfirmed = {c.host for c in located if not c.parent_known}
    persisting = sorted(hosts & post_hosts) if a.reject_outcome == "clicked" else []
    own_tracking = sorted(
        {
            c.host
            for c in connections
            if c.phase == "pre_consent" and is_first_party_tracking(c.host, a.domain)
        }
    )

    if a.grade is None:
        headline = f"{a.domain} could not be graded: no server location was confirmed."
    else:
        where, own_non_eu = _origin_phrase(connections, a.domain, origin_country)
        if non_eu:
            owners = sorted({c.parent_name or "an unnamed company" for c in non_eu.values()})
            tail = (
                f"{_plural(len(non_eu), 'service')} it loads "
                f"belong{'s' if len(non_eu) == 1 else ''} to companies outside the EU "
                f"({_names(owners)})"
            )
            joiner = " and " if own_non_eu else ", but "
            headline = f"{a.domain} is graded {a.grade}: " + (
                f"{where}{joiner}{tail}." if where else f"{tail}."
            )
        elif own_non_eu:
            headline = f"{a.domain} is graded {a.grade}: {where}."
        else:
            tail = "none of the services it loads with a confirmed owner belong to a non-EU company"
            headline = f"{a.domain} is graded {a.grade}: " + (
                f"{where}, and {tail}." if where else f"{tail}."
            )
    return Summary(
        headline=headline,
        contacted=len(hosts),
        eu_owned=len(eu),
        non_eu_owned=len(non_eu),
        unconfirmed_owner=len(unconfirmed),
        approximate=a.approximate,
        unlocated=a.unlocated,
        persisting_count=len(persisting) if a.reject_outcome == "clicked" else None,
        persisting_hosts=persisting,
        after_reject=_after_reject(a.reject_outcome, persisting, a.cmp_name),
        first_party_tracking=own_tracking,
    )


def build_status(a: DomainAnalysis, age_seconds: int | None, stale: bool) -> Status:
    hours = None if age_seconds is None else age_seconds // 3600
    problems = []
    if a.unlocated or a.approximate:
        problems.append(
            f"{_plural(a.unlocated + a.approximate, 'server')} could not be pinned to a city"
        )
    if a.unresolved_parents:
        problems.append(f"{_plural(a.unresolved_parents, 'owner')} could not be identified")
    age = f"Scanned {hours} h ago." if hours is not None else "Scan time unknown."
    if stale:
        return Status("stale", f"This scan is old. {age}", hours)
    if problems:
        return Status("partial", f"{'; '.join(problems).capitalize()}. {age}", hours)
    return Status("complete", age, hours)
