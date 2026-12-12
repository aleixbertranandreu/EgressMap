<p align="left">
  <img src="./docs/assets/logo.svg" alt="EgressMap logo" width="44" height="44" />
</p>

# EgressMap

**Distributed European web data-flow, digital sovereignty, and infrastructure resilience platform.**

*Project 2: Web Services — Distributed Computing (Universitat de Lleida, 2026/27), architected from Day 1 as a scalable SaaS product.*

---

## What EgressMap Does

EgressMap pairs real isolated headless browsing (**Playwright** + `@duckduckgo/autoconsent`) with two official commercial-safe public APIs (**RIPEstat** and **GLEIF Global LEI**) to audit where a website actually sends user data **before consent (`pre_consent`)** and **after clicking "Reject All" (`post_reject`)**, separating:
- **Physical server location (Anycast Edge IP)** resolved via **RIPEstat**.
- **True legal jurisdiction of the corporate Ultimate Parent** resolved via **GLEIF Global LEI** (exposing **US CLOUD Act** exposure vs. true EU sovereignty).

---

## Integrated Public APIs (Module A)

| Source (`source`) | Public API | Primary Endpoint | Role |
| :--- | :--- | :--- | :--- |
| `ripestat` | **RIPEstat Data API** *(RIPE NCC)* | `https://stat.ripe.net/data/network-info/data.json` | Maps IP → ASN, BGP prefix, network holder (`as-overview`), and physical geolocation (`maxmind-geo-lite`). |
| `gleif` | **GLEIF Global LEI API** *(CC0)* | `https://api.gleif.org/api/v1/lei-records` | Resolves legal entity identity (LEI), subsidiary country, and `ultimate-parent` jurisdiction. |

---

## Flagship 2026 Architecture (Modules A–F)

- **Public REST API (`services/api`):** Python **3.14** + **FastAPI 0.165+**, Astral tooling (`uv`, `Ruff`, `ty`), PyJWT (`access` + `refresh` rotation), `pwdlib` Argon2id, RBAC (`admin`/`user`), 5+ cross-source analytics endpoints (OpenAPI), `structlog` JSON logs with `request_id`, usage telemetry, and async **Module F (Qiskit 2.6+ QAOA Max-Cut)** worker.
- **Internal Ingestion Service (`services/ingestion` — Module E):** Internal **gRPC** server (`proto/ingestion.proto`, `grpcio 1.86+`, Buf lint) isolated on Docker's internal network (`StartRun` idempotent, `GetRun`, `WatchRun` streaming, `ScanDomain`, `HealthCheck`), APScheduler, Playwright 1.65 + `@duckduckgo/autoconsent`, exponential backoff, and circuit breakers (**N1**).
- **Distributed Database & Cache:** **CockroachDB v26.2 LTS** 3-node Raft cluster + **Valkey 9.2** (open-source Redis-compatible cache & token revocation store).
- **Editorial Web Platform (`apps/web` — Module C):** **Next.js 16.5** (App Router, Turbopack, React 19.3 + React Compiler, TypeScript 7), **Tailwind CSS v4.3**, **Base UI (`@base-ui/react`)**, **Biome 2.6**, `openapi-fetch`, **MapLibre GL JS v6 Globe View + deck.gl v9.4** interleaved `ArcLayer`, and **Recharts v3**.
- **One-Command Deployment (Module D):** `cp .env.example .env && docker compose up --build`.

---

## Quick Start

```bash
cp .env.example .env
make up          # Starts CockroachDB (3-node), Valkey, gRPC Ingestion, FastAPI, and Next.js
make proto       # Generates Python gRPC stubs from proto/ingestion.proto
make lint        # Runs Ruff (Python) + Biome (Web)
make typecheck   # Runs ty (Python) + TypeScript strict check
make test        # Runs pytest suites
```

---

## Git Branching Workflow

- **`main`** — Stable, verified versions only (demo/release milestones merged from `development`).
- **`development`** — Active integration branch where Aleix & Bru merge feature PRs.
- **`feat/bru-...` / `feat/aleix-...`** — Feature branches created from `development` and merged back via Pull Request into `development`.

---

## Key Documentation

- **[`AGENTS.md`](./AGENTS.md)** — Master AI engineering manual, stack rules, boundaries, and progressive-disclosure skill map (plus scoped `AGENTS.md` in each service).
- **[`CONTEXT.md`](./CONTEXT.md)** — Full product specification, rubric checklist (30/30), scoring formula, calendar, and team split (**Aleix** & **Bru**).
- **[`docs/architecture.md`](./docs/architecture.md)** — Distributed architecture diagram, service isolation, and centralized gRPC → HTTP error mapping.
- **[`docs/mcp-setup.md`](./docs/mcp-setup.md)** — Mandatory (`context7`, `chrome-devtools`) and optional MCP setup guide for the team.
- **[`docs/ai-usage-log.md`](./docs/ai-usage-log.md)** — Academic AI-usage & prompt disclosure log for the UdL report.
- **[`docs/vision_prototype.html`](./docs/vision_prototype.html)** — Interactive Editorial Intelligence UI prototype.
