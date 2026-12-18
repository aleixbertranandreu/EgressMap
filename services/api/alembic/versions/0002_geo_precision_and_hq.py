"""add geo precision, rtt, edge pop, and gleif headquarters city/region columns

Hand-written: Alembic autogenerate cannot reflect CockroachDB (incomplete pg_catalog).

Revision ID: 0002
Revises: 0001
"""

import sqlalchemy as sa
from alembic import op

revision = "0002"
down_revision = "0001"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("gleif_entities", sa.Column("parent_city", sa.String(128), nullable=True))
    op.add_column("gleif_entities", sa.Column("parent_region", sa.String(16), nullable=True))
    op.add_column("scan_observations", sa.Column("geo_source", sa.String(32), nullable=True))
    op.add_column("scan_observations", sa.Column("rtt_ms", sa.Float, nullable=True))
    op.add_column("scan_observations", sa.Column("edge_pop", sa.String(16), nullable=True))


def downgrade() -> None:
    op.drop_column("scan_observations", "edge_pop")
    op.drop_column("scan_observations", "rtt_ms")
    op.drop_column("scan_observations", "geo_source")
    op.drop_column("gleif_entities", "parent_region")
    op.drop_column("gleif_entities", "parent_city")
