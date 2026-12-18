"""CockroachDB schema: the single source of truth shared by the API and ingestion services.

Everything stored here comes from a real probe or a real API response (RIPEstat, GLEIF). Nothing is
pre-filled: an empty database means "nothing has been scanned yet".
"""

import uuid
from datetime import date, datetime

from sqlalchemy import (
    JSON,
    BigInteger,
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    ForeignKeyConstraint,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import UUID
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


class Base(DeclarativeBase):
    pass


def _uuid_pk() -> Mapped[uuid.UUID]:
    return mapped_column(
        UUID(as_uuid=True),
        primary_key=True,
        default=uuid.uuid4,
        server_default=text("gen_random_uuid()"),
    )


def _now() -> Mapped[datetime]:
    return mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)


class User(Base):
    __tablename__ = "users"
    id: Mapped[uuid.UUID] = _uuid_pk()
    email: Mapped[str] = mapped_column(String(320), unique=True, nullable=False)
    password_hash: Mapped[str] = mapped_column(Text, nullable=False)
    role: Mapped[str] = mapped_column(String(16), nullable=False, server_default="user")
    created_at: Mapped[datetime] = _now()
    deleted_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class Domain(Base):
    """A monitored website (the watchlist). `sector` is editorial metadata we assign."""

    __tablename__ = "domains"
    domain: Mapped[str] = mapped_column(String(253), primary_key=True)
    sector: Mapped[str] = mapped_column(String(64), nullable=False)
    active: Mapped[bool] = mapped_column(Boolean, nullable=False, server_default=text("true"))
    created_at: Mapped[datetime] = _now()


class Asn(Base):
    """RIPEstat `as-overview`: the organisation that holds an autonomous system."""

    __tablename__ = "asns"
    asn: Mapped[int] = mapped_column(BigInteger, primary_key=True)
    holder: Mapped[str] = mapped_column(String(256), nullable=False)
    holder_key: Mapped[str] = mapped_column(String(256), nullable=False)
    updated_at: Mapped[datetime] = _now()
    __table_args__ = (Index("ix_asns_holder_key", "holder_key"),)


class GleifEntity(Base):
    """GLEIF resolution of an ASN holder to its legal entity and ultimate parent.

    `match` records how the LEI was found so the UI never over-claims: `exact` (legal name matched
    verbatim), `alias` (matched through a documented alias) or `unresolved` (negative cache).
    """

    __tablename__ = "gleif_entities"
    holder_key: Mapped[str] = mapped_column(String(256), primary_key=True)
    match: Mapped[str] = mapped_column(String(16), nullable=False)
    lei: Mapped[str | None] = mapped_column(String(20))
    legal_name: Mapped[str | None] = mapped_column(String(256))
    parent_lei: Mapped[str | None] = mapped_column(String(20))
    parent_name: Mapped[str | None] = mapped_column(String(256))
    parent_country: Mapped[str | None] = mapped_column(String(2))
    parent_city: Mapped[str | None] = mapped_column(String(128))
    parent_region: Mapped[str | None] = mapped_column(String(16))
    updated_at: Mapped[datetime] = _now()


class EtlRun(Base):
    __tablename__ = "etl_runs"
    run_id: Mapped[uuid.UUID] = _uuid_pk()
    request_key: Mapped[str] = mapped_column(String(128), unique=True, nullable=False)
    source: Mapped[str] = mapped_column(String(16), nullable=False)
    trigger: Mapped[str] = mapped_column(String(16), nullable=False, server_default="manual")
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="queued")
    fetched: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    stored: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    errors: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    error_summary: Mapped[str | None] = mapped_column(Text)
    started_at: Mapped[datetime] = _now()
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    __table_args__ = (Index("ix_etl_runs_source_started", "source", text("started_at DESC")),)


class Scan(Base):
    """One probe of a domain on a given day, with an honest outcome."""

    __tablename__ = "scans"
    domain: Mapped[str] = mapped_column(ForeignKey("domains.domain"), primary_key=True)
    scan_bucket_date: Mapped[date] = mapped_column(Date, primary_key=True)
    # ok | partial | failed
    status: Mapped[str] = mapped_column(String(16), nullable=False)
    # Detected consent-management platform (autoconsent), if any.
    cmp_name: Mapped[str | None] = mapped_column(String(64))
    # clicked | no_banner | failed | not_attempted
    reject_outcome: Mapped[str] = mapped_column(String(16), nullable=False)
    error: Mapped[str | None] = mapped_column(Text)
    run_id: Mapped[uuid.UUID | None] = mapped_column(ForeignKey("etl_runs.run_id"))
    started_at: Mapped[datetime] = _now()
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))


class ScanObservation(Base):
    """A server contacted while probing `domain` in a given consent phase."""

    __tablename__ = "scan_observations"
    id: Mapped[uuid.UUID] = _uuid_pk()
    domain: Mapped[str] = mapped_column(String(253), nullable=False)
    scan_bucket_date: Mapped[date] = mapped_column(Date, nullable=False)
    phase: Mapped[str] = mapped_column(String(16), nullable=False)  # pre_consent | post_reject
    target_domain: Mapped[str] = mapped_column(String(253), nullable=False)
    ip: Mapped[str] = mapped_column(String(45), nullable=False)
    asn: Mapped[int | None] = mapped_column(BigInteger)
    physical_country: Mapped[str | None] = mapped_column(String(2))
    physical_city: Mapped[str | None] = mapped_column(String(128))
    lat: Mapped[float | None] = mapped_column(Float)
    lon: Mapped[float | None] = mapped_column(Float)
    geo_source: Mapped[str | None] = mapped_column(String(32))
    rtt_ms: Mapped[float | None] = mapped_column(Float)
    edge_pop: Mapped[str | None] = mapped_column(String(16))
    requests: Mapped[int] = mapped_column(Integer, nullable=False, server_default="1")
    cookies_set: Mapped[int] = mapped_column(Integer, nullable=False, server_default="0")
    js_initiator: Mapped[str | None] = mapped_column(Text)
    scanned_at: Mapped[datetime] = _now()
    __table_args__ = (
        ForeignKeyConstraint(
            ["domain", "scan_bucket_date"], ["scans.domain", "scans.scan_bucket_date"]
        ),
        UniqueConstraint(
            "domain", "scan_bucket_date", "phase", "target_domain", "ip", name="uq_scan_observation"
        ),
        Index("ix_scan_domain_bucket_phase", "domain", text("scan_bucket_date DESC"), "phase"),
        Index("ix_scan_asn", "asn"),
    )


class UsageEvent(Base):
    __tablename__ = "usage_events"
    id: Mapped[uuid.UUID] = _uuid_pk()
    ts: Mapped[datetime] = _now()
    method: Mapped[str] = mapped_column(String(8), nullable=False)
    endpoint: Mapped[str] = mapped_column(String(256), nullable=False)
    status_code: Mapped[int] = mapped_column(Integer, nullable=False)
    duration_ms: Mapped[float] = mapped_column(Float, nullable=False)
    user_id: Mapped[str | None] = mapped_column(String(64))
    __table_args__ = (Index("ix_usage_ts", text("ts DESC")),)


class QuantumJob(Base):
    __tablename__ = "quantum_jobs"
    id: Mapped[uuid.UUID] = _uuid_pk()
    status: Mapped[str] = mapped_column(String(16), nullable=False, server_default="queued")
    request: Mapped[dict] = mapped_column(JSON, nullable=False)
    result: Mapped[dict | None] = mapped_column(JSON)
    backend: Mapped[str | None] = mapped_column(String(64))
    created_at: Mapped[datetime] = _now()
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
