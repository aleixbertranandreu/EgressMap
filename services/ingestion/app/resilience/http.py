"""Resilient JSON-over-HTTP client: timeout, rate limit, concurrency cap, retries, breaker."""

import asyncio
from collections.abc import Awaitable, Callable
from typing import Any

import httpx
import structlog

from app.resilience.breaker import CircuitBreaker, CircuitOpenError
from app.resilience.ratelimit import TokenBucket
from app.resilience.retry import (
    RETRYABLE_EXCEPTIONS,
    RetryPolicy,
    is_retryable_status,
    parse_retry_after,
)

log = structlog.get_logger("egressmap.ingestion.http")

DEFAULT_TIMEOUT = httpx.Timeout(connect=5.0, read=10.0, write=5.0, pool=5.0)


class UpstreamError(Exception):
    """A non-retryable upstream response (4xx) or an exhausted retry budget."""

    def __init__(self, source: str, status: int | None, message: str) -> None:
        super().__init__(f"{source}: {message}")
        self.source, self.status = source, status


class ResilientClient:
    def __init__(
        self,
        source: str,
        base_url: str,
        *,
        breaker: CircuitBreaker,
        headers: dict[str, str] | None = None,
        limiter: TokenBucket | None = None,
        max_concurrency: int | None = None,
        retry: RetryPolicy | None = None,
        timeout: httpx.Timeout = DEFAULT_TIMEOUT,
        transport: httpx.AsyncBaseTransport | None = None,
        sleep: Callable[[float], Awaitable[None]] = asyncio.sleep,
    ) -> None:
        self.source, self.breaker = source, breaker
        self._limiter = limiter
        self._sem = asyncio.Semaphore(max_concurrency) if max_concurrency else None
        self._retry = retry or RetryPolicy()
        self._sleep = sleep
        self._http = httpx.AsyncClient(
            base_url=base_url, headers=headers, timeout=timeout, transport=transport
        )

    async def aclose(self) -> None:
        await self._http.aclose()

    async def get_json(self, path: str, params: dict[str, Any] | None = None) -> Any:
        if not self.breaker.allow():
            raise CircuitOpenError(self.source)
        try:
            if self._sem:
                async with self._sem:
                    return await self._attempts(path, params)
            return await self._attempts(path, params)
        except UpstreamError as exc:
            # Only upstream health failures trip the breaker, never our own bad requests (4xx).
            if exc.status is None or is_retryable_status(exc.status):
                self.breaker.record_failure(str(exc))
            else:
                self.breaker.record_success()
            raise

    async def _attempts(self, path: str, params: dict[str, Any] | None) -> Any:
        last_attempt = self._retry.max_retries
        for attempt in range(last_attempt + 1):
            if self._limiter:
                await self._limiter.acquire()
            status: int | None = None
            retry_after: float | None = None
            try:
                response = await self._http.get(path, params=params)
            except RETRYABLE_EXCEPTIONS as exc:
                reason = type(exc).__name__
            else:
                status = response.status_code
                if status < 400:
                    self.breaker.record_success()
                    return response.json()
                if not is_retryable_status(status):
                    raise UpstreamError(self.source, status, f"HTTP {status}")
                reason = f"HTTP {status}"
                retry_after = parse_retry_after(response.headers.get("Retry-After"))
            if attempt == last_attempt:
                raise UpstreamError(self.source, status, f"{reason} after {attempt + 1} attempts")
            delay = self._retry.delay(attempt, retry_after)
            log.warning(
                "upstream_retry",
                source=self.source,
                attempt=attempt + 1,
                delay=delay,
                reason=reason,
            )
            await self._sleep(delay)
        raise AssertionError("unreachable")  # pragma: no cover
