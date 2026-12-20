# EgressMap — Resilience, Load Testing, gRPC & Quantum Benchmarks (N1 / N2 / E3 / Module F)

> Measured live on the full local distributed stack (3-node CockroachDB v26.2 Raft cluster, Valkey 9.2, internal gRPC `ingestion` service, FastAPI `api`, Next.js 16 `web`) on **2026-12-20** against `http://localhost:8100`.
> **Safety:** All load tests targeted strictly the local EgressMap API — zero load-test traffic was ever sent to RIPEstat, GLEIF, or third-party websites.

---

## 1. Load Testing & Before/After Valkey 9.2 Cache Optimization (Rubric N2)

Executed with `grafana/k6` (`loadtests/k6_suite.js`, `loadtests/run.sh`) across **2 concurrency levels** (`10 VUs` and `50 VUs`, `60 s` sustained constant-VU runs each) exercising the three heaviest cross-source read endpoints (`GET /analytics/summary`, `GET /analytics/correlation/anycast-gap`, and `GET /analytics/domains/{domain}/map` across 5 measured sites), comparing `CACHE_ENABLED=false` (every request re-scores all sites from CockroachDB) vs. `CACHE_ENABLED=true` (Valkey 9.2 read-through cache, 60 s TTL, invalidated when a run followed from the UI finishes).

### Overall Throughput & Latency

| Scenario | VUs | Duration | Total Requests | Throughput (req/s) | Error Rate | Avg (ms) | p50 (ms) | p90 (ms) | p95 (ms) | Max (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Cache OFF** (recomputed per request) | 10 | 60 s | 1,449 | 23.9 | 0.00% | 350.37 | 387.28 | 524.78 | 562.91 | 769.96 |
| **Cache ON** (Valkey 9.2) | 10 | 60 s | 8,556 | **140.8** (`5.9×`) | 0.00% | **3.96** | **2.54** (`152×`) | **4.83** | **5.99** (`94×`) | 588.91 |
| **Cache OFF** (recomputed per request) | 50 | 60 s | 1,542 | 24.1 | 0.00% | 1,967.91 | 2,028.67 | 2,965.11 | 3,353.31 | 5,861.76 |
| **Cache ON** (Valkey 9.2) | 50 | 60 s | 30,909 | **483.7** (`20.1×`) | 0.00% | **35.44** | **26.49** (`76.6×`) | **47.55** | **56.05** (`59.8×`) | 3,259.89 |

### Per-Endpoint Breakdown at 50 VUs (60 s)

| Endpoint | Cache OFF p50 | Cache ON p50 | Cache OFF p95 | Cache ON p95 | p95 Speedup |
| :--- | ---: | ---: | ---: | ---: | ---: |
| `GET /analytics/summary` | 2,343.89 ms | **26.36 ms** | 3,563.97 ms | **55.75 ms** | **63.9×** |
| `GET /analytics/correlation/anycast-gap` | 2,193.96 ms | **26.20 ms** | 3,511.25 ms | **55.88 ms** | **62.8×** |
| `GET /analytics/domains/{domain}/map` | 1,047.49 ms | **26.92 ms** | 2,143.85 ms | **56.54 ms** | **37.9×** |

**Key takeaway:** Without Valkey caching, re-scoring every site on each request in the single uvicorn API worker saturates at ~24 req/s and climbs to `3.35 s` p95 at 50 VUs. Enabling Valkey 9.2 read-through caching lifts sustained throughput **20.1×** (`483.7 req/s`), drops p95 latency **59.8×** to `56.05 ms` (well under the `750 ms` SLO), and maintains **0.00% failed requests** across 30,909 requests.

### Setup, reproduction and limits

| Item | Value |
| :--- | :--- |
| Script | [`loadtests/k6_suite.js`](../loadtests/k6_suite.js), runner [`loadtests/run.sh`](../loadtests/run.sh), raw k6 summaries in [`loadtests/results/`](../loadtests/results/) |
| Tool | k6 v2.4.0 (`grafana/k6` image, `--network host`), `constant-vus`, 0.2 s think time per iteration |
| Data | 59 measured sites in the 3-node CockroachDB cluster |
| Host | one workstation, 20 cores, 30 GiB RAM; k6, API, database and cache share it |
| API | one uvicorn worker, as shipped in `services/api/Dockerfile` |

Reproduce with `BASE_URL=http://localhost:8000 loadtests/run.sh`: it restarts the API with `CACHE_ENABLED=false`, runs both levels, then repeats them with the cache on.

- **Why the uncached API flatlines at ~24 req/s:** going from 10 to 50 users adds only queueing (p50 0.4 s → 2 s). The work is CPU-bound Python re-scoring every site in a single worker.
- **Trade-off of the cache:** analytics can be up to 60 s older than the database. Responses carry `data_age_seconds` and `stale`, and runs followed from the UI to the end delete every `analytics:` key.
- **Limits:** k6 shares the machine with the stack; cached runs start warm (they measure the hit path users get within the TTL); database time was not measured separately.
- **If load grew:** several uvicorn workers, then storing each site's analysis when its scan finishes so a miss reads one row instead of recomputing every site.

---

## 2. Internal gRPC Inter-Service Hop Latency (Rubric E3)

Measured direct API→Valkey/DB reads (`GET /analytics/summary`) vs. API→Internal gRPC `ingestion:50051` (`HealthCheck` RPC + CockroachDB `SELECT 1` + Valkey `PING` via `GET /health`) under sequential (`concurrency=1`, 100 requests) and concurrent (`concurrency=20`, 200 requests) load:

| Path | Concurrency | Requests | Throughput (req/s) | Avg (ms) | p50 (ms) | p95 (ms) | p99 (ms) |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `GET /analytics/summary` (cached, no gRPC) | 1 | 100 | 70.0 | 14.26 | 9.53 | 43.58 | 50.83 |
| `GET /health` (DB + Valkey + gRPC `HealthCheck`) | 1 | 100 | 36.1 | 27.68 | 26.80 | 53.38 | 73.33 |
| `GET /analytics/summary` (cached, no gRPC) | 20 | 200 | 193.2 | 98.79 | 91.27 | 215.60 | 230.89 |
| `GET /health` (DB + Valkey + gRPC `HealthCheck`) | 20 | 200 | 124.0 | 154.95 | 150.39 | 213.04 | 220.89 |

**Key takeaway:** The internal gRPC hop over Docker's private bridge (`ingestion:50051`, authenticated with `x-internal-secret`) adds **~13–17 ms** sequential median latency (including CockroachDB `SELECT 1` at `2.1 ms` and Valkey `PING` at `0.3 ms`) and stays stable at **`213 ms` p95** under 20 concurrent callers without saturating HTTP/2 multiplexing.

---

## 3. Resilience & Graceful Degradation Drill (Rubric N1)

Simulated a hard crash of the internal gRPC ingestion microservice while serving live API traffic:

1. **Inject fault:** `docker compose stop ingestion`
2. **Verify read continuity (`GET /analytics/summary`):** Returned **`HTTP 200 OK`** serving stored & cached CockroachDB data with zero user disruption.
3. **Verify health visibility (`GET /health`):** Immediately transitioned from `"healthy"` to **`"degraded"`** with `services[name="ingestion"].status = "down"` while keeping `cockroachdb` and `valkey` `"healthy"`.
4. **Verify clean failure on write/ETL trigger (`POST /etl/ripestat/run`):** Returned structured **`HTTP 503 Service Unavailable`** (`{"error":{"code":"INGESTION_UNAVAILABLE","message":"Ingestion service unavailable.","request_id":"req_..."}}`) — never an unhandled `500` or hanging socket (bounded by gRPC deadline).
5. **Restore service:** `docker compose start ingestion` → `GET /health` automatically returned to **`"healthy"` in `4.95 s`** without restarting `api` or `web`.

---

## 4. Quantum QAOA Max-Cut Live Simulator Runs (Module F — +1.5 pts Bonus)

Executed live via `POST /quantum/jobs` (`202 Accepted`, persisted in CockroachDB `quantum_jobs`) using **Qiskit 2.6.3** (`SparsePauliOp`, `qaoa_ansatz`, `StatevectorEstimator` + SciPy `COBYLA`, `StatevectorSampler`, `ENABLE_IBM_QUANTUM=false`) and verified against the classical brute-force Max-Cut optimum:

| Domain Set | Qubits (`n`) | Depth (`p`) | Shots | Shared-Provider Edges | QAOA Cut | Exact Optimum | Approx. Ratio | Wall Time |
| :--- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| 6 EU/Public sites (`hetzner.com`, `ine.es`, `nextcloud.com`, `scaleway.com`, `gencat.cat`, `debian.org`) | 6 | 1 | 2,048 | 0 / 15 | 9.0000 | 9.0000 | **1.0000 (100%)** | 0.324 s |
| Same 6 sites | 6 | 2 | 2,048 | 0 / 15 | 9.0000 | 9.0000 | **1.0000 (100%)** | 0.649 s |
| 8 mixed Spanish/EU sites (`elpais.com`, `bbva.es`, `renfe.com`, `elcorteingles.es`, `gencat.cat`, `udl.cat`, `hetzner.com`, `correos.es`) | 8 | 1 | 2,048 | **9 / 28** (e.g. `elpais.com ↔ renfe.com` sharing `FASTLY, INC.`, `w=0.8571`) | 15.3833 | 15.3833 | **1.0000 (100%)** | 0.473 s |
| Same 8 sites | 8 | 2 | 2,048 | **9 / 28** | 15.3833 | 15.3833 | **1.0000 (100%)** | 1.332 s |

---

## 5. Formally Verified Core Benchmark (`libs/verified-core/` — Rattle + AnTT)

| Metric | Pure Python 3.14 (`ipaddress`) | Rattle O3 Static Binary (`egressmap_verified`, 204 KB) | Result |
| :--- | ---: | ---: | ---: |
| 20,000 IPv4 anti-SSRF checks | 260.2 ms | **17.7 ms** (including IPC) | **14.73× faster** |
| Differential parity suite (`make test-verified`) | — | **13,921 / 13,921 cases** (`SSRF=6,080`, `Tiers+RTT=4,732`, `Scoring=3,109`) | **100.0% exact match** |
| Standalone AnTT machine-checked theorems | — | **24 theorems** + `#![total]` / `requires` / `ensures` contracts | **Verified to x86-64 O3** |
