import httpx
import pytest
import respx

from app.resilience.breaker import CircuitBreaker, CircuitOpenError, CircuitState
from app.resilience.http import ResilientClient, UpstreamError
from app.resilience.ratelimit import TokenBucket
from app.resilience.retry import RetryPolicy, is_retryable_status, parse_retry_after


class Clock:
    def __init__(self) -> None:
        self.now = 0.0

    def __call__(self) -> float:
        return self.now


# ---- circuit breaker ----------------------------------------------------------------------
def test_breaker_opens_after_threshold_then_half_opens_one_probe():
    clock = Clock()
    b = CircuitBreaker("src", failure_threshold=3, cooldown_seconds=60, clock=clock)
    for _ in range(2):
        b.record_failure("boom")
    assert b.state is CircuitState.CLOSED and b.allow()
    b.record_failure("boom")
    assert b.state is CircuitState.OPEN and not b.allow()
    clock.now = 61
    assert b.state is CircuitState.HALF_OPEN
    assert b.allow() and not b.allow()  # exactly one probe admitted


def test_breaker_closes_on_probe_success_and_reopens_on_probe_failure():
    clock = Clock()
    b = CircuitBreaker("src", failure_threshold=1, cooldown_seconds=10, clock=clock)
    b.record_failure("x")
    clock.now = 11
    assert b.allow()
    b.record_failure("still down")
    assert b.state is CircuitState.OPEN  # cooldown restarted
    clock.now = 22
    assert b.allow()
    b.record_success()
    assert b.state is CircuitState.CLOSED and b.last_success_at is not None


# ---- retry policy -------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("status", "retry"),
    [(429, True), (500, True), (503, True), (400, False), (401, False), (403, False), (404, False)],
)
def test_only_transient_statuses_are_retryable(status, retry):
    assert is_retryable_status(status) is retry


def test_backoff_is_bounded_and_honours_retry_after():
    policy = RetryPolicy(max_retries=3, base_seconds=1, cap_seconds=4)
    assert all(0 <= policy.delay(a) <= 4 for a in range(10) for _ in range(20))
    assert policy.delay(0, retry_after=30) == 30
    assert parse_retry_after("5") == 5.0 and parse_retry_after("soon") is None


# ---- token bucket -------------------------------------------------------------------------
async def test_token_bucket_waits_when_burst_is_exhausted():
    clock, slept = Clock(), []

    async def sleep(s: float) -> None:
        slept.append(s)
        clock.now += s

    bucket = TokenBucket(60, burst=2, clock=clock, sleep=sleep)  # 1 token/second
    for _ in range(3):
        await bucket.acquire()
    assert slept == [pytest.approx(1.0)]


# ---- resilient client ---------------------------------------------------------------------
def make_client(**kw) -> tuple[ResilientClient, list[float]]:
    slept: list[float] = []

    async def sleep(s: float) -> None:
        slept.append(s)

    client = ResilientClient(
        "ripestat",
        "https://api.test",
        breaker=kw.pop("breaker", CircuitBreaker("ripestat", failure_threshold=3)),
        retry=RetryPolicy(max_retries=2, base_seconds=0.01, cap_seconds=0.01),
        sleep=sleep,
        **kw,
    )
    return client, slept


@respx.mock
async def test_retries_5xx_then_succeeds():
    route = respx.get("https://api.test/x").mock(
        side_effect=[httpx.Response(503), httpx.Response(200, json={"ok": 1})]
    )
    client, slept = make_client()
    assert await client.get_json("/x") == {"ok": 1}
    assert route.call_count == 2 and len(slept) == 1
    assert client.breaker.last_success_at is not None


@respx.mock
async def test_never_retries_4xx_and_does_not_trip_breaker():
    route = respx.get("https://api.test/x").mock(return_value=httpx.Response(404))
    client, slept = make_client()
    with pytest.raises(UpstreamError) as err:
        await client.get_json("/x")
    assert err.value.status == 404 and route.call_count == 1 and not slept
    assert client.breaker.state is CircuitState.CLOSED


@respx.mock
async def test_429_retries_using_retry_after():
    respx.get("https://api.test/x").mock(
        side_effect=[
            httpx.Response(429, headers={"Retry-After": "7"}),
            httpx.Response(200, json=[]),
        ]
    )
    client, slept = make_client()
    await client.get_json("/x")
    assert slept == [7.0]


@respx.mock
async def test_timeout_exhausts_retries_and_opens_breaker():
    respx.get("https://api.test/x").mock(side_effect=httpx.ReadTimeout("slow"))
    breaker = CircuitBreaker("ripestat", failure_threshold=1)
    client, _ = make_client(breaker=breaker)
    with pytest.raises(UpstreamError) as err:
        await client.get_json("/x")
    assert "after 3 attempts" in str(err.value)
    assert breaker.state is CircuitState.OPEN
    with pytest.raises(CircuitOpenError):
        await client.get_json("/x")


@respx.mock
async def test_open_breaker_short_circuits_without_network():
    route = respx.get("https://api.test/x").mock(return_value=httpx.Response(200, json={}))
    breaker = CircuitBreaker("ripestat", failure_threshold=1)
    breaker.record_failure("down")
    client, _ = make_client(breaker=breaker)
    with pytest.raises(CircuitOpenError):
        await client.get_json("/x")
    assert route.call_count == 0
