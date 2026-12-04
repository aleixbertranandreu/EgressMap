# AGENTS.md — `services/api` (Public REST Gateway & Quantum Worker)

> Inherits root [`../../AGENTS.md`](../../AGENTS.md). Load `.agents/skills/egressmap-fastapi-crdb/SKILL.md` (and `egressmap-quantum-qaoa/SKILL.md` for Module F) before implementing features here.

## Scope & Responsibilities
- **Module B1 (Auth & RBAC):** JWT `access` + `refresh` tokens (`pyjwt`), Argon2id salted hashes (`pwdlib[argon2]`), refresh-token denylist/rotation in Valkey, indistinguishable `401` on wrong email vs. wrong password, soft-delete users (`deleted_at`), roles `user` / `admin`.
- **Module B2 (Analytics):** 5+ REST endpoints (≥3 cross-joining RIPEstat × GLEIF), validated filters/pagination/date ranges, explicit incomplete-data reporting (`incomplete_sources`, `data_age_seconds`, `stale`), unified JSON error envelope, complete OpenAPI examples & metric descriptions.
- **Module A3 + E2 (ETL Proxy & gRPC Client):** `/etl/{source}/run` (`202` + `Idempotency-Key` → `request_key`), `/results`, `/history`, and `/etl/runs/{run_id}/stream` (SSE bridging gRPC `WatchRun`). Every gRPC call sets a deadline, sends `x-internal-secret` metadata, and translates gRPC status codes via one centralized mapper (`app/grpc/errors.py`).
- **Module F (Quantum QAOA):** Async `POST /quantum/jobs` (`202`) and `GET /quantum/jobs/{id}` persisted in CockroachDB. Optimize QAOA (depth 1–2, Qiskit 2.6+) locally; compute exact brute-force optimum (≤1,024 cuts) + approximation ratio; default `ENABLE_IBM_QUANTUM=false`.
- **N1 & N3:** `GET /health` checking CockroachDB, Valkey, gRPC ingestion reachability, and last run/error per source (`ripestat`, `gleif`). Structured JSON logs via `structlog` with `request_id` contextvar; never log credentials or tokens; strict CORS allowlist; usage telemetry middleware (requests/endpoint, user, status, latency).

## Commands
```bash
uv sync --dev
uv run uvicorn app.main:app --reload --port 8000
uv run alembic upgrade head
uv run ruff check . && uv run ruff format --check .
uv run ty check
uv run pytest -v
```

## Non-Negotiable Code Patterns
- Use FastAPI `Annotated[...]` dependencies; never use deprecated `= Query(...)` defaults or `...` ellipses when Pydantic v2 field syntax applies.
- All DB access uses SQLAlchemy 2.1+ async (`AsyncSession`) with CockroachDB-safe idempotent `INSERT ... ON CONFLICT DO UPDATE` and transaction retry handling for serialization errors (`40001`).
- One error format across the entire API: `{"error": {"code": "...", "message": "...", "request_id": "...", "details": ...}}`.
- Keep ≥10 meaningful automated tests in `tests/` (auth + RBAC + indistinguishable 401, mocked ETL/gRPC client, ≥2 cross-source analytics endpoints, health degradation).
