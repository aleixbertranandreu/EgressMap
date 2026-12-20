---
name: egressmap-frontend-craft
description: >-
  Editorial Intelligence Light-First UI engineering skill for EgressMap (Next.js 16.5, React 19.3,
  Tailwind CSS v4, Base UI shadcn/ui, MapLibre GL JS v6 Globe View, deck.gl v9 interleaved ArcLayer,
  Recharts v3, openapi-fetch). Use whenever designing, building, or reviewing any page, map, chart,
  or dashboard component in apps/web.
---

# EgressMap Frontend Craft (Anti-AI-Slop & Geospatial Precision)

Always pair this skill with `vercel-react-best-practices`, `web-design-guidelines`, and live `context7` docs lookups before writing new Next.js 16 / Tailwind v4 / Base UI / MapLibre / deck.gl / Recharts code.

## 1. Visual Identity & Design Tokens (Editorial Intelligence — Light First)

The tokens below are implemented in `apps/web/src/app/globals.css` (`@theme`); that file is the source of truth.

- **Surfaces:** Warm paper canvas `--bg: #F7F6F3`, crisp flat panels `--surface: #FFFFFF`, subtle inset `--subtle: #FBFBFA`, hairline borders `--border: #EAEAEA`, strong rules `--border-strong: #DCDAD5`.
- **Typography (loaded via `next/font/google` in `src/app/layout.tsx`):**
  - Display headlines: `Instrument Serif` (weight 400, tight `-0.025em` tracking, never bolded into mush).
  - Interface & prose: `Plus Jakarta Sans` (weights 400/500/600/700).
  - Telemetry, IPs, ASNs, LEI codes, latency, grades: `JetBrains Mono` with `font-variant-numeric: tabular-nums`.
- **Semantic Sovereignty Colors (ONLY for sovereignty/status meaning — never decorative):**
  - `EU_SOVEREIGN`: `#346538` ink / `#EDF3EC` fill / RGB `[52, 101, 56]` for deck.gl arcs.
  - `EU_EDGE_US_PARENT`: `#956400` ink / `#FBF3DB` fill / RGB `[149, 100, 0]` for deck.gl arcs.
  - `NON_EU_DIRECT`: `#9F2F2D` ink / `#FDEBEC` fill / RGB `[159, 47, 45]` for deck.gl arcs.
  - `QUANTUM / INFO`: `#1F6C9F` ink / `#E1F3FE` fill / RGB `[31, 108, 159]`.

## 2. Hard Anti-AI-Slop Laws

1. **Zero dark purple/cyan SaaS gradients**, glowing radial blobs, or glassmorphism cards over busy backgrounds.
2. **Zero nested card-in-card-in-card layouts.** Prefer hairline editorial rules (`border-b`, `divide-y`), generous whitespace, and flat 1px-bordered bento cells with deliberate asymmetry.
3. **Zero fake metrics or dead buttons.** Every metric, badge, filter, and table must wire to real FastAPI endpoints (with explicit loading skeletons, empty states, and `stale: true` / `data_age_seconds` banners when N1 graceful degradation is active).
4. **Accessible primitives only:** Build interactive menus, dialogs, tabs, switches, and tooltips on **Base UI (`@base-ui/react`)** / shadcn components with visible keyboard focus rings (`focus-visible:outline-2`).
5. **Restrained motion:** Use React's `<ViewTransition>` (see `vercel-react-view-transitions`) or `motion` (`motion/react`) strictly for GPU-composited `transform`/`opacity` transitions (`150–260ms`, `prefers-reduced-motion` respected). Never bounce or spin icons gratuitously.

## 3. Geospatial World Arc Map Architecture (MapLibre GL JS v6 + deck.gl v9)

- **Isolate in Client Component:** Render the map inside `'use client'` and dynamically import with `next/dynamic(..., { ssr: false })` + an editorial loading frame to prevent SSR hydration mismatches and CLS.
- **Native Globe View + Interleaved Overlay:**
  - Initialize `maplibre-gl` with a crisp light editorial basemap (free OpenFreeMap / Protomaps / Carto Positron vector style — zero paid Mapbox tokens) and Globe projection (`projection: { type: 'globe' }`) so trans-Atlantic EU→US flows curve naturally across the Earth.
  - Attach `@deck.gl/maplibre`'s `MapLibreOverlay` with `interleaved: true` so `ArcLayer` arcs weave cleanly underneath city/country labels (`beforeId`).
- **Arc Encoding:**
  - Source coordinate: scanned European origin; Target coordinate: physical server edge (`RIPEstat maxmind-geo-lite`).
  - Arc color: legal sovereignty verdict (`EU_SOVEREIGN` green, `EU_EDGE_US_PARENT` amber exposing the *Anycast Illusion*, `NON_EU_DIRECT` crimson).
  - Phase toggle (`pre_consent` ↔ `post_reject`): smoothly updates `ArcLayer` `data` and `updateTriggers` without recreating the WebGL map instance.
- **Hover & Click Ergonomics:** Use `pickable: true`, `autoHighlight: true`, and lightweight root-level tooltip state showing IP, ASN, physical city/country, GLEIF Ultimate Parent + jurisdiction, cookie count, and JS initiator stack.

## 4. Charts (Recharts v3) & Typed API Client

- **Overlay Comparison Charts (Required by Rubric C1):**
  - Primary chart: *Anycast Illusion* comparison overlaying `% Physical EU (RIPEstat)` vs `% Legal EU Sovereignty (GLEIF)` across sectors or domains (`GET /analytics/correlation/anycast-gap`).
  - Secondary chart: Sovereignty score & pre-consent leak trend over ETL runs (`GET /analytics/trends`).
  - Use Recharts v3 native custom components + `<Tooltip portal />` styled in `#FFFFFF` with `1px solid #DCDAD5` and `JetBrains Mono` numbers.
- **Admin Live Streaming (C2 + E2):** Subscribe to `GET /etl/runs/{run_id}/stream` via `EventSource` (or fetch streaming with JWT header) to render real-time `fetched`, `stored`, `errors`, and progress bar updates from gRPC `WatchRun`.
- **Typed API Access:** Always use `openapi-fetch` with `src/lib/api/schema.d.ts` (regenerated via `pnpm gen:api`) + TanStack Query v5 (`useQuery`/`useMutation`). Never duplicate FastAPI DTOs by hand.

## 5. Mandatory Pre-Completion Verification (Chrome DevTools MCP)

Before finishing any UI feature or polish pass:
1. Run `pnpm biome check . && pnpm typecheck`.
2. Open the running page with `chrome-devtools` MCP (`navigate_page` → `take_screenshot` at desktop `1440x900` and laptop `1280x800` + mobile `390x844`).
3. Verify `list_console_messages` has zero errors/hydration warnings and `list_network_requests` has no unexpected 4xx/5xx failures.
4. Confirm WCAG AA contrast and keyboard tab flow.
5. Append a short entry to `docs/ai-usage-log.md`.
