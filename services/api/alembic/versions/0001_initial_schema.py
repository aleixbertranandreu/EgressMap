"""initial schema

Hand-written: Alembic autogenerate cannot reflect CockroachDB (incomplete pg_catalog).

Revision ID: 0001
Revises:
"""

import sqlalchemy as sa
from alembic import op
from sqlalchemy.dialects import postgresql as pg

revision = "0001"
down_revision = None
branch_labels = None
depends_on = None

_UUID = pg.UUID(as_uuid=True)
_GEN = sa.text("gen_random_uuid()")
_NOW = sa.text("now()")


def _ts(name: str, *, nullable: bool = False) -> sa.Column:
    return sa.Column(
        name,
        sa.DateTime(timezone=True),
        nullable=nullable,
        server_default=None if nullable else _NOW,
    )


def upgrade() -> None:
    op.create_table(
        "users",
        sa.Column("id", _UUID, primary_key=True, server_default=_GEN),
        sa.Column("email", sa.String(320), nullable=False, unique=True),
        sa.Column("password_hash", sa.Text, nullable=False),
        sa.Column("role", sa.String(16), nullable=False, server_default="user"),
        _ts("created_at"),
        _ts("deleted_at", nullable=True),
    )
    op.create_table(
        "domains",
        sa.Column("domain", sa.String(253), primary_key=True),
        sa.Column("sector", sa.String(64), nullable=False),
        sa.Column("active", sa.Boolean, nullable=False, server_default=sa.text("true")),
        _ts("created_at"),
    )
    op.create_table(
        "asns",
        sa.Column("asn", sa.BigInteger, primary_key=True),
        sa.Column("holder", sa.String(256), nullable=False),
        sa.Column("holder_key", sa.String(256), nullable=False),
        _ts("updated_at"),
    )
    op.create_index("ix_asns_holder_key", "asns", ["holder_key"])
    op.create_table(
        "gleif_entities",
        sa.Column("holder_key", sa.String(256), primary_key=True),
        sa.Column("match", sa.String(16), nullable=False),
        sa.Column("lei", sa.String(20)),
        sa.Column("legal_name", sa.String(256)),
        sa.Column("parent_lei", sa.String(20)),
        sa.Column("parent_name", sa.String(256)),
        sa.Column("parent_country", sa.String(2)),
        _ts("updated_at"),
    )
    op.create_table(
        "etl_runs",
        sa.Column("run_id", _UUID, primary_key=True, server_default=_GEN),
        sa.Column("request_key", sa.String(128), nullable=False, unique=True),
        sa.Column("source", sa.String(16), nullable=False),
        sa.Column("trigger", sa.String(16), nullable=False, server_default="manual"),
        sa.Column("status", sa.String(16), nullable=False, server_default="queued"),
        sa.Column("fetched", sa.Integer, nullable=False, server_default="0"),
        sa.Column("stored", sa.Integer, nullable=False, server_default="0"),
        sa.Column("errors", sa.Integer, nullable=False, server_default="0"),
        sa.Column("error_summary", sa.Text),
        _ts("started_at"),
        _ts("finished_at", nullable=True),
    )
    op.execute("CREATE INDEX ix_etl_runs_source_started ON etl_runs (source, started_at DESC)")
    op.create_table(
        "scans",
        sa.Column("domain", sa.String(253), sa.ForeignKey("domains.domain"), primary_key=True),
        sa.Column("scan_bucket_date", sa.Date, primary_key=True),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("cmp_name", sa.String(64)),
        sa.Column("reject_outcome", sa.String(16), nullable=False),
        sa.Column("error", sa.Text),
        sa.Column("run_id", _UUID, sa.ForeignKey("etl_runs.run_id")),
        _ts("started_at"),
        _ts("finished_at", nullable=True),
    )
    op.create_table(
        "scan_observations",
        sa.Column("id", _UUID, primary_key=True, server_default=_GEN),
        sa.Column("domain", sa.String(253), nullable=False),
        sa.Column("scan_bucket_date", sa.Date, nullable=False),
        sa.Column("phase", sa.String(16), nullable=False),
        sa.Column("target_domain", sa.String(253), nullable=False),
        sa.Column("ip", sa.String(45), nullable=False),
        sa.Column("asn", sa.BigInteger),
        sa.Column("physical_country", sa.String(2)),
        sa.Column("physical_city", sa.String(128)),
        sa.Column("lat", sa.Float),
        sa.Column("lon", sa.Float),
        sa.Column("requests", sa.Integer, nullable=False, server_default="1"),
        sa.Column("cookies_set", sa.Integer, nullable=False, server_default="0"),
        sa.Column("js_initiator", sa.Text),
        _ts("scanned_at"),
        sa.ForeignKeyConstraint(
            ["domain", "scan_bucket_date"], ["scans.domain", "scans.scan_bucket_date"]
        ),
        sa.UniqueConstraint(
            "domain", "scan_bucket_date", "phase", "target_domain", "ip", name="uq_scan_observation"
        ),
    )
    op.execute(
        "CREATE INDEX ix_scan_domain_bucket_phase ON scan_observations "
        "(domain, scan_bucket_date DESC, phase)"
    )
    op.create_index("ix_scan_asn", "scan_observations", ["asn"])
    op.create_table(
        "usage_events",
        sa.Column("id", _UUID, primary_key=True, server_default=_GEN),
        _ts("ts"),
        sa.Column("method", sa.String(8), nullable=False),
        sa.Column("endpoint", sa.String(256), nullable=False),
        sa.Column("status_code", sa.Integer, nullable=False),
        sa.Column("duration_ms", sa.Float, nullable=False),
        sa.Column("user_id", sa.String(64)),
    )
    op.execute("CREATE INDEX ix_usage_ts ON usage_events (ts DESC)")
    op.create_table(
        "quantum_jobs",
        sa.Column("id", _UUID, primary_key=True, server_default=_GEN),
        sa.Column("status", sa.String(16), nullable=False, server_default="queued"),
        sa.Column("request", sa.JSON, nullable=False),
        sa.Column("result", sa.JSON),
        sa.Column("backend", sa.String(64)),
        _ts("created_at"),
        _ts("finished_at", nullable=True),
    )


def downgrade() -> None:
    for table in (
        "quantum_jobs",
        "usage_events",
        "scan_observations",
        "scans",
        "etl_runs",
        "gleif_entities",
        "asns",
        "domains",
        "users",
    ):
        op.drop_table(table)
