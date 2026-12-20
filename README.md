<p align="left">
  <img src="./docs/assets/logo.svg" alt="EgressMap logo" width="44" height="44" />
</p>

# EgressMap

**Where does your data really go?** Enter a website: EgressMap opens it in a real browser, records every server it contacts, and tells you **where those servers physically are** and **which company legally controls them**, before and after you click *Reject all*.

*Project 2: Web Services, Distributed Computing (Universitat de Lleida, 2026/27), built as a real SaaS from day one.*

![stack](https://img.shields.io/badge/CockroachDB-3%20nodes-6933FF) ![valkey](https://img.shields.io/badge/Valkey-9.2-DC382D) ![fastapi](https://img.shields.io/badge/FastAPI-0.165-009688) ![next](https://img.shields.io/badge/Next.js-16.5-000000) ![py](https://img.shields.io/badge/Python-3.14-3776AB) ![grpc](https://img.shields.io/badge/gRPC-internal-244C5A)

---

## The idea in one picture

A server can sit in Frankfurt and still be legally controlled from the US. EgressMap separates the two questions:

```mermaid
flowchart LR
    U([You enter a URL]) --> B[Real browser visit<br/>Playwright + autoconsent]
    B --> H[Every host contacted<br/>+ the IP actually used]
    H --> R["RIPEstat<br/>IP → ASN → <b>physical location</b>"]
    R --> G["GLEIF<br/>operator → <b>legal ultimate parent</b>"]
    G --> V{{"Verdict per connection"}}
    V --> A["🟢 EU servers, EU parent"]
    V --> C["🟠 EU servers, non-EU parent<br/>(the 'anycast illusion')"]
    V --> D["🔴 Servers outside the EEA"]
```

Every number on screen is **measured**. If something can't be determined (a server with no location, an operator GLEIF doesn't know) it is shown as unknown and flagged, never guessed.

---

## Run it locally (2 commands)

Requires Docker. Nothing else.

```bash
make up        # creates .env with fresh secrets, builds and starts everything
make smoke     # (other terminal) health + login + analytics check
```

| What | Where |
| :-- | :-- |
| Web app | http://localhost:3000 |
| API + interactive docs | http://localhost:8000/docs |
| CockroachDB console | http://localhost:8081 (all host ports are picked free by `make setup` and printed there) |
| Admin login | `admin@egressmap.local`, password in `.env` (`BOOTSTRAP_ADMIN_PASSWORD`) |

The database fills itself: on first start the ingestion service scans the 58 watchlist sites with RIPEstat and then resolves their legal owners with GLEIF (`ETL_RUN_ON_START`, about 5 to 10 minutes), and repeats both on their schedule. Admins can also run them by hand from **Admin**, and any signed-in user can scan a single URL from Orbit.

**Try it without an account:** every visitor gets one free scan per IP (the report page offers it when a site hasn't been scanned). After that, sign in to keep scanning. The limit lives in Valkey, stores only a keyed hash of the IP, and is configurable (`GUEST_SCAN_LIMIT`, `GUEST_SCANS_PER_DAY_GLOBAL`, `TRUSTED_PROXY_HOPS`; see `.env.example`).

Port clash with another project? `make setup` already picks free ports when it creates `.env`; to change them later, edit `API_HOST_PORT`, `WEB_HOST_PORT`, `CRDB_*_HOST_PORT` in `.env`.

---

## Architecture

```mermaid
flowchart TB
    subgraph Browser
      W["Next.js 16<br/>MapLibre globe · deck.gl · hand-built SVG Atlas"]
    end

    subgraph public_net["public network"]
      API["FastAPI<br/>auth · analytics · ETL proxy · SSE"]
      ING["Ingestion (gRPC)<br/>Playwright · ETL · scheduler"]
    end

    subgraph internal_net["internal network (no host ports)"]
      DB[("CockroachDB<br/>3-node Raft")]
      VK[("Valkey 9.2<br/>cache · refresh tokens")]
    end

    W -- "HTTPS + JWT" --> API
    API -- "SQL" --> DB
    API -- "cache" --> VK
    API -- "gRPC + shared secret" --> ING
    ING -- "upserts" --> DB
    ING -- "cache" --> VK
    ING -- "rate-limited, retried, circuit-broken" --> RIPE[(RIPEstat)]
    ING --> GLEIF[(GLEIF)]
    ING -- "headless Chromium" --> WEB[(Scanned websites)]
```

Design rules worth knowing:

- **The ingestion service is never published to the host.** Only the API can call it, and every call carries a shared secret.
- **The browser is treated as hostile.** It runs as a non-root user, and every URL (and every sub-request) is checked so it can never reach private networks (anti-SSRF).
- **Upstream failures degrade, they don't crash.** RIPEstat and GLEIF calls use timeouts, jittered backoff (only on timeouts/5xx/429), rate limits and circuit breakers. If one is down, stored data is still served and flagged `stale`.

### What happens when you scan a site

```mermaid
sequenceDiagram
    autonumber
    actor User
    participant Web as Web
    participant API as API
    participant Ing as Ingestion
    participant Net as Chromium
    participant Ext as RIPEstat / GLEIF
    participant DB as CockroachDB

    User->>Web: Scan example.com
    Web->>API: POST /analytics/scan
    API->>Ing: gRPC ScanDomain (idempotent)
    API-->>Web: 202 run id
    Web->>API: GET /etl/runs/{id}/stream (SSE)
    Ing->>Net: Visit page, record hosts + IPs
    Note over Net: phase 1: before any consent
    Net->>Net: Click "Reject all" if a banner is recognised
    Note over Net: phase 2: reload, record again
    Ing->>Ext: IP → ASN → location, operator → legal parent
    Ing->>DB: store scan (replaces that day's snapshot)
    Ing-->>API: progress events
    API-->>Web: live progress, then done
    Web->>API: GET /analytics/domains/example.com/map
    API->>DB: read + score
    API-->>Web: report
```

### The score, explained

No hidden penalties. For each server contacted **before consent** whose location is known:

| Verdict | Weight |
| :-- | :-: |
| 🟢 EU/EEA server **and** EU/EEA owner confirmed by GLEIF | **1.0** |
| 🟠 EU/EEA server, owner confirmed **outside** the EEA | **0.5** |
| 🔵 EU/EEA server, owner **not resolved** (we make no claim either way) | **0.5** |
| 🔴 Server outside the EEA | **0** |

`score = 100 × (sum of weights) ÷ (number of located servers)` → grade **S** (≥95) · **A** (≥85) · **B** (≥70) · **C** (≥55) · **D** (≥35) · **F**.

A server only counts as *located* when the geolocation reaches a **city**. Country-only fixes are shown as "approximate" and left out of the score: geolocation databases fall back to the country where the IP block is *registered*, which says where the owner is, not where the server is (e.g. Wikimedia's servers in Amsterdam come back as "United States"). A site with no located servers is shown as *not graded* rather than given a number.

Consent behaviour is reported separately (how many third parties are *still* contacted after *Reject all*) and is shown as "not evaluated" when no cookie banner was recognised. Note that *not recognised* does not prove *absent*: custom banners and pay-or-consent walls with no reject button exist.

### Data model

```mermaid
erDiagram
    domains ||--o{ scans : "daily snapshot"
    scans ||--o{ scan_observations : contains
    scan_observations }o--|| asns : "operated by"
    asns }o--o| gleif_entities : "legal owner"
    etl_runs ||--o{ scans : produced
    users ||--o{ usage_events : makes

    domains { string domain PK string sector bool active }
    scans { string domain PK date bucket PK string reject_outcome string cmp_name }
    scan_observations { string host string ip int asn string country float lat float lon string phase }
    asns { int asn PK string holder }
    gleif_entities { string holder_key PK string parent_name string parent_country string match }
    etl_runs { uuid run_id PK string request_key UK string status }
```

---

## Repository map

```text
.
├── apps/web/            Next.js app (landing, dashboard, per-site report, admin)
├── services/
│   ├── api/             FastAPI gateway: auth/RBAC, analytics, ETL proxy, health
│   └── ingestion/       gRPC service: Playwright probe, RIPEstat + GLEIF ETLs, scheduler, CLI
├── libs/
│   ├── db/              Shared SQLAlchemy models + CockroachDB dialect
│   └── verified-core/   Formally verified Rattle + AnTT x86-64 core (anti-SSRF, scoring, RTT)
├── proto/               ingestion.proto: the internal API contract (single source of truth)
├── scripts/             setup.sh (creates .env), smoke.sh (post-start check)
├── loadtests/           k6 scenarios (local only, never against RIPEstat/GLEIF)
├── docs/                architecture, AWS deployment, AI usage log
└── docker-compose.yml   the whole stack
```

## Everyday commands

| Command | Does |
| :-- | :-- |
| `make up` / `make up-d` | Build and start everything (foreground / background) |
| `make smoke` | Health, admin login and analytics check |
| `make down` | Stop (keeps the data volumes) |
| `make proto` | Regenerate gRPC stubs (never hand-edit them) |
| `make test-infra` | Start CockroachDB + Valkey for the integration tests |
| `make test` | All Python test suites |
| `make lint` / `make typecheck` | Ruff + Biome / ty + TypeScript |
| `make vendor` | Download the pinned autoconsent bundle to run the probe outside Docker |

Run a scan without the UI: `cd services/ingestion && uv run python -m app.cli scan https://example.com`

## Formally verified core (Rattle + AnTT)

The security- and business-critical pure domain functions of EgressMap — the **anti-SSRF IPv4/IPv6 network filter** (`services/ingestion/app/net/ssrf.py`), the **3-pillar sovereignty scoring & GDPR Art. 45 tier engine** (`services/api/app/domain/scoring.py`, `regions.py`), and the **speed-of-light RTT guard** (`services/ingestion/app/probe/geo_hints.py`) — also ship as a formally verified native x86-64 crate in **[`libs/verified-core/`](./libs/verified-core/README.md)** written in Anthropic's [**Rattle**](https://github.com/anthropics/rattle) (dependently-typed Rust-like language + **AnTT** proof assistant).

- **Machine-checked theorems ([`libs/verified-core/core/proofs/Lib.antt`](./libs/verified-core/core/proofs/Lib.antt)):** **24 standalone AnTT theorems** + full function contracts (`requires`/`ensures`, `#![total]`, zero panics, zero integer overflow) verified down to x86-64 O3 machine code (`204 KB` static binary): proves that loopback (`127/8`, `::1`), RFC 1918 (`10/8`, `172.16/12`, `192.168/16`), CGNAT (`100.64/10`), cloud metadata (`169.254/16` and `::ffff:169.254.*.*`), IPv6 ULA/link-local/multicast, and IPv4 multicast/reserved ranges can never pass `is_public_ip`; that combined sovereignty scores are always in `[0, 100]`; that trackers never outscore cookieless CDNs; that extra pre-consent cookies, persisting cookieless CDNs (softer than generic 3P), persisting trackers, or a site's own tracking hosts can never improve the consent pillar; and that `< 50 ms` RTT to `US` is always flagged as an Anycast contradiction.
- **Verified parity & real benchmark (`make test-verified`):** **100% differential parity across 13,921 test cases** (`6,080` IPv4/IPv6 SSRF + `4,732` GDPR tier & RTT cases across all 676 ISO codes + `3,109` exhaustive 3-pillar scoring combinations) and **14×–17.3× faster** on 20,000 IPv4 anti-SSRF checks (`~250 ms` Python vs `~14–17 ms` Rattle O3 batch).
- **Zero-friction fallback:** Docker and non-x86-64 hosts (e.g. Apple Silicon) run pure Python automatically. On x86-64 Linux with `libs/verified-core/bin/egressmap_verified` built (`make verified-core`), `services/api` and `services/ingestion` delegate transparently to the verified binary (disable anytime with `EGRESSMAP_USE_RATTLE=0`).

## Quantum Infrastructure Diversification (Module F — QAOA Max-Cut)

EgressMap includes an asynchronous **Qiskit 2.6+** Quantum Approximate Optimization Algorithm (QAOA) service (`POST /quantum/jobs` → `202 Accepted`, `GET /quantum/jobs`, `GET /quantum/jobs/{job_id}`) with an interactive workbench at `/quantum`:

- Builds a weighted **infrastructure-dissimilarity graph** (`w_ij = 1 - |S_i ∩ S_j| / |S_i ∪ S_j|`) over observed RIPEstat ASNs and GLEIF ultimate legal parents across 4–10 monitored domains.
- Optimizes variational QAOA parameters (`p ∈ {1, 2}`) locally via `StatevectorEstimator` + SciPy `COBYLA`, samples bitstrings via `StatevectorSampler` (`ENABLE_IBM_QUANTUM=false` default; safe fallback metadata if enabled without credentials), and verifies every run against the **classical exact brute-force optimum** to report the true approximation ratio.

## Resilience, Load Testing & gRPC Benchmarks (N1 / N2 / E3)

Full measured evidence (10 & 50 VU k6 benchmarks comparing Valkey cache OFF vs ON, E3 internal gRPC hop latency overhead, N1 ingestion-down degradation drill, and live Module F QAOA runs) lives in **[`docs/benchmarks-n1-n2-e3.md`](./docs/benchmarks-n1-n2-e3.md)**.

## Quality gates

CI (`.github/workflows/ci.yml`) runs on every PR: Buf lint, then for API and ingestion Ruff, ty and pytest against a **real CockroachDB and Valkey**, then web lint, typecheck and production build, then the Docker images. Integration tests use throw-away databases and skip cleanly when the stack is absent.

## Deploying

See **[docs/deployment-aws.md](./docs/deployment-aws.md)**: frontend on AWS Amplify Hosting, backend as containers on AWS.

## Git workflow

`main` holds verified releases. `development` is the integration branch: open feature PRs against it. Use Conventional Commits (`feat:`, `fix:`, `docs:`…).

## More documentation

[`CONTEXT.md`](./CONTEXT.md) product spec and rubric · [`AGENTS.md`](./AGENTS.md) engineering rules · [`docs/architecture.md`](./docs/architecture.md) · [`docs/benchmarks-n1-n2-e3.md`](./docs/benchmarks-n1-n2-e3.md) · [`docs/ai-usage-log.md`](./docs/ai-usage-log.md)

## Data sources and licences

RIPEstat Data API (RIPE NCC) and GLEIF Global LEI (CC0). Cookie-banner rejection uses `@duckduckgo/autoconsent` (MPL-2.0), fetched at build time and used unmodified; none of DuckDuckGo's tracker datasets are used.
