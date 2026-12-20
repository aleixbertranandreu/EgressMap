# syntax=docker/dockerfile:1
FROM python:3.14-slim AS base

COPY --from=ghcr.io/astral-sh/uv:latest /uv /uvx /bin/

# Mirrors the repo layout so the uv path dependency "../../libs/db" resolves
WORKDIR /srv/services/api
ENV UV_COMPILE_BYTECODE=1 \
    UV_LINK_MODE=copy \
    PYTHONUNBUFFERED=1

# Shared DB package
COPY libs/db /srv/libs/db

# Install Python dependencies first for layer caching
COPY services/api/pyproject.toml services/api/uv.lock* ./
RUN uv sync --no-dev --no-install-project

# Copy shared proto contract & generate stubs at build time (never hand-edited)
COPY proto /proto
COPY services/api/app ./app
COPY services/api/alembic.ini ./alembic.ini
COPY services/api/alembic ./alembic
RUN mkdir -p app/grpc/generated \
    && touch app/grpc/generated/__init__.py \
    && uv run python -m grpc_tools.protoc \
        -I/proto \
        --python_out=app/grpc/generated \
        --pyi_out=app/grpc/generated \
        --grpc_python_out=app/grpc/generated \
        /proto/ingestion.proto

EXPOSE 8000

CMD ["sh", "-c", "uv run alembic upgrade head && exec uv run uvicorn app.main:app --host 0.0.0.0 --port 8000"]
