# Demo runbook (10 min + 3 min questions)

For the oral presentation on 22–23 Dec 2026. Commands assume a clean clone with the default
ports (web `:3000`, API `:8000`); on Aleix's workstation they are `:3100` and `:8100`.

## Before class

```bash
cp .env.example .env            # set BOOTSTRAP_ADMIN_PASSWORD; never show .env on screen
docker compose up --build -d
curl -s localhost:8000/health   # every service "healthy"
```

- Sign in once as the bootstrap admin (`BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD`).
- Open the tabs below in advance; leave a site that is **not** in the database ready to type.
- Allow location in the browser so the first line starts from the room.

## Script

| Time | What to show | Rubric |
| :--- | :--- | :--- |
| 0:00 | Problem in one sentence: a site's servers are in the EU, but who owns them? | |
| 0:30 | **Orbit:** type a new site. The globe rotates while it is scanned (gRPC + Playwright), then flies to the origin and draws every connection, before consent and after Reject all. | A, C1, E |
| 2:00 | Click an arc: the camera travels to the server, then the teal line joins its owner's headquarters (GLEIF). Point at an own tracking host (`collector.github.com`). | A2, A3, B2 |
| 3:00 | **Ranking:** read the one-sentence finding (on 20 Dec: 91 % of servers in the EU, 13 % EU-owned); open a row. | B2, C1 |
| 4:00 | **Admin:** users and roles, raw data, launch an ETL and follow its live progress (`WatchRun`). | B1, C2, E |
| 5:00 | **N1, live failure** (below). | N1 |
| 7:00 | **Module F** (owned by the quantum work; add its step here). | F |
| 8:00 | **Verified core:** Rattle + AnTT theorems, 13,697-case parity. | |
| 8:30 | **N2:** before/after table from [`benchmarks-n1-n2-e3.md`](./benchmarks-n1-n2-e3.md). | N2 |
| 9:30 | Wrap-up. | |

## N1: live failure

Rehearse it once before class.

1. Stop the internal ingestion service:
   ```bash
   docker compose stop ingestion
   ```
2. Show `GET /health`: `ingestion` is unhealthy, the database and Valkey stay healthy.
3. Show that Orbit, the ranking and the dossiers still work: they read stored scans, with
   `data_age_seconds` and `stale`.
4. Try to scan a new site: the API should answer `503 INGESTION_UNAVAILABLE`
   (`services/api/app/grpc/errors.py`). Check during the rehearsal what the UI shows.
5. Bring it back: `docker compose start ingestion`, then scan again.

Optional, database: stop one CockroachDB node and show the API still answers (3-node Raft).
Use `crdb-2` or `crdb-3`. `crdb-1` is the API's only connection address in `DATABASE_URL`, so
stopping it takes the API down; a load balancer in front of the nodes would remove that single
point.

```bash
docker compose stop crdb-3 && curl -s localhost:8000/analytics/summary | head -c 200
docker compose start crdb-3
```

## If something fails on stage

- A new site paints nothing: it may have no locatable servers; trace a measured one instead
  (`elpais.com`, `temu.com`, `github.com`).
- The map tiles do not load (venue network): the arcs and the panel still work without them.
