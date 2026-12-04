---
name: egressmap-resilience-loadtest
description: >-
  Resilience verification (N1), k6 load testing (N2), gRPC hop benchmarking (E3), and
  automated pytest quality gates (N3) skill for EgressMap. Use when writing k6 scripts,
  testing failure scenarios, measuring before/after DB index + Valkey cache gains, or
  building automated test suites.
---

# EgressMap Resilience, Load Testing & Quality Gates (N1–N3 + E3)

## 1. N1 Failure Scenarios (Live Demo Ready)

Design and verify deterministic failure drills that can be demonstrated live in under 60 seconds:
- **Drill A (Internal gRPC Service Down):** `docker compose stop ingestion` → verify:
  1. `GET /analytics/summary`, `GET /analytics/domains`, and `GET /analytics/domains/{domain}/map` keep returning `200 OK` from CockroachDB with `meta.stale: true` and accurate `meta.data_age_seconds`.
  2. `GET /health` returns `degraded` with `ingestion_grpc: "unavailable"` while `database: "ok"` and `valkey: "ok"`.
  3. `POST /etl/ripestat/run` returns mapped `503 Service Unavailable` via centralized gRPC error mapping (never an unhandled 500 traceback).
  4. `docker compose start ingestion` recovers `GET /health` automatically without restarting `api`.
- **Drill B (External Source Failure / Circuit Breaker Open):** Simulate RIPEstat 503/timeout via mock/fault-injection env flag in test mode → verify exponential backoff retries stop at max attempts, circuit breaker opens, and API continues serving stored data.

## 2. N2 Load Testing (`k6` — `loadtests/k6_suite.js`)

- **Strict Safety Rule:** NEVER run `k6` against `stat.ripe.net`, `api.gleif.org`, or real third-party sites. Target ONLY local or staging EgressMap endpoints (`BASE_URL=http://localhost:8000`).
- **Required Matrix (UdL Rubric N2):**
  - At least **2 endpoints**, including at least **1 heavy cross-source analytical endpoint** (e.g., `GET /analytics/domains` + `GET /analytics/correlation/anycast-gap` + `GET /analytics/summary`).
  - **2 concurrency levels:** `10 VUs` and `50 VUs`, each sustained for **≥60 seconds** (`duration: '60s'` + warm-up/ramp).
  - Record and export JSON summaries: **throughput (RPS)**, **p50 (median)**, **p95 latency**, and **error rate (`http_req_failed`)**.
- **Before / After Optimization Proof:**
  - **Baseline (`CACHE_ENABLED=false`, pre-index or uncached):** Run both 10 VU and 50 VU profiles and save output in `loadtests/results/baseline_*.json`.
  - **Optimized (Composite CockroachDB indexes + Valkey 9.2 analytical cache):** Re-run identical `k6` profiles and save `loadtests/results/optimized_*.json`.
  - Keep a reproducible markdown table comparing Baseline vs. Optimized RPS, p50, p95, and error rate for the PDF report.

## 3. E3 Internal gRPC Hop Latency Benchmark

- Measure p50 and p95 latency of `GET /etl/ripestat/results` (or `GetRun`) **with** the gRPC hop vs. **direct DB read** under one of the N2 load levels (e.g., 10 VUs × 60s) to quantify the exact network + Protobuf serialization overhead for Section E3 of the report.

## 4. N3 Automated Test Suite (`pytest`)

Minimum coverage gates (target ≥15–20 tests, well above the 10-test floor):
1. **Auth & RBAC:** register (`201`, role forced to `user`), login success (`200`), indistinguishable `401` for nonexistent user vs. wrong password, refresh token rotation + logout revocation (`204`), user vs. admin RBAC (`403` for non-admin on `/users` and `/etl/*/run`), soft-delete (`204`).
2. **ETL with Mocked External APIs:** `respx` / `httpx.MockTransport` mocking RIPEstat & GLEIF responses, verifying idempotency (running twice produces zero duplicate rows), retry on `503`/`429`, **no retry** on `400`/`404`, and circuit breaker trip.
3. **Cross-Source Analytics:** `>=2` analytical endpoints verifying RIPEstat × GLEIF joins, sovereignty score formula (`EU_SOVEREIGN` / `EU_EDGE_US_PARENT` / `NON_EU_DIRECT`), pagination/filtering validation (`400`/`422`), and explicit `incomplete_sources` reporting.
4. **gRPC Error Mapping & Quantum Exact Optimum:** unit tests verifying `gRPC → HTTP` status map and QAOA brute-force Max-Cut optimum + approximation ratio calculation.
