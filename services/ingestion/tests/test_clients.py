"""RIPEstat and GLEIF clients against payloads shaped like the real APIs."""

import httpx
import pytest
import respx

from app.cache import JsonCache
from app.clients.gleif import GleifClient, pick_exact
from app.clients.names import holder_candidates, normalize
from app.clients.ripestat import RipeStatClient, parse_geo
from app.resilience.breaker import CircuitBreaker
from app.resilience.http import ResilientClient
from app.resilience.retry import RetryPolicy


class MemoryValkey:
    def __init__(self) -> None:
        self.store: dict[str, str] = {}

    async def get(self, key):
        return self.store.get(key)

    async def set(self, key, value, ex=None):
        self.store[key] = value


def cache() -> JsonCache:
    return JsonCache(MemoryValkey(), enabled=True)  # ty: ignore[invalid-argument-type]


def http(source: str, base: str, **kw) -> ResilientClient:
    async def no_sleep(_s: float) -> None:
        return None

    return ResilientClient(
        source,
        base,
        breaker=CircuitBreaker(source),
        retry=RetryPolicy(max_retries=1, base_seconds=0, cap_seconds=0),
        sleep=no_sleep,
        **kw,
    )


# ---- names --------------------------------------------------------------------------------
def test_holder_parsing_and_normalisation():
    assert holder_candidates("GOOGLE - Google LLC") == ["Google LLC"]
    assert holder_candidates("AMAZON-02 - Amazon.com, Inc.") == ["Amazon.com, Inc."]
    assert holder_candidates("SOLOHANDLE") == ["SOLOHANDLE"]
    # RIPEstat also emits "handle name" with no dash: the remainder is tried first
    assert holder_candidates("HETZNER-AS Hetzner Online GmbH") == [
        "Hetzner Online GmbH",
        "HETZNER-AS Hetzner Online GmbH",
    ]
    assert holder_candidates("OVH OVH SAS")[0] == "OVH SAS"
    assert normalize("Amazon.com, Inc.") == normalize("AMAZON.COM INC") == "amazon com inc"
    assert normalize("Telefónica, S.A.") == "telefonica s a"


# ---- RIPEstat -----------------------------------------------------------------------------
NETWORK = {"status": "ok", "data": {"asns": ["15169"], "prefix": "8.8.8.0/24"}}
GEO = {
    "status": "ok",
    "data": {
        "located_resources": [
            {
                "resource": "8.8.8.8/32",
                "locations": [
                    {"country": "US", "city": "", "latitude": 37.751, "longitude": -97.822,
                     "covered_percentage": 100.0}
                ],
            }
        ]
    },
}  # fmt: skip
OVERVIEW = {"status": "ok", "data": {"holder": "GOOGLE - Google LLC", "announced": True}}


def ripe() -> RipeStatClient:
    return RipeStatClient(
        http("ripestat", "https://stat.ripe.net/data"),
        cache(),
        sourceapp="egressmap-udl",
        ip_ttl=60,
        asn_ttl=60,
    )


@respx.mock
async def test_ripestat_lookup_ip_combines_asn_and_geo_and_caches():
    net = respx.get("https://stat.ripe.net/data/network-info/data.json").mock(
        return_value=httpx.Response(200, json=NETWORK)
    )
    geo = respx.get("https://stat.ripe.net/data/maxmind-geo-lite/data.json").mock(
        return_value=httpx.Response(200, json=GEO)
    )
    client = ripe()
    info = await client.lookup_ip("8.8.8.8")
    assert (info.asn, info.prefix, info.country, info.city) == (15169, "8.8.8.0/24", "US", None)
    assert (info.lat, info.lon) == (37.751, -97.822)
    assert dict(net.calls[0].request.url.params) == {
        "resource": "8.8.8.8",
        "sourceapp": "egressmap-udl",
    }
    assert await client.lookup_ip("8.8.8.8") == info  # served from cache
    assert net.call_count == geo.call_count == 1


@pytest.mark.parametrize(
    "location",
    [
        {"country": "?", "city": "", "latitude": 0.0, "longitude": 0.0, "covered_percentage": 100},
        {"country": "", "city": "", "latitude": 10.0, "longitude": 10.0, "covered_percentage": 100},
        {"country": "US", "city": "", "latitude": 0.0, "longitude": 0.0, "covered_percentage": 100},
        {"country": "US", "city": "", "latitude": None, "longitude": None},
    ],
)
def test_geo_parser_never_returns_placeholder_locations(location):
    payload = {"data": {"located_resources": [{"locations": [location]}]}}
    assert parse_geo(payload) == (None, None, None, None)


def test_geo_parser_prefers_most_covering_location_and_handles_empty():
    payload = {"data": {"located_resources": [{"locations": [
        {"country": "DE", "city": "Berlin", "latitude": 52.5, "longitude": 13.4, "covered_percentage": 20},
        {"country": "FR", "city": "Paris", "latitude": 48.8, "longitude": 2.3, "covered_percentage": 80},
    ]}]}}  # fmt: skip
    assert parse_geo(payload)[:2] == ("FR", "Paris")
    assert parse_geo({"data": {"located_resources": []}}) == (None, None, None, None)


@respx.mock
async def test_ripestat_asn_holder_and_unknown_asn():
    respx.get("https://stat.ripe.net/data/as-overview/data.json").mock(
        side_effect=[httpx.Response(200, json=OVERVIEW), httpx.Response(404)]
    )
    client = ripe()
    assert await client.asn_holder(15169) == "GOOGLE - Google LLC"
    assert await client.asn_holder(64512) is None


# ---- GLEIF --------------------------------------------------------------------------------
def record(lei: str, name: str, *, juris: str = "US-DE", status: str = "ACTIVE", reg="ISSUED"):
    return {
        "id": lei,
        "attributes": {
            "entity": {
                "legalName": {"name": name},
                "jurisdiction": juris,
                "legalAddress": {"country": juris[:2]},
                "status": status,
            },
            "registration": {"status": reg},
        },
    }


def gleif() -> GleifClient:
    return GleifClient(
        http(
            "gleif", "https://api.gleif.org/api/v1", headers={"Accept": "application/vnd.api+json"}
        ),
        cache(),
        ttl=60,
        negative_ttl=60,
    )


def test_exact_matching_rejects_lookalikes_and_inactive_records():
    records = [
        record("A" * 20, "GOOGLE ENERGY LLC"),
        record("B" * 20, "GOOGLE LLC", status="INACTIVE"),
        record("C" * 20, "GOOGLE LLC", reg="LAPSED"),
        record("D" * 20, "GOOGLE LLC"),
    ]
    match = pick_exact(records, "Google LLC")
    assert match is not None and match["id"] == "D" * 20
    assert pick_exact(records[:1], "Google LLC") is None


@respx.mock
async def test_resolves_subsidiary_to_ultimate_parent_jurisdiction():
    respx.get("https://api.gleif.org/api/v1/lei-records").mock(
        return_value=httpx.Response(
            200,
            json={"data": [record("E" * 20, "GOOGLE ENERGY LLC"), record("7ZW8", "GOOGLE LLC")]},
        )
    )
    respx.get("https://api.gleif.org/api/v1/lei-records/7ZW8/ultimate-parent").mock(
        return_value=httpx.Response(
            200, json={"data": record("5493006MHB84DD0ZWV18", "ALPHABET INC.")}
        )
    )
    r = await gleif().resolve("Google LLC")
    assert (r.match, r.lei, r.parent_name, r.parent_country) == (
        "exact",
        "7ZW8",
        "ALPHABET INC.",
        "US",
    )
    assert r.parent_lei == "5493006MHB84DD0ZWV18"


@respx.mock
async def test_entity_without_reported_parent_is_its_own_ultimate_parent():
    respx.get("https://api.gleif.org/api/v1/lei-records").mock(
        return_value=httpx.Response(
            200, json={"data": [record("HETZ", "Hetzner Online GmbH", juris="DE")]}
        )
    )
    respx.get("https://api.gleif.org/api/v1/lei-records/HETZ/ultimate-parent").mock(
        return_value=httpx.Response(404, json={"errors": [{"status": "404"}]})
    )
    r = await gleif().resolve("Hetzner Online GmbH")
    assert (r.parent_lei, r.parent_name, r.parent_country) == ("HETZ", "Hetzner Online GmbH", "DE")


@respx.mock
async def test_ambiguous_name_is_unresolved_never_guessed_and_is_negatively_cached():
    route = respx.get("https://api.gleif.org/api/v1/lei-records").mock(
        return_value=httpx.Response(
            200, json={"data": [record("X" * 20, "CLOUDFLARE CAPABILITY CENTER")]}
        )
    )
    client = gleif()
    assert (await client.resolve("Cloudflare")).match == "unresolved"
    assert (await client.resolve("Cloudflare")).match == "unresolved"
    assert route.call_count == 1


@respx.mock
async def test_alias_resolution_is_labelled_as_such():
    respx.get("https://api.gleif.org/api/v1/lei-records").mock(
        return_value=httpx.Response(200, json={"data": [record("OVH1", "OVH", juris="FR")]})
    )
    respx.get("https://api.gleif.org/api/v1/lei-records/OVH1/ultimate-parent").mock(
        return_value=httpx.Response(404)
    )
    assert (await gleif().resolve("OVH", via_alias=True)).match == "alias"


@respx.mock
async def test_gleif_sends_name_filter_parameter():
    route = respx.get("https://api.gleif.org/api/v1/lei-records").mock(
        return_value=httpx.Response(200, json={"data": []})
    )
    await gleif().resolve("Some Org")
    params = dict(route.calls[0].request.url.params)
    assert params["filter[entity.legalName]"] == "Some Org"
    assert route.calls[0].request.headers["accept"] == "application/vnd.api+json"
    with pytest.raises(KeyError):
        params["filter[fulltext]"]
