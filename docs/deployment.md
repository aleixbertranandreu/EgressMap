# Deployment

EgressMap is live:

| | URL |
| :-- | :-- |
| Web app | **https://egressmap.aleixbertran.work** (also https://egress-map.vercel.app) |
| Public API and its docs | **https://egressmap-api.tail25f9c5.ts.net/docs** |

The web app runs on Vercel; the backend runs on our own machine and is published over HTTPS through a Tailscale Funnel. This page explains that shape, why we chose it, what keeps it safe and how it moves to a cloud VM or AWS when there is a budget.

## How it is wired

```mermaid
flowchart LR
    U([Visitor's browser]) -- "HTTPS" --> V["Vercel (free plan)<br/>Next.js: pages and SSR"]
    U -- "HTTPS · REST + SSE" --> F["Tailscale Funnel<br/>TLS at Tailscale's edge"]
    V -- "HTTPS · server-side fetches" --> F
    subgraph host["Our machine · Docker Compose"]
      F --> API["api :8000<br/>FastAPI"]
      subgraph internal["internal network · no published ports"]
        API -- "gRPC + shared secret" --> ING["ingestion<br/>Chromium · ETLs"]
        API --> DB[("CockroachDB<br/>3 nodes · Raft")]
        ING --> DB
        API --> VK[("Valkey")]
        ING --> VK
      end
    end
    ING --> EXT[(RIPEstat · GLEIF · scanned sites)]
```

- **Web on Vercel.** The Next.js app builds from `apps/web` (Root Directory) and every push to `main` redeploys it. Vercel holds only two variables, `NEXT_PUBLIC_API_URL` and `INTERNAL_API_URL`, both the public API URL. `.vercelignore` limits CLI uploads to `apps/web`, so no `.env` ever leaves the machine.
- **API through Tailscale Funnel.** `make expose` publishes the API port at a fixed `*.ts.net` address with a valid certificate. It survives reboots, as do all containers (`restart: unless-stopped`).
- **Everything else stays private.** Ingestion, CockroachDB and Valkey publish no ports to the internet; the browser can only reach the API, and the API reaches ingestion over gRPC with a shared secret, as in local development.

## Why this shape

We had no budget and no payment card to put on file, and the deadline left no time to wait for approvals.

1. **Azure for Students** was the natural free option for a UdL student; the sign-up answered *"You're not eligible for an Azure free account"*.
2. **AWS, Oracle Cloud and Google Cloud** free tiers all require a payment card.
3. **Free PaaS backends** (Render, Koyeb and similar) give about 512 MB and sleep when idle. Our backend needs about 3 GB that are always on: Chromium for the probe, a gRPC server, the scheduler and three CockroachDB nodes.

What remained free: Vercel for the frontend, the hosting built by Next.js's own authors, and our own machine for the backend. To publish it we compared two tunnels:

| | Cloudflare quick tunnel | Tailscale Funnel (chosen) |
| :-- | :-- | :-- |
| Account | None | Free, signs in with GitHub |
| URL | Random, changes on every restart (the frontend would need a rebuild each time) | Fixed |
| Server-sent events | Not supported | Supported |

Live scans and the admin's ETL progress are server-sent events, so the quick tunnel would have broken the two most visible features. Funnel won.

## What keeps it safe

- **One door.** Only the API is reachable from the internet; it validates every input (Pydantic), allows only the web origins in `CORS_ORIGINS`, signs sessions with JWT and rate-limits the anonymous scan.
- **HTTPS end to end.** Vercel and Tailscale each issue and renew their certificates.
- **Real client IPs.** Funnel adds `X-Forwarded-For`; with `TRUSTED_PROXY_HOPS=1` the API reads the visitor's address from it. The per-IP free scan and the "You" location on the globe depend on this; without it every visitor would share one address.
- **Secrets stay home.** JWT key, gRPC secret, admin password and database live only in the machine's `.env`.

## Running it

```bash
make up-d      # build and start the stack (first time: ~10 minutes, then the data fills itself)
make expose    # publish the API with Tailscale Funnel and print its URL
```

For a new frontend URL, add it to `CORS_ORIGINS` in `.env` and run `docker compose up -d api`. For a new API URL, update both Vercel variables and redeploy.

**Testing from a machine inside the same tailnet:** MagicDNS resolves the `ts.net` name to a private `100.x` address, and Chrome blocks a public page from calling a private address (Private Network Access). Outside visitors get the public Funnel address. To test like them, resolve the name through public DNS.

## Limits we accept

- **Availability follows the machine:** if it is off or offline the web loads but shows no data. For the evaluation week it stays on.
- **One host.** The three CockroachDB nodes replicate every range with Raft and survive losing a node, not losing the host.
- **No CDN in front of the API.** Valkey caches the heavy analytics, which is what makes 50 concurrent users workable (N2).

## With a budget: one cloud VM

`deploy/` turns any Ubuntu or Debian VM into the same deployment with one command and no Tailscale:

```bash
curl -fsSL https://raw.githubusercontent.com/aleixbertranandreu/EgressMap/main/deploy/bootstrap.sh | bash
```

It installs Docker, adds swap and opens ports 80 and 443. It then writes `.env` for the public URLs (free `sslip.io` names from the VM's IP, or a DuckDNS name) and starts the stack with `deploy/docker-compose.prod.yml`, where **Caddy** is the only service with public ports and obtains the certificates. CockroachDB's memory is capped so everything fits in **4 GB** (for example an Azure B2s at about 0.05 USD/hour).

## At scale: AWS

The design below splits the services onto managed AWS pieces. It is a plan; we have not run it.

### Target

```mermaid
flowchart LR
    U([Users]) --> AMP["AWS Amplify Hosting<br/>Next.js (SSR)"]
    AMP -- "HTTPS" --> ALB["Application Load Balancer"]
    subgraph vpc["VPC"]
      ALB --> API["ECS Fargate: api"]
      API -- "gRPC :50051 (private)" --> ING["ECS Fargate: ingestion<br/>Chromium"]
      API --> DB[("CockroachDB<br/>Cloud or ECS")]
      ING --> DB
      API --> VK[("ElastiCache for Valkey")]
      ING --> VK
    end
    ING --> NAT["NAT gateway"] --> EXT[(RIPEstat, GLEIF, scanned sites)]
```

| Piece | AWS service | Notes |
| :-- | :-- | :-- |
| Web | **Amplify Hosting** (Next.js SSR) | Uses the repo's `amplify.yml`; app root `apps/web`. |
| API | ECS Fargate behind an ALB | Image from `services/api/Dockerfile`; runs migrations on start. |
| Ingestion | ECS Fargate, **no public IP, no load balancer** | Image from `services/ingestion/Dockerfile`; reachable only from the API's security group. Needs outbound access via NAT. Give it at least 2 vCPU / 4 GB for Chromium. |
| Valkey | ElastiCache for Valkey | Set `VALKEY_URL`. |
| Database | CockroachDB Cloud (simplest) or a 3-task ECS service | Set `DATABASE_URL`. The compose cluster is insecure/no-TLS: do **not** reuse that for production. |
| Images | ECR | One repository per service. |
| Secrets | Secrets Manager | `JWT_SECRET_KEY`, `INTERNAL_GRPC_SECRET`, `BOOTSTRAP_ADMIN_PASSWORD`, DB credentials. |

### About Amplify and backends

Amplify Hosting runs the **web app**. Amplify's backend tooling (Gen 2) is built on AWS CDK and can describe extra AWS resources, but we have not confirmed it can run our long-lived gRPC + Chromium container directly, and public documentation we could reach is older than the current product. If containers are not supported there, the three backend containers run on ECS Fargate as above and Amplify hosts only the frontend.

### Configuration to set

| Variable | Where | Value |
| :-- | :-- | :-- |
| `NEXT_PUBLIC_API_URL` | Amplify (build-time) | Public API URL |
| `CORS_ORIGINS` | API | `["https://<amplify-domain>"]` |
| `DATABASE_URL`, `VALKEY_URL` | API + ingestion | Managed endpoints (TLS) |
| `INGESTION_GRPC_TARGET` | API | Ingestion's private DNS name `:50051` |
| `INTERNAL_GRPC_SECRET` | API + ingestion | Same random value |
| `TRUSTED_PROXY_HOPS` | API | `1` behind a single ALB. Without it every visitor shares the load balancer's IP and the per-IP free trial would be shared by everyone |
| `ETL_RIPESTAT_INTERVAL_MINUTES` / `ETL_GLEIF_INTERVAL_MINUTES` | Ingestion | `0` disables the schedule |

### Before going live

- [ ] TLS on the database connection and a non-root DB user.
- [ ] Run **one** ingestion task: the scheduler lives inside it, two tasks would double-scan.
- [ ] Restrict `/docs` and set a real `CORS_ORIGINS`.
- [ ] Alarms on API 5xx, ingestion task restarts and RIPEstat/GLEIF circuit state (`/health`).
