from dataclasses import replace
from datetime import UTC, datetime

import pytest

from app.domain.advice import advice_for
from app.domain.analysis import (
    Connection,
    analyse,
    coherence_of,
    domain_score,
    domain_score_pillars,
    is_first_party,
    origin_coords_of,
    origin_of,
    role_of,
)
from app.domain.regions import country_centroid, hq_coords, is_gdpr_adequate, jurisdiction_tier
from app.domain.scoring import Category, classify, grade, shares, sovereignty_score

NOW = datetime(2026, 12, 12, tzinfo=UTC)


def conn(host, country, parent=None, *, phase="pre_consent", asn=1, match="exact", cookies=0, **kw):
    return Connection(
        phase=phase, host=host, ip="1.1.1.1", asn=asn, holder=kw.get("holder", "H"), country=country,
        city=kw.get("city", "City"), lat=kw.get("lat"), lon=kw.get("lon"), requests=1,
        cookies=cookies, initiator=None, lei=None, parent_name=kw.get("parent_name"),
        parent_country=parent, gleif_match=match, scanned_at=NOW,
    )  # fmt: skip


@pytest.mark.parametrize(
    ("physical", "parent", "expected"),
    [
        ("DE", "DE", "EU_SOVEREIGN"),
        ("NO", "IS", "EU_SOVEREIGN"),  # EEA, not only EU
        ("FR", "US", "EU_EDGE_US_PARENT"),
        ("FR", None, "EU_EDGE_UNCONFIRMED"),
        ("US", "DE", "NON_EU_DIRECT"),
        ("GB", "GB", "NON_EU_DIRECT"),  # UK is not EEA (but is GDPR Art. 45 adequate)
        (None, "DE", None),
    ],
)
def test_classification(physical, parent, expected):
    assert classify(physical, parent) == expected


def test_gdpr_adequacy_tiers_and_hq_city_coords():
    assert is_gdpr_adequate("CH") and is_gdpr_adequate("GB") and is_gdpr_adequate("JP")
    assert not is_gdpr_adequate("US") and not is_gdpr_adequate("DE")
    assert jurisdiction_tier("ES") == "eea"
    assert jurisdiction_tier("CH") == "gdpr_adequate"
    assert jurisdiction_tier("US") == "transfer_framework"
    assert jurisdiction_tier("CN") == "third_country"

    # GLEIF real HQ city/region avoids collapsing US companies onto Kansas (-98, 39)
    mv, approx_mv = hq_coords("US", "US-CA", "Mountain View")
    assert mv == (-122.0839, 37.3861) and approx_mv is False
    wa, approx_wa = hq_coords("US", "US-WA", None)
    assert wa == (-122.33, 47.61) and approx_wa is False
    fallback, approx_fb = hq_coords("US", None, None)
    assert fallback == country_centroid("US") and approx_fb is True


def test_score_is_a_traceable_proportion():
    cats: list[Category | None] = [
        "EU_SOVEREIGN", "EU_EDGE_US_PARENT", "NON_EU_DIRECT", "NON_EU_DIRECT",
    ]  # fmt: skip
    assert sovereignty_score(cats) == round(100 * (1.0 + 0.55) / 4)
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
    assert s.eu_edge_unconfirmed == 25
    assert s.legal_eu == 25
    assert shares([(None, "US")]) is None


def test_first_party_is_exact_or_subdomain_not_suffix_lookalike():
    assert is_first_party("static.site.com", "site.com") and is_first_party("site.com", "site.com")
    assert not is_first_party("notsite.com", "site.com")
    assert not is_first_party("site.com.evil.net", "site.com")


def test_service_role_and_coherence_distinguish_cdn_trackers_and_native_sites():
    cdn = conn("cdn.fastly.net", "ES", "US", parent_name="FASTLY, INC.", cookies=0)
    tracker = conn("doubleclick.net", "US", "US", parent_name="ALPHABET INC.", cookies=2)
    pub = conn("uab.cat", "ES", "ES", match="public_eu", parent_name="CSUC")
    assert role_of("site.es", cdn) == "cdn_infra"
    assert role_of("site.es", tracker) == "analytics_tracker"
    assert role_of("udl.cat", pub) == "public_academic"

    # Global US site hosted in US is coherent; EU .es site hosted in US is incoherent
    us_native = conn("openai.com", "US", "US", parent_name="OPENAI")
    eu_offshored = conn("ayuntamiento.es", "US", "US", parent_name="BIG CLOUD INC")
    assert coherence_of("openai.com", "AI", us_native) is True
    assert coherence_of("ayuntamiento.es", "Public", eu_offshored) is False


def test_gdpr_adequate_sites_are_not_penalized_to_zero():
    uk_site = [
        conn("bbc.co.uk", "GB", "GB", parent_name="BBC"),
        conn("static.files.bbci.co.uk", "GB", "GB", parent_name="BBC"),
    ]
    a = analyse("bbc.co.uk", "Media", uk_site, cmp_name=None, reject_outcome="no_banner")
    assert a.score is not None and a.score >= 85 and a.grade in ("A", "S")
    assert a.gdpr_adequate_endpoints == 2

    ch_advice = advice_for("site.es", conn("api.proton.me", "CH", "CH", parent_name="PROTON AG"))
    assert ch_advice is not None and "Art. 45" in ch_advice


def test_coherent_us_native_site_outscores_incoherent_eu_site_and_tracker_heavy_media():
    us_clean = [conn("github.com", "US", "US", parent_name="MICROSOFT CORPORATION")]
    eu_offshore = [conn("servicio.es", "US", "US", parent_name="AMAZON.COM, INC.")]
    s_us = analyse("github.com", "Tech", us_clean, cmp_name=None, reject_outcome="no_banner")
    s_eu = analyse("servicio.es", "Public", eu_offshore, cmp_name=None, reject_outcome="no_banner")
    assert s_us.score is not None and s_eu.score is not None
    assert s_us.score > s_eu.score
    assert s_us.score >= 60  # Honest C-band, never collapsed to F

    # Tracker-heavy media ignoring Reject All drops sharply via the 25% consent pillar
    leaky_media = [
        conn("news.es", "ES", "ES", asn=1, parent_name="RED.ES"),
        conn("doubleclick.net", "US", "US", asn=2, parent_name="ALPHABET INC.", cookies=3),
        conn("connect.facebook.net", "US", "US", asn=3, parent_name="META PLATFORMS", cookies=2),
        conn("criteo.com", "US", "US", asn=4, parent_name="CRITEO", cookies=1),
        conn(
            "doubleclick.net", "US", "US", asn=2, parent_name="ALPHABET INC.", phase="post_reject"
        ),
        conn(
            "connect.facebook.net",
            "US",
            "US",
            asn=3,
            parent_name="META PLATFORMS",
            phase="post_reject",
        ),
    ]
    media = analyse("news.es", "Media", leaky_media, cmp_name="didomi", reject_outcome="clicked")
    assert media.consent_score is not None and media.consent_score < 30
    assert media.score is not None and media.score < 50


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
    assert clicked.cloud_act_exposed and clicked.score is not None
    nobanner = analyse("site.com", "Media", cs[:4], cmp_name=None, reject_outcome="no_banner")
    assert nobanner.post_reject_persisting is None
    # Persisting after reject lowers score compared to clean consent
    assert clicked.score < (nobanner.score or 100)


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
    assert origin_of("s.com", [conn("www.s.com", "ES")]) is None


def test_country_level_fixes_are_reported_but_never_scored():
    only_approx = [conn("wikipedia.org", "US", None, city=None)]
    a = analyse("wikipedia.org", "Media", only_approx, cmp_name=None, reject_outcome="no_banner")
    assert a.score is None and a.grade is None
    assert a.approximate == 1 and a.unlocated == 0 and "ripestat" in a.incomplete
    origin = origin_of("wikipedia.org", only_approx)
    assert origin is not None and origin.precision == "country"
    assert origin_coords_of(origin) == country_centroid("US")

    mixed = [conn("a.es", "ES", "ES"), conn("b.com", "US", "US", city=None)]
    b = analyse("a.es", "Media", mixed, cmp_name=None, reject_outcome="no_banner")
    assert b.score == 100 and b.approximate == 1
    assert b.non_eu_direct_pct == 0


def test_unresolved_owner_on_eu_server_gets_neutral_presumption_not_cloud_act_penalty():
    unresolved = conn("a.es", "ES", "US", match="unresolved")
    a = analyse("a.es", "Media", [unresolved], cmp_name=None, reject_outcome="no_banner")
    assert unresolved.category == "EU_EDGE_UNCONFIRMED"
    assert a.anycast_illusion_pct == 0 and a.eu_edge_unconfirmed_pct == 100
    assert not a.cloud_act_exposed
    # Neutral EU presumption (0.78 * 75% + 1.0 * 25% = 84) instead of punitive 50
    assert a.score == 84 and a.grade == "B"


def test_precision_city_country_or_none():
    assert conn("a.com", "DE", city="Berlin", lat=52.5, lon=13.4).precision == "city"
    assert conn("a2.com", "DE", city="Berlin").precision == "none"
    assert conn("b.com", "US", city=None).precision == "country"
    assert conn("c.com", None, city=None).precision == "none"
    assert conn("d.com", "ZZ", city=None).precision == "none"


def test_country_centroid_lookup_is_case_insensitive():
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


def test_domain_score_deduplicates_providers_and_rewards_clean_eu_cdn_mix():
    # Five subdomains of the same US provider still count once
    cons = [
        _owned("site.es", "ES", "RED.ES", "ES"),
        _owned("a.usercentrics.eu", "US", "ALPHABET INC.", "US"),
        _owned("b.usercentrics.eu", "US", "ALPHABET INC.", "US"),
        _owned("c.usercentrics.eu", "US", "ALPHABET INC.", "US"),
    ]
    pillars = domain_score_pillars("site.es", cons, sector="Public")
    assert pillars is not None and pillars.infrastructure == 100 and pillars.consent == 100
    assert domain_score("site.es", cons, sector="Public") == pillars.total

    mixed = [
        _owned("site.es", "ES", "RED.ES", "ES"),
        _owned("analytics.eu", "SE", "ELASTX AB", "SE"),
        _owned("cdn.fastly.net", "ES", "FASTLY, INC.", "US"),
    ]
    # EU host (100) + EU provider (1.0 w=1.0) + cookieless Fastly EU edge CDN (0.62 w=0.7) + clean consent (100)
    score_mixed = domain_score("site.es", mixed, sector="Media")
    assert score_mixed is not None and 90 <= score_mixed <= 96


def test_public_eu_operator_counts_as_confirmed_sovereign():
    c = replace(conn("uab.cat", "ES", "ES", match="public_eu"), parent_name="CSUC")
    assert c.parent_known and c.category == "EU_SOVEREIGN"


def test_own_tracking_hosts_count_in_the_consent_pillar():
    base = [conn("shop.com", "ES", "ES", asn=1), conn("img.shop.com", "ES", "ES", asn=1)]
    tracked = [*base, conn("adtk-eu.shop.com", "IE", "US", asn=2)]
    renamed = [*base, conn("static-eu.shop.com", "IE", "US", asn=2)]

    clean = domain_score_pillars("shop.com", renamed, sector="Retail", reject_outcome="no_banner")
    own = domain_score_pillars("shop.com", tracked, sector="Retail", reject_outcome="no_banner")
    assert clean is not None and own is not None
    # Same servers and owners: only the tracking name differs, and only consent moves.
    assert clean.consent == 100
    assert own.consent == 100 - 12 - 15  # one pre-consent tracker, no banner detected
    assert own.infrastructure == clean.infrastructure
    assert own.total < clean.total


def test_own_tracking_still_contacted_after_reject_counts_as_persisting():
    pre = [conn("shop.com", "ES", "ES", asn=1), conn("pixel.shop.com", "ES", "ES", asn=1)]
    stopped = analyse(
        "shop.com", "Retail", [*pre, conn("shop.com", "ES", "ES", asn=1, phase="post_reject")],
        cmp_name="didomi", reject_outcome="clicked",
    )  # fmt: skip
    persists = analyse(
        "shop.com", "Retail",
        [*pre, conn("shop.com", "ES", "ES", asn=1, phase="post_reject"),
         conn("pixel.shop.com", "ES", "ES", asn=1, phase="post_reject")],
        cmp_name="didomi", reject_outcome="clicked",
    )  # fmt: skip
    assert stopped.score is not None and persists.score is not None
    assert persists.score < stopped.score


def test_cmp_hosts_exempt_and_cookieless_cdn_penalized_softly_after_reject():
    # A clean university site using OneTrust + cookieless Google Fonts should keep a high consent
    # score after clicking "Reject all" instead of collapsing to 0 like an adtech-heavy site.
    base_pre = [
        conn("udl.cat", "ES", "ES", asn=766, parent_name="Red.es"),
        conn("cdn.cookielaw.org", "ES", "US", asn=13335, parent_name="Cloudflare, Inc."),
        conn("fonts.gstatic.com", "IT", "US", asn=15169, parent_name="Alphabet Inc."),
    ]
    base_post = [
        conn("udl.cat", "ES", "ES", asn=766, parent_name="Red.es", phase="post_reject"),
        conn(
            "cdn.cookielaw.org",
            "ES",
            "US",
            asn=13335,
            parent_name="Cloudflare, Inc.",
            phase="post_reject",
        ),
        conn(
            "fonts.gstatic.com",
            "IT",
            "US",
            asn=15169,
            parent_name="Alphabet Inc.",
            phase="post_reject",
        ),
    ]
    clean_uni = analyse(
        "udl.cat",
        "Education",
        [*base_pre, *base_post],
        cmp_name="onetrust",
        reject_outcome="clicked",
    )
    assert clean_uni.consent_score == 95  # CMP exempt (0), cookieless CDN soft (-5)
    assert clean_uni.score is not None and clean_uni.score >= 80

    # Compare against an adtech tracker persisting after Reject all -> heavy consent drop
    leaky_media = analyse(
        "news.es",
        "Media",
        [
            conn("news.es", "ES", "ES", asn=1),
            conn("doubleclick.net", "DE", "US", asn=15169, parent_name="Alphabet Inc.", cookies=2),
            conn("criteo.com", "FR", "US", asn=2, parent_name="Criteo", cookies=1),
            conn("news.es", "ES", "ES", asn=1, phase="post_reject"),
            conn(
                "doubleclick.net",
                "DE",
                "US",
                asn=15169,
                parent_name="Alphabet Inc.",
                phase="post_reject",
            ),
            conn("criteo.com", "FR", "US", asn=2, parent_name="Criteo", phase="post_reject"),
        ],
        cmp_name="onetrust",
        reject_outcome="clicked",
    )
    assert leaky_media.consent_score is not None and clean_uni.consent_score is not None
    assert leaky_media.consent_score < 30
    assert clean_uni.score > (leaky_media.score or 0) + 25


def test_a_loaded_consent_manager_without_a_banner_is_named():
    from app.domain.labels import build_summary

    cons = [conn("news.es", "ES", "ES"), conn("ads.net", "US", "US", asn=2, cookies=1)]
    a = analyse("news.es", "Media", cons, cmp_name="didomi", reject_outcome="no_banner")
    s = build_summary(a, cons, "ES")
    assert "didomi consent manager" in s.after_reject and "could not be tested" in s.after_reject
