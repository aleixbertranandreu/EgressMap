"""Operator CLI: run the pipeline without gRPC.

uv run python -m app.cli scan https://example.com
uv run python -m app.cli etl ripestat        # whole watchlist
uv run python -m app.cli etl gleif
uv run python -m app.cli unresolved          # ASN holders GLEIF could not match
"""

import argparse
import asyncio
import json
import sys
import uuid
from dataclasses import asdict

from egressmap_db.models import Asn, GleifEntity
from sqlalchemy import select

from app.config import get_settings
from app.logging import configure_logging
from app.service import IngestionService, InvalidRequestError, RunView


async def _follow(service: IngestionService, run: RunView) -> RunView:
    async for event in service.watch_run(run.run_id):
        print(
            f"[{event.status:9}] {event.stage:32} {event.message}  "
            f"(fetched={event.fetched} stored={event.stored} errors={event.errors})"
        )
    return await service.get_run(run.run_id)


async def _unresolved(service: IngestionService) -> None:
    async with service._sessions() as db:
        rows = (
            await db.execute(
                select(Asn.asn, Asn.holder)
                .join(GleifEntity, GleifEntity.holder_key == Asn.holder_key)
                .where(GleifEntity.match == "unresolved")
                .order_by(Asn.asn)
            )
        ).all()
    for asn, holder in rows:
        print(f"AS{asn:<8} {holder}")
    print(f"{len(rows)} unresolved holder(s): add verified names to data/holder_aliases.json")


async def main(argv: list[str]) -> int:
    parser = argparse.ArgumentParser(prog="egressmap-ingestion")
    sub = parser.add_subparsers(dest="command", required=True)
    scan = sub.add_parser("scan", help="probe one URL on demand")
    scan.add_argument("url")
    etl = sub.add_parser("etl", help="run a full ETL")
    etl.add_argument("source", choices=["ripestat", "gleif"])
    sub.add_parser("unresolved", help="list ASN holders without a GLEIF match")
    args = parser.parse_args(argv)

    settings = get_settings()
    configure_logging(settings.log_level)
    service = await IngestionService.create(settings)
    await service.start()
    try:
        if args.command == "unresolved":
            await _unresolved(service)
            return 0
        key = f"cli:{uuid.uuid4().hex[:12]}"
        try:
            run = (
                await service.scan_domain(args.url, key)
                if args.command == "scan"
                else await service.start_run(args.source, key, trigger="manual")
            )
        except InvalidRequestError as exc:
            print(f"rejected: {exc}", file=sys.stderr)
            return 2
        final = await _follow(service, run)
        print(json.dumps(asdict(final), indent=2))
        return 0 if final.status in {"completed", "partial"} else 1
    finally:
        await service.stop()


if __name__ == "__main__":
    raise SystemExit(asyncio.run(main(sys.argv[1:])))
