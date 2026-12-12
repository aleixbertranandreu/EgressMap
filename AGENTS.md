# AGENTS.md — EgressMap

> Universal operating manual for every AI coding agent working on **EgressMap** (team: **Aleix** & **Bru**).
> **Product:** Distributed European web data-flow, digital sovereignty, and infrastructure resilience platform (UdL Distributed Computing Project 2, architected from Day 1 as a real SaaS product).
> Full domain spec, scoring formula, and rubric checklist live in [`CONTEXT.md`](./CONTEXT.md).

## 1. Quick Commands (Run First)

```bash
# Full distributed stack (CockroachDB 3-node + Valkey + gRPC Ingestion + FastAPI + Next.js)
cp .env.example .env && docker compose up --build

# Protobuf lint & codegen (NEVER edit generated *_pb2*.py files by hand)
make proto

# Backend API (services/api)
cd services/api && uv sync --dev && uv run ruff check . && uv run ty check && uv run pytest

# Internal gRPC Ingestion Service (services/ingestion)
cd services/ingestion && uv sync --dev && uv run ruff check . && uv run ty check && uv run pytest

# Frontend Web App (apps/web)
cd apps/web && pnpm install && pnpm biome check . && pnpm typecheck && pnpm build

# Regenerate typed OpenAPI client from running FastAPI schema
cd apps/web && pnpm gen:api

# Load tests (ONLY against local/staging EgressMap — NEVER against RIPEstat or GLEIF)
k6 run loadtests/k6_suite.js
```

## 2. Flagship December 2026 Tech Stack (No Legacy Substitutions)

| Layer | Flagship Choice (Verified Dec 2026) | Strictly Banned Legacy Defaults |
| :--- | :--- | :--- |
| **Python Runtime & Tooling** | Python **3.14** (`python:3.14-slim`), **uv**, **Ruff** (`0.17+`), **ty** (`1.1+`) | Python ≤3.12, `pip install`, `poetry`, `flake8`, `black`, `isort`, `mypy` |
| **Public REST API** | **FastAPI** `0.165+`, **Pydantic v2** (`2.14+`), **SQLAlchemy** `2.1+` async, **Alembic**, `psycopg` v3 async, **structlog** `26+` | Sync SQLAlchemy, Pydantic v1, `print()` logging |
| **Auth & Crypto** | **PyJWT** `2.15+` (access + refresh rotation), **pwdlib[argon2]** `0.4+` | `python-jose`, `passlib` (unmaintained) |
| **Internal RPC (Module E)** | **gRPC** (`grpcio` `1.86+`), Protobuf v3 (`proto/ingestion.proto`), **Buf** lint | Hand-edited stubs, exposing ingestion port publicly |
| **Browser Probe** | **Playwright** `1.65+` async + **`@duckduckgo/autoconsent`** `18+` (MPL-2.0) | Puppeteer, Selenium, any `-NC` tracker dataset |
| **Database & Cache** | **CockroachDB** `v26.2 LTS` (3-node Raft) + **Valkey** `9.2` (`valkey-py` `6.2+`) | SQLite, single-node-only hacks, proprietary Redis modules |
| **Quantum (Module F)** | **Qiskit** `2.6+` + **`qiskit-ibm-runtime`** `0.52+` (local simulator default) | Qiskit `0.x`/`1.x` legacy `execute()`/`BackendV1` APIs |
| **Frontend** | **Next.js** `16.5+` (App Router, Turbopack, `'use cache'`), **React** `19.3+` + React Compiler, **TypeScript** `7+` strict, **pnpm** | Pages Router, `forwardRef`, `npm`/`yarn`, `eslint`+`prettier` |
| **Styling & UI** | **Tailwind CSS** `4.3+` (CSS-first `@theme`, OKLCH), **shadcn/ui** on **Base UI** (`@base-ui/react`), **Biome** `2.6+`, **Motion** `15+` | `tailwind.config.js`, generic dark purple/neon AI-slop templates |
| **Maps, Charts & Data** | **MapLibre GL JS** `6.21+` (Globe View), **deck.gl** `9.4+` (`MapLibreOverlay`, `interleaved: true`), `react-map-gl` `8+`, **Recharts** `3.11+`, **TanStack Query v5 / Table v9**, `openapi-fetch` | Mapbox paid tokens, hand-written duplicate API TS interfaces |

## 3. Monorepo Map & Scoped Rules (Progressive Disclosure)

Read the nearest scoped `AGENTS.md` before editing files in a package:
- `services/api/AGENTS.md` — Public FastAPI gateway, Auth/RBAC (B1), 5+ Cross-Source Analytics (B2), gRPC client (E2), Quantum QAOA (F), N1/N3.
- `services/ingestion/AGENTS.md` — Internal gRPC server (E1/E2), Playwright + autoconsent, RIPEstat & GLEIF ETLs (A1–A3), N1 resilience.
- `apps/web/AGENTS.md` — Editorial Intelligence Light-First UI, anti-slop laws, 3D Globe Arc Map, User (C1) & Admin (C2) dashboards.
- `proto/ingestion.proto` — Single source of truth for internal gRPC contracts.
- `docs/mcp-setup.md` — Mandatory and recommended MCP servers for Aleix & Bru.
- `docs/ai-usage-log.md` — Required UdL academic AI-disclosure log.

## 4. Mandatory Skills & MCP Protocol

### Skills (`.agents/skills/`) — Load On Demand Before Implementing
- **Frontend / UI / Performance:** `egressmap-frontend-craft`, `vercel-react-best-practices`, `web-design-guidelines`, `vercel-composition-patterns`, `vercel-react-view-transitions`
- **API / Database / Auth:** `egressmap-fastapi-crdb`
- **gRPC / Playwright / ETL:** `egressmap-grpc-ingestion`
- **Quantum QAOA (Module F):** `egressmap-quantum-qaoa`
- **Resilience / Load Testing (N1–N3):** `egressmap-resilience-loadtest`

### MCP Servers (Mandatory Verification)
1. **`context7` MCP (REQUIRED before library code):** Always resolve and query up-to-date docs for FastAPI 0.165+, Next.js 16.5+, React 19.3+, Tailwind v4, Base UI, MapLibre v6, deck.gl v9, Recharts v3, Qiskit 2.6+, and `grpcio` instead of guessing from training memory.
2. **`chrome-devtools` MCP (REQUIRED after UI changes):** Inspect the live rendered page, take screenshots, confirm zero console/hydration/network errors, and verify accessibility + Core Web Vitals (LCP/CLS) before marking frontend tasks done.

## 5. Three-Tier Boundaries

### ALWAYS
- Keep code modular, typed, and verified: run `ruff check` + `ty check` + `pytest` (Python) or `biome check` + `typecheck` (web) before finishing a task.
- Respect external API rate limits (`RIPEstat`: <6 concurrent; `GLEIF`: ≤60 req/min) with explicit timeouts, exponential backoff (timeouts/5xx/429 only, never other 4xx), circuit breakers, and Valkey caching.
- Log every backend request as structured JSON (`structlog`) containing `request_id`; degrade gracefully with `data_age_seconds` and `stale: true` when upstream fails.
- Append a concise entry to `docs/ai-usage-log.md` whenever generating non-trivial UI components or architecture changes (mandatory for the UdL report).
- Use Conventional Commits (`feat:`, `fix:`, `chore:`, `docs:`, `test:`) on feature branches (`feat/aleix-...` or `feat/bru-...`) branched from `development`.
- **Branching model:** Open all feature PRs against `development` (integration branch). Reserve `main` strictly for verified, stable releases merged from `development`.

### ASK FIRST
- Adding new top-level dependencies, Docker services, or database schema breaking changes.
- Enabling real IBM Quantum hardware (`ENABLE_IBM_QUANTUM=true` — hard cap of 5 hardware jobs, ≤4,000 shots each across the entire project).
- Pushing force changes or rewriting git history.

### NEVER
- Commit secrets, `.env` files, API keys, or log passwords/JWT tokens.
- Use any Non-Commercial (`-NC`) dataset (e.g., DuckDuckGo Tracker Radar data or Ghostery TrackerDB). Code library `@duckduckgo/autoconsent` (MPL-2.0, used unmodified, fetched at build time and not redistributed in-repo) is allowed; its bundled `data/` crawl statistics are not used.
- Hand-edit generated protobuf files (`*_pb2.py`, `*_pb2_grpc.py`, `*_pb2.pyi`).
- Expose `services/ingestion` (gRPC) on a public Docker host port.
- Run `k6` load tests against RIPEstat, GLEIF, or third-party websites — target only local/staging EgressMap endpoints.
- Ship generic "AI slop" UI (dark neon-purple gradients, glowing blobs, card-inside-card clutter, `Inter`/system-only typography, or unstyled defaults).
