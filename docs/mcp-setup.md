# MCP Server Setup Guide — EgressMap

> Recommended Model Context Protocol (MCP) configuration for **Aleix** and **Bru** across Antigravity, Claude Code, Cursor, or Codex.
> **Rule:** Keep only the MCP servers you actively need enabled per session to protect context window budget and never hardcode production secrets in MCP configs.

---

## 1. Mandatory MCPs (Install Before Coding)

### A. `context7` — Live Up-to-Date Library Documentation
Prevents AI agents from generating stale 2023/2024 APIs (e.g., `passlib`, `python-jose`, Tailwind v3 JS config, React `forwardRef`, Qiskit 1.x).
- **Used for:** FastAPI `0.165+`, SQLAlchemy `2.1+`, Alembic, `pydantic-settings`, `structlog`, `grpcio 1.86+`, `playwright`, Qiskit `2.6+` / `qiskit-ibm-runtime`, Next.js `16.5+`, React `19.3+`, Tailwind CSS `4.3+`, `@base-ui/react`, `maplibre-gl 6+`, `deck.gl 9.4+`, `recharts 3+`.
- **Workflow:** Always resolve the library ID and query current docs before writing new integration code.

```json
{
  "mcpServers": {
    "context7": {
      "command": "npx",
      "args": ["-y", "@upstash/context7-mcp@latest"]
    }
  }
}
```

### B. `chrome-devtools` — Visual, Console, Network & A11y Verification
Enforces our Anti-AI-Slop quality gate on `apps/web`: live screenshots across viewports (`1440x900`, `1280x800`, `390x844`), zero console/hydration errors, Core Web Vitals (LCP/CLS), and WCAG AA accessibility audits.

```json
{
  "mcpServers": {
    "chrome-devtools": {
      "command": "npx",
      "args": ["-y", "chrome-devtools-mcp@latest"]
    }
  }
}
```

---

## 2. Optional High-Leverage MCPs (Enable Per Task)

| MCP Server | Best Used By | Purpose |
| :--- | :--- | :--- |
| **PostgreSQL MCP (read-only)** | Aleix (DB / N2 Optimization) | Inspect CockroachDB v26.2 schemas, `EXPLAIN ANALYZE` query plans, and verify composite indexes during N2 load-test optimization (connect strictly with a read-only SQL user). |
| **Playwright MCP** | Bru (UI E2E & Consent Probes) | Automate end-to-end flows across login, live URL scan, `pre_consent` ↔ `post_reject` toggles, and Admin `WatchRun` streaming. |
| **GitHub MCP** | Aleix & Bru | Review PRs, verify CI status, and track balanced commit history across both team members. |

---

## 3. Agent Skills Installed in This Repository

All agents automatically discover our project-scoped skills inside `.agents/skills/`:

- **Vercel Labs Official Flagship Skills:**
  - `vercel-react-best-practices` — React 19 / Next.js 16 performance rules
  - `web-design-guidelines` — 100+ Web Interface & accessibility audit rules
  - `vercel-composition-patterns` — Scalable React 19 component APIs
  - `vercel-react-view-transitions` — Native `<ViewTransition>` transitions
- **EgressMap Domain Skills:**
  - `egressmap-frontend-craft` — Editorial Intelligence Light-First tokens, anti-slop laws, MapLibre v6 Globe + deck.gl v9 interleaved arcs, Recharts v3, `openapi-fetch`
  - `egressmap-fastapi-crdb` — FastAPI 0.165+, Auth/RBAC B1, CockroachDB v26.2 + Valkey 9.2, B2 analytics, `structlog` N3
  - `egressmap-grpc-ingestion` — Module E gRPC server, Playwright + `@duckduckgo/autoconsent`, SSRF guardrails, RIPEstat/GLEIF rate limits & N1 resilience
  - `egressmap-quantum-qaoa` — Module F Qiskit 2.6+ QAOA Max-Cut hybrid pipeline & IBM safety caps
  - `egressmap-resilience-loadtest` — N1 failure drills, N2 `k6` load testing, E3 gRPC hop benchmark, N3 pytest suite
