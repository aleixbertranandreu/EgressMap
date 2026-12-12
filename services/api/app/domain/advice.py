"""Evidence-backed remediation hints. Only emitted when the data proves the problem."""

from app.domain.analysis import Connection, is_first_party


def advice_for(domain: str, c: Connection) -> str | None:
    if c.category == "NON_EU_DIRECT" and not is_first_party(c.host, domain):
        return (
            f"{c.host} is served from {c.country}. Load it only after consent, "
            "or replace it with an EU-hosted alternative."
        )
    if c.phase == "post_reject" and not is_first_party(c.host, domain):
        return f"{c.host} is still contacted after 'Reject all'. Block it until consent is given."
    if c.phase == "pre_consent" and c.cookies > 0 and not is_first_party(c.host, domain):
        return f"{c.host} sets {c.cookies} cookie(s) before any consent."
    return None
