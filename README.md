<p align="center">
  <img src="./docs/assets/readme/hero.svg" alt="EgressMap: a globe with measured data flows leaving Lleida for servers in Europe and the United States" width="100%" />
</p>

<p align="center">
  <a href="https://github.com/aleixbertranandreu/EgressMap/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/aleixbertranandreu/EgressMap/actions/workflows/ci.yml/badge.svg?branch=main" /></a>
  <img alt="Python 3.14" src="https://img.shields.io/badge/Python-3.14-3776AB?style=flat-square" />
  <img alt="FastAPI" src="https://img.shields.io/badge/FastAPI-0.165-009688?style=flat-square" />
  <img alt="Next.js 16" src="https://img.shields.io/badge/Next.js-16.5-111111?style=flat-square" />
  <img alt="CockroachDB 3 nodes" src="https://img.shields.io/badge/CockroachDB-3_nodes-1f2937?style=flat-square" />
  <img alt="Valkey" src="https://img.shields.io/badge/Valkey-9.2-1f2937?style=flat-square" />
  <img alt="gRPC" src="https://img.shields.io/badge/gRPC-internal-244C5A?style=flat-square" />
  <a href="#a-formally-verified-core"><img alt="Rattle verified core" src="https://img.shields.io/badge/Rattle-verified_core-1f2937?style=flat-square" /></a>
  <a href="#a-formally-verified-core"><img alt="24 machine-checked theorems" src="https://img.shields.io/badge/AnTT-24_theorems-10b981?style=flat-square" /></a>
  <a href="#quantum-splitting-sites-by-shared-infrastructure"><img alt="Qiskit 2.6 QAOA" src="https://img.shields.io/badge/Qiskit-2.6_QAOA-6929C4?style=flat-square" /></a>
  <a href="https://egressmap.aleixbertran.work"><img alt="Live" src="https://img.shields.io/badge/live-egressmap.aleixbertran.work-10b981?style=flat-square" /></a>
</p>

<p align="center">
  <b>Type a website. Watch where your data goes.</b><br/>
  EgressMap opens the site in a real browser, records every server it talks to,<br/>
  and tells you <b>where each one physically is</b>, <b>which company legally owns it</b>,<br/>
  and <b>what keeps flowing after you click “Reject all”</b>.<br/>
  <sub>Security-critical anti-SSRF and scoring logic is also verified in <a href="#a-formally-verified-core">Rattle + AnTT</a> (24 theorems, 13,921/13,921 parity).</sub>
</p>

<p align="center">
  <a href="https://egressmap.aleixbertran.work"><b>Open the live app → egressmap.aleixbertran.work</b></a>
</p>

<p align="center">
  <a href="#see-it">See it</a> ·
  <a href="#what-we-found">What we found</a> ·
  <a href="#how-a-scan-works">How a scan works</a> ·
  <a href="#the-score">The score</a> ·
  <a href="#architecture">Architecture</a> ·
  <a href="#live-deployment">Live</a> ·
  <a href="#run-it-in-two-commands">Run it</a> ·
  <a href="#evidence">Evidence</a>
</p>

<p align="center"><sub>Project 2 · Web Services and Distributed Computing · Universitat de Lleida 2026/27 · Aleix Bertran & Bru</sub></p>

---

## See it

<p align="center">
  <img src="./docs/assets/readme/orbit-trace.webp" alt="Tracing elpais.com on the globe: the camera flies to Madrid and every connection is drawn as an arc to the server that received it" width="100%" />
</p>

<p align="center"><sub><b>Orbit.</b> Tracing <code>elpais.com</code>: the globe flies to the site and draws one arc per connection, coloured by who controls the server. The panel scores the site and names every company that received data.</sub></p>

---

## What we found

A server in Frankfurt can still be owned, and legally reachable, from the United States. EgressMap measures both sides of that question for every connection. Across the 60 sites scanned on **20 December 2026**:

<table>
  <tr>
    <td align="center" width="25%"><h2>94%</h2><sub>of the servers a site uses<br/>are <b>physically in the EU</b></sub></td>
    <td align="center" width="25%"><h2>14%</h2><sub>are <b>owned by European</b><br/>companies</sub></td>
    <td align="center" width="25%"><h2>28 / 30</h2><sub>sites whose banner could be refused<br/>keep sending data <b>after “Reject all”</b></sub></td>
    <td align="center" width="25%"><h2>58 · C</h2><sub>average sovereignty score<br/>(0 to 100, graded S to F)</sub></td>
  </tr>
</table>

That gap between *where* and *who* is what we call the **anycast illusion**: an EU edge in front of a non-EU owner. Every number on screen comes from a measurement. When something cannot be determined, such as a server with no city or an operator GLEIF does not know, it is shown as unknown and left out of the score, never guessed.

---

## How a scan works

<p align="center">
  <img src="./docs/assets/readme/scan-flow.svg" alt="Six stages: real browser, before consent, reject all, where (RIPEstat), who owns it (GLEIF), score" width="100%" />
</p>

<p align="center">
  <img src="./docs/assets/readme/live-scan.webp" alt="A live scan of twitch.tv: the site has never been measured, the panel streams each stage, then the arcs appear" width="100%" />
</p>

<p align="center"><sub><b>A site nobody had measured.</b> Signed in, typing <code>twitch.tv</code> starts a live scan: the panel streams each stage as it happens (the wait is sped up ×5), then the result lands on the globe. Anonymous visitors get one free scan.</sub></p>

<details>
<summary><b>The same scan, step by step, across the services</b></summary>

```mermaid
sequenceDiagram
    autonumber
    actor You
    participant Web as Next.js
    participant API as FastAPI
    participant Ing as Ingestion (gRPC)
    participant Chr as Chromium
    participant Ext as RIPEstat · GLEIF
    participant DB as CockroachDB

    You->>Web: twitch.tv
    Web->>API: POST /analytics/scan
    API->>Ing: ScanDomain (idempotent request key)
    API-->>Web: 202 + run id
    Web->>API: GET /etl/runs/{id}/stream (SSE)
    API->>Ing: WatchRun (server stream)
    Ing->>Chr: visit, record every host and IP
    Note over Chr: phase 1, before any consent
    Chr->>Chr: autoconsent clicks “Reject all”
    Note over Chr: phase 2, reload and record again
    Ing->>Ext: IP → network → city · operator → legal parent
    Ing->>DB: store the day’s snapshot
    Ing-->>API: progress events
    API-->>Web: live progress, then done
    Web->>API: GET /analytics/domains/twitch.tv/map
    API-->>Web: scored dossier with every arc
```

</details>

---

## The score

Three pillars, all measured, all shown on screen with their own number:

```mermaid
%%{init: {"themeVariables": {"pie1": "#10b981", "pie2": "#38bdf8", "pie3": "#f59e0b", "pieStrokeColor": "#0d1117", "pieOuterStrokeColor": "#30363d", "pieSectionTextColor": "#0d1117", "pieTitleTextSize": "18px"}}}%%
pie showData
    title Weight of each pillar in the 0 to 100 score
    "Own infrastructure" : 35
    "Third parties" : 40
    "Consent and cookies" : 25
```

| Pillar | What it measures |
| :-- | :-- |
| **Own infrastructure** (35%) | Where the site’s own servers are and who owns them: EU/EEA, a country with a GDPR adequacy decision, the US, or elsewhere. |
| **Third parties** (40%) | Every other company that receives data, counted once per legal owner and weighted by role: a cookieless CDN costs less than an ad tracker. |
| **Consent** (25%) | Third parties setting cookies, and the site’s own tracking hosts, before any consent (−0.12 each), and what still receives data after “Reject all” (−0.28 per tracker, −0.18 per other service, −0.05 per cookieless CDN). |

**Worked example** (illustrative site, not a measurement):

| Pillar | What was seen | Pillar score | Weight | Points |
| :-- | :-- | :-: | :-: | :-: |
| Own infrastructure | EU server, EU owner (1.00) | 100 | 35% | 35.0 |
| Third parties | EU-located US CDN (0.62, role weight 0.7) and US tracker (0.35, role weight 1.6) | 43 | 40% | 17.3 |
| Consent | Tracker sets a cookie first (−0.12) and survives “Reject all” (−0.28); CDN survives too (−0.05) | 55 | 25% | 13.8 |
| **Total** | | | | **66 → C** |

Each third-party owner counts once, weighted by role: tracker 1.6, other third party 1.0, CDN or academic 0.7.

<details>
<summary><b>How one connection is scored</b></summary>

A connection counts only when its server is located to a **city** (country-only fixes from IP registries describe the owner’s paperwork, not the machine). Then:

| Server location | Owner | Score |
| :-- | :-- | :-: |
| EU/EEA | EU/EEA | 1.00 |
| EU/EEA | GDPR-adequate country (CH, GB, JP…) | 0.88 |
| EU/EEA | not resolved by GLEIF | 0.78 |
| EU/EEA | outside, as a CDN / as a tracker | 0.62 / 0.35 |
| United States | first party on its own network / tracker | 0.55 / 0.10 |
| Other non-adequate country | tracker | 0.00 |

Grades: **S** ≥ 95 · **A** ≥ 85 · **B** ≥ 70 · **C** ≥ 55 · **D** ≥ 35 · **F** below. A site with no located server is shown as *not graded*. The full table lives in [`services/api/app/domain/scoring.py`](./services/api/app/domain/scoring.py), and the same function is formally verified (see [below](#a-formally-verified-core)).

</details>

<p align="center">
  <img src="./docs/assets/readme/report.webp" alt="Full report for wallapop.com: score 39 D, jurisdiction split, traffic by role, and a table of every connection with its owner, network, role and consent outcome" width="100%" />
</p>

<p align="center"><sub><b>Full report.</b> Every connection with its city, IP, legal owner (with LEI), network, role and whether it survived “Reject all”. Exportable as JSON.</sub></p>

---

## Ranking

<p align="center">
  <img src="./docs/assets/readme/ranking.webp" alt="The ranking: filtering by grade, searching wallapop, opening its row and tracing it on the globe" width="100%" />
</p>

<p align="center"><sub>Filter by grade, search, open a row to see where the data goes and who receives it, and send it to the globe in one click.</sub></p>

<p align="center">
  <img src="./docs/assets/readme/day-night.webp" alt="The landing page split diagonally between the night theme with the Moon and the day theme with the Sun" width="100%" />
</p>

<p align="center"><sub><b>Night and day.</b> Click the Moon or the Sun to switch theme; the globe re-lights with it.</sub></p>

---

## Architecture

```mermaid
flowchart LR
    subgraph client["Browser"]
      W["Next.js 16 · React 19<br/>MapLibre globe + deck.gl arcs"]
    end

    subgraph public_net["public network"]
      API["FastAPI gateway<br/>auth · RBAC · analytics · SSE · quantum jobs"]
      ING["Ingestion service<br/>gRPC · Playwright · ETLs · scheduler"]
    end

    subgraph internal_net["internal network · no host ports"]
      DB1[("CockroachDB 1")]
      DB2[("CockroachDB 2")]
      DB3[("CockroachDB 3")]
      VK[("Valkey<br/>cache · rate limits · tokens")]
    end

    W -- "HTTPS · JWT · SSE" --> API
    API -- "gRPC + shared secret + deadlines" --> ING
    API --> DB1
    API --> VK
    ING --> DB1
    ING --> VK
    DB1 <-. "Raft" .-> DB2
    DB2 <-. "Raft" .-> DB3
    DB3 <-. "Raft" .-> DB1
    ING -- "rate-limited · retried · circuit-broken" --> RIPE[(RIPEstat)]
    ING --> GLEIF[(GLEIF)]
    ING -- "headless Chromium" --> SITES[(Scanned websites)]
```

- **Distributed by design.** Three CockroachDB nodes replicate every range with Raft, so the data survives a node going down (the services connect through `crdb-1`; stopping `crdb-2` or `crdb-3` is invisible to users). The browser never talks to ingestion: only the API can, over gRPC with a shared secret and deadlines on every call.
- **Upstreams fail, the product does not.** RIPEstat and GLEIF calls have timeouts, jittered backoff only on timeouts/5xx/429, rate limits (RIPEstat under 6 concurrent, GLEIF ≤ 60/min) and a circuit breaker each. When one is down, stored data is served and flagged `stale` with its age.
- **The browser is hostile.** Chromium runs unprivileged and every URL and sub-request is checked so a scanned page can never reach private networks (anti-SSRF, also formally verified).
- **It fills itself.** On first start, ingestion scans the watchlist with RIPEstat and then resolves owners with GLEIF; both repeat on a schedule.

<details>
<summary><b>Data model</b></summary>

```mermaid
erDiagram
    domains ||--o{ scans : "one snapshot per day"
    scans ||--o{ scan_observations : contains
    scan_observations }o--|| asns : "network"
    asns }o--o| gleif_entities : "legal owner"
    etl_runs ||--o{ scans : produced
    users ||--o{ usage_events : makes
    users ||--o{ quantum_jobs : submits

    domains { string domain PK string sector bool active }
    scans { string domain PK date bucket PK string status string reject_outcome string cmp_name }
    scan_observations { string target_domain string ip int asn string physical_city float lat float lon string phase }
    asns { int asn PK string holder }
    gleif_entities { string holder_key PK string lei string parent_name string parent_country }
    etl_runs { uuid run_id PK string request_key UK string trigger string status }
    quantum_jobs { uuid id PK string status json request json result string backend }
```

</details>

<details>
<summary><b>The internal gRPC contract</b></summary>

[`proto/ingestion.proto`](./proto/ingestion.proto) is the single source of truth; stubs are generated (`make proto`), never edited.

| RPC | Purpose |
| :-- | :-- |
| `StartRun` | Start a RIPEstat or GLEIF ETL; idempotent on its request key |
| `ScanDomain` | Scan one URL on demand |
| `WatchRun` | Server stream of progress events, relayed to the browser as SSE |
| `GetRun` | Status and counters of a run |
| `HealthCheck` | Overall status and the health of each upstream source, used by `/health` |

</details>

---

## A formally verified core

The functions that guard the system and decide the grade are also written in **[Rattle](https://github.com/anthropics/rattle)** with proofs in its **AnTT** prover, compiled to a 204 KB x86-64 binary that the Python services call when it is present ([`libs/verified-core/`](./libs/verified-core/README.md)).

| What is proved | Examples |
| :-- | :-- |
| **Anti-SSRF** | Loopback, RFC 1918, CGNAT, cloud metadata (`169.254/16`, also IPv4-mapped IPv6), IPv6 ULA and link-local can never pass `is_public_ip`. |
| **Scoring** | Scores always stay in 0 to 100; a tracker never outscores a cookieless CDN; extra trackers, persisting services or a site’s own tracking hosts can never *raise* the consent score. |
| **Physics** | Under 50 ms round trip to the US is always flagged as an anycast contradiction. |

**24 machine-checked theorems**, **13,921 / 13,921** identical answers against the Python implementation in a differential test, and anti-SSRF checks **14.7× faster**. Docker and non-x86 hosts run the pure-Python path automatically (`EGRESSMAP_USE_RATTLE=0` forces it).

---

## Quantum: splitting sites by shared infrastructure

<p align="center">
  <img src="./docs/assets/readme/quantum.webp" alt="The quantum workbench: six sites split into two groups by QAOA, matching the exact optimum" width="100%" />
</p>

Which sites would fail together if one provider went down? EgressMap builds a graph whose edges say how *different* two sites’ networks and owners are, and splits it in two with **QAOA** (Qiskit 2.6, local simulator) so that the two groups share as little hosting as possible: the split you would want if one provider failed. Every run is checked against the exact brute-force optimum, and every run we recorded reached **100%** of it. Real IBM hardware is off by default and capped (`ENABLE_IBM_QUANTUM`).

---

## Admin

<p align="center">
  <img src="./docs/assets/readme/admin.webp" alt="Admin: health of CockroachDB, Valkey, ingestion, RIPEstat and GLEIF, and buttons to run the pipelines with live events" width="100%" />
</p>

Health of every dependency with live latency and circuit state, ETL runs with a live event stream, raw RIPEstat and GLEIF data, user and role management, and usage statistics per endpoint and user.

---

## Live deployment

**https://egressmap.aleixbertran.work** runs on Vercel's free plan; the backend runs on our own machine and reaches the internet through a **Tailscale Funnel** with a fixed HTTPS address. Only the API is exposed: ingestion, CockroachDB and Valkey stay on private networks.

```mermaid
flowchart LR
    U([Browser]) --> V["Vercel<br/>Next.js"]
    U -- "REST + live events" --> F["Tailscale Funnel<br/>HTTPS"]
    V --> F
    F --> API["API"] --> P["ingestion · CockroachDB · Valkey<br/>private"]
```

No budget and no payment card: Azure for Students turned the account down, and AWS, Oracle and Google ask for a card. Vercel's free plan covers the frontend, and Funnel, unlike a Cloudflare quick tunnel, keeps a fixed URL and supports the server-sent events that live scans use. [`docs/deployment.md`](./docs/deployment.md) has the details, and [`deploy/`](./deploy/) has a one-command HTTPS deployment for any VM when there is a budget.

---

## Run it in two commands

Requires Docker, nothing else.

```bash
make up      # creates .env with fresh secrets, builds and starts the whole stack
make smoke   # in another terminal: health, admin login and analytics check
```

| What | Where |
| :-- | :-- |
| Web app | http://localhost:3000 |
| API and interactive docs | http://localhost:8000/docs |
| CockroachDB console | http://localhost:8081 |
| Admin | `admin@egressmap.local`, password in `.env` (`BOOTSTRAP_ADMIN_PASSWORD`) |

If a port is taken, `make setup` picks a free one when it writes `.env` and prints it.

- **The data arrives by itself.** About 5 to 10 minutes after the first start the ranking is full: ingestion scans the 58 watchlist sites, then resolves their owners (`ETL_RUN_ON_START`).
- **The admin always works.** Every start restores the `.env` admin (password, role, not deleted), so a demo cannot lock itself out (`BOOTSTRAP_ADMIN_ENFORCE`).
- **Try it without an account.** Each visitor gets one free scan per IP; the limit lives in Valkey and stores only a keyed hash of the IP (`GUEST_SCAN_LIMIT`).

<details>
<summary><b>Everyday commands</b></summary>

| Command | Does |
| :-- | :-- |
| `make up` / `make up-d` | Build and start everything (foreground / background) |
| `make down` / `make logs` | Stop (keeps the data) / follow the logs |
| `make smoke` | Health, admin login and analytics check |
| `make test-infra` then `make test` | Start CockroachDB and Valkey for tests, then run every Python suite |
| `make lint` / `make typecheck` | Ruff and Biome / ty and TypeScript |
| `make proto` | Regenerate the gRPC stubs |
| `make gen-api` | Regenerate the typed web client from the API’s OpenAPI schema |
| `make verified-core` / `make test-verified` | Build the Rattle binary / run the differential parity test |
| `make vendor` | Fetch the pinned autoconsent bundle to run the probe outside Docker |
| `make expose` | Publish the local API over HTTPS with Tailscale Funnel (the live deployment) |

Scan one site without the UI: `cd services/ingestion && uv run python -m app.cli scan https://example.com`

</details>

---

## Evidence

The full project report is [`docs/EgressMap-report.pdf`](./docs/EgressMap-report.pdf). Everything below was measured on the running stack; the details and raw files are in [`docs/benchmarks-n1-n2-e3.md`](./docs/benchmarks-n1-n2-e3.md).

| | Result |
| :-- | :-- |
| **N1 · resilience** | With `ingestion` stopped, analytics keep answering 200 from stored data, `/health` reports `degraded`, scans return a clean 503. It recovers on its own 5 s after a restart. |
| **N2 · load (k6, 60 s per level)** | At 50 users, the Valkey cache takes the API from **24 to 484 requests/s** and p95 from **3.35 s to 56 ms**, 0% errors. |
| **E3 · internal gRPC** | The extra hop costs about 13 to 17 ms at the median and stays at 213 ms p95 with 20 concurrent callers. |
| **Tests** | API 125 and ingestion 114 tests against real CockroachDB and Valkey; Biome, TypeScript and a production build for the web. CI runs all of it on every PR. |
| **Security** | No secrets in the repo, strict Pydantic validation, CORS limited to the UI, JSON logs with a `request_id` on every line and no passwords or tokens. |

<details>
<summary><b>Where each part of the assignment lives</b></summary>

| Module | Where |
| :-- | :-- |
| **A** · ETLs from 2 public APIs (RIPEstat, GLEIF) | [`services/ingestion/app/etl/`](./services/ingestion/app/etl/), [`clients/`](./services/ingestion/app/clients/) |
| **B1** · Auth and roles (JWT with refresh rotation, argon2) | [`services/api/app/routers/auth.py`](./services/api/app/routers/auth.py), [`users.py`](./services/api/app/routers/users.py) |
| **B2** · Cross-source analytics, one error format | [`services/api/app/routers/analytics.py`](./services/api/app/routers/analytics.py) and `/docs` |
| **C1** · User interface (globe, ranking, report, live scan) | [`apps/web/src/components/orbit/`](./apps/web/src/components/orbit/), [`ranking/`](./apps/web/src/components/ranking/) |
| **C2** · Admin (users, raw data, ETLs live, usage, health) | [`apps/web/src/components/admin/`](./apps/web/src/components/admin/) |
| **D** · Deployment (live) | [`docs/deployment.md`](./docs/deployment.md), [`deploy/`](./deploy/) |
| **E** · Internal gRPC service | [`proto/ingestion.proto`](./proto/ingestion.proto), [`services/ingestion/app/server.py`](./services/ingestion/app/server.py) |
| **F** · Quantum QAOA job service | [`services/api/app/quantum/`](./services/api/app/quantum/), `/quantum` |
| **N1 · N2 · N3** | [`docs/benchmarks-n1-n2-e3.md`](./docs/benchmarks-n1-n2-e3.md), [`loadtests/`](./loadtests/), [`.github/workflows/ci.yml`](./.github/workflows/ci.yml) |
| **Report** | [`docs/EgressMap-report.pdf`](./docs/EgressMap-report.pdf), LaTeX source in [`docs/report/`](./docs/report/) |
| **Demo** | [`docs/demo-runbook.md`](./docs/demo-runbook.md), the 10-minute script |

</details>

---

## Repository

```text
apps/web/              Next.js app: Orbit globe, ranking, report, quantum, admin
services/api/          FastAPI gateway: auth, analytics, ETL proxy, quantum jobs, health
services/ingestion/    gRPC service: Playwright probe, RIPEstat and GLEIF ETLs, scheduler
libs/db/               shared SQLAlchemy models and the CockroachDB dialect
libs/verified-core/    Rattle + AnTT verified core (anti-SSRF, scoring, RTT guard)
proto/                 ingestion.proto, the internal contract
deploy/                live tunnel script, one-command VM deployment (Caddy + HTTPS)
loadtests/             k6 scenarios and their raw results (local stack only)
docs/                  report (PDF + LaTeX), architecture, benchmarks, demo script, deployment, AI log
```

## Built with AI, in the open

We built EgressMap with AI coding agents and logged every significant session: what we asked, what came out, and what we had to correct. Aleix runs **Claude Code** and **Antigravity (Gemini)** side by side in the **Herdr** terminal multiplexer, where the agents can see each other’s work and message each other; Bru works with Antigravity. Both follow the same rules ([`AGENTS.md`](./AGENTS.md)) and nothing reaches `main` without human review. The full record is in [`docs/ai-usage-log.md`](./docs/ai-usage-log.md).

## Data and licences

RIPEstat Data API (RIPE NCC) and GLEIF Global LEI (CC0). Cookie banners are refused with [`@duckduckgo/autoconsent`](https://github.com/duckduckgo/autoconsent) (MPL-2.0), fetched at build time and used unmodified; none of DuckDuckGo’s tracker datasets are used. The README globe uses Natural Earth country outlines (public domain).

<p align="center"><sub><code>main</code> holds verified releases · <code>development</code> is the integration branch · Conventional Commits</sub></p>
