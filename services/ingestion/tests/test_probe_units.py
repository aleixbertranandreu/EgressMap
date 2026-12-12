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
