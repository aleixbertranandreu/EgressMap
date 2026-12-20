"""Tests for visitor geolocation (/analytics/viewer) without touching live RIPEstat."""

import httpx
import pytest
import respx

from app.cache import JsonCache
from app.config import Settings
from app.services.viewer import resolve_viewer_location


class _MemCache(JsonCache):
    def __init__(self) -> None:
        self._store: dict[str, dict] = {}
        self.enabled = True

    async def get(self, key: str):
        return self._store.get(key)

    async def set(self, key: str, value, ttl: int) -> None:
        self._store[key] = value


def _settings(*, egress: bool = False) -> Settings:
    return Settings(
        jwt_secret_key="test-secret-test-secret-test-secret-123",
        viewer_resolve_local_egress=egress,
    )


@pytest.mark.parametrize("ip", ["127.0.0.1", "172.18.0.1", "10.0.0.5", "192.168.1.42", "bad"])
async def test_private_or_invalid_ips_skip_upstream_and_return_local(ip: str):
    cache = _MemCache()
    loc = await resolve_viewer_location(ip, cache, _settings())
    assert loc.source == "local" and loc.coords is None and loc.approximate is True
    assert cache._store == {}


async def test_public_ip_resolves_city_and_caches_under_hmac_key():
    cache = _MemCache()
    with respx.mock(base_url="https://stat.ripe.net/data") as mock:
        route = mock.get("/maxmind-geo-lite/data.json").mock(
            return_value=httpx.Response(
                200,
                json={
                    "data": {
                        "located_resources": [
                            {
                                "locations": [
                                    {
                                        "country": "ES",
                                        "city": "Lleida",
                                        "latitude": 41.617,
                                        "longitude": 0.62,
                                        "covered_percentage": 100,
                                    }
                                ]
                            }
                        ]
                    }
                },
            )
        )
        first = await resolve_viewer_location("83.40.10.1", cache, _settings())
        second = await resolve_viewer_location("83.40.10.1", cache, _settings())

    assert route.call_count == 1
    assert first == second
    assert first.source == "ip" and first.city == "Lleida" and first.country == "ES"
    assert first.coords == (0.62, 41.617) and first.approximate is False
    assert all("83.40.10.1" not in k for k in cache._store)


async def test_public_ip_falls_back_to_country_centroid_and_degrades_on_error():
    cache = _MemCache()
    with respx.mock(base_url="https://stat.ripe.net/data") as mock:
        mock.get("/maxmind-geo-lite/data.json").mock(
            return_value=httpx.Response(
                200,
                json={
                    "data": {
                        "located_resources": [
                            {
                                "locations": [
                                    {
                                        "country": "FR",
                                        "city": "",
                                        "latitude": 46.0,
                                        "longitude": 2.0,
                                        "covered_percentage": 100,
                                    }
                                ]
                            }
                        ]
                    }
                },
            )
        )
        country_only = await resolve_viewer_location("80.10.10.1", cache, _settings())

    assert country_only.source == "ip" and country_only.country == "FR"
    assert country_only.approximate is True and country_only.coords is not None

    with respx.mock(base_url="https://stat.ripe.net/data") as mock:
        mock.get("/maxmind-geo-lite/data.json").mock(return_value=httpx.Response(503))
        down = await resolve_viewer_location("80.10.10.2", _MemCache(), _settings())

    assert down.source == "local" and down.coords is None


async def test_private_caller_starts_from_the_deployments_egress_ip():
    cache = _MemCache()
    settings = _settings(egress=True)
    with respx.mock(base_url="https://stat.ripe.net/data") as mock:
        mine = mock.get("/whats-my-ip/data.json").mock(
            return_value=httpx.Response(200, json={"data": {"ip": "83.40.10.1"}})
        )
        geo = mock.get("/maxmind-geo-lite/data.json").mock(
            return_value=httpx.Response(
                200,
                json={
                    "data": {
                        "located_resources": [
                            {
                                "locations": [
                                    {
                                        "country": "ES",
                                        "city": "Lleida",
                                        "latitude": 41.617,
                                        "longitude": 0.62,
                                        "covered_percentage": 100,
                                    }
                                ]
                            }
                        ]
                    }
                },
            )
        )
        first = await resolve_viewer_location("172.18.0.1", cache, settings)
        second = await resolve_viewer_location("192.168.1.42", cache, settings)

    assert mine.call_count == 1 and geo.call_count == 1
    assert first == second
    assert first.source == "network" and first.city == "Lleida"
    assert first.approximate is True and first.coords == (0.62, 41.617)
    assert all(
        "83.40.10.1" not in str(v) or k == "analytics:viewer:egress"
        for k, v in cache._store.items()
    )


async def test_egress_lookup_failure_degrades_to_local():
    cache = _MemCache()
    settings = _settings(egress=True)
    with respx.mock(base_url="https://stat.ripe.net/data") as mock:
        mock.get("/whats-my-ip/data.json").mock(return_value=httpx.Response(503))
        loc = await resolve_viewer_location("10.0.0.5", cache, settings)
    assert loc.source == "local" and loc.coords is None
    assert cache._store == {}
