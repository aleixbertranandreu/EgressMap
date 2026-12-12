"""Anti-SSRF guard for every user- or watchlist-supplied URL (and every browser sub-request).

Rules: http/https only, no embedded credentials, ports 80/443 only, and the host must resolve
exclusively to globally routable addresses (no loopback, private, link-local, multicast,
reserved, CGNAT or cloud-metadata ranges).
"""

import asyncio
import ipaddress
import socket
from collections.abc import Awaitable, Callable
from dataclasses import dataclass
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


def is_public_ip(value: str) -> bool:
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
