"""Analytics endpoints against real CockroachDB + Valkey with rows inserted as test fixtures."""

from datetime import UTC, date, datetime, timedelta

import pytest
from egressmap_db.models import Asn, Domain, GleifEntity, Scan, ScanObservation
from sqlalchemy import text


def obs(domain, phase, host, ip, asn, country, lat, lon, *, bucket=None, requests=1, cookies=0):
    return ScanObservation(
        domain=domain, scan_bucket_date=bucket or date.today(), phase=phase, target_domain=host,
        ip=ip, asn=asn, physical_country=country, physical_city="City", lat=lat, lon=lon,
        requests=requests, cookies_set=cookies, scanned_at=datetime.now(UTC),
    )  # fmt: skip


@pytest.fixture
async def data(live_app):
    async with live_app.state.session_factory.begin() as db:
        for t in ("scan_observations", "scans", "gleif_entities", "asns", "domains"):
            await db.execute(text(f"DELETE FROM {t}"))  # noqa: S608
        db.add_all(
            [
                Domain(domain="good.es", sector="Public"),
                Domain(domain="bad.com", sector="Media"),
                Domain(domain="pending.org", sector="Media"),
            ]
        )
        db.add_all(
            [
                Asn(asn=1, holder="EUHOST - Euro Host GmbH", holder_key="euhost - euro host gmbh"),
                Asn(
                    asn=2, holder="BIGCLOUD - Big Cloud Inc", holder_key="bigcloud - big cloud inc"
                ),
            ]
        )
        db.add_all(
            [
                GleifEntity(holder_key="euhost - euro host gmbh", match="exact", lei="L" * 20,
                            parent_name="EURO HOST GMBH", parent_country="DE"),
                GleifEntity(holder_key="bigcloud - big cloud inc", match="exact",
                            parent_name="BIG CLOUD INC", parent_country="US",
                            parent_city="Seattle", parent_region="US-WA"),
            ]
        )  # fmt: skip
        await db.flush()
        today = date.today()
        db.add_all(
            [
                Scan(domain="good.es", scan_bucket_date=today, status="ok", cmp_name=None, reject_outcome="no_banner"),
                Scan(domain="bad.com", scan_bucket_date=today, status="ok", cmp_name="didomi", reject_outcome="clicked"),
                Scan(domain="bad.com", scan_bucket_date=today - timedelta(days=3), status="ok", cmp_name="didomi", reject_outcome="clicked"),
                Scan(domain="pending.org", scan_bucket_date=today, status="failed", reject_outcome="failed", error="timeout"),
            ]
        )  # fmt: skip
        await db.flush()
        db.add_all(
            [
                obs("good.es", "pre_consent", "good.es", "1.1.1.1", 1, "DE", 50.1, 8.7),
                obs("bad.com", "pre_consent", "www.bad.com", "2.2.2.2", 2, "US", 37.0, -122.0),
                obs("bad.com", "pre_consent", "trk.eu-cdn.fr", "1.1.1.2", 1, "FR", 48.8, 2.3, cookies=2),
                obs("bad.com", "pre_consent", "mystery.net", "9.9.9.9", None, None, None, None),
                obs("bad.com", "post_reject", "trk.eu-cdn.fr", "1.1.1.2", 1, "FR", 48.8, 2.3),
                obs("bad.com", "pre_consent", "www.bad.com", "2.2.2.2", 2, "US", 37.0, -122.0,
                    bucket=today - timedelta(days=3)),
            ]
        )  # fmt: skip
    return live_app


async def test_empty_platform_reports_no_data_honestly(live_app, api):
    async with live_app.state.session_factory.begin() as db:
        for t in ("scan_observations", "scans", "gleif_entities", "asns", "domains"):
            await db.execute(text(f"DELETE FROM {t}"))  # noqa: S608
    await live_app.state.cache.invalidate_prefix("analytics:")
    body = (await api.get("/analytics/summary")).json()
    assert body["totalDomains"] == 0 and body["avgScore"] is None and body["stale"] is True
    assert (await api.get("/analytics/domains")).json() == []
    assert (await api.get("/analytics/domains/never.es/map")).status_code == 404


async def test_summary_counts_only_scanned_domains(data, api):
    body = (await api.get("/analytics/summary")).json()
    assert (body["totalDomains"], body["scannedDomains"]) == (3, 2)
    # good.es = 100 (EU sovereign + clean consent);
    # bad.com = 35% * 0.55 (coherent US native first-party) + 40% * 1.0 (EU third party)
    #           + 25% * 0.60 (pre-consent cookies + post-reject persistence) = 74
    assert body["avgScore"] == round((100 + 74) / 2)
    assert body["stale"] is False and body["dataAgeSeconds"] < 60
    assert "ripestat" in body["incompleteSources"]  # mystery.net could not be located


async def test_ranking_filters_pagination_and_total_header(data, api):
    r = await api.get("/analytics/domains?limit=1&sort=score")
    assert [d["domain"] for d in r.json()] == ["good.es"] and r.headers["X-Total-Count"] == "2"
    assert [d["domain"] for d in (await api.get("/analytics/domains?sector=Media")).json()] == [
        "bad.com"
    ]
    assert [d["domain"] for d in (await api.get("/analytics/domains?grade=S")).json()] == [
        "good.es"
    ]
    assert (await api.get("/analytics/domains?q=BAD")).json()[0]["domain"] == "bad.com"
    assert (await api.get("/analytics/domains?grade=Z")).status_code == 422


async def test_ranking_row_exposes_measured_consent_fields(data, api):
    row = next(d for d in (await api.get("/analytics/domains")).json() if d["domain"] == "bad.com")
    assert row["cloudActExposed"] is True and row["rejectOutcome"] == "clicked"
    assert row["preConsentThirdParties"] == 2 and row["postRejectPersisting"] == 1
    good = next(d for d in (await api.get("/analytics/domains")).json() if d["domain"] == "good.es")
    assert good["postRejectPersisting"] is None  # no banner: not measured, not zero


async def test_dossier_has_arcs_breakdown_and_only_located_connections(data, api):
    d = (await api.get("/analytics/domains/bad.com/map")).json()
    assert d["originCountry"] == "US" and d["originCoords"] == [-122.0, 37.0]
    assert d["breakdown"]["locatedEndpoints"] == 2 and d["breakdown"]["unlocatedEndpoints"] == 1
    assert {a["targetDomain"] for a in d["arcs"]} == {
        "www.bad.com",
        "trk.eu-cdn.fr",
    }  # no mystery.net
    us = next(a for a in d["arcs"] if a["targetDomain"] == "www.bad.com")
    assert (
        us["category"] == "NON_EU_DIRECT"
        and us["legalParent"] == "BIG CLOUD INC"
        and us["asn"] == "AS2"
    )
    assert d["breakdown"]["formula"]
    assert d["incompleteSources"] == ["ripestat"]
    assert {a["precision"] for a in d["arcs"]} == {"city"}
    assert us["ownerCountry"] == "US" and us["ownerCity"] == "Seattle"
    assert us["ownerCoords"] == [-122.3321, 47.6062] and us["ownerCoordsApproximate"] is False
    assert d["breakdown"]["infrastructureScore"] == 55
    assert d["breakdown"]["thirdPartyScore"] == 100
    assert d["breakdown"]["consentScore"] == 60
    assert [u["host"] for u in d["unlocated"]] == ["mystery.net"]  # reported, not hidden


async def test_dossier_validates_and_404s(data, api):
    assert (await api.get("/analytics/domains/not_a_domain/map")).status_code == 422
    r = await api.get("/analytics/domains/pending.org/map")  # only a failed scan exists
    assert r.status_code == 404 and r.json()["error"]["code"] == "NOT_SCANNED"


async def test_anycast_gap_and_trends(data, api):
    gap = (await api.get("/analytics/correlation/anycast-gap")).json()
    media = next(p for p in gap["points"] if p["sector"] == "Media")
    assert media["gapPct"] == media["physicalEuPct"] - media["legalEuPct"]
    trends = (await api.get("/analytics/trends?days=30")).json()
    assert [p["date"] for p in trends["points"]] == sorted(p["date"] for p in trends["points"])
    assert len(trends["points"]) == 2


async def test_concentration_groups_by_gleif_parent_and_jurisdiction(data, api):
    body = (await api.get("/analytics/concentration")).json()
    assert body["phase"] == "pre_consent"
    ops = {o["label"]: o for o in body["operators"]}
    assert ops["EURO HOST GMBH"]["domains"] == 2 and ops["EURO HOST GMBH"]["eu"] is True
    assert ops["BIG CLOUD INC"]["confirmed"] is True and ops["BIG CLOUD INC"]["eu"] is False
    countries = {c["key"]: c for c in body["countries"]}
    assert set(countries) == {"DE", "US"}
    assert body["euSharePct"] + body["nonEuSharePct"] + body["unconfirmedSharePct"] == 100.0
    post = (await api.get("/analytics/concentration?phase=post_reject")).json()
    assert [o["label"] for o in post["operators"]] == ["EURO HOST GMBH"]
    assert (await api.get("/analytics/concentration?phase=nope")).status_code == 422


async def test_flows_fold_contacts_into_origin_to_server_edges(data, api):
    body = (await api.get("/analytics/flows")).json()
    assert body["phase"] == "pre_consent" and body["connections"] >= len(body["edges"]) > 0
    for edge in body["edges"]:
        assert edge["sourceCoords"] != edge["targetCoords"]
        assert edge["requests"] > 0 and edge["domains"] >= 1
        assert edge["category"] in {
            "EU_SOVEREIGN",
            "EU_EDGE_US_PARENT",
            "EU_EDGE_UNCONFIRMED",
            "NON_EU_DIRECT",
        }
    ranks = [(-e["domains"], -e["requests"]) for e in body["edges"]]
    assert ranks == sorted(ranks)
    assert len((await api.get("/analytics/flows?limit=1")).json()["edges"]) == 1
    assert (await api.get("/analytics/flows?phase=nope")).status_code == 422


async def test_responses_are_cached_and_invalidated(data, api):
    await api.get("/analytics/summary")
    assert await data.state.cache._client.exists("analytics:summary") == 1
    assert await data.state.cache.invalidate_prefix("analytics:") >= 1
    assert await data.state.cache._client.exists("analytics:summary") == 0


async def test_raw_observations_are_admin_only_filtered_and_paginated(data, api, admin_headers):
    assert (await api.get("/admin/raw/observations")).status_code == 401
    r = await api.get(
        "/admin/raw/observations?domain=bad.com&phase=pre_consent&limit=2", headers=admin_headers
    )
    assert r.status_code == 200 and r.headers["x-total-count"] == "4" and len(r.json()) == 2
    row = next(
        o
        for o in (await api.get("/admin/raw/observations?limit=50", headers=admin_headers)).json()
        if o["host"] == "trk.eu-cdn.fr"
    )
    assert row["asnHolder"].startswith("EUHOST") and row["legalParent"] == "EURO HOST GMBH"
