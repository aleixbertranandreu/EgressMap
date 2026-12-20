"""Typed runtime configuration (12-factor, sourced from environment variables)."""

from functools import lru_cache

from pydantic import Field
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore", case_sensitive=False)

    app_env: str = "development"
    log_level: str = "INFO"

    database_url: str = "postgresql+psycopg://root@localhost:26257/egressmap?sslmode=disable"
    database_pool_size: int = 10
    database_max_overflow: int = 20

    valkey_url: str = "valkey://localhost:6379/0"
    cache_enabled: bool = True
    analytics_cache_ttl_seconds: int = 60
    # Data older than this is flagged `stale: true` (scans are refreshed on a schedule).
    stale_after_seconds: int = 172_800

    jwt_secret_key: str = Field(default="dev-only-change-me-dev-only-change-me", min_length=32)
    jwt_algorithm: str = "HS256"
    jwt_access_token_expire_minutes: int = 15
    jwt_refresh_token_expire_days: int = 7
    cors_origins: list[str] = ["http://localhost:3000"]

    # Free trial for anonymous visitors (per client IP, kept in Valkey). 0 disables it.
    guest_scan_limit: int = 1
    guest_scan_window_seconds: int = 86_400
    # Platform-wide daily cap on anonymous scans, to protect the RIPEstat/GLEIF budget.
    guest_scans_per_day_global: int = 100
    # Trusted reverse proxies in front of the API (ALB, Amplify...). 0 = ignore X-Forwarded-For.
    trusted_proxy_hops: int = 0

    bootstrap_admin_email: str = "admin@egressmap.local"
    bootstrap_admin_password: str = ""
    # Restore that account from .env on every start (password, role, not deleted).
    bootstrap_admin_enforce: bool = True

    ingestion_grpc_target: str = "ingestion:50051"
    internal_grpc_secret: str = ""
    grpc_default_deadline_seconds: float = 5.0

    ripestat_base_url: str = "https://stat.ripe.net/data"
    ripestat_sourceapp: str = "egressmap-udl"
    # A caller on a private address shares this deployment's network (local Docker, a LAN), so
    # its first hop starts from the deployment's own public egress IP instead of nowhere.
    viewer_resolve_local_egress: bool = True

    enable_ibm_quantum: bool = False


@lru_cache
def get_settings() -> Settings:
    return Settings()
