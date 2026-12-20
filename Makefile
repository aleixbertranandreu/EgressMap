.PHONY: help setup smoke expose up down logs proto lint typecheck test test-infra gen-api loadtest-10 loadtest-50 verified-core test-verified

help:
	@echo "EgressMap Monorepo Commands:"
	@echo "  make setup        - Create .env with fresh random secrets (idempotent)"
	@echo "  make up / up-d    - Build and start the full stack (foreground / detached)"
	@echo "  make smoke        - Health + login + analytics smoke test"
	@echo "  make expose       - Publish the local API over HTTPS with Tailscale Funnel (live deployment)"
	@echo "  make vendor       - Fetch the pinned autoconsent bundle for local probe runs"
	@echo "  make down         - Stop stack (keeps CockroachDB volumes)"
	@echo "  make proto        - Generate Python gRPC stubs from proto/ingestion.proto"
	@echo "  make lint         - Run Ruff (Python) and Biome (web) linters"
	@echo "  make typecheck    - Run ty (Python) and TypeScript typecheck"
	@echo "  make test-infra   - Start CockroachDB + Valkey (loopback) for integration tests"
	@echo "  make test         - Run pytest suites across services"
	@echo "  make gen-api      - Generate TypeScript OpenAPI types from running FastAPI"
	@echo "  make loadtest-10  - Run N2 k6 load test at 10 VUs (60s) against local API"
	@echo "  make loadtest-50  - Run N2 k6 load test at 50 VUs (60s) against local API"
	@echo "  make verified-core - Prove AnTT contracts, test, and build Rattle x86-64 O3 binary"
	@echo "  make test-verified - Run Python vs. Rattle differential parity suite & benchmark"

setup:
	@./scripts/setup.sh

up: setup
	docker compose up --build

up-d: setup
	docker compose up -d --build

smoke:
	@./scripts/smoke.sh

expose:
	@./deploy/expose.sh

vendor:
	cd services/ingestion && ./scripts/fetch_autoconsent.sh

down:
	docker compose down

logs:
	docker compose logs -f --tail=100

proto:
	@mkdir -p services/api/app/grpc/generated services/ingestion/app/grpc/generated
	@touch services/api/app/grpc/generated/__init__.py services/ingestion/app/grpc/generated/__init__.py
	cd services/ingestion && uv run python -m grpc_tools.protoc \
		-I../../proto \
		--python_out=app/grpc/generated \
		--pyi_out=app/grpc/generated \
		--grpc_python_out=app/grpc/generated \
		../../proto/ingestion.proto
	cd services/api && uv run python -m grpc_tools.protoc \
		-I../../proto \
		--python_out=app/grpc/generated \
		--pyi_out=app/grpc/generated \
		--grpc_python_out=app/grpc/generated \
		../../proto/ingestion.proto

lint:
	cd services/api && uv run ruff check . && uv run ruff format --check .
	cd services/ingestion && uv run ruff check . && uv run ruff format --check .
	cd apps/web && pnpm biome check .

typecheck:
	cd services/api && uv run ty check
	cd services/ingestion && uv run ty check
	cd apps/web && pnpm typecheck

test-infra:
	docker compose -f docker-compose.yml -f docker-compose.test.yml up -d crdb-1 crdb-2 crdb-3 crdb-init valkey

test:
	cd services/api && uv run pytest -v
	cd services/ingestion && uv run pytest -v

gen-api:
	cd apps/web && pnpm gen:api

loadtest-10:
	VUS=10 DURATION=60s k6 run loadtests/k6_suite.js

loadtest-50:
	VUS=50 DURATION=60s k6 run loadtests/k6_suite.js

verified-core:
	./libs/verified-core/build.sh

test-verified:
	python3 libs/verified-core/tests/test_differential.py
