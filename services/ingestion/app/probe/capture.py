"""Aggregation of browser network events into per-host statistics (pure, no I/O)."""

from collections.abc import Iterable, Mapping
from copy import deepcopy
from typing import Any
from urllib.parse import urlsplit

from app.probe.geo_hints import extract_pop_from_headers
from app.probe.models import HostStats

GENERIC_INITIATORS = frozenset({"document:html", "browser"})
IGNORED_SCHEMES = frozenset({"data", "blob", "about", "chrome", "chrome-extension", "devtools"})


def host_of(url: str) -> str | None:
    parts = urlsplit(url)
    if parts.scheme in IGNORED_SCHEMES or not parts.hostname:
        return None
    return parts.hostname.lower().rstrip(".")


def _basename(url: str) -> str:
    path = urlsplit(url).path.rstrip("/")
    name = path.rsplit("/", 1)[-1] or urlsplit(url).hostname or ""
    return name[:48]


def initiator_label(initiator: dict[str, Any] | None) -> str | None:
    """Human-readable cause of a request from a CDP `Network.requestWillBeSent` initiator."""
    if not initiator:
        return None
    kind = initiator.get("type")
    if kind == "script":
        frames = (initiator.get("stack") or {}).get("callFrames") or []
        top = next((f for f in frames if f.get("url")), None)
        if top:
            return f"{_basename(top['url'])}:{int(top.get('lineNumber', 0)) + 1}"
        return "script"
    if kind == "parser":
        return "document:html"
    return "browser"


class NetworkCollector:
    """Collects request/response events for one capture window."""

    def __init__(self) -> None:
        self.hosts: dict[str, HostStats] = {}

    def reset(self) -> None:
        self.hosts = {}

    def _stats(self, host: str) -> HostStats:
        return self.hosts.setdefault(host, HostStats(host=host))

    def request(self, url: str, initiator: dict[str, Any] | None = None) -> None:
        if (host := host_of(url)) is None:
            return
        stats = self._stats(host)
        stats.requests += 1
        label = initiator_label(initiator)
        # Keep the first cause, but let a concrete script replace a generic parser/browser one.
        if label and (
            stats.initiator is None
            or (stats.initiator in GENERIC_INITIATORS and label not in GENERIC_INITIATORS)
        ):
            stats.initiator = label

    def response(
        self,
        url: str,
        ip: str | None,
        *,
        headers: Mapping[str, str] | None = None,
        rtt_ms: float | None = None,
    ) -> None:
        if (host := host_of(url)) is None or not ip:
            return
        clean_ip = ip.strip("[]")
        stats = self._stats(host)
        stats.ips.add(clean_ip)
        if (
            headers
            and clean_ip not in stats.edge_pops
            and (pop := extract_pop_from_headers(headers))
        ):
            stats.edge_pops[clean_ip] = pop
        if rtt_ms is not None and rtt_ms > 0:
            prev = stats.rtt_ms.get(clean_ip)
            if prev is None or rtt_ms < prev:
                stats.rtt_ms[clean_ip] = round(rtt_ms, 2)

    def snapshot(self) -> dict[str, HostStats]:
        return deepcopy(self.hosts)


def attribute_cookies(
    hosts: dict[str, HostStats], cookies: Iterable[Mapping[str, Any]], document_host: str | None
) -> None:
    """Assign each stored cookie to the host it most plausibly belongs to.

    A cookie is stored per `domain` attribute, not per host, so attribution is an inference:
    a cookie whose domain covers the page's own host belongs to the page (not to whichever
    sibling CDN host happened to be busiest); otherwise it goes to the busiest observed host the
    domain covers (the likely tracker). Cookies covering no observed host are left unattributed.
    """
    for cookie in cookies:
        domain = str(cookie.get("domain", "")).lstrip(".").lower()
        if not domain:
            continue
        if document_host and (document_host == domain or document_host.endswith("." + domain)):
            if document_host in hosts:
                hosts[document_host].cookies += 1
            continue
        candidates = [
            h for h in hosts.values() if h.host == domain or h.host.endswith("." + domain)
        ]
        if candidates:
            max(candidates, key=lambda h: (h.requests, h.host)).cookies += 1
