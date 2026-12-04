---
name: egressmap-fastapi-crdb
description: >-
  Backend architecture skill for EgressMap's public REST API (FastAPI 0.165+, Python 3.14,
  Pydantic v2, SQLAlchemy 2.1+ async, Alembic, CockroachDB v26.2 LTS, Valkey 9.2, PyJWT,
  pwdlib Argon2id, structlog). Use when implementing auth/RBAC, analytics endpoints,
  database models, migrations, caching, logging, or FastAPI tests in services/api.
---

# EgressMap FastAPI + CockroachDB + Valkey Engineering

Query `context7` for FastAPI, SQLAlchemy 2, Alembic, `pydantic-settings`, and `structlog` before writing non-trivial boilerplate.

## 1. Modern Python 3.14 & FastAPI 0.165+ Standards

- Manage dependencies exclusively with **`uv`** (`pyproject.toml` + `uv.lock`). Lint/format with **Ruff**, type-check with **`ty`**, test with **`pytest`**.
- Use modern `typing.Annotated` for FastAPI dependencies (`CurrentUser = Annotated[User, Depends(get_current_user)]`, `AdminUser = Annotated[User, Depends(require_admin)]`, `DbSession = Annotated[AsyncSession, Depends(get_db)]`).
- Use **lifespan context managers** (`@asynccontextmanager async def lifespan(app: FastAPI)`) for initializing SQLAlchemy engine, Valkey async client, and gRPC channel — never `@app.on_event`.
- Keep routers thin: `routers/` (HTTP & OpenAPI contracts) → `services/` (business logic, scoring, caching) → `repositories/` (CockroachDB SQLAlchemy queries).

## 2. Module B1 — Authentication & RBAC Security Invariants

- **Password hashing:** `pwdlib.PasswordHash((Argon2Hasher(),))` — never `passlib` or plain SHA/MD5.
- **JWT tokens:** `PyJWT` with distinct `access` (short TTL, e.g. 15m) and `refresh` (7d, carries unique `jti`) token types (`typ` claim). Store refresh `jti` allowlist/denylist in Valkey for rotation and `POST /auth/logout` revocation.
- **Indistinguishable `401` on login (Mandatory Rubric Requirement):**
  - If email does not exist, still run a dummy Argon2id verify against a precomputed hash before returning the exact same `401` JSON payload as a wrong password — preventing both message-based and timing-based account enumeration.
- **Soft Delete:** `DELETE /users/{user_id}` sets `deleted_at = now()` and revokes active refresh tokens, returning `204`. Deleted users cannot log in or refresh.
- **RBAC:** `POST /auth/register` ALWAYS assigns `role="user"`. Only an authenticated `admin` can call `GET /users` or `PUT /users/{user_id}/role`.

## 3. CockroachDB v26.2 LTS + SQLAlchemy Async Rules

- Connect via `postgresql+psycopg://` (psycopg v3 async) or `postgresql+asyncpg://` using `cockroachdb` dialect awareness (`pool_pre_ping=True`).
- **Idempotency everywhere:** Use PostgreSQL/CockroachDB `INSERT ... ON CONFLICT (...) DO UPDATE SET ...` for scan observations, ASN records, and GLEIF entities so re-running ETLs never duplicates rows.
- **Serialization retry (`SQLSTATE 40001`):** Wrap mutating CockroachDB transactions in a small bounded retry helper (up to 3 retries with exponential backoff) for Raft contention resilience.
- **Indexing for N2 Load Test:** Design composite indexes explicitly in Alembic migrations (e.g., `(domain, scan_bucket_date DESC, phase)`, `(asn, holder_key)`) and document before/after query latency for the N2 report.

## 4. Module B2 — Cross-Source Analytics & Unified Error Envelope

Every response across `services/api` follows consistent contracts:
- **Unified error envelope** registered via FastAPI exception handlers (`HTTPException`, `RequestValidationError`, `GrpcMappedError`, unhandled `Exception`):
  ```json
  {
    "error": {
      "code": "SOURCE_UNAVAILABLE",
      "message": "Human-readable explanation",
      "request_id": "req_01J...",
      "details": {}
    }
  }
  ```
- **Explicit incomplete-data & freshness metadata (Mandatory Rubric B2 + N1):**
  Every analytical response includes a `meta` block:
  ```json
  {
    "meta": {
      "data_age_seconds": 142,
      "stale": false,
      "incomplete_sources": [],
      "sources": {
        "ripestat": { "last_success_at": "...", "status": "ok" },
        "gleif": { "last_success_at": "...", "status": "ok" }
      }
    }
  }
  ```
- **Sovereignty Scoring Formula (Single Source of Truth in `app/domain/scoring.py`):**
  - Base score `100`, clamped to `[0, 100]`:
    - `EU_SOVEREIGN` (EU/EEA physical server AND EU/EEA ultimate parent): `0`
    - `EU_EDGE_US_PARENT` (EU/EEA physical server, non-EEA ultimate parent): `-6` per pre-consent third party
    - `NON_EU_DIRECT` (non-EEA physical server): `-12` per pre-consent third party
    - Non-essential cookie in `pre_consent`: `-8`
    - Third-party leak persisting in `post_reject`: `-15`
  - Grade buckets: `95-100: A+`, `85-94: A`, `70-84: B`, `55-69: C`, `35-54: D`, `0-34: F`.
- **OpenAPI completeness:** Every route declares `summary`, `description` (explaining how to interpret every metric), `response_model`, and `responses` with concrete examples.

## 5. Observability & Usage Telemetry (N3 + C2)

- Middleware assigns/propagates `X-Request-ID`, binds it via `structlog.contextvars.bind_contextvars(request_id=...)`, logs JSON (`method`, `path`, `status_code`, `duration_ms`, `user_id`, `request_id`), and NEVER logs `Authorization`, cookies, passwords, or tokens.
- Record lightweight usage telemetry (endpoint template, user ID, status code, duration) asynchronously so `C2` Admin Dashboard displays requests/endpoint, requests/user, and error rates.
