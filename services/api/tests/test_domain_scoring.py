from dataclasses import replace
from datetime import UTC, datetime

import pytest

from app.domain.analysis import (
    Connection,
    analyse,
    domain_score,
    is_first_party,
    origin_coords_of,
    origin_of,
)
from app.domain.regions import country_centroid
from app.domain.scoring import Category, classify, grade, shares, sovereignty_score

NOW = datetime(2026, 12, 12, tzinfo=UTC)


def conn(host, country, parent=None, *, phase="pre_consent", asn=1, match="exact", cookies=0, **kw):
    return Connection(
        phase=phase, host=host, ip="1.1.1.1", asn=asn, holder="H", country=country, city=kw.get("city", "City"),
        lat=kw.get("lat"), lon=kw.get("lon"), requests=1, cookies=cookies, initiator=None,
        lei=None, parent_name=None, parent_country=parent, gleif_match=match, scanned_at=NOW,
    )  # fmt: skip


@pytest.mark.parametrize(
    ("physical", "parent", "expected"),
    [
        ("DE", "DE", "EU_SOVEREIGN"),
        ("NO", "IS", "EU_SOVEREIGN"),  # EEA, not only EU
        ("FR", "US", "EU_EDGE_US_PARENT"),
        (
            "FR",
            None,
            "EU_EDGE_UNCONFIRMED",
        ),  # unresolved owner: neither sovereign nor "US-controlled"
        ("US", "DE", "NON_EU_DIRECT"),
        ("GB", "GB", "NON_EU_DIRECT"),  # UK is not EEA
        (None, "DE", None),  # unknown location: no claim
    ],
)
def test_classification(physical, parent, expected):
    assert classify(physical, parent) == expected


def test_score_is_a_traceable_proportion():
    cats: list[Category | None] = [
        "EU_SOVEREIGN", "EU_EDGE_US_PARENT", "NON_EU_DIRECT", "NON_EU_DIRECT",
    ]  # fmt: skip
    assert sovereignty_score(cats) == round(100 * (1 + 0.5) / 4)  # 38
    assert sovereignty_score(["EU_SOVEREIGN"] * 3) == 100
    assert sovereignty_score(["NON_EU_DIRECT"]) == 0


def test_unlocated_endpoints_are_excluded_not_scored_as_bad():
    assert sovereignty_score(["EU_SOVEREIGN", None, None]) == 100
    assert sovereignty_score([None]) is None and sovereignty_score([]) is None


@pytest.mark.parametrize(
    ("value", "letter"),
    [
        (100, "S"),
        (95, "S"),
        (94, "A"),
        (85, "A"),
        (70, "B"),
        (55, "C"),
        (35, "D"),
        (34, "F"),
        (0, "F"),
    ],
)
def test_grade_boundaries(value, letter):
    assert grade(value) == letter


def test_shares_separate_physical_from_legal():
    s = shares([("DE", "DE"), ("DE", "US"), ("US", "US"), ("FR", None)])
    assert s is not None
    assert (s.physical_eu, s.eu_sovereign, s.anycast_illusion, s.non_eu_direct) == (75, 25, 25, 25)
    assert s.eu_edge_unconfirmed == 25  # an unresolved owner is not counted as US control
    assert s.legal_eu == 25  # only the known EEA parent counts as legal EU
    assert shares([(None, "US")]) is None


def test_first_party_is_exact_or_subdomain_not_suffix_lookalike():
    assert is_first_party("static.site.com", "site.com") and is_first_party("site.com", "site.com")
    assert not is_first_party("notsite.com", "site.com")
    assert not is_first_party("site.com.evil.net", "site.com")


def test_analysis_counts_third_parties_and_persistence_only_when_reject_was_evaluated():
    cs = [
        conn("site.com", "ES", "ES", asn=1),
        conn("static.site.com", "ES", "ES", asn=1),
        conn("ads.net", "US", "US", asn=2),
        conn("cdn.org", "DE", "US", asn=3),
        conn("ads.net", "US", "US", asn=2, phase="post_reject"),
        conn("site.com", "ES", "ES", asn=1, phase="post_reject"),
    ]
    clicked = analyse("site.com", "Media", cs, cmp_name="didomi", reject_outcome="clicked")
    assert clicked.pre_consent_third_parties == 2 and clicked.post_reject_persisting == 1
    assert clicked.cloud_act_exposed and clicked.score == round(100 * (0.5 * 1.0 + 0.5 * 0.25))
    nobanner = analyse("site.com", "Media", cs[:4], cmp_name=None, reject_outcome="no_banner")
    assert nobanner.post_reject_persisting is None  # not measured, so not claimed


def test_missing_data_is_reported_as_incomplete_sources():
    a = analyse(
        "s.com",
        "Media",
        [conn("s.com", "ES", "ES"), conn("x.net", None, asn=None), conn("y.net", "US", None, asn=7, match="unresolved")],
        cmp_name=None,
        reject_outcome="no_banner",
    )  # fmt: skip
    assert a.incomplete == ["ripestat", "gleif"] and a.unlocated == 1 and a.unresolved_parents == 1


def test_cloud_act_requires_gleif_evidence():
    unresolved = conn("a.net", "US", "US", match="unresolved")
    assert not analyse(
        "s.com", "M", [unresolved], cmp_name=None, reject_outcome="no_banner"
    ).cloud_act_exposed


def test_origin_is_the_located_apex_or_www_endpoint():
    cs = [conn("cdn.s.com", "US", lat=1.0, lon=2.0), conn("www.s.com", "ES", lat=40.0, lon=-3.0)]
    origin = origin_of("s.com", cs)
    assert origin is not None and origin.host == "www.s.com"
    assert origin_of("s.com", [conn("www.s.com", "ES")]) is None  # no coordinates: unknown


def test_country_level_fixes_are_reported_but_never_scored():
    # Wikimedia-style case: only fix is the registered country (no city), so it must not become
    # a verdict about where the server is, while the map can still place an approximate marker.
    only_approx = [conn("wikipedia.org", "US", None, city=None)]
    a = analyse("wikipedia.org", "Media", only_approx, cmp_name=None, reject_outcome="no_banner")
    assert a.score is None and a.grade is None
    assert a.approximate == 1 and a.unlocated == 0 and "ripestat" in a.incomplete
    origin = origin_of("wikipedia.org", only_approx)
    assert origin is not None and origin.precision == "country"
    assert origin_coords_of(origin) == country_centroid("US")

    mixed = [conn("a.es", "ES", "ES"), conn("b.com", "US", "US", city=None)]
    b = analyse("a.es", "Media", mixed, cmp_name=None, reject_outcome="no_banner")
    assert b.score == 100 and b.approximate == 1  # the approximate endpoint changes nothing
    assert b.non_eu_direct_pct == 0


def test_unresolved_owner_is_not_reported_as_us_control():
    # GLEIF never resolved this holder: even if a country were stored, it must not be used.
    unresolved = conn("a.es", "ES", "US", match="unresolved")
    a = analyse("a.es", "Media", [unresolved], cmp_name=None, reject_outcome="no_banner")
    assert unresolved.category == "EU_EDGE_UNCONFIRMED"
    assert a.anycast_illusion_pct == 0 and a.eu_edge_unconfirmed_pct == 100
    assert a.score == 50 and not a.cloud_act_exposed


def test_precision_city_country_or_none():
    assert conn("a.com", "DE", city="Berlin", lat=52.5, lon=13.4).precision == "city"
    assert conn("a2.com", "DE", city="Berlin").precision == "none"  # city but no coordinates
    assert conn("b.com", "US", city=None).precision == "country"  # registered-country fallback
    assert conn("c.com", None, city=None).precision == "none"
    assert conn("d.com", "ZZ", city=None).precision == "none"  # no centroid: nothing to draw


def test_country_centroid_lookup_is_case_insensitive():
    from app.domain.regions import country_centroid

    assert country_centroid("us") == country_centroid("US") is not None
    assert country_centroid(None) is None


def _analysis(connections, outcome="clicked"):
    return analyse("site.es", "Media", connections, cmp_name="x", reject_outcome=outcome)


def _owned(host, country, parent, parent_country, *, phase="pre_consent"):
    c = conn(host, country, parent_country, phase=phase, lat=1.0, lon=1.0)
    return replace(c, parent_name=parent)


def test_summary_names_non_eu_owners_and_persisting_hosts():
    from app.domain.labels import build_summary

    cons = [
        _owned("site.es", "ES", "RED.ES", "ES"),
        _owned("connect.facebook.net", "ES", "META PLATFORMS, INC.", "US"),
        _owned("connect.facebook.net", "ES", "META PLATFORMS, INC.", "US", phase="post_reject"),
    ]
    s = build_summary(_analysis(cons), cons, "ES")
    assert (
        s.non_eu_owned == 1 and s.contacted == 1 and s.persisting_hosts == ["connect.facebook.net"]
    )
    assert "META PLATFORMS, INC." in s.headline and "Spain" in s.headline
    assert s.after_reject.startswith("You rejected cookies, but 1 service still received data")


def test_summary_does_not_claim_a_reject_test_without_one():
    from app.domain.labels import build_summary

    cons = [_owned("site.es", "ES", "RED.ES", "ES")]
    s = build_summary(_analysis(cons, "no_banner"), cons, "ES")
    assert s.persisting_count is None and "could not be tested" in s.after_reject


def test_status_reports_partial_and_stale_in_plain_words():
    from app.domain.labels import build_status

    cons = [conn("x.com", "US", city=None)]
    partial = build_status(_analysis(cons), 3600 * 5, stale=False)
    assert partial.kind == "partial" and "pinned to a city" in partial.reason
    assert build_status(_analysis(cons), 3600 * 50, stale=True).kind == "stale"


def test_summary_mentions_non_eu_operator_when_first_party_runs_on_us_cdn():
    from app.domain.labels import build_summary

    cons = [_owned("site.es", "ES", "AKAMAI TECHNOLOGIES, INC.", "US")]
    s = build_summary(_analysis(cons), cons, "ES")
    assert "AKAMAI TECHNOLOGIES, INC." in s.headline
    assert "none of the services" not in s.headline


def test_domain_score_balances_first_party_and_deduplicates_third_party_providers():
    # Five subdomains of the same US provider count once, not 5x; clean EU third party + US
    # edge provider leaves a sovereign site in the A band (88).
    cons = [
        _owned("site.es", "ES", "RED.ES", "ES"),
        _owned("a.usercentrics.eu", "US", "ALPHABET INC.", "US"),
        _owned("b.usercentrics.eu", "US", "ALPHABET INC.", "US"),
        _owned("c.usercentrics.eu", "US", "ALPHABET INC.", "US"),
    ]
    assert domain_score("site.es", cons) == 50  # 50% * 1.0 + 50% * 0.0

    mixed = [
        _owned("site.es", "ES", "RED.ES", "ES"),
        _owned("analytics.eu", "SE", "ELASTX AB", "SE"),
        _owned("cdn.fastly.net", "ES", "FASTLY, INC.", "US"),
    ]
    assert domain_score("site.es", mixed) == 88  # 50% * 1.0 + 50% * 0.75 -> Grade A


def test_public_eu_operator_counts_as_confirmed_sovereign():
    c = replace(conn("uab.cat", "ES", "ES", match="public_eu"), parent_name="CSUC")
    assert c.parent_known and c.category == "EU_SOVEREIGN"
