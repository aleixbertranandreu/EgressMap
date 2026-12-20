"""Python bridge to EgressMap's formally verified Rattle x86-64 native binary.

Keeps a single warm subprocess connected over stdin/stdout (guarded by a lock) and
exposes exact typed wrappers for anti-SSRF IP filtering, GDPR jurisdiction tiers,
3-pillar scoring, and the RTT speed-of-light guard.
"""

from __future__ import annotations

import atexit
import ipaddress
import os
import subprocess
import threading
from pathlib import Path
from typing import Literal

JurisdictionTier = Literal["eea", "gdpr_adequate", "transfer_framework", "third_country"]
ServiceRole = Literal[
    "first_party", "public_academic", "cdn_infra", "analytics_tracker", "third_party"
]

_DEFAULT_BIN = Path(__file__).resolve().parents[1] / "bin" / "egressmap_verified"

_TIER_FROM_CODE: dict[int, JurisdictionTier] = {
    0: "eea",
    1: "gdpr_adequate",
    2: "transfer_framework",
    3: "third_country",
}
_TIER_TO_CODE: dict[str, int] = {v: k for k, v in _TIER_FROM_CODE.items()}

_ROLE_TO_CODE: dict[str, int] = {
    "first_party": 0,
    "public_academic": 1,
    "cdn_infra": 2,
    "third_party": 3,
    "analytics_tracker": 4,
}

_REJECT_TO_CODE: dict[str, int] = {
    "clicked": 0,
    "no_banner": 1,
    "failed": 2,
    "not_attempted": 3,
}


def binary_path() -> Path:
    env = os.environ.get("EGRESSMAP_VERIFIED_BIN")
    return Path(env) if env else _DEFAULT_BIN


def is_available() -> bool:
    p = binary_path()
    return p.is_file() and os.access(p, os.X_OK)


class VerifiedCoreClient:
    """Thread-safe persistent worker talking to the compiled Rattle O3 binary."""

    def __init__(self, path: Path | None = None) -> None:
        self._path = path or binary_path()
        self._lock = threading.Lock()
        self._proc: subprocess.Popen[str] | None = None
        atexit.register(self.close)

    def _ensure_started(self) -> subprocess.Popen[str]:
        if self._proc is None or self._proc.poll() is not None:
            self._proc = subprocess.Popen(  # noqa: S603
                [str(self._path)],
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                text=True,
                bufsize=1,
            )
        return self._proc

    def close(self) -> None:
        with self._lock:
            if self._proc is not None and self._proc.poll() is None:
                try:
                    assert self._proc.stdin is not None
                    self._proc.stdin.write("QUIT\n")
                    self._proc.stdin.flush()
                    self._proc.wait(timeout=1.0)
                except Exception:
                    self._proc.kill()
            self._proc = None

    def _query(self, line: str) -> str:
        with self._lock:
            proc = self._ensure_started()
            assert proc.stdin is not None and proc.stdout is not None
            proc.stdin.write(line + "\n")
            proc.stdin.flush()
            resp = proc.stdout.readline().strip()
            if not resp or resp == "ERR":
                raise RuntimeError(f"egressmap_verified error for command: {line!r} -> {resp!r}")
            return resp

    def batch(self, lines: list[str]) -> list[str]:
        """Execute a batch of commands in one round-trip for maximum throughput."""
        if not lines:
            return []
        with self._lock:
            proc = self._ensure_started()
            assert proc.stdin is not None and proc.stdout is not None
            proc.stdin.write("\n".join(lines) + "\n")
            proc.stdin.flush()
            out = [proc.stdout.readline().strip() for _ in lines]
            return out

    def ping(self) -> bool:
        return self._query("PING") == "PONG"

    def is_public_ip(self, value: str) -> bool:
        ip = ipaddress.ip_address(value.split("%")[0])
        if isinstance(ip, ipaddress.IPv4Address):
            a, b, c, d = ip.packed
            return self._query(f"V4 {a} {b} {c} {d}") == "1"
        raw = ip.packed
        segs = [int.from_bytes(raw[i : i + 2], "big") for i in range(0, 16, 2)]
        return self._query("V6 " + " ".join(str(s) for s in segs)) == "1"

    def is_allowed_port(self, port: int) -> bool:
        if port < 0 or port > 65535:
            return False
        return self._query(f"PORT {port}") == "1"

    def jurisdiction_tier(self, country: str | None) -> JurisdictionTier:
        if not country or len(country) != 2:
            return "third_country"
        cc = country.upper()
        code = int(self._query(f"TIER {ord(cc[0])} {ord(cc[1])}"))
        return _TIER_FROM_CODE[code]

    def is_rtt_contradicting_country(self, rtt_ms: float | None, country: str | None) -> bool:
        if rtt_ms is None or rtt_ms <= 0 or not country or len(country) != 2:
            return False
        cc = country.upper()
        rtt_x100 = max(1, int(round(rtt_ms * 100)))
        return self._query(f"RTT {rtt_x100} {ord(cc[0])} {ord(cc[1])}") == "1"

    def endpoint_score(
        self,
        *,
        physical_country: str | None,
        parent_country: str | None,
        parent_known: bool,
        role: ServiceRole,
        coherent: bool,
    ) -> float | None:
        if not physical_country:
            return None
        phys_tier = _TIER_TO_CODE[self.jurisdiction_tier(physical_country)]
        p_known = parent_known and parent_country is not None
        p_tier = _TIER_TO_CODE[self.jurisdiction_tier(parent_country)] if p_known else 3
        r_code = _ROLE_TO_CODE[role]
        cmd = f"EP {phys_tier} {1 if p_known else 0} {p_tier} {r_code} {1 if coherent else 0}"
        bp = int(self._query(cmd))
        return bp / 10000.0

    def consent_pillar_score(
        self,
        *,
        pre_cookie_third_parties: int,
        reject_outcome: str,
        persisting_third_parties: int,
        persisting_trackers: int,
        has_third_party_trackers: bool,
        persisting_cdn_infra: int = 0,
    ) -> float:
        out_code = _REJECT_TO_CODE.get(reject_outcome, 3)
        bp = int(
            self._query(
                f"CONSENT {max(0, pre_cookie_third_parties)} {out_code} "
                f"{max(0, persisting_third_parties)} {max(0, persisting_trackers)} "
                f"{max(0, persisting_cdn_infra)} "
                f"{1 if has_third_party_trackers else 0}"
            )
        )
        return bp / 10000.0

    def combine_pillars(
        self,
        *,
        fp_score: float | None,
        tp_score: float | None,
        consent_score: float,
    ) -> tuple[int, str]:
        has_fp = fp_score is not None
        has_tp = tp_score is not None
        fp_bp = min(10000, max(0, round((fp_score or 0.0) * 10000)))
        tp_bp = min(10000, max(0, round((tp_score or 0.0) * 10000)))
        con_bp = min(10000, max(0, round(consent_score * 10000)))
        parts = self._query(
            f"COMBINE {1 if has_fp else 0} {fp_bp} {1 if has_tp else 0} {tp_bp} {con_bp}"
        ).split()
        return int(parts[0]), parts[1]

    def grade(self, score: int) -> str:
        clamped = min(100, max(0, score))
        _, letter = self.combine_pillars(
            fp_score=clamped / 100.0, tp_score=clamped / 100.0, consent_score=clamped / 100.0
        )
        return letter


_SINGLETON_LOCK = threading.Lock()
_SINGLETON: VerifiedCoreClient | None = None


def get_client() -> VerifiedCoreClient | None:
    """Return a shared persistent Rattle worker unless disabled via EGRESSMAP_USE_RATTLE=0."""
    mode = os.environ.get("EGRESSMAP_USE_RATTLE", "auto").strip().lower()
    if mode in ("0", "false", "off", "no"):
        return None
    if not is_available():
        return None
    global _SINGLETON
    with _SINGLETON_LOCK:
        if _SINGLETON is None:
            _SINGLETON = VerifiedCoreClient()
        return _SINGLETON

