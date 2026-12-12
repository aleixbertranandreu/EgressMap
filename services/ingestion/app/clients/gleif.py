"""GLEIF Global LEI API client (CC0): legal name -> LEI -> ultimate parent jurisdiction.

Matching is deliberately strict. GLEIF's name filter is fuzzy (a query for "Amazon.com, Inc."
reports tens of thousands of hits), so we accept a candidate only when its legal name equals the
query after normalisation and its record is ACTIVE and ISSUED. Anything else is `unresolved`:
we never guess a legal entity.
"""

from dataclasses import asdict, dataclass
from typing import Any

from app.cache import JsonCache
from app.clients.names import normalize
from app.resilience.http import ResilientClient, UpstreamError

JSONAPI = {"Accept": "application/vnd.api+json"}


@dataclass(frozen=True, slots=True)
class Resolution:
    match: str  # exact | alias | unresolved
    lei: str | None = None
    legal_name: str | None = None
    parent_lei: str | None = None
    parent_name: str | None = None
    parent_country: str | None = None


def _country(entity: dict[str, Any]) -> str | None:
    """Legal jurisdiction (e.g. 'US-DE' -> 'US'); falls back to the registered-address country."""
    jurisdiction = entity.get("jurisdiction") or (entity.get("legalAddress") or {}).get("country")
    return jurisdiction.split("-")[0].upper() if jurisdiction else None


def pick_exact(records: list[dict[str, Any]], legal_name: str) -> dict[str, Any] | None:
    wanted = normalize(legal_name)
    for record in records:
        attrs = record.get("attributes") or {}
        entity = attrs.get("entity") or {}
        name = (entity.get("legalName") or {}).get("name") or ""
        active = entity.get("status") == "ACTIVE"
        issued = (attrs.get("registration") or {}).get("status") == "ISSUED"
        if active and issued and normalize(name) == wanted:
            return record
    return None


class GleifClient:
    def __init__(self, http: ResilientClient, cache: JsonCache, *, ttl: int, negative_ttl: int):
        self._http, self._cache = http, cache
        self._ttl, self._negative_ttl = ttl, negative_ttl

    async def resolve(self, legal_name: str, *, via_alias: bool = False) -> Resolution:
        key = f"gleif:name:{normalize(legal_name)}"
        if (hit := await self._cache.get(key)) is not None:
            return Resolution(**hit)
        resolution = await self._resolve_uncached(legal_name, via_alias)
        ttl = self._negative_ttl if resolution.match == "unresolved" else self._ttl
        await self._cache.set(key, asdict(resolution), ttl)
        return resolution

    async def _resolve_uncached(self, legal_name: str, via_alias: bool) -> Resolution:
        payload = await self._http.get_json(
            "/lei-records", {"filter[entity.legalName]": legal_name, "page[size]": 10}
        )
        record = pick_exact(payload.get("data") or [], legal_name)
        if record is None:
            return Resolution(match="unresolved")
        entity = record["attributes"]["entity"]
        lei, name = record["id"], entity["legalName"]["name"]
        parent_lei, parent_name, parent_country = await self._ultimate_parent(lei, entity, name)
        return Resolution(
            match="alias" if via_alias else "exact",
            lei=lei,
            legal_name=name,
            parent_lei=parent_lei,
            parent_name=parent_name,
            parent_country=parent_country,
        )

    async def _ultimate_parent(
        self, lei: str, entity: dict[str, Any], name: str
    ) -> tuple[str, str, str | None]:
        """404 means GLEIF reports no consolidating parent: the entity is its own top."""
        try:
            payload = await self._http.get_json(f"/lei-records/{lei}/ultimate-parent")
        except UpstreamError as exc:
            if exc.status == 404:
                return lei, name, _country(entity)
            raise
        parent = payload["data"]
        p_entity = parent["attributes"]["entity"]
        return parent["id"], p_entity["legalName"]["name"], _country(p_entity)
