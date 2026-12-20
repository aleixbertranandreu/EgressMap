"""Evidence-backed, context-aware remediation hints."""

from app.domain.analysis import Connection, is_first_party, role_of
from app.domain.regions import country_name, is_gdpr_adequate


def advice_for(domain: str, c: Connection) -> str | None:
    if is_first_party(c.host, domain):
        return None

    if c.phase == "post_reject":
        return f"{c.host} is still contacted after 'Reject all'. Block it until consent is given."

    if c.phase == "pre_consent" and c.cookies > 0:
        return f"{c.host} sets {c.cookies} cookie(s) before any consent."

    if c.category == "NON_EU_DIRECT":
        if is_gdpr_adequate(c.country):
            return (
                f"{c.host} is served from {country_name(c.country)}, which has an EU GDPR Art. 45 "
                "adequacy decision (lower legal risk than non-adequate third countries)."
            )
        role = role_of(domain, c)
        if role == "cdn_infra":
            return (
                f"{c.host} is static CDN infrastructure served from {country_name(c.country)} "
                "without cookies; switching to an EU edge or self-hosting removes the transfer."
            )
        return (
            f"{c.host} is served from {country_name(c.country)}. Load it only after consent, "
            "or replace it with an EU-hosted alternative."
        )
    return None
