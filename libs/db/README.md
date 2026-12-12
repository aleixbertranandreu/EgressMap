# egressmap-db

Single source of truth for the CockroachDB schema (`models.py`), the SQLAlchemy 2.1 dialect shim
(`dialect.py`) and async session helpers (`session.py`), shared by `services/api` and
`services/ingestion`.

- Migrations live in `services/api/alembic/` (the API owns the schema lifecycle).
- Ingestion only reads/writes rows through these models; it never runs migrations.
