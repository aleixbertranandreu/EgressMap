# syntax=docker/dockerfile:1
FROM python:3.14-slim AS base

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

WORKDIR /app
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

# Install Python dependencies + Chromium browser binary for headless Playwright probes
COPY services/ingestion/pyproject.toml services/ingestion/uv.lock* ./
RUN uv sync --no-dev --no-install-project \
    && uv run playwright install --with-deps chromium

# Copy shared proto contract & generate gRPC stubs at build time (never hand-edited)
COPY proto /proto
COPY services/ingestion/app ./app
RUN mkdir -p app/grpc/generated \
    && touch app/grpc/generated/__init__.py \
    && uv run python -m grpc_tools.protoc \
        -I/proto \
        --python_out=app/grpc/generated \
        --pyi_out=app/grpc/generated \
        --grpc_python_out=app/grpc/generated \
        /proto/ingestion.proto

# Internal gRPC port (reachable only over Docker internal_net; never published on host)
EXPOSE 50051

CMD ["uv", "run", "python", "-m", "app.server"]
