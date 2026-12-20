"""RIPEstat Data API client (RIPE NCC): IP -> ASN/prefix, IP -> geolocation, ASN -> holder."""

import re
from dataclasses import asdict, dataclass
from typing import Any

from app.cache import JsonCache
from app.probe.geo_hints import GeoFix, extract_geo_from_rdns
from app.resilience.http import ResilientClient, UpstreamError

_COUNTRY = re.compile(r"[A-Z]{2}")


@dataclass(frozen=True, slots=True)
class IpInfo:
    ip: str
    asn: int | None
    prefix: str | None
    country: str | None
    city: str | None
    lat: float | None
    lon: float | None
    geo_source: str | None = None


def parse_network_info(payload: dict[str, Any]) -> tuple[int | None, str | None]:
    data = payload.get("data") or {}
    asns = data.get("asns") or []
    try:
        asn = int(asns[0]) if asns else None
    except TypeError, ValueError:
        asn = None
    return asn, data.get("prefix") or None


def parse_geo(payload: dict[str, Any]) -> tuple[str | None, str | None, float | None, float | None]:
    """Pick the most-covering location. RIPEstat's geo is prefix-level: anycast space resolves to
    the registrant's country, not the serving site, which callers must treat as approximate."""
    resources = (payload.get("data") or {}).get("located_resources") or []
    locations = [loc for res in resources for loc in (res.get("locations") or [])]
    if not locations:
        return None, None, None, None
    best = max(locations, key=lambda loc: loc.get("covered_percentage") or 0)
    country = str(best.get("country") or "").upper()
    lat, lon = best.get("latitude"), best.get("longitude")
    if not _COUNTRY.fullmatch(country) or lat is None or lon is None or (lat, lon) == (0, 0):
        # Unknown location (RIPEstat answers "?" / 0,0 for some anycast space): never a value.
        return None, None, None, None
    return country, (best.get("city") or None), float(lat), float(lon)


def parse_geoloc(
    payload: dict[str, Any],
) -> tuple[str | None, str | None, float | None, float | None]:
    """Parse RIPEstat `/geoloc/data.json` (OpenIPMap + active latency geolocation).

    RIPEstat returns `data.located_resources[].locations[]` (matching `maxmind-geo-lite`),
    with a fallback to flat `data.locations[]` for legacy/test payloads. Prefers city-level
    entries with highest coverage over country-only entries.
    """
    data = payload.get("data") or {}
    resources = data.get("located_resources") or []
    locations = [loc for res in resources for loc in (res.get("locations") or [])]
    if not locations:
        locations = data.get("locations") or []
    valid: list[tuple[bool, float, str, str | None, float, float]] = []
    for loc in locations:
        country = str(loc.get("country") or "").upper()
        lat, lon = loc.get("latitude"), loc.get("longitude")
        if not _COUNTRY.fullmatch(country) or lat is None or lon is None or (lat, lon) == (0, 0):
            continue
        city = (loc.get("city") or "").strip() or None
        cov = float(loc.get("covered_percentage") or 0)
        valid.append((city is not None, cov, country, city, float(lat), float(lon)))
    if not valid:
        return None, None, None, None
    _, _, country, city, lat, lon = max(valid, key=lambda item: (item[0], item[1]))
    return country, city, lat, lon


def parse_rdns(payload: dict[str, Any]) -> GeoFix | None:
    """Parse RIPEstat `/reverse-dns-ip/data.json` PTR names into a verified datacenter fix."""
    names = (payload.get("data") or {}).get("result") or []
    for name in names:
        if isinstance(name, str) and (fix := extract_geo_from_rdns(name)) is not None:
            return fix
    return None


class RipeStatClient:
    def __init__(
        self,
        http: ResilientClient,
        cache: JsonCache,
        *,
        sourceapp: str,
        ip_ttl: int,
        asn_ttl: int,
    ) -> None:
        self._http, self._cache = http, cache
        self._sourceapp, self._ip_ttl, self._asn_ttl = sourceapp, ip_ttl, asn_ttl

    async def _call(self, call: str, resource: str) -> dict[str, Any]:
        return await self._http.get_json(
            f"/{call}/data.json", {"resource": resource, "sourceapp": self._sourceapp}
        )

    async def lookup_ip(self, ip: str) -> IpInfo:
        key = f"ripestat:ip:{ip}"
        if (hit := await self._cache.get(key)) is not None:
            return IpInfo(**hit)
        asn, prefix = parse_network_info(await self._call("network-info", ip))
        country, city, lat, lon = parse_geo(await self._call("maxmind-geo-lite", ip))
        geo_source = "maxmind_city" if country and city else "maxmind_country" if country else None
        info = IpInfo(ip, asn, prefix, country, city, lat, lon, geo_source=geo_source)
        await self._cache.set(key, asdict(info), self._ip_ttl)
        return info

    async def lookup_rdns(self, ip: str) -> GeoFix | None:
        """Query RIPEstat `/reverse-dns-ip` for PTR datacenter hints (cached)."""
        key = f"ripestat:rdns:{ip}"
        if (hit := await self._cache.get(key)) is not None:
            return GeoFix(**hit) if hit.get("country") else None
        try:
            payload = await self._call("reverse-dns-ip", ip)
        except UpstreamError:
            return None
        fix = parse_rdns(payload)
        await self._cache.set(key, asdict(fix) if fix else {"country": None}, self._ip_ttl)
        return fix

    async def lookup_geoloc(
        self, ip: str
    ) -> tuple[str | None, str | None, float | None, float | None]:
        """Query RIPEstat `/geoloc` (OpenIPMap active latency geolocation, cached)."""
        key = f"ripestat:geoloc:{ip}"
        if (hit := await self._cache.get(key)) is not None:
            return hit["country"], hit["city"], hit["lat"], hit["lon"]
        try:
            payload = await self._call("geoloc", ip)
        except UpstreamError:
            return None, None, None, None
        country, city, lat, lon = parse_geoloc(payload)
        await self._cache.set(
            key, {"country": country, "city": city, "lat": lat, "lon": lon}, self._ip_ttl
        )
        return country, city, lat, lon

    async def asn_holder(self, asn: int) -> str | None:
        key = f"ripestat:asn:{asn}"
        if (hit := await self._cache.get(key)) is not None:
            return hit["holder"] or None
        try:
            payload = await self._call("as-overview", f"AS{asn}")
        except UpstreamError as exc:
            if exc.status == 404:
                return None
            raise
        holder = ((payload.get("data") or {}).get("holder") or "").strip()
        await self._cache.set(key, {"holder": holder}, self._asn_ttl)
        return holder or None
