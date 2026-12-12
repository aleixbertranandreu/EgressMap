# syntax=docker/dockerfile:1

# --- Stage 1: fetch the pinned, integrity-verified autoconsent release (MPL-2.0, unmodified) ---
FROM node:24-bookworm-slim AS autoconsent
RUN apt-get update && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*
WORKDIR /work
COPY services/ingestion/scripts/fetch_autoconsent.sh ./
RUN bash fetch_autoconsent.sh /vendor/autoconsent

# --- Stage 2: runtime ---
FROM python:3.14-slim

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

# Mirrors the repo layout so the uv path dependency "../../libs/db" resolves
WORKDIR /srv/services/ingestion
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1 \
    UV_NO_DEV=1 \
    PLAYWRIGHT_BROWSERS_PATH=/ms-playwright \
    PROBE_SANDBOX=false

# Shared DB package
COPY libs/db /srv/libs/db

# Dependencies first (layer cache), then the Chromium build Playwright pins to this version
# libatomic is needed by Playwright's bundled node before it can install the browser's own deps
RUN apt-get update && apt-get install -y --no-install-recommends libatomic1 \
    && rm -rf /var/lib/apt/lists/*
COPY services/ingestion/pyproject.toml services/ingestion/uv.lock* ./
RUN uv sync --no-install-project \
    && uv run playwright install --with-deps chromium

# Shared proto contract; stubs are generated at build time (never hand-edited)
COPY proto /proto
COPY services/ingestion/app ./app
COPY services/ingestion/data ./data
COPY --from=autoconsent /vendor/autoconsent ./vendor/autoconsent
RUN mkdir -p app/grpc/generated \
    && touch app/grpc/generated/__init__.py \
    && uv run python -m grpc_tools.protoc \
        -I/proto \
        --python_out=app/grpc/generated \
        --pyi_out=app/grpc/generated \
        --grpc_python_out=app/grpc/generated \
        /proto/ingestion.proto

# Untrusted web content is rendered here: never run the browser as root
RUN useradd --system --create-home --uid 10001 probe \
    && chown -R probe /srv/services/ingestion /ms-playwright
USER probe

# Internal gRPC port (reachable only over Docker internal_net; never published on host)
EXPOSE 50051

CMD ["uv", "run", "--no-sync", "python", "-m", "app.server"]
