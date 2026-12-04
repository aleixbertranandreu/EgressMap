# AGENTS.md — `services/ingestion` (Internal gRPC DISL Service)

> Inherits root [`../../AGENTS.md`](../../AGENTS.md). Load `.agents/skills/egressmap-grpc-ingestion/SKILL.md` before modifying this service.

## Scope & Responsibilities
- **Module E (Internal gRPC Server):** Implements `egressmap.ingestion.v1.Ingestion` (`StartRun`, `GetRun`, `WatchRun`) over `grpc.aio` on the **internal Docker network only** (NEVER publish port 50051 to the host). Verify `x-internal-secret` metadata via a server interceptor on every RPC.
- **Idempotency:** `StartRun` honors client-provided `request_key` — repeating the same `request_key` returns the existing `Run` record from CockroachDB instead of launching a duplicate run.
- **ETL 1 (`ripestat` + Playwright Probe):**
  - Launches isolated Playwright Chromium contexts (`pre_consent` 0 clicks → runs `@duckduckgo/autoconsent` "Reject All" → `post_reject`), capturing third-party domains, resolved remote IPs, cookies, and JS initiators.
  - Strict anti-SSRF validation before navigating any user-supplied URL (block private/loopback/link-local/metadata IP ranges, restrict schemes to `http`/`https`, enforce hard navigation timeouts).
  - Enriches IPs via RIPEstat (`network-info`, `maxmind-geo-lite`, `as-overview`) respecting **<6 concurrent requests** (asyncio Semaphore) + Valkey cache (IP TTL 24h, ASN TTL 7d).
- **ETL 2 (`gleif`):**
  - Resolves distinct uncached/expired `asn_holder` organizations via GLEIF (`lei-records` + `ultimate-parent`, header `Accept: application/vnd.api+json`, CC0 license) respecting **≤60 req/min** token bucket + Valkey/DB 30-day cache + curated top-50 ASN fallback mapping.
- **Scheduler & Resilience (A2 + N1):** APScheduler runs both ETLs asynchronously on schedule without blocking RPCs. Every external `httpx.AsyncClient` call enforces explicit timeouts, exponential backoff with jitter (timeouts / 5xx / 429 ONLY — never 4xx), and a per-source circuit breaker (`closed` → `open` → `half_open`). Persist run stats (`started_at`, `finished_at`, `fetched`, `stored`, `errors`, `status`) to CockroachDB.

## Commands
```bash
uv sync --dev
uv run python -m app.server
uv run ruff check . && uv run ruff format --check .
uv run ty check
uv run pytest -v
```

## Non-Negotiable Rules
- Protobuf definitions live ONLY in `../../proto/ingestion.proto`; regenerate via `make proto` and never hand-edit generated modules.
- An external source outage or Playwright crash on one domain must NEVER crash the gRPC server or abort the entire run — log structured JSON with `run_id`, increment error count, emit a `WatchRun` event, and continue.
