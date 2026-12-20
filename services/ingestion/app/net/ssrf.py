"""Anti-SSRF guard for every user- or watchlist-supplied URL (and every browser sub-request).

Rules: http/https only, no embedded credentials, ports 80/443 only, and the host must resolve
exclusively to globally routable addresses (no loopback, private, link-local, multicast,
reserved, CGNAT or cloud-metadata ranges).
"""

import asyncio
import importlib.util
import ipaddress
import socket
import sys
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any
from urllib.parse import urlsplit

ALLOWED_SCHEMES = frozenset({"http", "https"})
ALLOWED_PORTS = frozenset({80, 443})
BLOCKED_SUFFIXES = (".local", ".localhost", ".internal", ".lan", ".home", ".corp")

Resolver = Callable[[str], Awaitable[list[str]]]


class SsrfBlockedError(ValueError):
    """The target is not allowed to be fetched."""


@dataclass(frozen=True, slots=True)
class SafeTarget:
    url: str
    host: str
    ips: tuple[str, ...]


async def system_resolver(host: str) -> list[str]:
    loop = asyncio.get_running_loop()
    try:
        infos = await loop.getaddrinfo(host, None, type=socket.SOCK_STREAM)
    except socket.gaierror as exc:
        raise SsrfBlockedError(f"cannot resolve {host}") from exc
    return sorted({str(info[4][0]) for info in infos})


@lru_cache(maxsize=1)
def _verified_module() -> Any | None:
    """Load EgressMap's compiled Rattle bridge module if present on disk."""
    if "egressmap_verified" in sys.modules:
        return sys.modules["egressmap_verified"]
    bridge = (
        Path(__file__).resolve().parents[4]
        / "libs"
        / "verified-core"
        / "python"
        / "egressmap_verified.py"
    )
    if not bridge.is_file():
        return None
    spec = importlib.util.spec_from_file_location("egressmap_verified", bridge)
    if spec is None or spec.loader is None:
        return None
    mod = importlib.util.module_from_spec(spec)
    sys.modules["egressmap_verified"] = mod
    spec.loader.exec_module(mod)
    return mod


def _verified_client() -> Any | None:
    mod = _verified_module()
    return mod.get_client() if mod is not None else None


def is_public_ip(value: str) -> bool:
    client = _verified_client()
    if client is not None:
        return bool(client.is_public_ip(value))
    ip = ipaddress.ip_address(value.split("%")[0])
    if isinstance(ip, ipaddress.IPv6Address) and ip.ipv4_mapped:
        ip = ip.ipv4_mapped
    return ip.is_global and not ip.is_multicast


async def validate_public_url(url: str, *, resolver: Resolver = system_resolver) -> SafeTarget:
    parts = urlsplit(url.strip())
    if parts.scheme.lower() not in ALLOWED_SCHEMES:
        raise SsrfBlockedError("only http and https URLs are allowed")
    if parts.username or parts.password:
        raise SsrfBlockedError("credentials in URLs are not allowed")
    host = (parts.hostname or "").lower().rstrip(".")
    if not host:
        raise SsrfBlockedError("URL has no host")
    try:
        port = parts.port or (443 if parts.scheme.lower() == "https" else 80)
    except ValueError as exc:
        raise SsrfBlockedError("invalid port") from exc
    if port not in ALLOWED_PORTS:
        raise SsrfBlockedError(f"port {port} is not allowed")
    if host == "localhost" or host.endswith(BLOCKED_SUFFIXES):
        raise SsrfBlockedError("local hostnames are not allowed")

    try:
        ipaddress.ip_address(host)
        literal = [host]
    except ValueError:
        literal = []
    addresses = literal or await resolver(host)
    if not addresses:
        raise SsrfBlockedError(f"{host} did not resolve")
    blocked = [a for a in addresses if not is_public_ip(a)]
    if blocked:
        raise SsrfBlockedError(f"{host} resolves to a non-public address")
    return SafeTarget(url=url.strip(), host=host, ips=tuple(addresses))
