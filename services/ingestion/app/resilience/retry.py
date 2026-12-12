"""Retry policy: exponential backoff with full jitter, for transient failures ONLY."""

import random
from dataclasses import dataclass

import httpx

RETRYABLE_EXCEPTIONS = (httpx.TimeoutException, httpx.ConnectError)


def is_retryable_status(status: int) -> bool:
    """429 and 5xx are transient. Every other 4xx is a caller error and is never retried."""
    return status == 429 or 500 <= status <= 599


def parse_retry_after(value: str | None) -> float | None:
    try:
        return max(0.0, float(value)) if value else None
    except ValueError:
        return None  # HTTP-date form is rare for these APIs; fall back to backoff


@dataclass(frozen=True, slots=True)
class RetryPolicy:
    max_retries: int = 3
    base_seconds: float = 0.5
    cap_seconds: float = 8.0

    def delay(self, attempt: int, retry_after: float | None = None) -> float:
        """Seconds to wait before retry number `attempt` (0-based)."""
        ceiling = min(self.cap_seconds, self.base_seconds * 2**attempt)
        jittered = random.uniform(0, ceiling)  # noqa: S311 (not security-sensitive)
        return max(jittered, retry_after or 0.0)
