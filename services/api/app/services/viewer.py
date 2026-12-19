"""Geolocate the requesting visitor's public IP via RIPEstat so the map can show the first hop.

Raw IPs are never persisted: the Valkey cache is keyed by a truncated HMAC digest. A caller on a
private or loopback address (local Docker, a LAN) shares the deployment's network, so with
`viewer_resolve_local_egress` its location is the deployment's own public egress IP, asked of
RIPEstat `whats-my-ip` and reported as `source="network"`; otherwise it is `source="local"`.
"""

import hashlib
import hmac
import ipaddress
import re

import httpx
import structlog

from app.cache import JsonCache
from app.config import Settings
from app.domain.regions import country_centroid
from app.schemas.analytics import ViewerLocation

log = structlog.get_logger("egressmap.api.viewer")

VIEWER_CACHE_TTL_SECONDS = 3600
_COUNTRY = re.compile(r"[A-Z]{2}")
_LOCAL = ViewerLocation(source="local", city=None, country=None, coords=None, approximate=True)


def _is_public_ip(raw: str) -> bool:
    try:
        addr = ipaddress.ip_address(raw)
    except ValueError:
        return False
    return not (
        addr.is_private
        or addr.is_loopback
        or addr.is_link_local
        or addr.is_multicast
        or addr.is_reserved
        or addr.is_unspecified
    )


def _cache_key(ip: str, secret: str) -> str:
    digest = hmac.new(secret.encode(), ip.encode(), hashlib.sha256).hexdigest()[:32]
    return f"analytics:viewer:{digest}"


def _parse_ripestat_geo(payload: dict) -> ViewerLocation:
    resources = (payload.get("data") or {}).get("located_resources") or []
    locations = [loc for res in resources for loc in (res.get("locations") or [])]
    if not locations:
        return ViewerLocation(source="ip", city=None, country=None, coords=None, approximate=True)
    best = max(locations, key=lambda loc: loc.get("covered_percentage") or 0)
    country = str(best.get("country") or "").upper()
    if not _COUNTRY.fullmatch(country):
        return ViewerLocation(source="ip", city=None, country=None, coords=None, approximate=True)
    city = best.get("city") or None
    lat, lon = best.get("latitude"), best.get("longitude")
    if city and lat is not None and lon is not None and (lat, lon) != (0, 0):
        return ViewerLocation(
            source="ip",
            city=str(city),
            country=country,
            coords=(float(lon), float(lat)),
            approximate=False,
        )
    centroid = country_centroid(country)
    return ViewerLocation(
        source="ip",
        city=None,
        country=country,
        coords=centroid,
        approximate=True,
    )


EGRESS_CACHE_KEY = "analytics:viewer:egress"


async def _egress_location(
    cache: JsonCache, settings: Settings, transport: httpx.AsyncBaseTransport | None
) -> ViewerLocation:
    if (hit := await cache.get(EGRESS_CACHE_KEY)) is not None:
        return ViewerLocation.model_validate(hit)
    try:
        async with httpx.AsyncClient(
            base_url=settings.ripestat_base_url,
            timeout=httpx.Timeout(connect=1.5, read=3.0, write=1.5, pool=1.5),
            transport=transport,
        ) as client:
            mine = await client.get(
                "/whats-my-ip/data.json", params={"sourceapp": settings.ripestat_sourceapp}
            )
            mine.raise_for_status()
            ip = str((mine.json().get("data") or {}).get("ip") or "")
            if not _is_public_ip(ip):
                return _LOCAL
            resp = await client.get(
                "/maxmind-geo-lite/data.json",
                params={"resource": ip, "sourceapp": settings.ripestat_sourceapp},
            )
            resp.raise_for_status()
            located = _parse_ripestat_geo(resp.json())
    except Exception as exc:
        log.warning("viewer_egress_unavailable", error=type(exc).__name__)
        return _LOCAL
    if located.coords is None:
        return _LOCAL
    # The deployment's network, not the visitor's own line: always approximate.
    location = located.model_copy(update={"source": "network", "approximate": True})
    await cache.set(
        EGRESS_CACHE_KEY, location.model_dump(mode="json", by_alias=True), VIEWER_CACHE_TTL_SECONDS
    )
    return location


async def resolve_viewer_location(
    ip: str,
    cache: JsonCache,
    settings: Settings,
    *,
    transport: httpx.AsyncBaseTransport | None = None,
) -> ViewerLocation:
    if not _is_public_ip(ip):
        if settings.viewer_resolve_local_egress:
            return await _egress_location(cache, settings, transport)
        return _LOCAL

    key = _cache_key(ip, settings.jwt_secret_key)
    if (hit := await cache.get(key)) is not None:
        return ViewerLocation.model_validate(hit)

    try:
        async with httpx.AsyncClient(
            base_url=settings.ripestat_base_url,
            timeout=httpx.Timeout(connect=1.5, read=3.0, write=1.5, pool=1.5),
            transport=transport,
        ) as client:
            resp = await client.get(
                "/maxmind-geo-lite/data.json",
                params={"resource": ip, "sourceapp": settings.ripestat_sourceapp},
            )
            resp.raise_for_status()
            location = _parse_ripestat_geo(resp.json())
    except Exception as exc:
        log.warning("viewer_geo_unavailable", error=type(exc).__name__)
        return _LOCAL

    await cache.set(key, location.model_dump(mode="json", by_alias=True), VIEWER_CACHE_TTL_SECONDS)
    return location
