"""Minimal CockroachDB dialect for SQLAlchemy 2.1 + psycopg v3 (sync and async).

The community ``sqlalchemy-cockroachdb`` package pins ``SQLAlchemy<2.1``, so we ship the one
override that matters: the stock PostgreSQL dialect cannot parse CockroachDB's
``version()`` string (``CockroachDB CCL v26.2.0 ...``). CockroachDB speaks the PostgreSQL 13
wire protocol, so we report that and let every other PG behaviour apply unchanged.
"""

from sqlalchemy.dialects import registry
from sqlalchemy.dialects.postgresql.psycopg import PGDialect_psycopg, PGDialectAsync_psycopg

PG_COMPAT_VERSION = (13, 0)


class CockroachDialect_psycopg(PGDialect_psycopg):  # noqa: N801 (SQLAlchemy naming contract)
    supports_statement_cache = True

    def _get_server_version_info(self, connection):  # type: ignore[override]
        return PG_COMPAT_VERSION

    @classmethod
    def get_async_dialect_cls(cls, url):
        return CockroachDialectAsync_psycopg


class CockroachDialectAsync_psycopg(PGDialectAsync_psycopg):  # noqa: N801
    supports_statement_cache = True

    def _get_server_version_info(self, connection):  # type: ignore[override]
        return PG_COMPAT_VERSION


def register_dialect() -> None:
    registry.register("cockroachdb.psycopg", "egressmap_db.dialect", "CockroachDialect_psycopg")


def normalize_database_url(url: str) -> str:
    """Accept the generic ``postgresql+psycopg://`` URL from .env and route it to our dialect."""
    return url.replace("postgresql+psycopg://", "cockroachdb+psycopg://", 1)
