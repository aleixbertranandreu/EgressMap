"""RIPEstat Data API client (RIPE NCC): IP -> ASN/prefix, IP -> geolocation, ASN -> holder."""

import re
from dataclasses import asdict, dataclass
from typing import Any

from app.cache import JsonCache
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
        info = IpInfo(ip, asn, prefix, country, city, lat, lon)
        await self._cache.set(key, asdict(info), self._ip_ttl)
        return info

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
