import asyncio
from datetime import UTC, date, datetime, timedelta

from egressmap_db.models import Domain, GleifEntity, Scan, ScanObservation
from sqlalchemy import func, select

from app.clients.gleif import Resolution
from app.clients.ripestat import IpInfo
from app.etl import repository as repo
from app.etl.events import RunEvent, RunEventBus
from app.etl.gleif import GleifEtl
from app.etl.ripestat import Counters, RipeStatEtl
from app.probe.models import HostStats, PhaseCapture, ProbeResult
from app.resilience.breaker import CircuitOpenError
from app.resilience.http import UpstreamError


# ---- doubles (only the outside world is faked) --------------------------------------------
def capture(phase, *hosts: tuple[str, str, int, int]) -> PhaseCapture:
    return PhaseCapture(
        phase,
        {
            h: HostStats(h, ips={ip}, requests=rq, cookies=ck, initiator="x.js:1")
            for h, ip, rq, ck in hosts
        },
    )


class FakeProber:
    def __init__(self, results: dict[str, ProbeResult | Exception]) -> None:
        self.results = results

    async def probe(self, domain: str, url: str) -> ProbeResult:
        outcome = self.results[domain]
        if isinstance(outcome, Exception):
            raise outcome
        return outcome


class FakeRipe:
    def __init__(self, fail_ips: set[str] | None = None) -> None:
        self.fail_ips = fail_ips or set()
        self.holder_calls = 0

    async def lookup_ip(self, ip: str) -> IpInfo:
        if ip in self.fail_ips:
            raise UpstreamError("ripestat", 503, "down")
        asn = 15169 if ip.startswith("142.") else 16509
        return IpInfo(ip, asn, "x/24", "DE", "Frankfurt", 50.1, 8.7)

    async def asn_holder(self, asn: int) -> str | None:
        self.holder_calls += 1
        return {15169: "GOOGLE - Google LLC", 16509: "AMAZON-02 - Amazon.com, Inc."}[asn]


async def new_run(sessions, key="k1", source="ripestat"):
    async with sessions.begin() as db:
        for d in ("a.com", "b.com"):
            await db.merge(Domain(domain=d, sector="Media"))
        run, _ = await repo.get_or_create_run(db, request_key=key, source=source, trigger="manual")
    return run


def etl(sessions, prober, ripe=None):
    return RipeStatEtl(
        prober=prober,
        ripe=ripe or FakeRipe(),
        sessions=sessions,
        bus=RunEventBus(),
    )


GOOD = ProbeResult(
    "a.com", "https://a.com/", "ok", cmp_name="didomi", reject_outcome="clicked",
    pre=capture("pre_consent", ("a.com", "93.1.1.1", 5, 2), ("t.google.com", "142.1.1.1", 3, 1)),
    post=capture("post_reject", ("a.com", "93.1.1.1", 4, 2)),
)  # fmt: skip


# ---- repository ---------------------------------------------------------------------------
async def test_run_creation_is_idempotent_on_request_key(sessions):
    async with sessions.begin() as db:
        first, created1 = await repo.get_or_create_run(
            db, request_key="K", source="gleif", trigger="manual"
        )
        again, created2 = await repo.get_or_create_run(
            db, request_key="K", source="gleif", trigger="scheduled"
        )
    assert created1 and not created2 and first.run_id == again.run_id
    async with sessions() as db:
        assert (
            await db.execute(select(func.count()).select_from(Domain.metadata.tables["etl_runs"]))
        ).scalar_one() == 1


async def test_ensure_domains_never_overwrites_existing_entries(sessions):
    async with sessions.begin() as db:
        await repo.ensure_domains(db, [{"domain": "a.com", "sector": "Banking"}])
        added = await repo.ensure_domains(
            db, [{"domain": "a.com", "sector": "Changed"}, {"domain": "b.com", "sector": "Media"}]
        )
    assert added == 1
    async with sessions() as db:
        assert (await db.get(Domain, "a.com")).sector == "Banking"  # type: ignore[union-attr]


async def test_rescanning_the_same_day_replaces_the_snapshot(sessions):
    run = await new_run(sessions)
    rows = lambda *targets: [  # noqa: E731
        {"domain": "a.com", "scan_bucket_date": date.today(), "phase": "pre_consent",
         "target_domain": t, "ip": "1.1.1.1", "requests": 1, "cookies_set": 0}
        for t in targets
    ]  # fmt: skip

    async def store(observations: list[dict]) -> None:
        async with sessions.begin() as db:
            await repo.replace_scan(
                db, domain="a.com", bucket=date.today(), status="ok", cmp_name=None,
                reject_outcome="no_banner", error=None, run_id=run.run_id,
                observations=observations,
            )  # fmt: skip

    await store(rows("x.com", "y.com"))
    await store(rows("z.com"))
    async with sessions() as db:
        targets = (await db.execute(select(ScanObservation.target_domain))).scalars().all()
        scans = (await db.execute(select(func.count()).select_from(Scan))).scalar_one()
    assert targets == ["z.com"] and scans == 1


async def test_holders_needing_gleif_respects_separate_ttls(sessions):
    from egressmap_db.models import Asn

    now = datetime.now(UTC)
    async with sessions.begin() as db:
        for asn, holder in [
            (1, "NEW - New Co"),
            (2, "FRESH - Fresh Co"),
            (3, "OLDNEG - Old Neg"),
            (4, "OLDPOS - Old Pos"),
        ]:
            await repo.upsert_asn(db, asn, holder)
        await repo.upsert_gleif(db, repo.holder_key("FRESH - Fresh Co"), {"match": "exact"})
        for key, match, age in [
            ("oldneg - old neg", "unresolved", 10),
            ("oldpos - old pos", "exact", 10),
        ]:
            await repo.upsert_gleif(db, key, {"match": match})
            row = await db.get(GleifEntity, key)
            row.updated_at = now - timedelta(days=age)  # type: ignore[union-attr]
    async with sessions() as db:
        pending = await repo.holders_needing_gleif(
            db, resolved_max_age=timedelta(days=30), unresolved_max_age=timedelta(days=7)
        )
    assert [k for k, _ in pending] == ["new - new co", "oldneg - old neg"]
    assert Asn  # imported for clarity of the scenario


# ---- RIPEstat ETL -------------------------------------------------------------------------
async def test_scan_is_enriched_and_stored_with_both_phases(sessions):
    run, c = await new_run(sessions), Counters()
    await etl(sessions, FakeProber({"a.com": GOOD})).run(run, [("a.com", "https://a.com/")], c)
    async with sessions() as db:
        obs = (await db.execute(select(ScanObservation))).scalars().all()
        scan = (await db.execute(select(Scan))).scalar_one()
    assert {(o.phase, o.target_domain) for o in obs} == {
        ("pre_consent", "a.com"), ("pre_consent", "t.google.com"), ("post_reject", "a.com"),
    }  # fmt: skip
    google = next(o for o in obs if o.target_domain == "t.google.com")
    assert (google.asn, google.physical_country, google.cookies_set, google.requests) == (
        15169,
        "DE",
        1,
        3,
    )
    assert (scan.cmp_name, scan.reject_outcome, scan.status) == ("didomi", "clicked", "ok")
    assert (c.stored, c.errors) == (3, 0)


async def test_one_failing_site_never_aborts_the_run(sessions):
    run, c = await new_run(sessions), Counters()
    prober = FakeProber(
        {
            "a.com": GOOD,
            "b.com": ProbeResult(
                "b.com", "https://b.com/", "failed", error="net::ERR_NAME_NOT_RESOLVED"
            ),
            "c.com": RuntimeError("chromium crashed"),
        }
    )
    await etl(sessions, prober).run(run, [("a.com", "u"), ("b.com", "u"), ("c.com", "u")], c)
    assert c.stored == 3 and c.errors == 2
    async with sessions() as db:
        assert (await db.execute(select(func.count()).select_from(Scan))).scalar_one() == 1


async def test_failed_rescan_keeps_previous_good_data(sessions):
    run = await new_run(sessions)
    await etl(sessions, FakeProber({"a.com": GOOD})).run(run, [("a.com", "u")], Counters())
    bad = ProbeResult("a.com", "u", "failed", error="timeout")
    await etl(sessions, FakeProber({"a.com": bad})).run(run, [("a.com", "u")], Counters())
    async with sessions() as db:
        assert (
            await db.execute(select(func.count()).select_from(ScanObservation))
        ).scalar_one() == 3


async def test_ripestat_outage_stores_unenriched_rows_and_counts_errors(sessions):
    run, c = await new_run(sessions), Counters()
    ripe = FakeRipe(fail_ips={"142.1.1.1"})
    await etl(sessions, FakeProber({"a.com": GOOD}), ripe).run(run, [("a.com", "u")], c)
    async with sessions() as db:
        google = (
            await db.execute(
                select(ScanObservation).where(ScanObservation.target_domain == "t.google.com")
            )
        ).scalar_one()
    assert google.asn is None and google.physical_country is None  # kept, flagged incomplete
    assert c.errors == 1 and c.stored == 3


async def test_events_are_published_for_each_stage(sessions):
    run, c = await new_run(sessions), Counters()
    runner = etl(sessions, FakeProber({"a.com": GOOD}))
    await runner.run(run, [("a.com", "u")], c)
    stages = [e.stage async for e in _drain(runner._bus, str(run.run_id))]
    assert stages == ["probe:a.com", "enrich:a.com", "stored:a.com"]


async def _drain(bus: RunEventBus, run_id: str):
    for event in list(bus._history.get(run_id, [])):
        yield event


# ---- GLEIF ETL ----------------------------------------------------------------------------
class FakeGleif:
    def __init__(self, behaviour) -> None:
        self.behaviour, self.queries = behaviour, []

    async def resolve(self, name: str, *, via_alias: bool = False) -> Resolution:
        self.queries.append((name, via_alias))
        result = self.behaviour(name)
        if isinstance(result, Exception):
            raise result
        return result


def gleif_etl(sessions, fake, aliases=None, public_eu=None):
    from datetime import timedelta as td

    return GleifEtl(gleif=fake, sessions=sessions, bus=RunEventBus(), aliases=aliases or {},
                    public_eu=public_eu or {}, resolved_max_age=td(days=30),
                    unresolved_max_age=td(days=7))  # type: ignore[arg-type]  # fmt: skip


async def test_gleif_etl_resolves_stores_and_uses_aliases(sessions):
    run = await new_run(sessions, "g1", "gleif")
    async with sessions.begin() as db:
        await repo.upsert_asn(db, 1, "GOOGLE - Google LLC")
        await repo.upsert_asn(db, 2, "OVH - OVH SAS")
    fake = FakeGleif(
        lambda n: (
            Resolution("exact", "L1", n, "P1", "ALPHABET INC.", "US")
            if n == "Google LLC"
            else Resolution("alias", "L2", "OVH", "L2", "OVH", "FR")
        )
    )
    runner, c = gleif_etl(sessions, fake, aliases={"ovh sas": "OVH"}), Counters()
    await runner.run(run, await runner.pending(), c)
    assert sorted(fake.queries) == [("Google LLC", False), ("OVH", True)]
    async with sessions() as db:
        rows = {r.holder_key: r for r in (await db.execute(select(GleifEntity))).scalars()}
    assert rows["google - google llc"].parent_country == "US"
    assert rows["ovh - ovh sas"].match == "alias"
    assert (c.fetched, c.stored, c.errors) == (2, 2, 0)
    assert await runner.pending() == []  # nothing left to do: second run is a no-op


async def test_gleif_upstream_error_is_counted_and_retried_next_time(sessions):
    run = await new_run(sessions, "g2", "gleif")
    async with sessions.begin() as db:
        await repo.upsert_asn(db, 1, "A - Alpha Co")
        await repo.upsert_asn(db, 2, "B - Beta Co")
    fake = FakeGleif(
        lambda n: UpstreamError("gleif", 503, "x") if n == "Alpha Co" else Resolution("unresolved")
    )
    runner, c = gleif_etl(sessions, fake), Counters()
    await runner.run(run, await runner.pending(), c)
    assert (c.stored, c.errors) == (1, 1)
    assert [k for k, _ in await runner.pending()] == ["a - alpha co"]  # failed one stays pending


async def test_gleif_open_circuit_stops_the_loop_early(sessions):
    run = await new_run(sessions, "g3", "gleif")
    async with sessions.begin() as db:
        for i in range(3):
            await repo.upsert_asn(db, i + 1, f"H{i} - Holder {i}")
    fake = FakeGleif(lambda n: CircuitOpenError("gleif"))
    runner, c = gleif_etl(sessions, fake), Counters()
    await runner.run(run, await runner.pending(), c)
    assert len(fake.queries) == 1 and c.errors == 1  # did not hammer an open circuit


async def test_gleif_etl_resolves_verified_public_eu_operator_without_gleif_call(sessions):
    run = await new_run(sessions, "g4", "gleif")
    async with sessions.begin() as db:
        await repo.upsert_asn(db, 13041, "CESCA-AC Consorci de Serveis Universitaris de Catalunya")
    fake = FakeGleif(lambda n: Resolution("unresolved"))
    runner = gleif_etl(
        sessions,
        fake,
        public_eu={
            "consorci de serveis universitaris de catalunya": ("CSUC", "ES"),
        },
    )
    c = Counters()
    await runner.run(run, await runner.pending(), c)
    assert fake.queries == []
    async with sessions() as db:
        row = (await db.execute(select(GleifEntity))).scalar_one()
    assert row.match == "public_eu" and row.parent_country == "ES" and row.lei is None


# ---- event bus ----------------------------------------------------------------------------
async def test_bus_replays_history_then_streams_until_finished():
    bus = RunEventBus()
    bus.publish(RunEvent("r", "ripestat", "running", "one", "m"))

    async def collect():
        return [e.stage async for e in bus.subscribe("r")]

    task = asyncio.create_task(collect())
    await asyncio.sleep(0.01)
    bus.publish(RunEvent("r", "ripestat", "running", "two", "m"))
    bus.publish(RunEvent("r", "ripestat", "completed", "done", "m", finished=True))
    assert await asyncio.wait_for(task, 2) == ["one", "two", "done"]


async def test_bus_late_subscriber_to_finished_run_terminates():
    bus = RunEventBus()
    bus.publish(RunEvent("r", "gleif", "completed", "done", "m", finished=True))
    assert [e.stage async for e in bus.subscribe("r")] == ["done"]


async def test_gleif_etl_tries_candidates_until_one_matches(sessions):
    run = await new_run(sessions, "g4", "gleif")
    async with sessions.begin() as db:
        await repo.upsert_asn(db, 1, "HETZNER-AS Hetzner Online GmbH")
    fake = FakeGleif(
        lambda n: (
            Resolution("exact", "L9", n, "L9", "Hetzner Online GmbH", "DE")
            if n == "Hetzner Online GmbH"
            else Resolution("unresolved")
        )
    )
    runner, c = gleif_etl(sessions, fake), Counters()
    await runner.run(run, await runner.pending(), c)
    assert [q[0] for q in fake.queries] == ["Hetzner Online GmbH"]  # stops at the first match
    async with sessions() as db:
        row = (await db.execute(select(GleifEntity))).scalar_one()
    assert (row.match, row.parent_country) == ("exact", "DE")


async def test_last_full_run_ignores_single_site_scans_and_failures(sessions):
    from app.service import is_stale

    now = datetime(2026, 12, 20, 12, tzinfo=UTC)
    async with sessions.begin() as db:
        for key, trigger, status, hours_ago in (
            ("full-old", "scheduled", "completed", 30),
            ("one-site", "on-demand", "completed", 1),
            ("broken", "manual", "failed", 2),
        ):
            run, _ = await repo.get_or_create_run(
                db, request_key=key, source="ripestat", trigger=trigger
            )
            await repo.update_run(
                db, run.run_id, status=status, finished_at=now - timedelta(hours=hours_ago)
            )
    async with sessions() as db:
        last = await repo.last_full_run_finished(db, "ripestat")
        assert last == now - timedelta(hours=30)
        assert await repo.last_full_run_finished(db, "gleif") is None
    # Older than the 6 h interval, or never run: the start-up run is due.
    assert is_stale(last, 360, now) and is_stale(None, 720, now)
    assert not is_stale(now - timedelta(hours=1), 360, now)
    assert not is_stale(None, 0, now)  # schedule disabled
