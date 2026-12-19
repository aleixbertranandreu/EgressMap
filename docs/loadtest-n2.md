# N2: load test

Measured on 2026-12-20 with k6 against the local EgressMap API only (never RIPEstat or GLEIF).
Raw k6 summaries are in [`loadtests/results/`](../loadtests/results/).

## Setup

| Item | Value |
| :--- | :--- |
| Script | [`loadtests/k6_suite.js`](../loadtests/k6_suite.js), runner [`loadtests/run.sh`](../loadtests/run.sh) |
| Tool | k6 v2.4.0 (`grafana/k6` image, `--network host`) |
| Load | `constant-vus`, 10 and 50 virtual users, 60 s each, 0.2 s think time per iteration |
| Endpoints per iteration | `GET /analytics/summary` (cross-source RIPEstat × GLEIF summary), `GET /analytics/correlation/anycast-gap` (heavy correlation), `GET /analytics/domains/{domain}/map` (heavy per-site dossier, rotating over 5 sites) |
| Data | 59 measured sites in a 3-node CockroachDB cluster |
| Host | one workstation, 20 cores, 30 GiB RAM; k6, API, database and cache share it |
| API | one uvicorn worker, as shipped in `services/api/Dockerfile` |

Reproduce with `BASE_URL=http://localhost:8000 loadtests/run.sh`. It restarts the API with
`CACHE_ENABLED=false`, runs both levels, then repeats them with the cache on.

## Improvement applied: Valkey response cache

Every analytics endpoint reads through `JsonCache` (`services/api/app/cache.py`), with keys
`analytics:summary`, `analytics:gap`, `analytics:map:{domain}`… and a 60 s TTL
(`ANALYTICS_CACHE_TTL_SECONDS`). When a client follows an ETL or scan run to its end (the Admin
progress bar, Orbit's scan of a new site), the API deletes every `analytics:` key, so the new data
shows at once. Without the cache,
each request loads the latest scans and observations and recomputes the analysis of all 59 sites.

## Results

All 4 runs: **0 failed requests**.

| Run | Requests/s | p50 | p95 | Thresholds (p50 < 250 ms, p95 < 750 ms) |
| :--- | ---: | ---: | ---: | :--- |
| Before (no cache), 10 VUs | 23.9 | 387 ms | 563 ms | p50 fails |
| Before (no cache), 50 VUs | 24.1 | 2,029 ms | 3,353 ms | both fail |
| After (Valkey), 10 VUs | 140.8 | 2.5 ms | 6.0 ms | pass |
| After (Valkey), 50 VUs | 483.7 | 26.5 ms | 56.1 ms | pass |

Per endpoint (requests/s, p50, p95):

| Endpoint | Before, 10 VUs | Before, 50 VUs | After, 10 VUs | After, 50 VUs |
| :--- | :--- | :--- | :--- | :--- |
| `/analytics/summary` | 8.0 · 452 ms · 610 ms | 8.0 · 2,344 ms · 3,564 ms | 46.9 · 2.5 ms · 5.7 ms | 161.2 · 26.4 ms · 55.7 ms |
| `/analytics/correlation/anycast-gap` | 8.0 · 419 ms · 570 ms | 8.0 · 2,194 ms · 3,511 ms | 46.9 · 2.2 ms · 5.5 ms | 161.2 · 26.2 ms · 55.9 ms |
| `/analytics/domains/{domain}/map` | 8.0 · 165 ms · 301 ms | 8.0 · 1,048 ms · 2,144 ms | 46.9 · 2.8 ms · 6.4 ms | 161.2 · 26.9 ms · 56.5 ms |

## Reading the numbers

- **Before, the API is saturated at about 24 requests/s at both levels.** Going from 10 to 50
  users adds no throughput, only queueing: p50 goes from 0.4 s to 2 s. The work is CPU-bound
  Python (re-scoring every site) in a single worker, so requests wait for each other.
- **After, throughput grows with load** (141 → 484 requests/s, ×20 against the uncached run at
  50 users) and p95 stays under 60 ms. At 50 users the cached path is still far from saturation;
  latency then comes mostly from the shared host and the single worker serialising responses.
- **Trade-off:** analytics can be up to 60 s older than the database. Responses carry
  `data_age_seconds` and `stale`, and runs followed from the UI invalidate the cache, so in
  practice the delay only affects runs nobody watched to the end.

## Limits of this test

- k6 runs on the same machine as the stack, so it competes for CPU with what it measures.
- The cached runs start warm (`run.sh` makes one pass first): they measure the cache-hit path,
  which is what users get within the TTL. A cold miss costs what the "before" rows show.
- The database time was not measured separately. A composite index on `scan_observations` was
  considered but not applied: with 59 sites the cost is recomputation, not lookups.

## Next steps if load grew

1. Run several uvicorn workers (`--workers`), which the uncached path would use directly.
2. Store each site's analysis when its scan finishes, so a cache miss reads one row instead of
   recomputing every site.
