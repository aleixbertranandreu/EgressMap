"""First-party hosts whose name says they collect data.

A site can serve its tracking from its own subdomains (``adtk-eu.temu.com``,
``smetrics.example.com``), so the third-party count alone misses it. This module only flags
those hosts for display; the score does not use it yet.

The labels below are our own list of common naming conventions, not taken from any tracker
dataset. A host matches when one of its subdomain labels, split on ``-`` and ``_``, is exactly
one of these words, so ``tracking-eu.example.com`` matches and ``trackmania.example.com`` does
not.
"""

TRACKING_LABELS = frozenset(
    {
        # Generic collection endpoints
        "analytics",
        "beacon",
        "beacons",
        "collect",
        "collector",
        "events",
        "insights",
        "log",
        "logs",
        "logging",
        "measure",
        "measurement",
        "metric",
        "metrics",
        "smetrics",
        "stat",
        "stats",
        "telemetry",
        "rum",
        # Tracking and advertising
        "ad",
        "ads",
        "adserver",
        "adtk",
        "pftk",
        "pixel",
        "px",
        "thtk",
        "track",
        "tracker",
        "tracking",
        "trk",
        # Server-side tag managers
        "gtm",
        "sgtm",
        "sst",
        "tags",
        "tms",
    }
)


def is_first_party_tracking(host: str, domain: str) -> bool:
    """True when ``host`` belongs to ``domain`` and a subdomain label names data collection."""
    h = host.lower().rstrip(".")
    d = domain.lower().rstrip(".")
    if not h.endswith("." + d):
        return False
    labels = h[: -len(d) - 1].split(".")
    return any(
        part in TRACKING_LABELS for label in labels for part in label.replace("_", "-").split("-")
    )
