<p align="left">
  <img src="./assets/logo.svg" alt="EgressMap logo" width="40" height="40" />
</p>

# System Architecture Draft — EgressMap

> **Milestone Target:** Thursday, 10 December 2026 (UdL Distributed Computing — Project 2).
> **Declared Optional Modules:** **Module E** (Internal gRPC Ingestion Service) and **Module F** (Quantum QAOA Max-Cut Job Service).
> **Team:** Aleix & Bru.

---

## 1. High-Level Distributed Architecture

```mermaid
flowchart TB
    Browser["Browser (Public Scanner / C1 User / C2 Admin)"]
    Web["apps/web — Next.js 16.5 + MapLibre GL v6 Globe + deck.gl v9 + hand-built SVG Atlas charts"]
    API["services/api — FastAPI 0.165 (Python 3.14) Public REST Gateway + SSE + Quantum Worker"]
    ING["services/ingestion — Internal gRPC Service (Module E, internal_net only)\nPlaywright 1.65 + @duckduckgo/autoconsent + APScheduler"]
    CRDB[("CockroachDB v26.2 LTS\n3-Node Raft Cluster")]
    VALKEY[("Valkey 9.2\nCache + Rate Limit + Refresh Denylist")]
    RIPE["Public API 1: RIPEstat (RIPE NCC)\n<6 concurrent"]
    GLEIF["Public API 2: GLEIF Global LEI (CC0)\n<=60 req/min"]
    IBM["IBM Quantum Runtime (Module F)\nDefault: Local Qiskit 2.6 Simulator"]

    Browser -->|"HTTPS / JSON / SSE"| Web
    Web -->|"REST + JWT + SSE (openapi-fetch)"| API
    API -->|"gRPC + Protobuf v3 + x-internal-secret + Deadline"| ING
    ING -->|"httpx + timeout + backoff + circuit breaker"| RIPE
    ING -->|"httpx + timeout + backoff + circuit breaker"| GLEIF
    API -->|"SQLAlchemy 2.1 Async + psycopg3"| CRDB
    ING -->|"SQLAlchemy 2.1 Async + psycopg3"| CRDB
    API -->|"valkey-py async"| VALKEY
    ING -->|"valkey-py async"| VALKEY
    API -.->|"Optional <=5 jobs, <=4000 shots"| IBM
```

---

## 2. Service Responsibilities & Network Isolation

| Service | Network Exposure | Core Responsibilities |
| :--- | :--- | :--- |
| `web` (`apps/web`) | Public port `3000` | Editorial Light-First SaaS UI: landing & live scanner, public domain dossiers, C1 World Arc Map (`pre_consent` ↔ `post_reject`) + overlay charts, C2 Admin dashboard with live `WatchRun` SSE progress, Quantum QAOA viewer. |
| `api` (`services/api`) | Public port `8000` | JWT Auth (`access`+`refresh`) & RBAC (B1), 5+ cross-source analytical endpoints (B2), A3 ETL proxy over gRPC + SSE streaming (E2), async Quantum QAOA jobs (F2), structured JSON logging with `request_id` (N3), usage telemetry, `GET /health` (N1). |
| `ingestion` (`services/ingestion`) | **Internal Docker network only** (port `50051` NOT published) | Module E gRPC server (`StartRun` idempotent, `GetRun`, `WatchRun` server-streaming, `ScanDomain`, `HealthCheck`), Playwright + `@duckduckgo/autoconsent` two-phase probe with anti-SSRF guardrails, RIPEstat & GLEIF rate-limited ETLs, APScheduler, N1 backoff + circuit breakers. |
| `crdb-1..3` | Internal Raft cluster (dev port `26257`) | Fault-tolerant distributed SQL persistence for users, domain watchlist, scan observations, ASN/GLEIF entities, ETL runs, usage telemetry, and Quantum jobs. |
| `valkey` | Internal only (`6379`) | High-speed cache for RIPEstat (24h IP / 7d ASN), GLEIF (30d), analytical endpoint responses (N2 before/after optimization), rate limits, and JWT refresh revocation. |

---

## 3. Centralized gRPC → HTTP Error Mapping (Module E2)

All gRPC errors returned by `services/ingestion` are translated in one module (`services/api/app/grpc/errors.py`):

| gRPC Status Code | HTTP Status | Unified API Error Code | Meaning |
| :--- | :---: | :--- | :--- |
| `INVALID_ARGUMENT` | `400` | `INVALID_INGESTION_REQUEST` | Unknown source, malformed URL, or SSRF-blocked target |
| `UNAUTHENTICATED` | `502` | `INTERNAL_RPC_AUTH_ERROR` | Misconfigured `x-internal-secret` (never exposed to client) |
| `NOT_FOUND` | `404` | `RUN_NOT_FOUND` | Requested `run_id` does not exist |
| `ALREADY_EXISTS` | `409` | `RUN_CONFLICT` | Conflicting state transition |
| `RESOURCE_EXHAUSTED` | `429` | `UPSTREAM_RATE_LIMITED` | Rate limit or concurrency cap reached |
| `UNAVAILABLE` | `503` | `INGESTION_UNAVAILABLE` | Internal gRPC container stopped/unreachable (N1 failure scenario) |
| `DEADLINE_EXCEEDED` | `504` | `INGESTION_TIMEOUT` | RPC exceeded explicit client deadline |

---

## 4. Key Design Decisions & Alternatives Discarded

1. **Valkey 9.2 over proprietary Redis:** 100% wire-compatible open-source successor backed by the Linux Foundation, zero licensing ambiguity for commercial scaling.
2. **Next.js 16.5 over Astro-only:** EgressMap combines public SEO domain reports with a deeply stateful 3D WebGL map + SSE streaming Admin panel; a single Next.js 16.5 app with `'use client'` WebGL isolation avoids dual-app complexity in an 18-day sprint.
3. **Internal gRPC split (Module E) vs. monolithic FastAPI:** Isolates heavy Chromium/Playwright browser processes and external API rate-limiting from the public REST gateway, provides a strongly typed Protobuf contract (`proto/ingestion.proto`), and enables native server-streaming (`WatchRun`). Trade-off: an extra network hop and failure mode, explicitly benchmarked in Section E3 and demonstrated in our N1 failure drill.
4. **Hybrid local-optimizer QAOA (Module F):** Optimizing QAOA parameters locally on Qiskit 2.6 `StatevectorEstimator` before optionally dispatching one sampling job to IBM hardware avoids wasting hardware queue time and respects the 5-job / 4,000-shot budget.
