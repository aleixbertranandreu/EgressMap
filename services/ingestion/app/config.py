"""Typed runtime configuration for the ingestion service."""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(extra="ignore", case_sensitive=False)

    app_env: str = "development"
    log_level: str = "INFO"

    database_url: str = "cockroachdb+psycopg://root@localhost:26257/egressmap?sslmode=disable"
    valkey_url: str = "valkey://localhost:6379/0"
    cache_enabled: bool = True

    ingestion_grpc_bind: str = "0.0.0.0:50051"  # noqa: S104 (internal Docker network only)
    internal_grpc_secret: str = ""

    ripestat_base_url: str = "https://stat.ripe.net/data"
    ripestat_sourceapp: str = "egressmap-udl"
    ripestat_max_concurrency: int = 5  # RIPEstat asks for fewer than 6 concurrent requests
    gleif_base_url: str = "https://api.gleif.org/api/v1"
    gleif_rate_limit_per_min: int = 50  # GLEIF allows 60/min; keep headroom

    # Cache lifetimes (seconds)
    ip_cache_ttl: int = 24 * 3600
    asn_cache_ttl: int = 7 * 24 * 3600
    gleif_cache_ttl: int = 30 * 24 * 3600
    gleif_negative_ttl: int = 7 * 24 * 3600

    # Browser probe
    probe_navigation_timeout_s: float = 25.0
    probe_settle_seconds: float = 4.0
    probe_concurrency: int = 2
    probe_headless: bool = True
    # Chromium's sandbox needs user namespaces, unavailable in default Docker; the container
    # compensates with a non-root user, no published ports and the SSRF guard.
    probe_sandbox: bool = True
    autoconsent_dir: str = "vendor/autoconsent"

    # Scheduler (APScheduler); 0 disables the schedule
    etl_ripestat_interval_minutes: int = 360
    etl_gleif_interval_minutes: int = 720
    # On start, run RIPEstat then GLEIF when no full run finished within its interval, so a fresh
    # clone fills the ranking without waiting for the first scheduled run (6 h).
    etl_run_on_start: bool = True


@lru_cache
def get_settings() -> Settings:
    return Settings()
