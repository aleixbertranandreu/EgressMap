# AGENTS.md — `apps/web` (Next.js 16.5 Editorial Sovereignty Platform)

> Inherits root [`../../AGENTS.md`](../../AGENTS.md). Load `.agents/skills/egressmap-frontend-craft/SKILL.md`, `.agents/skills/vercel-react-best-practices/SKILL.md`, and `.agents/skills/web-design-guidelines/SKILL.md` before building UI.

## Scope & Responsibilities

- **Product Surface:** Public landing + live on-demand URL scanner + shareable public domain sovereignty dossiers (`/domains/[domain]`) + the editorial **Atlas** (`/atlas`, **C1**: hand-built SVG charts, no chart library) + Admin Control Plane (**C2**) + Quantum QAOA Max-Cut Workbench (**F**).
- **Visual Law — Editorial Intelligence (Light-First):**
  - Reference prototype: `../../docs/vision_prototype.html`.
  - Palette: Warm paper canvas `#F7F6F3`, crisp flat surfaces `#FFFFFF`, subtle `#FBFBFA`, hairline borders `#EAEAEA` / `#DCDAD5`, obsidian ink `#111111`, body `#2F3437`, muted `#787774`.
  - Semantic Sovereignty Tokens (strictly reserved for sovereignty/telemetry meaning):
    - `EU_SOVEREIGN`: `#346538` on `#EDF3EC`
    - `EU_EDGE_US_PARENT`: `#956400` on `#FBF3DB`
    - `NON_EU_DIRECT`: `#9F2F2D` on `#FDEBEC`
    - `QUANTUM / INFO`: `#1F6C9F` on `#E1F3FE`
  - Typography: `Instrument Serif` (editorial display headlines), `Plus Jakarta Sans` (UI copy & controls), `JetBrains Mono` (`tabular-nums` for IPs, ASNs, LEI codes, scores, latencies). Load via `next/font/google`.
- **Anti-AI-Slop Enforcement:**
  - ZERO dark neon-purple/cyan gradients, ZERO glassmorphism blobs, ZERO nested card-in-card clutter, ZERO generic 3-column icon-in-circle grids, ZERO placeholder "Lorem ipsum" or fake hardcoded data when an API endpoint exists.
  - Use **shadcn/ui with Base UI (`@base-ui/react`)** primitives styled with Tailwind CSS v4 (`@theme` in `src/app/globals.css`), never raw unaccessible `<div onClick>`.

## Commands

```bash
pnpm install
pnpm dev
pnpm biome check --write .
pnpm typecheck
pnpm gen:api   # Regenerates src/lib/api/schema.d.ts from FastAPI /openapi.json
pnpm build
```

## Architecture & Performance Rules

- **Server vs. Client Boundaries:** Keep layouts, public landing sections, and public domain dossier shells as Server Components (`'use cache'` where appropriate). Isolate WebGL/WebGPU map (`MapLibre GL JS v6` Globe View + `deck.gl v9` `MapLibreOverlay` with `interleaved: true`), and SSE `EventSource` hooks in `'use client'` modules loaded via `next/dynamic(..., { ssr: false })` where browser APIs are required.
- **React 19.3 + Compiler:** Do not wrap components in `forwardRef` (pass `ref` as a normal prop). Rely on React Compiler rather than manual `useMemo`/`useCallback` clutter except for stabilizing deck.gl GPU layer/accessor references.
- **Zero Type Drift:** All REST calls go through `openapi-fetch` typed against `src/lib/api/schema.d.ts` generated from FastAPI.
- **Verification Gate:** Before marking any UI task complete, inspect the live page with the **`chrome-devtools` MCP** (screenshot, console errors = 0, network errors = 0, keyboard focus & a11y audit). Log notable AI UI sessions in `../../docs/ai-usage-log.md`.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

<!-- BEGIN:nextjs-agent-upgrade -->

## Next.js upgrade reminders

Upgrade reminders emitted by this project's installed Next.js CLI during `next dev` or `next build` are part of the `experimental.agentUpgrade` workflow. Follow these reminders' instructions while respecting user instructions declining upgrades.

<!-- END:nextjs-agent-upgrade -->
