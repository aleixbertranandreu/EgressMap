"""Free trial for anonymous visitors: a few scans per client IP, tracked in Valkey.

Why Valkey and not the database: the counters are short-lived, need atomic increments and an
expiry, and must be shared by every API replica. The raw IP is never stored: only a keyed hash.
"""

import hashlib
import hmac
from dataclasses import dataclass

import valkey.asyncio as valkey_asyncio
from fastapi import Request

from app.config import Settings

RUN_BINDING_TTL_SECONDS = 3600


def client_ip(request: Request, trusted_proxy_hops: int) -> str:
    """The caller's IP.

    `X-Forwarded-For` is client-controlled, so it is only read when the deployment declares how
    many trusted proxies sit in front (ALB, Amplify...). With N hops, the entry N places from the
    right is the address the outermost trusted proxy saw; anything left of it can be forged.
    """
    if trusted_proxy_hops > 0:
        forwarded = [p.strip() for p in request.headers.get("x-forwarded-for", "").split(",")]
        forwarded = [p for p in forwarded if p]
        if len(forwarded) >= trusted_proxy_hops:
            return forwarded[-trusted_proxy_hops]
    return request.client.host if request.client else "unknown"


@dataclass(frozen=True)
class TrialStatus:
    limit: int
    remaining: int
    resets_in_seconds: int | None


class TrialExhaustedError(Exception):
    def __init__(self, status: TrialStatus) -> None:
        self.status = status
        super().__init__("free trial used")


class TrialCapacityError(Exception):
    """The platform-wide daily budget for anonymous scans is spent."""


class TrialService:
    def __init__(self, valkey: valkey_asyncio.Valkey, settings: Settings) -> None:
        self._v = valkey
        self._s = settings

    def fingerprint(self, ip: str) -> str:
        key = self._s.jwt_secret_key.encode()
        return hmac.new(key, ip.encode(), hashlib.sha256).hexdigest()[:32]

    def _ip_key(self, fp: str) -> str:
        return f"trial:ip:{fp}"

    async def status(self, fp: str) -> TrialStatus:
        limit = self._s.guest_scan_limit
        used = int(await self._v.get(self._ip_key(fp)) or 0)
        ttl = await self._v.ttl(self._ip_key(fp)) if used else -2
        return TrialStatus(limit, max(limit - used, 0), ttl if ttl > 0 else None)

    async def reserve(self, fp: str) -> TrialStatus:
        """Atomically consume one scan, or raise. Call `refund` if the scan is then refused."""
        if self._s.guest_scan_limit <= 0:
            raise TrialExhaustedError(TrialStatus(0, 0, None))
        day_key = f"trial:day:{await self._today()}"
        # Create the counters with their expiry first, so a crash can never leave one without TTL.
        await self._v.set(self._ip_key(fp), 0, ex=self._s.guest_scan_window_seconds, nx=True)
        await self._v.set(day_key, 0, ex=86_400, nx=True)

        if await self._v.incr(self._ip_key(fp)) > self._s.guest_scan_limit:
            await self._v.decr(self._ip_key(fp))
            raise TrialExhaustedError(await self.status(fp))
        if await self._v.incr(day_key) > self._s.guest_scans_per_day_global:
            await self._v.decr(day_key)
            await self._v.decr(self._ip_key(fp))
            raise TrialCapacityError
        return await self.status(fp)

    async def refund(self, fp: str) -> None:
        await self._v.decr(self._ip_key(fp))
        await self._v.decr(f"trial:day:{await self._today()}")

    async def bind_run(self, run_id: str, fp: str) -> None:
        await self._v.set(f"trial:run:{run_id}", fp, ex=RUN_BINDING_TTL_SECONDS)

    async def owns_run(self, run_id: str, fp: str) -> bool:
        owner = await self._v.get(f"trial:run:{run_id}")
        return owner is not None and hmac.compare_digest(owner, fp)

    async def _today(self) -> str:
        seconds, _ = await self._v.time()
        return str(int(seconds) // 86_400)
