from datetime import UTC, datetime

import pytest

from app.domain.analysis import Connection, analyse, is_first_party, origin_of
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
        conn("site.com", "ES", "ES"),
        conn("static.site.com", "ES", "ES"),
        conn("ads.net", "US", "US"),
        conn("cdn.org", "DE", "US"),
        conn("ads.net", "US", "US", phase="post_reject"),
        conn("site.com", "ES", "ES", phase="post_reject"),
    ]
    clicked = analyse("site.com", "Media", cs, cmp_name="didomi", reject_outcome="clicked")
    assert clicked.pre_consent_third_parties == 2 and clicked.post_reject_persisting == 1
    assert clicked.cloud_act_exposed and clicked.score == round(100 * (1 + 1 + 0 + 0.5) / 4)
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
    # a verdict about where the server is.
    only_approx = [conn("wikipedia.org", "US", None, city=None)]
    a = analyse("wikipedia.org", "Media", only_approx, cmp_name=None, reject_outcome="no_banner")
    assert a.score is None and a.grade is None
    assert a.approximate == 1 and a.unlocated == 0 and "ripestat" in a.incomplete
    assert origin_of("wikipedia.org", only_approx) is None  # no fake origin on the map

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
