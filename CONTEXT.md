<p align="left">
  <img src="./docs/assets/logo.svg" alt="EgressMap logo" width="40" height="40" />
</p>

# CONTEXT.md — EgressMap

> Document mestre de context tècnic, de producte i d'arquitectura per a **EgressMap** (equip: **Aleix** i **Bru**).  
> Base acadèmica: **Distributed Computing – Project 2 (UdL, 26/27)** dissenyat des del Dia 1 per escalar posteriorment com a producte real.  
> Última actualització: **4 de desembre de 2026**.  
> Governança IA & regles d'enginyeria: [`AGENTS.md`](./AGENTS.md) + skills a [`.agents/skills/`](./.agents/skills/) + guia MCP a [`docs/mcp-setup.md`](./docs/mcp-setup.md).

---

## 1. Visió del Producte

**EgressMap** és una plataforma distribuïda d'anàlisi de **fluxos de dades web, sobirania digital europea i resiliència d'infraestructura**.

Quan s'escaneja una web (programadament via ETL o sota demanda):
1. Un worker **Playwright** aïllat carrega la URL amb perfil net (**Fase 1: `pre_consent`**, 0 clics) i intercepta peticions de tercers, IPs reals, cookies i iniciadors JS.
2. Executa **`@duckduckgo/autoconsent`** (MPL-2.0) per clicar **«Rebutjar tot»** (**Fase 2: `post_reject`**) i detectar fugues que persisteixen malgrat el rebuig.
3. Creua cada connexió amb **2 APIs públiques oficials gratuïtes i comercials** (**RIPEstat** + **GLEIF LEI**) per separar:
   - **Ubicació física del servidor (Anycast Edge IP)** — ex. Frankfurt (`DE`).
   - **Jurisdicció legal real de la matriu última (*Ultimate Parent*)** — ex. EUA (`US` → **US CLOUD Act**).
4. Exposa els resultats mitjançant una **API REST segura (FastAPI)**, un **Mapa Mundial interactiu (MapLibre GL + Deck.gl)** amb gràfics comparatius superposats, un **Panell d'Administració** amb telemetria en temps real via **gRPC streaming**, i un mòdul d'optimització quàntica **QAOA Max-Cut** per calcular grups d'infraestructura màximament independents.

---

## 2. Calendari i Fites Crítiques (UdL — 3 al 23 de desembre de 2026)

| Data | Fita obligatòria | Pes / Penalització |
| :--- | :--- | :--- |
| **Dj 3 des. 2026** | Taula de Grups & APIs emplenada (`RIPEstat` + `GLEIF LEI`) | Seguiment (fins a -3 pts) |
| **Dj 10 des. 2026** | Esborrany de diagrama d'arquitectura, funcionalitats definides i **declaració dels mòduls opcionals E (gRPC) i F (Quantum)** | Seguiment (fins a -3 pts) |
| **Dc 16 – Dj 17 des. 2026** | **Revisió a classe amb sistema corrent end-to-end** | Seguiment (fins a -4 pts) |
| **Dl 21 des. 2026, 23:59** | Entrega d'informe PDF, enllaç a GitHub i slides PDF | 18 pts (10 informe + 8 repo) |
| **Dt 22 – Dc 23 des. 2026** | Presentació oral + demo en directe (10 min + 3 min preguntes) | 12 pts |
| **Bonus (Mòduls E + F)** | Servei intern gRPC (+1,5 pts) + Quantum QAOA (+1,5 pts) | Fins a +3 pts (tope 30 pts) |

---

## 3. Les 2 APIs Públiques Core (Mòdul A1–A3)

Totes dues APIs són de dominis i estructures diferents, gratuïtes, sense clau obligatòria, verificades `200 OK` en directe i aptes per a emmagatzematge i ús comercial:

### Source 1 (`ripestat`) — RIPEstat Data API (RIPE NCC)
- **URL registrada:** `https://stat.ripe.net/data/network-info/data.json`
- **Sub-endpoints utilitzats (`stat.ripe.net/data/*`):**
  1. `GET /network-info/data.json?resource={IP}` → mapeja IP a **ASN** i **prefix BGP**.
  2. `GET /maxmind-geo-lite/data.json?resource={IP}` → retorna **país físic, ciutat i coordenades (`lat/lon`)**.
  3. `GET /as-overview/data.json?resource=AS{num}` → retorna l'organització titular de la xarxa (`holder`).
- **Com funciona l'ETL `ripestat` (`POST /etl/ripestat/run`):**
  - Recorre la *watchlist* de ~20–30 webs europees emmagatzemades a CockroachDB, executa el probe Playwright (`pre_consent` vs. `post_reject`), extreu IPs/dominis/cookies/iniciadors i consulta RIPEstat respectant **<6 peticions concurrents** + caché Valkey (TTL 24h IP, 7d ASN).
  - **Idempotent:** `UPSERT` per `(domain, scan_bucket_date, phase, target_domain, ip)` i per `asn`.
  - **Llicència:** Obert amb atribució obligatòria a RIPE NCC (registrar compte gratuït si >1.000 req/dia).

### Source 2 (`gleif`) — GLEIF Global LEI API
- **URL registrada:** `https://api.gleif.org/api/v1/lei-records`
- **Sub-endpoints utilitzats (`api.gleif.org/api/v1/*`):**
  1. `GET /lei-records?filter[fulltext]={OrgName}&page[size]=5` (`Accept: application/vnd.api+json`) → obté **LEI**, nom legal i país de la filial.
  2. `GET /lei-records/{LEI}/ultimate-parent` → resol la **matriu última (*Ultimate Parent*)** i la seva jurisdicció real (`US` = exposició a l'**US CLOUD Act**).
- **Com funciona l'ETL `gleif` (`POST /etl/gleif/run`):**
  - Llegeix tots els `asn_holder` únics pendents/caducats a CockroachDB i enriqueix la seva jerarquia legal contra GLEIF respectant **≤60 req/min** + caché de 30 dies.
  - **Idempotent:** `UPSERT` per `asn_holder_key` / `lei`.
  - **Llicència:** **CC0 (Domini Públic)** — lliure per a emmagatzematge i explotació comercial.

### Restriccions de llicència (PROHIBITS)
- No usar datasets amb clàusula Non-Commercial (`-NC`) com DuckDuckGo Tracker Radar data o Ghostery TrackerDB.
- Sí permesos: Playwright (Apache 2.0), `@duckduckgo/autoconsent` (codi MPL-2.0, sense modificar), MapLibre GL (BSD-3), Deck.gl (MIT), Qiskit 2.x (Apache 2.0).

---

## 4. Arquitectura Distribuïda Completa (1 comanda: `docker compose up --build`)

```mermaid
flowchart TB
    UI["Frontend: Next.js 16.5 + MapLibre v6 Globe / Deck.gl v9 + Recharts v3 (apps/web)"] -->|"HTTP + JSON + JWT + SSE"| API["Public REST API: FastAPI 0.165 / Python 3.14 (services/api)"]
    API -->|"gRPC + Protobuf v3 + Shared Secret + Deadline (Internal Docker Net)"| ING["Internal Ingestion Service: Python 3.14 gRPC + Playwright 1.65 + APScheduler (services/ingestion)"]
    ING -->|"httpx + timeout + backoff + circuit breaker"| RIPE["API 1: RIPEstat (RIPE NCC)"]
    ING -->|"httpx + timeout + backoff + circuit breaker"| GLEIF["API 2: GLEIF Global LEI"]
    API -->|"SQLAlchemy 2.1 Async + psycopg3"| CRDB[("CockroachDB v26.2 LTS 3-Node Raft")]
    ING -->|"SQLAlchemy 2.1 Async + psycopg3"| CRDB
    API -->|"Cache + Rate Limit + Refresh Denylist"| VALKEY[("Valkey 9.2 (Redis-compat)")]
    ING -->|"IP/ASN/LEI Cache"| VALKEY
    API -->|"Async Job Queue (Qiskit 2.6 QAOA)"| Q["Module F: Quantum Worker (Simulator / IBM Quantum)"]
    Q --> CRDB
```

### Serveis del `docker-compose.yml`
1. **`crdb-1`, `crdb-2`, `crdb-3` + `crdb-init`:** Clúster distribuït SQL **CockroachDB v26.2 LTS** de 3 nodes (protocol Raft, compatible PostgreSQL).
2. **`valkey`:** **Valkey 9.2** (successor open-source Linux Foundation 100% compatible amb protocol Redis) per a caché d'alta velocitat de RIPEstat/GLEIF/analítiques (clau per a la millora abans/després del test de càrrega **N2**) i estat de tokens/rate-limit.
3. **`ingestion` (Mòdul E — xarxa interna Docker, NO exposat a l'exterior):** Servidor **gRPC Python 3.14** (`proto/ingestion.proto`, `grpcio 1.86+` + **Buf**) amb `StartRun` (idempotent via `request_key`), `GetRun`, `WatchRun` (server-streaming), `ScanDomain` i `HealthCheck`, APScheduler per als ETLs programats, Playwright 1.65 + `@duckduckgo/autoconsent` 18+, *circuit breaker* i *exponential backoff*.
4. **`api` (FastAPI 0.165+ / Python 3.14, gestionat amb `uv` + `Ruff` + `ty`):** Gateway REST públic amb JWT (`pyjwt` `access` + `refresh`), hashing Argon2id (`pwdlib`), RBAC (`admin`/`user`), 5+ endpoints analítics, streaming SSE connectat a gRPC `WatchRun`, middleware de logs JSON estructurats (`structlog`) amb `request_id`, registre de mètriques d'ús, `GET /health` i worker asíncron del **Mòdul F (Quantum QAOA amb Qiskit 2.6+)**.
5. **`web` (Next.js 16.5 + React 19.3 + TypeScript 7 + Tailwind CSS v4.3 + Base UI shadcn/ui + Biome 2.6 + `openapi-fetch`):** Estètica **Editorial Intelligence Light-First** (tokens a `apps/web/src/app/globals.css`), interfície pública + d'usuari (**C1**: mapa 3D Globe d'arcs MapLibre GL JS v6 + Deck.gl v9.4 `interleaved: true` + gràfics Recharts v3 + escàner live) i panell d'administració (**C2**: CRUD d'usuaris, dades crues, disparador d'ETLs amb progrés en viu, estadístiques d'ús i salut de fonts).

---

## 5. Mapa Complet de Requisits del PDF (Checklist de 30/30)

### Mòdul A — Data Integration Service Layer (DISL)
- [ ] 2 APIs públiques de dominis diferents (`ripestat`, `gleif`) documentant límits, claus i termes d'emmagatzematge.
- [ ] ETL asíncron programat + manual, idempotent, amb respecte de rate-limits i registre de cada execució (`start`, `end`, `fetched`, `stored`, `errors`).
- [ ] Endpoints Admin ( recolzats pel servei intern gRPC):
  - `POST /etl/{source}/run` → `202 Accepted` amb `run_id` (suporta `Idempotency-Key` / `request_key`).
  - `GET /etl/{source}/results` → resultat de l'última execució.
  - `GET /etl/{source}/history` → historial paginat d'execucions.
  - `GET /etl/runs/{run_id}/stream` → SSE que retransmet el `WatchRun` de gRPC en directe al panell Admin.

### Mòdul B — Core REST API
- **B1 (Auth & RBAC):**
  - JWT `access` + `refresh` tokens, contrasenyes amb *salted hash* (`argon2`/`bcrypt`), login indistingible (`401` tant si falla usuari com contrasenya).
  - Endpoints: `POST /auth/register` (`201`, rol `user` per defecte), `POST /auth/login` (`200`), `POST /auth/refresh` (`200`), `POST /auth/logout` (`204`), `GET /users/{user_id}`, `PUT /users/{user_id}`, `DELETE /users/{user_id}` (soft delete `204`), `GET /users?page=1&limit=20&role=user` (Admin), `PUT /users/{user_id}/role` (Admin).
- **B2 (5+ Endpoints Analítics, >=3 creuant RIPEstat × GLEIF + OpenAPI complet + format d'error únic + gestió explícita de dades incompletes):**
  1. `GET /analytics/summary` *(Creuat)* — Resum global de sobirania (UE Sobirà vs. Edge UE/Matriu CLOUD Act vs. Directe No-UE), puntuació mitjana i avís explícit de frescor/dades incompletes per font.
  2. `GET /analytics/domains` *(Creuat, paginat i filtrable)* — Rànquing de webs monitorades (`?sector=&min_score=&cloud_act_only=&from=&to=&page=&limit=`).
  3. `GET /analytics/domains/{domain}/map` *(Creuat)* — Dossier geoespacial complet per al Mapa d'Arcs (fases `pre_consent` vs. `post_reject`, coordenades físiques RIPEstat, matriu legal GLEIF, cookies, iniciadors JS i *Quick Fixes*).
  4. `GET /analytics/correlation/anycast-gap` *(Creuat)* — Correlació de la **"Il·lusió Anycast"**: compara % de peticions que aterren físicament a la UE (RIPEstat) vs. % realment controlades per jurisdicció UE (GLEIF) per sector o rang de dates (alimenta els gràfics superposats de C1).
  5. `GET /analytics/trends` *(Sèrie temporal)* — Evolució històrica de puntuació, fugues pre-consentiment i concentració d'ASNs entre execucions d'ETL (`?from=&to=&domain=`).
  6. `POST /analytics/scan` *(Extra valor de producte)* — Escaneig sota demanda d'una URL introduïda per l'usuari (amb guardrails anti-SSRF).

### Mòdul C — Interfície d'Usuari (declarar eines/prompts d'IA a l'informe!)
- **C1 (User Dashboard):** Registre/login, explorador del Mapa Mundial d'Arcs (toggle `Pre-Consent` ↔ `Post-Reject`), gràfics comparatius superposats (*Físic UE vs. Jurídic UE*, tendències temporals), inspector d'iniciadors JS i escàner live.
- **C2 (Admin Dashboard):** Login, CRUD d'usuaris i rols, visor de dades crues (RIPEstat / GLEIF), disparador d'ETLs amb barra de progrés en viu (`WatchRun`), estadístiques d'ús (peticions/endpoint, per usuari, taxes d'error), salut de fonts externes i llançador de jobs Quantum.

### Mòdul D — Desplegament
- Arrencada des d'un clon net amb **1 sola comanda**: `docker compose up --build` (amb `.env.example` documentat).
- Desplegament al núvol després de passar la revisió del 16–17 de desembre (ex. Vercel + Railway/VPS).

### Requisits No Funcionals (N1, N2, N3 — Obligatoris)
- **N1 Resiliència:** Timeouts explícits a cada crida externa; reintents amb *exponential backoff* només en timeouts/5xx/429 (mai en 4xx); *circuit breaker* per font externa; degradació elegant servint dades emmagatzemades amb `data_age_seconds` i `stale: true`; `GET /health` reportant BD, servei gRPC, RIPEstat i GLEIF; **escenari de fallada en directe a la demo** (parar el contenidor `ingestion` o simular caiguda de RIPEstat i mostrar com l'API i la UI segueixen funcionant).
- **N2 Test de càrrega (`k6`):** Mínim 2 endpoints (1 analític pesat) a **2 nivells de càrrega** (ex. 10 i 50 usuaris concurrents) durant >=60s cadascun; reportar RPS, p50, p95 i taxa d'errors; aplicar >=1 millora (índex compost a CockroachDB + caché Valkey) i documentar xifres **abans i després**. Mai llançar contra RIPEstat/GLEIF!
- **N3 Seguretat, Observabilitat i Tests:** Zero secrets al repo (`.env.example`), validació estricta Pydantic, CORS restringit als orígens de la UI, logs **JSON estructurats** amb `request_id` a cada línia (sense logar mai contrasenyes ni tokens), i **>=10 tests automatitzats** (`pytest`: auth, 1 ETL amb API externa *mocked*, 2 endpoints analítics).

### Mòduls Opcionals (Bonus)
- **Mòdul E (Servei intern gRPC — +1,5 pts):**
  - `proto/ingestion.proto` versionat i codi generat al build (mai editat a mà).
  - 3 RPCs mínims: `StartRun` (idempotent per `request_key`), `GetRun`, `WatchRun` (server-streaming).
  - Autenticació per metadata (`x-internal-secret`), deadlines explícits, mapeig centralitzat `gRPC → HTTP` documentat, i mesura de cost de latència (p50/p95 amb i sense salt gRPC per a la secció E3 de l'informe).
- **Mòdul F (Servei de Jobs Quàntics — IBM Quantum QAOA — +1,5 pts):**
  - **Formulació del problema en el nostre domini:** Triar entre 4 i 10 webs o proveïdors monitorats a la BD; construir un graf ponderat on el pes entre dos elements és la seva **dissimilitud d'infraestructura** (`1 - similitud de Jaccard` sobre el conjunt d'ASNs i matrius legals compartides). Resoldre **Max-Cut amb QAOA (depth 1 o 2, Qiskit 2.x)** per particionar-los en dos grups màximament independents/diversificats (sense punts únics de fallada compartits).
  - **Endpoints:** `POST /quantum/jobs` (`202` + `job_id`, mai bloqueja) i `GET /quantum/jobs/{id}` (`queued/running/done/failed`, grups, valor de tall, òptim exacte per força bruta <=1.024 talls, *approximation ratio* i *backend* utilitzat).
  - **Disseny híbrid i segur:** Optimització de paràmetres en simulador local; per defecte tot corre en simulador (`ENABLE_IBM_QUANTUM=false`); màxim 5 jobs reals a IBM (<=4.000 *shots*) amb degradació automàtica al simulador si falla la cua o quota.

---

## 6. Classificació de Sobirania i Fórmula de Puntuació

| Categoria | Condició | Color UI | Penalització base |
| :--- | :--- | :--- | :--- |
| **`EU_SOVEREIGN`** | Servidor físic UE/EEE (RIPEstat) **i** Matriu Última UE/EEE (GLEIF) | Verd (`#346538`) | 0 |
| **`EU_EDGE_US_PARENT`** | Servidor físic UE/EEE (Anycast) **però** Matriu Última EUA/No-EEE | Ambre (`#956400`) | -6 pts (tercers pre-consent) |
| **`NON_EU_DIRECT`** | Servidor físic fora UE/EEE | Vermell (`#9F2F2D`) | -12 pts (pre-consent) |
| **Infraccions de consentiment** | Cookie no essencial `pre_consent` (-8 pts); tercer que persisteix `post_reject` (-15 pts) | Vermell | Acumulable (mín. 0) |

Escala final: `95–100: A+` | `85–94: A` | `70–84: B` | `55–69: C` | `35–54: D` | `0–34: F`.

---

## 7. Estructura del Monorepo

```text
egressmap/
├── AGENTS.md                       # Manual universal d'enginyeria IA (en anglès) + CLAUDE.md punter
├── .agents/skills/                 # 4 skills oficials Vercel + 5 skills propis d'EgressMap
├── .github/workflows/ci.yml        # CI: Buf lint + Ruff + ty + pytest + Biome + tsc
├── docker-compose.yml              # 1 comanda: CockroachDB v26.2 (3 nodes) + Valkey 9.2 + Ingestion gRPC + FastAPI + Next.js
├── Makefile                        # Dreceres: up, down, proto, lint, typecheck, test, gen-api, loadtest
├── .env.example                    # Plantilla de variables d'entorn (sense secrets)
├── proto/
│   ├── ingestion.proto             # Contracte gRPC versionat (Mòdul E)
│   └── buf.yaml                    # Lint i control de breaking changes de Protobuf
├── services/
│   ├── api/                        # FastAPI 0.165 (Python 3.14 + uv/Ruff/ty): Auth/RBAC (B1), Analítiques (B2), Client gRPC, Quantum (F)
│   │   ├── AGENTS.md
│   │   ├── app/
│   │   ├── tests/                  # >=10 tests pytest (auth, mocked ETL, analítiques)
│   │   └── Dockerfile
│   └── ingestion/                  # Servei intern gRPC (Mòdul E): Playwright 1.65 + autoconsent + RIPEstat + GLEIF + APScheduler
│       ├── AGENTS.md
│       ├── app/
│       ├── tests/
│       └── Dockerfile
├── apps/
│   └── web/                        # Next.js 16.5 + React 19.3 + Tailwind v4.3 + Base UI + MapLibre v6 / Deck.gl v9 + Recharts v3
│       ├── AGENTS.md
│       └── src/
├── loadtests/
│   └── k6_suite.js                 # Proves de càrrega N2 (10 & 50 VUs x 60s) + benchmark gRPC E3
├── docs/
│   ├── architecture.md             # Arquitectura i decisions de disseny
│   ├── benchmarks-n1-n2-e3.md      # Proves N1 (fallada), N2 (càrrega), E3 (gRPC) i mòdul F
│   ├── demo-runbook.md             # Guió de la demo de 10 minuts
│   ├── deployment.md               # Desplegament en viu i pla AWS (Mòdul D)
│   ├── mcp-setup.md                # Guia d'MCPs obligatoris i opcionals per a l'equip
│   └── ai-usage-log.md             # Registre de declaració d'IA per a l'informe UdL
├── CONTEXT.md
└── README.md
```

---

## 8. Repartiment d'Equip (Aleix & Bru) — 18 dies fins a l'entrega

*(Requisit del PDF: l'historial de commits ha de mostrar feina real d'ambdós membres, i tots dos han de saber explicar qualsevol part del sistema a la defensa oral.)*

- **Aleix — Nucli API REST, Base de Dades Distribuïda, Observabilitat, Load Tests i Quantum:**
  - Infraestructura `docker-compose.yml` (CockroachDB v26.2 3 nodes + Valkey 9.2 + xarxa interna).
  - FastAPI **Mòdul B1** (JWT access/refresh, RBAC, CRUD usuaris, seguretat `401` indistingible) + **N3** (logs JSON estructurats amb `request_id`, CORS, validació, telemetria d'ús).
  - Endpoints analítics **Mòdul B2** (5+ endpoints + OpenAPI + gestió de dades incompletes) + client gRPC (mapeig errors, deadlines, SSE).
  - **N2** (scripts `k6`, anàlisi abans/després amb índexs + caché Valkey, benchmark gRPC E3) + **Mòdul F** (Qiskit 2.6 QAOA Max-Cut).
- **Bru — Servei Intern gRPC d'Ingesta, ETLs, Resiliència i Frontend Visual:**
  - Contracte `proto/ingestion.proto` i servidor gRPC **Mòdul E** (`StartRun` idempotent, `GetRun`, `WatchRun` streaming) + APScheduler.
  - ETL 1 (`ripestat` + Playwright + `@duckduckgo/autoconsent` + guardrails SSRF) i ETL 2 (`gleif` + diccionari top-50 ASNs) + **N1** (timeouts, *exponential backoff*, *circuit breaker*, `GET /health`).
  - Frontend **Mòdul C1 + C2** (Next.js + **Mapa Mundial d'Arcs MapLibre/Deck.gl** + gràfics superposats + panell Admin amb `WatchRun` en viu) + registre de prompts d'IA utilitzats per a l'informe.
- **Compartit (ambdós):** Tests automatitzats (`pytest`, mínim 5 per membre), escenari de fallada N1, desplegament al núvol (Mòdul D), informe PDF i preparació de la demo de 10 minuts.
