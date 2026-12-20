# AI Usage & Prompt Disclosure Log — EgressMap

> **Purpose (UdL Distributed Computing — Project 2 Academic Integrity & Module C Rubric):**
> Record every meaningful AI-assisted session (especially UI generation, architecture design, and code scaffolding), including tools, models, prompts, generated outputs, and our critical evaluation of what worked and what required human correction.
>
> **Rule from `AGENTS.md`:** Append a concise entry after every significant UI or feature session so the final PDF report's AI-usage section is accurate and effortless to assemble.

---

## How we work with AI

Each of us drives the agents; none of them merges anything. All agents read the same rules: the root [`AGENTS.md`](../AGENTS.md), the scoped `AGENTS.md` of each package and the skills in `.agents/skills/`, so they follow one stack and one style.

| | Aleix | Bru |
| :-- | :-- | :-- |
| Agents | **Claude Code** (Claude Opus 5.5) and **Antigravity CLI** (Gemini) | **Antigravity CLI** (Gemini) |
| How they run | Side by side as panes of the **Herdr** terminal multiplexer | Antigravity sessions |
| Split of work | Claude Code leads: plans, hard debugging, refactors, tests and final review. Antigravity takes bulk or self-contained work (for example the Rattle core and the quantum module) and its diff is reviewed before it is merged | Frontend globe, panels and theming |

**Orchestration through Herdr.** Herdr keeps every agent in a named pane, so one agent can read what another is doing and send it a message instead of guessing. We used it to run work in parallel without collisions: Claude Code polished the Orbit frontend while Antigravity migrated the scoring and anti-SSRF core to Rattle, then reviewed and integrated that branch; the same happened with the quantum module. Each task lives on its own branch, and every PR goes to `development`, where the other team member reviews and merges it.

**What did not work, and the rule we took from it.** The agents share one local Docker stack. Twice a job started by one agent disturbed another's: a k6 run restarted the API during another benchmark, and a test-only Valkey started during a `docker compose up`. The rule we took from it: an agent announces through Herdr before restarting shared containers, and only benchmarks from clean, uncontested runs are kept.

---

## Log Format

```markdown
### YYYY-MM-DD — <Short Feature / Area> (<Aleix | Bru>)
- **Tool & Model:** e.g. Claude Code (Claude Opus 5.5) / Antigravity CLI (Gemini), and how they were orchestrated (Herdr)
- **Skills / MCPs Used:** e.g. `egressmap-frontend-craft`, `context7`, `chrome-devtools`
- **Prompt Summary:** What was asked (key constraints & intent).
- **Generated Artifacts / Code:** Files created or modified.
- **Evaluation (What Worked / What Did Not):** Human review, bugs caught, manual fixes applied.
```

---

## Entries

### 2026-12-04 — Repository Governance, Flagship 2026 Stack Audit & Monorepo Bootstrap (Aleix)
- **Tool & Model:** Antigravity CLI (interactive `/grill-me` interview + live PyPI/npm/web verification).
- **Skills / MCPs Used:** Installed `vercel-labs/agent-skills` (`vercel-react-best-practices`, `web-design-guidelines`, `vercel-composition-patterns`, `vercel-react-view-transitions`) and authored 5 custom EgressMap domain skills.
- **Prompt Summary:** Interview on tech stack and repo setup, avoid stale AI-default libraries and AI-slop UI, verify latest December 2026 flagship releases live, author English `AGENTS.md` hierarchy, and bootstrap the full monorepo scaffold.
- **Generated Artifacts / Code:** `AGENTS.md`, `CLAUDE.md`, `services/{api,ingestion}/AGENTS.md`, `apps/web/AGENTS.md`, `.agents/skills/*`, `proto/ingestion.proto`, `proto/buf.yaml`, `docker-compose.yml`, `.env.example`, `Makefile`, `services/{api,ingestion}/pyproject.toml`, `apps/web/{package.json,biome.json,next.config.ts,tsconfig.json,src/app/globals.css}`, `loadtests/k6_suite.js`, `docs/{mcp-setup.md,architecture.md}`, `.github/workflows/ci.yml`.
- **Evaluation (What Worked / What Did Not):**
  - *Initial failure caught by human:* The agent initially suggested older versions from training memory (Python 3.13, Redis, generic dashboard framing). After human pushback to query live December 2026 sources and treat EgressMap as a full hybrid SaaS product (public SEO + interactive 3D Globe app), live PyPI/npm queries identified current stable versions (Python 3.14, FastAPI 0.165.1, `ty 1.1.0`, Valkey 9.2, CockroachDB v26.2 LTS, Next.js 16.5, React 19.3, Tailwind v4.3, Biome 2.6.10, MapLibre v6.21, deck.gl v9.4, Recharts v3.11, Qiskit 2.6.3).
  - *What worked well:* Scoped `AGENTS.md` files + progressive-disclosure `.agents/skills/` keep context lean while enforcing anti-slop Editorial Intelligence visual tokens and UdL rubric guardrails.

### 2026-12-07 — Orbital Earth Frontend Rebuild & C1/C2 Views (Bru)
- **Tool & Model:** Antigravity CLI — Gemini 4 Neon (High)
- **Skills / MCPs Used:** `egressmap-frontend-craft`, `vercel-react-best-practices`, `web-design-guidelines`
- **Prompt Summary:** Replace the initial light editorial scaffold with Bru's Orbital Calm vision: a minimalist full-viewport landing page showing a realistic Earth slowly orbiting in a serene starfield (MapLibre GL JS v6 native Globe + Esri World Imagery + atmospheric sky + deck.gl v9 interleaved `ArcLayer`), while building both Module C1 (Analytics Workbench + Domain Dossier + Recharts v3 Anycast Gap & Trends charts) and Module C2 (Admin Control Plane: N1 health, gRPC ETL triggers + SSE live stream, RBAC users, raw RIPEstat/GLEIF viewer, Quantum QAOA Max-Cut launcher) plus `/login`.
- **Generated Artifacts / Code:** `apps/web/src/app/{globals.css,layout.tsx,page.tsx,dashboard/page.tsx,admin/page.tsx,login/page.tsx,domains/[domain]/page.tsx}`, `apps/web/src/components/{globe/{starfield.tsx,orbital-globe.tsx,orbital-globe-dynamic.tsx},landing/orbital-landing.tsx,analytics/{dashboard-workbench.tsx,domain-dossier-view.tsx,anycast-gap-chart.tsx,trends-chart.tsx},admin/admin-control-plane.tsx,auth/auth-card.tsx,layout/top-nav.tsx,providers/query-provider.tsx,ui/sovereignty-badge.tsx}`, `apps/web/src/lib/{types.ts,utils.ts,api/{client.ts,hooks.ts,preview-data.ts,schema.d.ts}}`.
- **Evaluation (What Worked / What Did Not):**
  - *Issues caught during verification:* MapLibre GL JS v6.21 removed default export (switched to named `Map as MapLibreMap`), Biome caught a11y `<fieldset>` semantics and `!important` CSS rules (resolved cleanly), and `next.config.ts` removed unsupported `experimental.viewTransition`.
  - *Verification:* Passed `biome check .` (33 files, 0 errors/warnings), `tsc --noEmit`, and `next build` (Turbopack) cleanly.

### 2026-12-08 — Human-Directed Anti-Slop UI Refinement: S–F Scale, Geist Typography & Tabbed Admin (Bru)
- **Tool & Model:** Antigravity CLI — Gemini 4 Neon (High)
- **Skills / MCPs Used:** `egressmap-frontend-craft`, `web-design-guidelines`
- **Prompt Summary:** Iterate live in the browser to eliminate remaining generic AI dashboard patterns: introduce a bold color-coded `S → F` sovereignty grading scale illuminated upward from the active bar segment, switch to serious neutral typography (`Geist` + `Geist Mono` + `Archivo` ExtraBold for grades), strip tinted square/pill boxes behind colored text, refocus `/domains/[domain]` on scannable audit information with a compact secondary map, simplify `/dashboard` with a single proportional sovereignty bar and hairline endpoint list, and reorganize `/admin` into a slim persistent N1 health bar plus 4 focused tabs (`Pipelines`, `Users & Usage`, `Raw Data`, `Quantum QAOA`).
- **Generated Artifacts / Code:** `apps/web/src/lib/grades.ts`, `apps/web/src/components/ui/{grade-scale.tsx,sovereignty-badge.tsx}`, `apps/web/src/app/{layout.tsx,globals.css,not-found.tsx,error.tsx}`, `apps/web/src/components/analytics/{domain-dossier-view.tsx,dashboard-workbench.tsx,domains-table.tsx}`, `apps/web/src/components/admin/{admin-control-plane.tsx,usage-telemetry-chart.tsx}`, `apps/web/src/components/globe/orbital-globe.tsx`, `apps/web/src/lib/api/client.ts`.
- **Evaluation (What Worked / What Did Not):**
  - *Human critiques that dramatically improved the UI:* Rejected initial serif/monospace mix and tinted boxes behind letters/badges as "too AI-made", rejected oversized Earth on `/domains/[domain]` in favor of information-first layout, and directed light emanation from the active `S–F` bar segment rather than the grade letter.
  - *Verification:* Passed `biome check .` (39 files, 0 errors/warnings) and `tsc --noEmit` cleanly across all commits.

### 2026-12-12 — Backend, ingestion and real-data frontend (Aleix + Claude Code)

- **Prompt Summary:** Build the whole backend (CockroachDB/Valkey, FastAPI auth + analytics + ETL proxy, gRPC ingestion with Playwright two-phase probe, RIPEstat and GLEIF clients) and remove every fixture so the UI only shows measured data.
- **Generated Artifacts / Code:** `libs/db`, `services/api/**`, `services/ingestion/**`, `apps/web/src/lib/api/{hooks,stream,client}.ts`, dashboard/dossier/admin components.
- **Evaluation:**
  - *Verified empirically, not from memory:* CockroachDB `version()` breaks SQLAlchemy 2.1 (custom dialect); autoconsent 18.23 is MPL-2.0 (docs corrected); GLEIF name search is fuzzy (exact-match only, unresolved otherwise); RIPEstat returns `?`/0,0 for some anycast space (stored as unknown).
  - *Score:* the arbitrary penalty formula was replaced by a proportional, explainable share (EU_SOVEREIGN 1, EU_EDGE_US_PARENT 0.5, NON_EU_DIRECT 0); consent behaviour is reported separately and is null when no banner was recognised.
  - *Known limit:* `no_banner` means autoconsent recognised no banner (e.g. El País uses a pay-or-consent wall with no reject option), not that none exists.
  - *Tests:* API 76, ingestion 104 (real CockroachDB/Valkey/Chromium/gRPC), biome + tsc + `next build` clean.

### 2026-12-14 — Free trial for anonymous visitors (Aleix + Claude Code)

- **Prompt Summary:** Let a visitor try the app before signing in: one free scan per IP.
- **Generated Artifacts / Code:** `services/api/app/services/trial.py`, `GET /analytics/scan/quota`, optional-auth `POST /analytics/scan`, `apps/web` dossier scan states.
- **Evaluation:** Counters live in Valkey (atomic, expiring, shared across replicas) and hold only a keyed hash of the IP. `X-Forwarded-For` is ignored unless `TRUSTED_PROXY_HOPS` is set, since the header is forgeable. A refused scan (SSRF, invalid URL) refunds the try; a platform-wide daily cap protects RIPEstat/GLEIF. Guests can follow only the run they started. 8 new API tests plus a real anonymous scan through Docker and a browser check of both UI states.

### 2026-12-12 — Strict Anti-Slop Frontend Redesign Over Live API Wiring (Bru)
- **Tool & Model:** Antigravity CLI
- **Skills / MCPs Used:** `egressmap-frontend-craft`, `web-design-guidelines`
- **Prompt Summary:** Rebuild every view outside `/` (`/domains/[domain]`, `/dashboard`, `/admin`, `/login`, `/account`, `error`, `not-found`) to eliminate remaining generic LLM visual patterns while keeping the landing orbital globe untouched and preserving 100% of Aleix's real FastAPI/SSE/RBAC data hooks.
- **Generated Artifacts / Code:** `apps/web/src/app/{globals.css,error.tsx,not-found.tsx}`, `apps/web/src/components/layout/top-nav.tsx`, `apps/web/src/components/ui/{data-state.tsx,grade-scale.tsx}`, `apps/web/src/components/analytics/{domain-dossier-view.tsx,dashboard-workbench.tsx,domains-table.tsx,anycast-gap-chart.tsx,trends-chart.tsx}`, `apps/web/src/components/admin/{admin-control-plane.tsx,usage-telemetry-chart.tsx}`, `apps/web/src/components/auth/{auth-card.tsx,account-view.tsx}`.
- **Evaluation (What Worked / What Did Not):**
  - *Key design changes:* Removed animated starfields from reading/analytics/admin pages in favor of a flat matte-obsidian canvas, eliminated uppercase monospace eyebrows and `font-serif` remnants, restricted `Geist Mono` strictly to machine/numeric telemetry, replaced pill buttons and floating map badges with crisp architectural `rounded-md`/`rounded-lg` framing and flush hairline dividers, and right-aligned all tabular numeric columns.
  - *Verification:* Passed `biome check .` (47 files, 0 errors), `tsc --noEmit`, and `next build` (8/8 routes) with zero diff on `/` (`orbital-landing.tsx` / `page.tsx`).

### 2026-12-14 — Scoring honesty fixes (Aleix + Claude Code)

- **Prompt Summary:** A first-party-only site (Wikipedia) was graded F, and the score panel looked overloaded.
- **Finding (verified against RIPEstat):** 55 % of stored observations pointed to MaxMind's generic US centroid (37.751, -97.822): a country-level fallback to the block's registered country, not a server location. Separately, the dashboard headline counted *unresolved* GLEIF owners as "US control".
- **Changes:** country-only fixes are reported as `approximateEndpoints` and not scored; a new `EU_EDGE_UNCONFIRMED` category (weight 0.5) keeps unresolved owners from being called US-controlled; sites with nothing located are "not graded"; the dossier score panel drops the duplicated S–F bar, jargon multipliers and repeated consent rows.
- **Effect on the 28-site watchlist:** average 24 → 48, non-EU direct 56 % → 11 %. The numbers moved because the earlier ones were partly an artefact, not because sites changed. 3 new API tests.

### 2026-12-14 — Dossier clarity and complete map (Aleix + Claude Code)

- **Prompt Summary:** The domain page showed a wall of jargon and the map skipped most third parties (udl.cat: 14 country-only and 2 unlocated contacts were dropped, and Meta was drawn only at the Barcelona edge node, never at its owner).
- **Changes:** the API now returns every contact with a `precision` (city or country), an approximate owner leg (centre of the owner's country), the unlocated list, a plain-English `summary` (headline, counts, what still receives data after rejecting cookies) and a `status` explaining partial or stale data. Country-only contacts carry no category and never enter the score. The dossier page now leads with the verdict, a large map with a second-colour owner leg, a before/after-rejecting-cookies switch and a short service table; technical detail is folded away.
- **Verification:** `ruff`, `ty`, `pytest` (domain tests), `tsc`, `biome`, `next build`, and the live page on `/domains/udl.cat` with 0 console errors. API integration tests could not run locally because the test database would clash with the running stack.

### 2026-12-14 — Fair 50/50 per-provider scoring, public-EU operators, and origin fallback (Aleix + Antigravity / Gemini)

- **Prompt Summary:** No domain could score S/A due to duplicate subdomain weighting, unresolved public/academic EU ASNs, and missing GLEIF aliases; `correos.es`/`infojobs.net` drew zero arcs on the globe when origin lacked city coordinates; added a batch of EU/public/cloud sites.
- **Changes:**
  - `services/api/app/domain/analysis.py` & `services/api/app/services/analytics.py`: replaced raw endpoint averaging with 50% first-party + 50% unique third-party company scoring (100% first-party when no third party has city coordinates), unified `trends()` on `domain_score()`, enabled `public_eu` `gleif_match`, and added country-centroid fallback for `origin_of()`/`origin_coords_of()`.
  - `services/ingestion`: added verified GLEIF mappings in `data/holder_aliases.json`, added `data/public_eu_operators.json` (CSUC/CESCA, CTTI/GENCAT, IMI, BOE, Ministerio Transformación Digital, SURF B.V.), and expanded `data/watchlist.json` with `boe.es`, `ine.es`, `europa.eu`, `debian.org`, `nextcloud.com`, `proton.me`, `hetzner.com`, `ovhcloud.com`.
  - `apps/web/src/components/globe/orbital-globe.tsx` & `domain-dossier-view.tsx`: render target nodes and owner HQ legs even when origin coordinates are missing, and update the scoring explanation & company verdict priority.
- **Verification:** `services/api` (`ruff`, `ty`, `50 passed, 44 skipped`), `services/ingestion` (`ruff`, `ty`, `105 passed`), `apps/web` (`biome`, `tsc`, `next build`), live scans across the new batch + `udl.cat`/`correos.es`, and Chrome DevTools inspection on `/domains/hetzner.com`, `/domains/correos.es`, and `/dashboard`.

### 2026-12-14 — Visitor-to-server first hop and branch rule update (Aleix + Antigravity / Gemini)

- **Prompt Summary:** Add the missing first-hop arc from the visiting user's PC to the website's main server, remove the personal-name branch rule in `AGENTS.md`, and verify the full integration test suite before opening the PR.
- **Changes:**
  - `services/api/app/services/viewer.py` & `app/routers/analytics.py`: added `GET /analytics/viewer` using `client_ip()` and RIPEstat `maxmind-geo-lite` (Valkey cached under an HMAC-SHA256 digest; private/loopback IPs return `source="local"` without upstream calls).
  - `apps/web/src/lib/viewer-location.ts`, `components/globe/orbital-globe.tsx`, `components/analytics/domain-dossier-view.tsx`: added `useDeviceLocation()` (server IP in production; silent granted-permission geolocation or time-zone fallback + opt-in "Use exact device location" button locally), rendered the sky-blue `Your device -> website server` arc layer and legend entry.
  - `AGENTS.md`: updated feature-branch guidance to `feat/...`, `fix/...` without requiring personal names.
- **Verification:** `services/api` (`ruff`, `ty`, `pytest -v` -> 101 passed including CockroachDB + Valkey integration suite), `services/ingestion` (`ruff`, `ty`, `105 passed`), `apps/web` (`biome check`, `tsc --noEmit`, `next build`), and Chrome DevTools inspection on `/domains/udl.cat` and `/domains/bbva.es` with 0 console errors.

### 2026-12-19 — Persistent 3D Globe Workspace, 3-Mode Panel & Sovereignty Rankings (Bru)
- **Tool & Model:** Antigravity CLI
- **Skills / MCPs Used:** `egressmap-frontend-craft`, `vercel-react-best-practices`, `web-design-guidelines`
- **Prompt Summary:** Refactor EgressMap's web UI so the 3D MapLibre/deck.gl globe stays permanently mounted (`fixed inset-0 z-0`) across 3 smooth panel modes (`collapsed`, `sidebar` 420px, `expanded` fullscreen), adopt a flat matte `#0D1117` / `1px solid #21262D` engineering aesthetic (Cloudflare Radar / Linear style), show preloaded domain suggestions when opening the sidebar before searching, surface both pre-cookie and post-reject behavior directly on globe arcs and hover tooltips, restore `Analytics` as a dedicated Sovereignty Rankings page with head-to-head comparison, and optimize bundle/runtime load performance.
- **Generated Artifacts / Code:** `apps/web/next.config.ts`, `apps/web/src/app/{globals.css,page.tsx,domains/[domain]/page.tsx}`, `apps/web/src/hooks/use-orbit-workspace.ts`, `apps/web/src/components/orbit/{orbit-workspace.tsx,orbit-panel-sidebar.tsx,orbit-panel-expanded.tsx}`, `apps/web/src/components/globe/{orbital-globe.tsx,starfield.tsx}`, `apps/web/src/components/layout/top-nav.tsx`, `apps/web/src/components/ui/grade-scale.tsx`, `apps/web/src/components/analytics/{dashboard-workbench.tsx,anycast-gap-chart.tsx,trends-chart.tsx}`, `apps/web/src/components/admin/usage-telemetry-chart.tsx`.
- **Evaluation (What Worked / What Did Not):**
  - *Human critiques caught in live testing:* First iteration had `GradeSpectrumBar` labels colliding horizontally inside the 410px sidebar, defaulted globe arrows to `pre_consent`-only without consent verdicts on hover tooltips, turned `Analytics` into a TopNav dropdown instead of a full ranking page, and clipped chart X-axis margins.
  - *Fixes & performance gains:* Fixed `GradeSpectrumBar` to clean letter ticks (moving the verdict label to the header pill), switched globe arcs default to combined `All` (`pre_consent` + `post_reject` persisting leaks) with viewport-clamped consent tooltips, restored `Analytics` as a full `/dashboard` Sovereignty Rankings page with head-to-head comparison, removed the redundant TopNav API query, enabled `optimizePackageImports`, paused the background starfield RAF in fullscreen mode, and lazy-loaded `OrbitPanelExpanded` and Recharts charts via `next/dynamic`.
  - *Verification:* Passed `biome check .` (55 files, 0 errors), `tsc --noEmit`, `next build` (9/9 routes), and end-to-end headless Chromium screenshot audits across dark/light themes with 0 JS errors.

### 2026-12-19 — Formally Verified Rattle + AnTT Core (`libs/verified-core/`) (Aleix)
- **Tool & Model:** Antigravity CLI
- **Prompt Summary:** Migrate EgressMap's pure security- and domain-critical logic (anti-SSRF IPv4/IPv6 filter, GDPR Art. 45 jurisdiction tiers, 3-pillar integer basis-point scoring engine, and RTT speed-of-light guard) to a formally verified Rattle + AnTT native x86-64 crate with machine-checked theorems, transparent Python delegation with graceful fallback, differential equivalence tests, and benchmark documentation.
- **Generated Artifacts / Code:** `libs/verified-core/{MODULE.bazel,BUILD.bazel,build.sh,README.md,core/{src/lib.rt,specs/Lib.antt,proofs/Lib.antt},cli/{src/main.rt,proofs/Lib.antt},python/egressmap_verified.py,tests/test_differential.py}`, `services/ingestion/app/net/ssrf.py`, `services/ingestion/app/probe/geo_hints.py`, `services/api/app/domain/{regions.py,scoring.py}`, `Makefile`, `README.md`.
- **Verification:** Bootstrapped Rattle (`Stages 0–5`, Stage 4 == Stage 5 deterministic O3 build); passed `bazel build //core:egressmap_core //cli:egressmap_verified` + `bazel test //core:egressmap_core_test` (204 KB static O3 binary, 20 standalone AnTT theorems, full O3 verdict); passed `make test-verified` (100% parity across 13,697 cases, 14×–17.3× speedup on 20,000 IPv4 anti-SSRF checks); passed `ruff`, `ty`, and `pytest` across `services/api` and `services/ingestion` running live against the compiled Rattle binary.
### 2026-12-19 — Atlas editorial report, Control room, and reseeded watchlist (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-frontend-craft`, `web-design-guidelines`; headless Chrome over CDP for screenshots and console checks (the `chrome-devtools` MCP was not connected in this session).
- **Prompt Summary:** Remove the chart-dashboard Analytics page and replace it with something unique to EgressMap that still satisfies C1, keep Orbit and its sidebar untouched, restyle Admin/Login/Account to match, and inject more precomputed sites so the numbers have a real distribution.
- **Changes:**
  - `apps/web`: new `/atlas` scrolling data story (masthead with a per-site score barcode; 01 beeswarm ranking with sector filter and full index; 02 Anycast illusion dumbbells comparing RIPEstat physical-EU vs GLEIF legal-EU share, by site or sector, folding identical splits; 03 pre-consent / post-reject tally squares with CMP breakdown; 04 operator and jurisdiction concentration with a phase switch; colophon). `/dashboard` redirects to `/atlas`. Admin rebuilt as a "Control room" (service ledger, live run wire, run ledger, raw data, users with create, usage per endpoint and per user). Login is a split editorial form plus the globe captioned with a live Atlas figure; Account and 404 restyled. Recharts removed; Instrument Serif added for display type.
  - `services/api`: `GET /analytics/concentration` (requests grouped by GLEIF parent, falling back to the RIPEstat ASN holder, and by jurisdiction), `GET /admin/raw/observations` (C2 raw data), `POST /users` (admin create), `X-Total-Count` exposed through CORS; tests for all three.
  - `services/ingestion/data/watchlist.json`: +15 sites chosen to spread grades (EU-hosted media, clouds and governments; heavy-tracking media, travel and marketplaces). Full RIPEstat + GLEIF ETL rerun: 57 of 60 sites stored (zalando.de times out on every attempt).
- **Evaluation (What Worked / What Did Not):**
  - *Caught during review:* the first Anycast chart showed 15 identical "+100 pt" rows, and its copy blamed every gap on non-EU owners although part of it is owners GLEIF has not confirmed. Identical rows are now folded into one, and the copy says "not a confirmed EU company". The masthead (scored sites) and the concentration chapter (loaded sites) used different totals; both are now labelled.
  - *Verification:* `services/api` `ruff`, `ty`, `pytest` (108 passed against CockroachDB + Valkey); `apps/web` `biome check`, `tsc --noEmit`, `next build` (9/9 routes); screenshots at 1440 px in both themes and at 390 px, with 0 console errors on `/atlas`, `/admin` (all tabs), `/login`, `/account` and Orbit.

### 2026-12-19 — Atlas replaced by a minimalist Ranking, new top bar (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-frontend-craft`, `web-design-guidelines`; headless Chrome over CDP for screenshots and console checks.
- **Prompt Summary:** The Atlas was rejected in review: too long, and its serif headlines, mono-uppercase kickers and editorial chapters read as generic AI styling. Replace it with a simple ranking in Orbit's own visual language, fix the top bar, drop the serif and every emoji or arrow glyph, and bring Admin, Login, Account and 404 in line.
- **Changes:**
  - `apps/web`: new `/ranking` (summary strip, grade distribution that doubles as a filter, search and sector filter, sortable rows with score bar, grade, an overlaid EU-location (RIPEstat) vs EU-ownership (GLEIF) bar, third parties before consent and after Reject all; stacked layout on mobile). `/atlas` and `/dashboard` redirect to it; the Atlas components, Instrument Serif and the unused `useConcentration` hook are gone (the API endpoint stays).
  - Top bar: Orbit / Ranking / Admin (admins only) as chips with a clear active state; signed-in users get a Base UI account menu (account settings, Day/Night, sign out).
  - Admin, Login, Account and 404 restyled with Orbit's tokens (sentence-case headings, 8 px inputs and buttons, chip toggles); arrow and check glyphs removed everywhere, including text-only edits in Orbit's back buttons.
- **Evaluation (What Worked / What Did Not):**
  - *Human critique:* "the idea was simply a minimalist ranking"; the editorial Atlas was too much and looked AI-made. The pivot keeps the same data and C1 coverage (aggregated summary, overlay chart, filtering) in a single dense table.
  - *Verification:* `biome check .`, `tsc --noEmit`, `next build` inside the web image; screenshots at 1440 px in both themes and at 390 px with 0 console errors on `/ranking` (including grade filter and sorting), `/admin`, `/login`, `/account` and Orbit.

### 2026-12-19 — Orbit trace choreography, site-only panel and watchlist flows (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-frontend-craft`; deck.gl 9.4 and luma.gl shader sources read directly from `node_modules` (the `context7` MCP was not connected); headless Chrome over CDP for screenshots and console checks.
- **Prompt Summary:** Make tracing a site on the globe spectacular while keeping the serious, minimal tone; scope the Orbit sidebar to the traced site only and drop icons that read as AI-generated; add a live scan on the globe, a selected-connection-to-owner view, count-up figures and ambient flows on the landing view.
- **Changes:**
  - `apps/web/src/components/globe/flow-arc-layer.ts`: `FlowArcLayer`, an `ArcLayer` subclass with a `flow` uniform block and two instance attributes (start time, speed). The fragment shader draws each arc from source to target from `uv.x` and runs a short comet along it; picking is untouched (`picking.isActive` guard).
  - `orbital-globe.tsx`: one `requestAnimationFrame` loop reads refs and rebuilds layers, so the animation never re-renders React. Tracing a site flies to its origin, draws the visitor leg, pings the origin, draws arcs nearest first and the connections that persist after Reject all as a second wave, then frames the result around the origin (great-circle reach, country-only fixes excluded). A selected connection frames its server and its owner's headquarters and draws that leg. Reduced motion shows everything at once.
  - Orbit workspace and sidebar: the sidebar only describes the traced site (prev/next stepper, random pick and suggestion list removed; switching site is done in search, which now suggests measured sites). Text controls instead of lucide icons; live scan card and stage log; selected-connection card; count-up score, pillars and jurisdiction split.
  - `services/api`: `GET /analytics/flows` folds every city-resolved contact of every site into origin-city to server-city edges (81 edges for 57 sites) for the landing view; test added.
- **Evaluation (What Worked / What Did Not):**
  - *Caught during review:* `fitBounds` on the globe framed the Atlantic between a European origin and one US server, and a country-only fix on the US centroid zoomed the camera out for a Spanish site; framing is now computed around the origin and ignores country-only fixes. The moon covered arcs once the camera zoomed in, so it is hidden while a site is traced. Ambient arcs were invisible in day mode and the legend unreadable on bright terrain; both adjusted.
  - *Verification:* `services/api` `ruff`, `ty`, `pytest` (109 passed); `apps/web` `biome check`, `tsc --noEmit`, `next build` in the web image; screenshots of every trace stage, phase switch, owner leg, live scan, search suggestions, day mode and 390 px, with no console errors after load (only tile requests cancelled by camera moves).

### 2026-12-19 — Globe flicker, new-site traces and visitor location (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-frontend-craft`; headless Chrome over CDP (frame-by-frame drag captures, emulated geolocation).
- **Prompt Summary:** Points and arcs on the globe sometimes flickered and some sites drew nothing; tracing a newly typed URL should be the highlight; the first line should start from the visitor's home, with a location prompt and the most precise fallback without it.
- **Changes:**
  - `orbital-globe.tsx`: nodes and arc ends lifted 16–24 km above the surface (they z-fought the globe tiles in the interleaved depth buffer); ambient flows ease out and back in instead of popping; final framing leans towards far servers; site and visitor tags drawn next to their points.
  - Orbit workspace: input keyed like the ingestion service (`www.` dropped), new sites scanned on submit with one `www.` retry and an explicit message when nothing is stored; the globe keeps rotating with the watchlist flows while a new site is scanned; readout says when connections end where the site is hosted.
  - `viewer-location.ts`: browser location asked once on the first trace and preferred when granted. `services/api` `viewer.py`: private callers located from the deployment's egress IP (RIPEstat `whats-my-ip`), `source="network"`, tests added.
- **Evaluation (What Worked / What Did Not):**
  - *Diagnosis:* six sites drew no visible arc because every connection ends in the site's own city or only resolves to a country; `www.` input looked up a dossier that is stored without it; flicker was confirmed with per-frame crops during a drag and gone after the lift.
  - *Verification:* `services/api` `ruff`, `ty`, `pytest` (111 passed); `apps/web` `biome`, `tsc`, production `next build`; live scan of a new site typed as `www.abc.es` filmed from search to final framing; traces of five sites on the production build with no console errors.

### 2026-12-19 — Orbit polish and expanded panel (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-frontend-craft`; headless Chrome over CDP (burst captures, emulated geolocation, 390 px and 1280 px viewports).
- **Prompt Summary:** The new globe tags sometimes overlapped; improve the app on our own judgement across every screen, minimal and without AI-looking UI.
- **Changes:**
  - Globe: tags placed on the outer side of their points, pushed apart vertically when they meet and kept inside the view; Replay; a short Reject all beat that dims what stops after rejecting and shows how many services still receive data; panel hover highlights an arc; camera zoom follows screen width; cancelled imagery tiles no longer logged as errors.
  - Orbit: shorter legend that fits at 1280 px, `/` and Escape shortcuts, bottom-sheet panel on phones with the globe above it.
  - Expanded panel restyled to the sidebar's language (no pill or boxed grade badges, sentence-case headings, count-ups, plain consent labels); ranking sector filter moved to a Base UI select; API note pluralised.
- **Evaluation (What Worked / What Did Not):**
  - *Caught during review:* the Base UI select indicator drew its default check next to ours; the phone layout hid the globe entirely once a site was traced; at 1280 px the legend ran under the panel.
  - *Verification:* `services/api` `ruff`, `ty`, `pytest` (111 passed); `apps/web` `biome`, `tsc`, production `next build`; screenshots of every screen on the production build, with no console errors.

### 2026-12-19 — Connection travel and ranking detail (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-frontend-craft`; headless Chrome over CDP (burst captures, synthetic clicks near arcs).
- **Prompt Summary:** Clicking an arc should take you to where it goes with an animation, arcs were hard to click, and the ranking should become easier to understand while staying minimal.
- **Changes:**
  - `orbital-globe.tsx`: travel sequence for a selected connection (camera flight timed to a light running along the arc, arrival pulse, then the owner's headquarters framed); `pickingRadius` 10 px, clickable server dots, pointer cursor, hover card cleared on click and restyled without pills.
  - `ranking-view.tsx`: one-sentence finding, EU servers and EU owners as two labelled bars, rows that open in place with the verdict, destination countries and receiving companies loaded from the dossier.
- **Evaluation (What Worked / What Did Not):**
  - *Caught during review:* the hover card stayed over the globe after a click moved the camera.
  - *Verification:* `apps/web` `biome`, `tsc`, production `next build`; a click 6 px away from a server dot selected its connection and played the travel; ranking row opened with its breakdown; all routes 200, no console errors.

### 2026-12-19 — Receiver vs host and first-party tracking flag (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-fastapi-crdb`, `egressmap-frontend-craft`; headless Chrome over CDP.
- **Prompt Summary:** temu.com looked as if it only sent data to the UK/Ireland and scored B; find out why, fix what can be fixed now and write a proposal for the backend parts under the Rattle migration.
- **Changes:**
  - `services/api`: new `app/domain/first_party.py` (own naming list, no tracker dataset); `first_party_tracking` on arcs and in the dossier summary; honest wording when no consent banner is detected. Score unchanged.
  - `apps/web`: `lib/receiver.ts`; sidebar, selected connection card, hover card, full report and ranking show the site as receiver of its own hosts and the GLEIF company as host, plus an amber note for own tracking hosts contacted before consent.
  - `docs/proposals/first-party-tracking-and-consent.md`: scoring, no-banner and thin-scan changes to apply after the verified-core migration.
- **Evaluation (What Worked / What Did Not):**
  - *Finding:* the arcs were right (Spain and Dublin), the grade was not: tracking served from `*.temu.com` is first party for the score, and an undetected banner counts as a pass.
  - *Verification:* `services/api` ruff, ty, pytest (114 passed); `apps/web` biome, tsc, production build; temu.com checked on Orbit and in the ranking.

### 2026-12-20 — Own tracking hosts in the consent pillar, CI checkout (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-fastapi-crdb`; local Rattle toolchain (`bazel build //core:egressmap_core`, `bazel test //core:egressmap_core_test`).
- **Prompt Summary:** With the verified core merged, apply the proposal in `docs/proposals/first-party-tracking-and-consent.md` and check how close the application is to delivery.
- **Changes:**
  - `analysis.py`: own tracking hosts enter the consent pillar as pre-consent trackers and, after Reject all, as persisting trackers. The verified `consent_pillar_bp` is reused unchanged.
  - `core/proofs/Lib.antt`: two theorems, own trackers before consent and after Reject all can never raise the pillar (22 in total).
  - `first_party.py`: dropped `insights` and `events` after `insights.alibaba.com` (a content section) was flagged.
  - `.github/workflows/ci.yml`: manual SHA-256 checkout; `actions/checkout` failed every job on this SHA-256 repository.
- **Evaluation (What Worked / What Did Not):**
  - *Verification:* a deliberately false theorem was rejected by `grind` before the two real ones were accepted; differential parity 13,697/13,697; `services/api` ruff, ty, pytest (117 passed, Rattle binary active and with `EGRESSMAP_USE_RATTLE=0`). Score changes on stored data: 7 sites, all with a genuine own tracking host (for example `collector.github.com`, `smetrics.elpais.com`, `tags.caixabank.es`).

### 2026-12-20 — N2 load test and demo runbook (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-resilience-loadtest`; k6 v2.4.0 in Docker against the local API only.
- **Prompt Summary:** Run and document the mandatory N2 load test, and prepare the class demo.
- **Changes:** `loadtests/k6_suite.js` (dossier endpoint, per-endpoint metrics), `loadtests/run.sh` (cache off/on × 10/50 VUs), `loadtests/results/*.json`, `docs/loadtest-n2.md`, `docs/demo-runbook.md`.
- **Evaluation (What Worked / What Did Not):**
  - *Result:* 24 → 484 requests/s and p95 3,353 → 56 ms at 50 VUs with the Valkey cache; 0 failed requests in all runs.
  - *Caught during review:* the first run lost its JSON summaries (k6 container user could not write to the mount); the cache invalidation was first described as automatic on every run, but it only happens when a client follows the run to its end.
  - *Caveat:* k6 shares the host with the stack; the bottleneck without cache is re-scoring every site in one uvicorn worker, not CockroachDB.

### 2026-12-20 — Geo/Consent Calibration, Module F Quantum QAOA, N1/N2/E3 Benchmarks & Minimalist Copy Trim (Aleix)
- **Tool & Model:** Antigravity CLI (interactive `/grill-me` + `/goal`)
- **Skills / MCPs Used:** `egressmap-quantum-qaoa`, `egressmap-resilience-loadtest`, `egressmap-frontend-craft`, `chrome-devtools` MCP
- **Prompt Summary:** Identify real high-impact upgrades before the UdL deadline, implement them cleanly inside PR #14 without breaking Rattle parity, run full N1/N2/E3 verification, trim technical copy from end-user UI screens (landing subtitle, ranking legend, sidebar copy), and explain everything clearly for teammate review.
- **Changes:**
  - **Geo & Consent Calibration:** Fixed `parse_geoloc()` in `services/ingestion/app/clients/ripestat.py` for real `data.located_resources[].locations[]` responses; switched HTTPS RTT capture in `services/ingestion/app/probe/browser.py` to pure TCP 1-RTT (`secureConnectionStart - connectStart`); exempted CMP consent hosts (`is_cmp_host`) from pre-consent/post-reject penalties and added soft `-0.05` penalty for cookieless CDNs persisting after Reject all (`services/api/app/domain/{reputation,scoring,analysis}.py`). Replicated in `libs/verified-core/` with 2 new AnTT theorems (**24 standalone theorems**, **13,921/13,921** parity cases, **14.73×** anti-SSRF speedup).
  - **Module F Quantum QAOA:** Added Qiskit 2.6.3 QAOA Max-Cut solver (`services/api/app/quantum/solver.py`), schemas, repository, async REST endpoints (`POST /quantum/jobs` → 202, `GET /quantum/jobs`, `GET /quantum/jobs/{job_id}`), unit tests, and minimalist `/quantum` workbench (`apps/web/src/app/quantum/`, `apps/web/src/components/quantum/`, `TopNav` link).
  - **N1/N2/E3 Benchmarks & Minimalist UI Polish:** Documented real 60 s `k6` load tests (`24.1 → 483.7 req/s`, `3,353 → 56.05 ms` p95 with Valkey 9.2 at 50 VUs), E3 gRPC hop latency, N1 `ingestion` stop/start drill (`4.95 s` auto-recovery), and live 6- & 8-domain QAOA runs (100% approximation ratio) in `docs/benchmarks-n1-n2-e3.md`; trimmed technical jargon from landing hero, ranking legend, and sidebar empty state.
- **Evaluation (What Worked / What Did Not):**
  - *Caught empirically:* Live RIPEstat `/geoloc` inspection revealed the nested `located_resources[].locations[]` schema that had silently yielded 0 OpenIPMap fixes. Concurrent k6 execution by another agent momentarily restarted `api` and distorted an earlier benchmark pass; waiting for the clean 60 s run produced consistent 0.00%-error metrics.
  - *Verification:* `ruff`, `ty`, `pytest` (both `EGRESSMAP_USE_RATTLE=1` and `0` in `services/api` & `services/ingestion`), `make test-verified` (13,921/13,921), `biome check`, `tsc --noEmit`, Docker rebuild, and Chrome DevTools live audit across `/`, `/ranking`, and `/quantum`.

### 2026-12-20 — Pre-delivery review of the integrated branch (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5)
- **Skills / MCPs Used:** `egressmap-frontend-craft`; headless Chrome over CDP on the production containers.
- **Prompt Summary:** With Rattle and the quantum module merged, bring the whole stack up, look for bugs and say what is missing.
- **Checks:** API ruff, ty, pytest 123 (with and without the Rattle binary); ingestion 111; web biome, tsc, build; AnTT build and test with 24 theorems; differential parity 13,921/13,921; every route without console errors; a new site (eldiario.es) scanned end to end in 13.6 s.
- **Fixed:** contradictory banner sentence when a consent manager loads without a banner (6 sites); unmeasured "home jurisdiction" claim; own tracking shown as 0 % tracking in the traffic split; quantum page restyled to the house style; top bar overflow at 390 px; production console errors from cancelled tiles.
- **Found, not changed:** the bootstrap admin password in `.env` no longer matches the stored hash, so the admin cannot sign in locally.

### 2026-12-20 — Repository ready for delivery: cleanup, README, demo fixes (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5), in its Herdr pane; headless Chrome over CDP to record the app.
- **Prompt Summary:** With every PR merged into `development`, remove temporary documents and dead code, write a README that explains the product at a glance with animations, diagrams and the real app, and fix what turned up while recording.
- **Changes:**
  - *Cleanup:* removed applied proposals and plans (`AFINACIOSUPERMEGATOP.md`, `docs/plans/`, `docs/proposals/`), the 10 Dec prototypes (`docs/vision_prototype.html`, `docs/architecture.html`), the duplicated load-test report (merged into `docs/benchmarks-n1-n2-e3.md`) and three unused web components; references updated in `AGENTS.md` files, the frontend skill and `CONTEXT.md`.
  - *README:* animated hero generated from real measured arcs (Natural Earth outlines, CSS/SMIL animation), animated scan pipeline, WebP recordings of Orbit, a live scan and the ranking (GPU headless Chrome screencast, encoded with ffmpeg), screenshots, Mermaid diagrams, score tables checked against `scoring.py`, and a map of every assignment module to its code.
  - *Fixes:* Bru's Sun/Moon toggle had been hidden whenever a site was traced (`f354947`); it now stays. Sites whose consent manager reloads the page after “Reject all” (ryanair.com) were stored as partial and shown as not measured; the probe now waits for that navigation.
  - *Final pass:* switching theme now opens the new one as a circle from the Sun or Moon (View Transitions API, instant with reduced motion) instead of flashing the whole screen, and the saved theme applies before the first paint. The ranking's permanent “Partial sources” warning became a neutral sentence saying what is approximate. Walked through every account and admin flow with a throwaway user (created, signed in, signed out, removed).
  - *This log:* added the team AI setup (Claude Code and Antigravity orchestrated through Herdr), dated the undated entries and removed a duplicated one.
- **Evaluation:** the first README draft said QAOA puts sites that share infrastructure on opposite sides; it is the reverse (the two groups share as little as possible), corrected after checking the solver. Recording under software WebGL gave 4 frames/s; switching headless Chrome to Vulkan gave 60. Checks: ingestion ruff, ty, pytest 114; web biome, tsc; the rescanned site scores 50 (D) with 10 arcs.

### 2026-12-20 — Live deployment with no budget (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5), in its Herdr pane, driving the Vercel and Tailscale CLIs.
- **Prompt Summary:** Deploy the whole application for free, with a clean URL and HTTPS, after Azure for Students rejected the account.
- **Changes:** Frontend on Vercel's free plan (`apps/web`, `.vercelignore` so only the web app is uploaded and no `.env` leaves the machine), served at `egressmap.aleixbertran.work` on a domain we already had. Backend published from our machine with Tailscale Funnel (`make expose`) at a fixed HTTPS address, with the web origins in CORS and `TRUSTED_PROXY_HOPS=1`. Database and cache now restart on their own. `deploy/` keeps a one-command VM deployment (Caddy, HTTPS, memory caps for 4 GB) for when there is a budget. `docs/deployment.md` explains the shape and the reasons.
- **Evaluation:** We first prepared the VM path, which Azure's refusal blocked. Cloudflare's quick tunnel was rejected because it does not carry server-sent events, which live scans and ETL progress use. The first end-to-end test from inside the tailnet failed with "Permission was denied": Chrome's Private Network Access blocked the private `100.x` address MagicDNS returned. Resolving the name through public DNS, as an outside visitor does, the deployed site loaded 64 sites and 671 flows. Login worked, the ETL event stream arrived through the tunnel, and the visitor's location came from their public IP.

### 2026-12-20 — Project report in LaTeX, with agents talking through Herdr (Aleix + Claude Code)
- **Tool & Model:** Claude Code (Claude Opus 5.5), in its Herdr pane; Antigravity CLI (Gemini) in the neighbouring pane for the Rattle section.
- **Prompt Summary:** Write the final report in LaTeX on the UdL template we used in Project 1, covering everything the statement requires, with many diagrams and screenshots, and ask the agent that migrated the core to Rattle for its part.
- **Changes:** `docs/report/` (LaTeX source, 13 TikZ/pgfplots diagrams, screenshots from the running app) compiled to `docs/EgressMap-report.pdf`. Claude Code sent a prompt to the Antigravity agent through `herdr agent prompt`; Antigravity wrote its notes on the migrated modules, the integration, the 24 theorems, the parity test and the upstream issues and PR to a file, which the report's section on the verified core is based on. Writing the quantum section showed that any signed-in user could submit QAOA jobs, while the statement asks for admins only or a per-user limit. Submitting is now admin-only, with a test, and the quantum page explains it to other users.
- **Evaluation:** Every figure and claim in the report was checked against the code or the measurement files, including the breaker semantics, the refresh-token store and the access rules. The report states plainly that the IBM hardware path is gated but not implemented, since no hardware run exists. The credits and hours per member are based on the commit history of each area, so neither member's work is undercounted, and both members still have to confirm them.

### 2026-12-20 — Orbit Minimalist Controls, Auto-Orbit Resume, Clear Search & Celestial Toggle (Bru)
- **Tool & Model:** Antigravity CLI (Gemini)
- **Skills / MCPs Used:** `egressmap-frontend-craft`, `web-design-guidelines`, Playwright headless Chromium visual verification
- **Prompt Summary:** Remove default landing arrows before any search, replace desktop sidebar `Expand`/`Close` buttons with compact border arrow handles, fix the 3D globe stopping rotation permanently after dragging/releasing, redesign the Day/Night Sun & Moon celestial toggle visuals, and add Clear search buttons to wipe traced arrows and reset the globe.
- **Generated Artifacts / Code:** `apps/web/src/components/orbit/{orbit-workspace.tsx,orbit-panel-sidebar.tsx}`, `apps/web/src/hooks/use-orbit-workspace.ts`, `apps/web/src/components/globe/{orbital-globe.tsx,celestial-orb.tsx}`, `apps/web/src/components/layout/top-nav.tsx`, `apps/web/public/celestial/{sun.webp,moon.webp}`.
- **Evaluation (What Worked / What Did Not):**
  - *Root causes fixed:* Globe auto-orbit previously overloaded one `isInteractingRef` with a 4.5s timeout and missed `mouseup` outside the canvas or wheel events at zoom bounds; splitting pointer-down, arc-hover, and a 350ms timestamp resume with smooth speed ramp-in plus window-level release listeners reliably resumes rotation. The previous `sun.webp`/`moon.webp` had dark pre-multiplied edge rings from wide masking; tight sub-pixel circular cropping inside the bright limb + pure optical CSS corona for the Sun and physically shaded 3D Lommel-Seeliger phase lighting for the Moon eliminated all cutout artifacts.
  - *Verification:* Passed `biome check .` (58 files), `next build`, and live Playwright verification of drag/wheel resume, Clear search reset, and Day/Night screenshots (idle + hover).
