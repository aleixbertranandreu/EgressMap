"""ETL 2 (`gleif`): resolve every ASN holder to its legal entity and ultimate parent."""

from datetime import timedelta

import structlog
from egressmap_db.models import EtlRun
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from app.clients.gleif import GleifClient, Resolution
from app.clients.names import holder_candidates, normalize
from app.etl import repository as repo
from app.etl.events import RunEvent, RunEventBus
from app.etl.ripestat import Counters
from app.etl.watchlist import load_aliases, load_public_eu_operators
from app.resilience.breaker import CircuitOpenError
from app.resilience.http import UpstreamError

log = structlog.get_logger("egressmap.ingestion.etl.gleif")


class GleifEtl:
    def __init__(
        self,
        *,
        gleif: GleifClient,
        sessions: async_sessionmaker[AsyncSession],
        bus: RunEventBus,
        resolved_max_age: timedelta,
        unresolved_max_age: timedelta,
        aliases: dict[str, str] | None = None,
        public_eu: dict[str, tuple[str, str]] | None = None,
    ) -> None:
        self._gleif, self._sessions, self._bus = gleif, sessions, bus
        self._resolved_age, self._unresolved_age = resolved_max_age, unresolved_max_age
        self._aliases = aliases if aliases is not None else load_aliases()
        self._public_eu = public_eu if public_eu is not None else load_public_eu_operators()

    async def pending(self) -> list[tuple[str, str]]:
        async with self._sessions() as db:
            return await repo.holders_needing_gleif(
                db, resolved_max_age=self._resolved_age, unresolved_max_age=self._unresolved_age
            )

    async def _resolve(self, holder: str) -> Resolution:
        """Check verified EEA public operators first, then exact/alias GLEIF lookup."""
        for candidate in holder_candidates(holder):
            key = normalize(candidate)
            if (public := self._public_eu.get(key)) is not None:
                name, country = public
                return Resolution(
                    match="public_eu",
                    legal_name=name,
                    parent_name=name,
                    parent_country=country,
                )
        resolution = Resolution("unresolved")
        for candidate in holder_candidates(holder):
            alias = self._aliases.get(normalize(candidate))
            resolution = await self._gleif.resolve(alias or candidate, via_alias=bool(alias))
            if resolution.match != "unresolved":
                break
        return resolution

    async def run(self, run: EtlRun, holders: list[tuple[str, str]], c: Counters) -> None:
        def emit(stage: str, message: str) -> None:
            self._bus.publish(
                RunEvent(str(run.run_id), run.source, "running", stage, message,
                         c.fetched, c.stored, c.errors)
            )  # fmt: skip

        for key, holder in holders:
            c.fetched += 1
            try:
                resolution = await self._resolve(holder)
            except CircuitOpenError:
                c.errors += 1
                emit("gleif", "GLEIF circuit open: stopping, remaining holders retry next run")
                return
            except UpstreamError as exc:
                c.errors += 1
                log.warning("gleif_failed", holder=holder, error=str(exc))
                emit(f"gleif:{key}", f"{holder}: upstream error")
                continue
            async with self._sessions.begin() as db:
                await repo.upsert_gleif(
                    db,
                    key,
                    {
                        "match": resolution.match,
                        "lei": resolution.lei,
                        "legal_name": resolution.legal_name,
                        "parent_lei": resolution.parent_lei,
                        "parent_name": resolution.parent_name,
                        "parent_country": resolution.parent_country,
                        "parent_city": resolution.parent_city,
                        "parent_region": resolution.parent_region,
                    },
                )
            c.stored += 1
            emit(f"gleif:{key}", f"{holder} -> {resolution.parent_name or 'unresolved'}")
