from contextlib import asynccontextmanager

import grpc
from egressmap_db.session import create_engine, create_session_factory
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.cache import JsonCache, create_valkey
from app.config import get_settings
from app.errors import ERROR_RESPONSES, install_error_handlers
from app.grpc.client import IngestionClient
from app.grpc.errors import status_of
from app.logging import configure_logging, get_logger
from app.middleware import RequestContextMiddleware
from app.repositories import users as users_repo
from app.routers import admin, analytics, auth, etl, health, quantum, users
from app.security import hash_password
from app.usage import UsageSink

CIRCUIT_STATES = {"closed", "open", "half_open"}


def _source_health(src) -> health.ServiceHealth:
    state = src.circuit_state if src.circuit_state in CIRCUIT_STATES else None
    if src.last_error:
        detail = src.last_error
    elif src.last_success_at:
        detail = f"last success {src.last_success_at}"
    else:
        detail = "no calls yet"
    return health.ServiceHealth(
        name=src.source,
        status="healthy" if state == "closed" else "degraded",
        detail=detail,
        circuit_state=state,
    )


def _ingestion_probe(client: IngestionClient):
    """Health of the internal service and, through it, RIPEstat/GLEIF circuit breakers (N1)."""

    async def probe() -> list[health.ServiceHealth]:
        try:
            report = await client.health()
        except grpc.RpcError as exc:
            code = status_of(exc).name
            return [health.ServiceHealth(name="ingestion", status="down", detail=f"gRPC {code}")]
        status = "healthy" if report.status == "ok" else "degraded"
        overview = health.ServiceHealth(name="ingestion", status=status, detail=report.status)
        return [overview, *(_source_health(s) for s in report.sources)]

    return probe


@asynccontextmanager
async def lifespan(app: FastAPI):
    settings = get_settings()
    configure_logging(settings.log_level)
    log = get_logger()
    engine = create_engine(
        settings.database_url,
        pool_size=settings.database_pool_size,
        max_overflow=settings.database_max_overflow,
    )
    factory = create_session_factory(engine)
    valkey = create_valkey(settings.valkey_url)
    sink = UsageSink(factory)

    app.state.settings = settings
    app.state.engine, app.state.session_factory = engine, factory
    app.state.valkey = valkey
    app.state.cache = JsonCache(valkey, settings.cache_enabled)
    app.state.usage_sink = sink
    ingestion = IngestionClient(
        settings.ingestion_grpc_target,
        settings.internal_grpc_secret,
        settings.grpc_default_deadline_seconds,
    )
    app.state.ingestion = ingestion
    app.state.ingestion_health = _ingestion_probe(ingestion)
    sink.start()
    if settings.bootstrap_admin_password:
        async with factory.begin() as db:
            if not await users_repo.email_taken(db, settings.bootstrap_admin_email):
                await users_repo.create(
                    db,
                    settings.bootstrap_admin_email,
                    hash_password(settings.bootstrap_admin_password),
                    role="admin",
                )
                log.info("bootstrap_admin_created", email=settings.bootstrap_admin_email)
    log.info("startup", env=settings.app_env)
    try:
        yield
    finally:
        await sink.stop()
        await ingestion.close()
        await valkey.aclose()
        await engine.dispose()
        log.info("shutdown")


def create_app() -> FastAPI:
    settings = get_settings()
    app = FastAPI(
        title="EgressMap API",
        version="0.1.0",
        description="Where does your data really go? European data-flow & digital sovereignty API.",
        lifespan=lifespan,
        responses=ERROR_RESPONSES,
    )
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
        expose_headers=["X-Request-ID", "X-Total-Count"],
    )
    app.add_middleware(RequestContextMiddleware)
    install_error_handlers(app)
    app.include_router(health.router)
    app.include_router(auth.router)
    app.include_router(users.router)
    app.include_router(analytics.router)
    app.include_router(etl.router)
    app.include_router(admin.router)
    app.include_router(quantum.router)
    return app


app = create_app()
