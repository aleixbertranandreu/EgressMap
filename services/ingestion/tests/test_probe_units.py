import asyncio

import pytest

from app.probe.capture import NetworkCollector, attribute_cookies, host_of, initiator_label
from app.probe.consent import CONFIG, ConsentBridge
from app.probe.models import HostStats


# ---- capture ------------------------------------------------------------------------------
@pytest.mark.parametrize(
    ("url", "host"),
    [
        ("https://WWW.Example.com./a?b=1", "www.example.com"),
        ("http://cdn.example.com:8080/x", "cdn.example.com"),
        ("data:image/png;base64,AAAA", None),
        ("blob:https://example.com/uuid", None),
        ("about:blank", None),
    ],
)
def test_host_of(url, host):
    assert host_of(url) == host


def test_initiator_labels():
    script = {
        "type": "script",
        "stack": {"callFrames": [{"url": "https://x.com/js/gtm.js?id=1", "lineNumber": 13}]},
    }
    assert initiator_label(script) == "gtm.js:14"
    assert initiator_label({"type": "script", "stack": {"callFrames": []}}) == "script"
    assert initiator_label({"type": "parser", "url": "https://x.com/"}) == "document:html"
    assert initiator_label({"type": "other"}) == "browser"
    assert initiator_label(None) is None


def test_collector_counts_requests_and_keeps_only_observed_ips():
    c = NetworkCollector()
    c.request("https://a.example/1")
    c.request("https://a.example/2")
    c.request("data:text/plain,hi")
    c.response("https://a.example/1", "1.2.3.4")
    c.response("https://a.example/2", "[2001:db8::1]")
    c.response("https://b.example/", None)  # no server address observed
    assert c.hosts["a.example"].requests == 2
    assert c.hosts["a.example"].ips == {"1.2.3.4", "2001:db8::1"}
    assert "b.example" not in c.hosts or not c.hosts["b.example"].ips


def test_script_initiator_replaces_generic_one_but_not_another_script():
    c = NetworkCollector()
    c.request("https://t.example/p", {"type": "parser"})
    c.request(
        "https://t.example/q",
        {"type": "script", "stack": {"callFrames": [{"url": "https://s/a.js", "lineNumber": 0}]}},
    )
    c.request(
        "https://t.example/r",
        {"type": "script", "stack": {"callFrames": [{"url": "https://s/b.js", "lineNumber": 4}]}},
    )
    assert c.hosts["t.example"].initiator == "a.js:1"


def test_snapshot_is_independent_of_later_events():
    c = NetworkCollector()
    c.request("https://a.example/")
    snap = c.snapshot()
    c.reset()
    assert snap["a.example"].requests == 1 and c.hosts == {}


def test_cookie_covering_the_document_host_belongs_to_the_document_not_a_busy_cdn_host():
    hosts = {
        "www.site.com": HostStats("www.site.com", requests=3),
        "static.site.com": HostStats("static.site.com", requests=90),
        "ads.tracker.net": HostStats("ads.tracker.net", requests=2),
        "px.tracker.net": HostStats("px.tracker.net", requests=7),
    }
    attribute_cookies(
        hosts,
        [{"domain": ".site.com"}, {"domain": "www.site.com"}, {"domain": ".tracker.net"}],
        "www.site.com",
    )
    assert (hosts["www.site.com"].cookies, hosts["static.site.com"].cookies) == (2, 0)
    assert (hosts["px.tracker.net"].cookies, hosts["ads.tracker.net"].cookies) == (1, 0)


def test_unmatched_or_empty_cookie_domains_are_not_guessed():
    hosts = {"www.site.com": HostStats("www.site.com", requests=3)}
    attribute_cookies(hosts, [{"domain": ".elsewhere.org"}, {"domain": ""}], "www.site.com")
    assert hosts["www.site.com"].cookies == 0


# ---- consent bridge -----------------------------------------------------------------------
class Wire:
    def __init__(self) -> None:
        self.sent: list[dict] = []

    async def send(self, payload: dict) -> None:
        self.sent.append(payload)


async def no_eval(_code: str):
    return "evaluated"


async def test_init_is_answered_with_detect_only_config_and_rules():
    bridge, wire = ConsentBridge({"v": 1}), Wire()
    await bridge.handle({"type": "init", "url": "https://x.com"}, wire.send, no_eval)
    reply = wire.sent[0]
    assert reply["type"] == "initResp" and reply["rules"] == {"compact": {"v": 1}}
    assert reply["config"]["autoAction"] is None  # never auto-click: we observe first
    assert CONFIG["enableCosmeticRules"] is False


async def test_eval_requests_round_trip_and_failures_return_false():
    bridge, wire = ConsentBridge({}), Wire()
    await bridge.handle({"type": "eval", "id": "1", "code": "1+1"}, wire.send, no_eval)

    async def boom(_code: str):
        raise RuntimeError("frame detached")

    await bridge.handle({"type": "eval", "id": "2", "code": "x"}, wire.send, boom)
    assert wire.sent == [
        {"type": "evalResp", "id": "1", "result": "evaluated"},
        {"type": "evalResp", "id": "2", "result": False},
    ]


async def test_opt_out_without_popup_is_none_and_sends_nothing():
    bridge, wire = ConsentBridge({}), Wire()
    await bridge.handle({"type": "cmpDetected", "cmp": "didomi"}, wire.send, no_eval)
    assert bridge.cmp_name == "didomi" and not bridge.popup_found.is_set()
    assert await bridge.opt_out() is None and wire.sent == []


async def test_opt_out_is_sent_to_the_frame_that_showed_the_popup():
    bridge, popup_wire, other_wire = ConsentBridge({}), Wire(), Wire()
    await bridge.handle({"type": "popupFound", "cmp": "onetrust"}, popup_wire.send, no_eval)
    await bridge.handle({"type": "init", "url": "u"}, other_wire.send, no_eval)
    await bridge.opt_out()
    assert {"type": "optOut"} in popup_wire.sent and {"type": "optOut"} not in other_wire.sent
    await bridge.handle({"type": "optOutResult", "result": True}, popup_wire.send, no_eval)
    assert bridge.opt_out_result is True and bridge.opt_out_finished.is_set()


async def test_unknown_messages_are_ignored():
    bridge, wire = ConsentBridge({}), Wire()
    await bridge.handle({"type": "report", "state": {}}, wire.send, no_eval)
    await asyncio.sleep(0)
    assert wire.sent == []


# ---- geo hints (CDN PoP headers, rDNS, RTT guard) -----------------------------------------
def test_extract_pop_from_cdn_headers():
    from app.probe.geo_hints import extract_pop_from_headers, resolve_pop_code

    assert extract_pop_from_headers({"CF-Ray": "8f123abc98765432-MAD"}) == "MAD"
    assert extract_pop_from_headers({"x-amz-cf-pop": "BCN50-C1"}) == "BCN"
    assert (
        extract_pop_from_headers({"x-served-by": "cache-iad-kiad7000-IAD, cache-fra-etou-FRA"})
        == "FRA"
    )
    assert extract_pop_from_headers({"x-vercel-id": "cdg1::iad1::999"}) == "CDG"
    assert extract_pop_from_headers({"server": "BunnyCDN-ES1-1042"}) == "bunny:es"
    assert extract_pop_from_headers({"cf-ray": "not-valid-999"}) is None

    mad = resolve_pop_code("MAD")
    assert mad is not None and (mad.country, mad.city) == ("ES", "Madrid")


def test_extract_geo_from_rdns_patterns():
    from app.probe.geo_hints import extract_geo_from_rdns

    g = extract_geo_from_rdns("mad07s25-in-f14.1e100.net")
    assert g is not None and (g.country, g.city) == ("ES", "Madrid")
    aws = extract_geo_from_rdns("ec2-18-192-1-2.eu-central-1.compute.amazonaws.com")
    assert aws is not None and (aws.country, aws.city) == ("DE", "Frankfurt")
    aws_es = extract_geo_from_rdns("ec2-51-1-1-1.eu-south-2.compute.amazonaws.com")
    assert aws_es is not None and (aws_es.country, aws_es.city) == ("ES", "Zaragoza")
    ovh = extract_geo_from_rdns("ns1234.ip-51-68-1.rbx1.ovh.net")
    assert ovh is not None and (ovh.country, ovh.city) == ("FR", "Roubaix")
    hetzner = extract_geo_from_rdns("static.1.2.3.4.clients.fsn1.your-server.de")
    assert hetzner is not None and (hetzner.country, hetzner.city) == ("DE", "Falkenstein")
    assert extract_geo_from_rdns("unknown.host.example") is None


def test_rtt_speed_of_light_contradiction_guard():
    from app.probe.geo_hints import is_rtt_contradicting_country

    assert is_rtt_contradicting_country(12.5, "US") is True
    assert is_rtt_contradicting_country(28.0, "JP") is True
    assert is_rtt_contradicting_country(95.0, "US") is False
    assert is_rtt_contradicting_country(12.5, "ES") is False
    assert is_rtt_contradicting_country(12.5, "DE") is False
    assert is_rtt_contradicting_country(None, "US") is False


def test_collector_records_edge_pop_and_minimum_rtt_per_ip():
    c = NetworkCollector()
    c.response(
        "https://cdn.example/a.js",
        "104.18.1.1",
        headers={"cf-ray": "9a01b2c3-MAD"},
        rtt_ms=24.3,
    )
    c.response(
        "https://cdn.example/b.js",
        "104.18.1.1",
        headers={"cf-ray": "9a01b2c4-FRA"},
        rtt_ms=11.7,
    )
    stats = c.hosts["cdn.example"]
    assert stats.edge_pops["104.18.1.1"] == "MAD"
    assert stats.rtt_ms["104.18.1.1"] == 11.7


class _SelfReloadingPage:
    """A page whose consent manager reloads it after the choice, aborting our own reload."""

    url = "https://www.example.com/"

    def __init__(self, error: str) -> None:
        self.error, self.waited = error, False

    async def reload(self, **_: object) -> None:
        from playwright.async_api import Error

        raise Error(self.error)

    async def wait_for_load_state(self, *_: object, **__: object) -> None:
        self.waited = True


async def test_reload_aborted_by_the_page_itself_waits_for_that_navigation():
    from app.config import Settings
    from app.probe.browser import ProbeRunner

    runner = ProbeRunner(Settings())
    page = _SelfReloadingPage("Page.reload: net::ERR_ABORTED; maybe frame was detached?")
    await runner._load(page, page.url, reload=True)  # ty: ignore[invalid-argument-type]
    assert page.waited


async def test_a_real_reload_failure_still_fails_the_phase():
    import pytest
    from playwright.async_api import Error

    from app.config import Settings
    from app.probe.browser import ProbeRunner

    page = _SelfReloadingPage("Page.reload: net::ERR_NAME_NOT_RESOLVED")
    with pytest.raises(Error):
        await ProbeRunner(Settings())._load(page, page.url, reload=True)  # ty: ignore[invalid-argument-type]
    assert not page.waited
