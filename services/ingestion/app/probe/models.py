"""Result types of a browser probe. Plain dataclasses: no Playwright objects leak out."""

from dataclasses import dataclass, field
from typing import Literal

Phase = Literal["pre_consent", "post_reject"]
RejectOutcome = Literal["clicked", "no_banner", "failed", "not_attempted"]
ScanStatus = Literal["ok", "partial", "failed"]


@dataclass(slots=True)
class HostStats:
    """Everything observed about one contacted host during a capture window."""

    host: str
    ips: set[str] = field(default_factory=set)
    requests: int = 0
    initiator: str | None = None
    cookies: int = 0
    edge_pops: dict[str, str] = field(default_factory=dict)
    rtt_ms: dict[str, float] = field(default_factory=dict)


@dataclass(slots=True)
class PhaseCapture:
    phase: Phase
    hosts: dict[str, HostStats]

    @property
    def contacted(self) -> list[HostStats]:
        """Hosts for which a remote server address was actually observed."""
        return [h for h in self.hosts.values() if h.ips]


@dataclass(slots=True)
class ProbeResult:
    domain: str
    url: str
    status: ScanStatus
    cmp_name: str | None = None
    reject_outcome: RejectOutcome = "not_attempted"
    pre: PhaseCapture | None = None
    post: PhaseCapture | None = None
    error: str | None = None
