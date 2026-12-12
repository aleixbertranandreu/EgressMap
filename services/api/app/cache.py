"""Valkey (Redis-protocol) async client + small JSON cache helper."""

import json
from typing import Any

import valkey.asyncio as valkey_asyncio


def create_valkey(url: str) -> valkey_asyncio.Valkey:
    return valkey_asyncio.Valkey.from_url(
        url, decode_responses=True, socket_timeout=2.0, socket_connect_timeout=2.0
    )


class JsonCache:
    def __init__(self, client: valkey_asyncio.Valkey, enabled: bool = True) -> None:
        self._client, self.enabled = client, enabled

    async def get(self, key: str) -> Any | None:
        if not self.enabled:
            return None
        try:
            raw = await self._client.get(key)
        except Exception:  # cache must never break a request
            return None
        return json.loads(raw) if raw else None

    async def set(self, key: str, value: Any, ttl: int) -> None:
        if not self.enabled:
            return
        try:
            await self._client.set(key, json.dumps(value, default=str), ex=ttl)
        except Exception:
            return

    async def invalidate_prefix(self, prefix: str) -> int:
        """Drop every key under `prefix` (called after an ETL run changes the data)."""
        removed = 0
        try:
            async for key in self._client.scan_iter(match=f"{prefix}*", count=200):
                removed += await self._client.delete(key)
        except Exception:
            return removed
        return removed
