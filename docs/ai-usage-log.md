# AI Usage & Prompt Disclosure Log — EgressMap

> **Purpose (UdL Distributed Computing — Project 2 Academic Integrity & Module C Rubric):**
> Record every meaningful AI-assisted session (especially UI generation, architecture design, and code scaffolding), including tools, models, prompts, generated outputs, and our critical evaluation of what worked and what required human correction.
>
> **Rule from `AGENTS.md`:** Append a concise entry after every significant UI or feature session so the final PDF report's AI-usage section is accurate and effortless to assemble.

---

## Log Format

```markdown
### YYYY-MM-DD — <Short Feature / Area> (<Aleix | Bru>)
- **Tool & Model:** e.g. Antigravity CLI — Gemini 4 / Claude / Cursor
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
