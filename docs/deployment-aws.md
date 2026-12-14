# Deploying EgressMap on AWS

> Status: **design and build spec, not yet deployed.** Everything below the line "Verified locally" is checked; AWS-side steps are untested until we have an account to try them in.

## Verified locally

The whole stack builds and runs from `docker compose` (`make up`, `make smoke`). Every service is already a container with its configuration in environment variables, which is what any AWS target needs.

## Target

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

## About Amplify and backends

Amplify Hosting runs the **web app**. Amplify's backend tooling (Gen 2) is built on AWS CDK and can describe extra AWS resources, but we have not confirmed it can run our long-lived gRPC + Chromium container directly, and public documentation we could reach is older than the current product. **Action before the 21 Dec delivery:** check the current Amplify docs; if containers are supported use them, otherwise run the three backend containers on ECS Fargate as above (Amplify can still host the frontend and point at the API URL).

## Configuration to set

| Variable | Where | Value |
| :-- | :-- | :-- |
| `NEXT_PUBLIC_API_URL` | Amplify (build-time) | Public API URL |
| `CORS_ORIGINS` | API | `["https://<amplify-domain>"]` |
| `DATABASE_URL`, `VALKEY_URL` | API + ingestion | Managed endpoints (TLS) |
| `INGESTION_GRPC_TARGET` | API | Ingestion's private DNS name `:50051` |
| `INTERNAL_GRPC_SECRET` | API + ingestion | Same random value |
| `TRUSTED_PROXY_HOPS` | API | `1` behind a single ALB. Without it every visitor shares the load balancer's IP and the per-IP free trial would be shared by everyone |
| `ETL_RIPESTAT_INTERVAL_MINUTES` / `ETL_GLEIF_INTERVAL_MINUTES` | Ingestion | `0` disables the schedule |

## Before going live

- [ ] TLS on the database connection and a non-root DB user.
- [ ] Run **one** ingestion task: the scheduler lives inside it, two tasks would double-scan.
- [ ] Restrict `/docs` and set a real `CORS_ORIGINS`.
- [ ] Alarms on API 5xx, ingestion task restarts and RIPEstat/GLEIF circuit state (`/health`).
