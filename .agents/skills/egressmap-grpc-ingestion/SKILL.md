---
name: egressmap-grpc-ingestion
description: >-
  Internal gRPC ingestion service and DISL ETL skill for EgressMap (Module A + Module E + N1):
  Protobuf v3 + Buf, grpc.aio server & client, Playwright 1.65+ with @duckduckgo/autoconsent,
  anti-SSRF guardrails, RIPEstat & GLEIF rate-limited ETLs, APScheduler, exponential backoff,
  and circuit breakers. Use when editing proto/ or services/ingestion/ or gRPC client code.
---

# EgressMap Internal gRPC Service & DISL Ingestion Pipeline

Always query `context7` for `grpcio` async (`grpc.aio`), `playwright` async, `httpx`, and `apscheduler` before writing non-trivial code.

## 1. Protobuf Contract & Codegen (Module E1)

- `proto/ingestion.proto` is the single contract source (`package egressmap.ingestion.v1;`).
- Required RPCs:
  1. `StartRun(StartRunRequest) returns (Run)` — idempotent on `request_key`.
  2. `GetRun(GetRunRequest) returns (Run)` — returns current persisted state from CockroachDB.
  3. `WatchRun(GetRunRequest) returns (stream RunEvent)` — server-streaming live progress (`fetched`, `stored`, `errors`, `stage`, `message`, `finished`).
  4. `HealthCheck(HealthCheckRequest) returns (HealthCheckResponse)` — reports service liveness + circuit breaker state for `ripestat` and `gleif`.
- Generate Python stubs strictly via `make proto` (`grpc_tools.protoc` / `buf`). **NEVER hand-edit `*_pb2.py`, `*_pb2_grpc.py`, or `*_pb2.pyi`.**

## 2. Internal Security, Deadlines & Centralized Error Mapping (Module E2)

- `services/ingestion` binds to Docker's **internal network only** — never publish port `50051` to the host.
- Every RPC call from `services/api` attaches metadata `("x-internal-secret", settings.internal_grpc_secret)` and an explicit `timeout=` deadline (e.g., `5.0s` for `StartRun`/`GetRun`, streaming deadline or heartbeat timeout for `WatchRun`).
- The server verifies `x-internal-secret` via `hmac.compare_digest` in a `grpc.aio.ServerInterceptor`, aborting with `StatusCode.UNAUTHENTICATED` on mismatch.
- Map gRPC status codes to HTTP status codes in **one documented module** (`services/api/app/grpc/errors.py`):
  - `INVALID_ARGUMENT` → `400`
  - `UNAUTHENTICATED` → `502` (internal misconfiguration — never leak secret)
  - `NOT_FOUND` → `404`
  - `ALREADY_EXISTS` → `409`
  - `RESOURCE_EXHAUSTED` → `429`
  - `UNAVAILABLE` → `503`
  - `DEADLINE_EXCEEDED` → `504`

## 3. Playwright Two-Phase Probe + Anti-SSRF Guardrails

1. **SSRF Validation (Mandatory for on-demand `POST /analytics/scan` & watchlist):**
   - Allow ONLY `http` and `https` schemes.
   - Resolve DNS before opening Playwright and reject any private, loopback, link-local, multicast, reserved, or cloud-metadata IPs (`127.0.0.0/8`, `10.0.0.0/8`, `172.16.0.0/12`, `192.168.0.0/16`, `169.254.0.0/16`, `::1`, `fc00::/7`, `fe80::/10`).
   - Also block navigation redirects that resolve to disallowed IP ranges via Playwright route interception.
2. **Two-Phase Capture (Fresh isolated `BrowserContext` per domain):**
   - **Phase 1 (`pre_consent`):** Navigate with 0 clicks (`wait_until="networkidle"` capped at 15s), capture third-party requests, `response.server_addr()` remote IP, cookies, and script initiator URLs.
   - **Phase 2 (`post_reject`):** Inject `@duckduckgo/autoconsent` (Apache 2.0) rule engine to trigger "Reject All" / opt-out, wait briefly, reload or observe network traffic in a clean observation window, and record persistent third-party leaks.
   - Always close `BrowserContext` in a `finally:` block to prevent Chromium zombie processes and RAM leaks.

## 4. External API Clients & N1 Resilience

- **RIPEstat (`source="ripestat"`):**
  - Endpoints: `/network-info/data.json`, `/maxmind-geo-lite/data.json`, `/as-overview/data.json` with `sourceapp=egressmap-udl`.
  - Concurrency cap: `asyncio.Semaphore(5)` (strictly `<6` concurrent requests).
  - Valkey cache: IP geo/ASN TTL `24h`, ASN overview TTL `7d`.
- **GLEIF Global LEI (`source="gleif"`, CC0):**
  - Endpoints: `/api/v1/lei-records?filter[fulltext]=...` and `/api/v1/lei-records/{lei}/ultimate-parent` with `Accept: application/vnd.api+json`.
  - Rate limit: async token bucket `≤60 req/min` (safe target `50 req/min`).
  - Valkey + DB cache: `30 days` TTL, supplemented by a clean top-50 ASN legal-entity lookup table for ambiguous holder strings.
- **Resilience Primitives (`app/resilience/`):**
  - Explicit `httpx.Timeout(connect=5.0, read=10.0, write=5.0, pool=5.0)`.
  - Exponential backoff with full jitter (max 3 retries) **ONLY** on `TimeoutException`, `ConnectError`, HTTP `429` (respecting `Retry-After`), and `5xx`. **NEVER retry 400/401/403/404.**
  - Per-source **Circuit Breaker** (e.g., opens after 5 consecutive failures for 60s cooldown, transitions to `half_open` for 1 probe). Expose state in `HealthCheck`.

## 5. Idempotent Storage & Live Progress Events

- Upsert every ETL record idempotently into CockroachDB.
- Persist every `etl_runs` row (`run_id`, `request_key` UNIQUE, `source`, `status`, `started_at`, `finished_at`, `fetched`, `stored`, `errors`, `error_summary`).
- Publish incremental `RunEvent` updates via an in-process pub/sub (or Valkey Pub/Sub) so multiple `WatchRun` subscribers receive live updates and finish cleanly when `finished=True`.
