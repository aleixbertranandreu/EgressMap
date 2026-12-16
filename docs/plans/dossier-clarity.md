# Plan: make the domain dossier understandable and the map complete

Branch from `development` (e.g. `feat/aleix-dossier-clarity`). Conventional Commits, subject line only (no body). The landing page (`apps/web/src/components/landing/`) must NOT change. **All UI copy is English**; do not mix languages.

Read first: root `AGENTS.md`, `services/api/AGENTS.md`, `apps/web/AGENTS.md`, skills `egressmap-fastapi-crdb`, `egressmap-frontend-craft`. Query context7 before writing library code.

## Problem (verified on `udl.cat`, `GET /analytics/domains/udl.cat/map`)

1. The map only draws **city-resolved** endpoints. For `udl.cat`, 14 endpoints resolved to country level only and 2 are unlocated: none are drawn, although the comment in `services/api/app/domain/analysis.py` says "shown, not scored".
2. Arcs go to the **edge node that answered** (anycast/CDN), e.g. `connect.facebook.net` -> Barcelona. The owner (Meta Platforms, US) never appears on the map, so the user cannot see that data ends up under a US company.
3. The page is a wall of jargon (CLOUD Act, "EU servers, non-EU owner", Before consent / After reject, req, host, endpoints, "Partial sources: ripestat") with no plain-language conclusion.
4. "Reject cookies" outcome is buried: the user cannot tell what still receives data after rejecting.
5. Incomplete or stale data (`incompleteSources`, `dataAgeSeconds` ~24 h) is shown as raw source names.

## Decisions already taken with the user

- Arcs are **chained**: origin -> edge node that answered -> owner HQ. Second leg uses a **different colour** from the first.
- Country-only endpoints are drawn as an **approximate point at the country centre**, dashed style, labelled "approximate location". They never count in the score.
- Owner HQ: only the owner's **country** is stored (GLEIF `parent_country`). Draw the point at the **country centre**, labelled "approximate HQ". Do not add a migration or ETL change in this iteration. If a real data-centre location for the owner is available from existing APIs it may be used, otherwise stay with the country centre.
- Something must **always** be drawn when there is any data.
- Rejecting cookies must be shown clearly but **not invasively**: a before/after comparison with a plain headline such as "You rejected cookies, but 3 services still receive data", with the persisting hosts highlighted. Exact UX is the implementer's call within that constraint.
- Do not touch the scoring formula or the existing score values.

## Phase 1 — Backend (`services/api`)

1. **Precision on every contact.** Extend the map schema (`app/schemas/analytics.py`) and `app/services/analytics.py` so each arc carries `precision: "city" | "country" | "none"`. Include country-only endpoints in `arcs` (target = country centre, need a static ISO-2 -> centroid table in `app/domain/`). Endpoints with `none` go in a separate `unlocated` list (host, ip). Scoring still uses only city-resolved endpoints; add tests proving the score and breakdown are unchanged.
2. **Owner leg.** Add to each arc `ownerCountry` and `ownerCoords` (country centre, from `legal_jurisdiction`) plus `ownerCoordsApproximate: true`. Null when the owner is unresolved (then no second leg is drawn; the arc is flagged "owner unconfirmed").
3. **Server-built summary.** Add `summary` to the dossier response: `headline` (one English sentence, e.g. "udl.cat is graded B: its servers are in Spain, but 2 of 4 services it loads belong to US companies (Meta, Fastly)."), counts (`contacted`, `euOwned`, `nonEuOwned`, `unconfirmed`, `approximate`, `unlocated`) and `afterReject` (`persistingCount`, `persistingHosts`, plain sentence). Plain-language labels live in one module (`app/domain/labels.py`), not in the frontend.
4. **Data status.** Add `status: "complete" | "partial" | "stale"` with a human `statusReason` (e.g. "RIPEstat could not locate 16 hosts") and `dataAgeHours`. Replace the raw `incompleteSources` display need; keep the field for compatibility.
5. **Infra check.** Find out why the `udl.cat` scan came back partial (RIPEstat). Verify RIPEstat/GLEIF clients respect the documented limits and that partial results are not silently cached as complete. Rescan `udl.cat` and `correos.es` after the changes and record the result.
6. Gates: `cd services/api && uv run ruff check . && uv run ty check && uv run pytest`. Add tests for the new fields, the country-centre table and the summary sentences. Then `cd apps/web && pnpm gen:api` and commit the regenerated client.

## Phase 2 — Frontend dossier (`apps/web/src/components/analytics/domain-dossier-view.tsx`, globe)

1. **Verdict first:** show `summary.headline` and 3 named figures (services contacted, in EU-owned companies, in non-EU companies), then the grade with a one-line "what this means". Remove the jargon labels: "CLOUD Act" becomes "US-controlled" (or the owner's country), "EU servers, non-EU owner" becomes "Servers in the EU, company outside the EU", etc. Technical detail (IP, ASN, requests, cookies) goes in an expandable row.
2. **Simple table:** company, server country, company country, status. Group by company. Drop the category filter chips, the "By parent / All endpoints" switch and the "Scanned domains" list from this screen.
3. **Map:** draw leg 1 (origin -> edge) in the existing colour and leg 2 (edge -> HQ) in a distinct colour; approximate points dashed with an "approximate location" tooltip; add a small legend. Promote the globe from the 190 px thumbnail to a main element. Selecting a row highlights its full chain.
4. **Cookies comparison:** a toggle/segmented control "On arrival" / "After rejecting cookies" with the headline from `summary.afterReject`; persisting hosts highlighted. Keep it low-key (no modal, no alerts).
5. **Data status:** show `statusReason` and age in plain English ("Some servers could not be located. Scanned 24 h ago.") instead of "Partial sources: ripestat".
6. Respect the design laws in `apps/web/AGENTS.md`. Keep the free-trial scan states intact (`useScanQuota`, "Rescan (free try)", "Sign in to rescan").
7. Gates: `pnpm biome check . && pnpm typecheck && pnpm build`, then verify the live page with the chrome-devtools MCP (screenshot, 0 console errors, 0 network errors) on `/domains/udl.cat` and a domain with non-EU servers. Append an entry to `docs/ai-usage-log.md`.

## Out of scope

Landing page, scoring formula, schema migrations, new top-level dependencies (ask first), pushing to `main`.

## Done when

- `udl.cat` shows chained arcs to Meta and Fastly including their US HQ, approximate points for country-only hosts, and a plain headline.
- After-reject comparison is readable without knowing any jargon.
- Score and grade of existing domains are unchanged; all backend and frontend gates pass.
