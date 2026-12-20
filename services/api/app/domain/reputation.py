"""Evidence-based functional role classification and geographic coherence checks.

Pure functions, zero I/O, and zero non-commercial (-NC) datasets: roles are derived strictly from
observed connection behaviour (cookies set before consent), verified GLEIF/public operator metadata,
and standard public infrastructure hostnames.
"""

from typing import Literal

from app.domain.regions import is_eea, is_eu_targeted_domain, is_gdpr_adequate

ServiceRole = Literal[
    "first_party", "public_academic", "cdn_infra", "analytics_tracker", "third_party"
]

# Importance weight when aggregating third-party providers into a domain's third-party pillar.
# Adtech / cookie-setting trackers weigh much more heavily than cookieless static CDNs.
ROLE_RISK_WEIGHT: dict[ServiceRole, float] = {
    "first_party": 1.0,
    "public_academic": 0.7,
    "cdn_infra": 0.7,
    "third_party": 1.0,
    "analytics_tracker": 1.6,
}

# Well-known adtech, cross-site profiling, and behavioral advertising host substrings.
_TRACKER_HOST_TOKENS = (
    "doubleclick.net",
    "googlesyndication.com",
    "googleadservices.com",
    "google-analytics.com",
    "googletagmanager.com",
    "connect.facebook.net",
    "facebook.com",
    "ads-twitter.com",
    "analytics.tiktok.com",
    "taboola.com",
    "outbrain.com",
    "criteo.com",
    "criteo.net",
    "adnxs.com",
    "rubiconproject.com",
    "pubmatic.com",
    "openx.net",
    "hotjar.com",
    "clarity.ms",
    "mixpanel.com",
    "amplitude.com",
    "segment.io",
    "scorecardresearch.com",
    "quantserve.com",
    "amazon-adsystem.com",
    "bat.bing.com",
    "demdex.net",
    "omtrdc.net",
    "chartbeat.net",
    "adsrvr.org",
    "casalemedia.com",
    "sharethrough.com",
    "teads.tv",
    "smartadserver.com",
    "yieldmo.com",
    "indexww.com",
    "3lift.com",
    "bidswitch.net",
    "rlcdn.com",
    "krxd.net",
    "bluekai.com",
    "exelator.com",
    "mathtag.com",
)

# Public / academic / non-profit research infrastructure keywords in ASN holder or parent name.
_PUBLIC_ACADEMIC_TOKENS = (
    "rediris",
    "csuc",
    "cesca",
    "geant",
    "wikimedia",
    "cern",
    "universit",
    "dfn-verein",
    "renater",
    "surfnet",
    "garr",
    "belnet",
    "janet",
    "sunet",
    "funet",
    "red.es",
)

# Reputable cookieless technical delivery, font, asset, security, or CDN host tokens.
_CDN_HOST_PREFIXES = (
    "cdn.",
    "static.",
    "assets.",
    "fonts.",
    "img.",
    "images.",
    "media.",
    "js.",
    "css.",
)
_CDN_HOST_DOMAINS = (
    "cloudflare.com",
    "cdnjs.cloudflare.com",
    "fastly.net",
    "fastlylb.net",
    "akamaized.net",
    "akamaihd.net",
    "cloudfront.net",
    "gstatic.com",
    "fonts.googleapis.com",
    "ajax.googleapis.com",
    "jsdelivr.net",
    "unpkg.com",
    "hcaptcha.com",
    "recaptcha.net",
    "stripe.com",
    "js.stripe.com",
    "bunny.net",
    "b-cdn.net",
    "vercel-insights.com",
    "githubassets.com",
    "githubusercontent.com",
    "youtube-nocookie.com",
    "vimeocdn.com",
)
_CDN_OPERATOR_TOKENS = (
    "cloudflare",
    "fastly",
    "akamai",
    "bunnyway",
    "stackpath",
    "edgecast",
    "limelight",
    "hetzner",
    "ovh",
)


# Consent Management Platform (CMP) hosts strictly required to store/enforce a user's
# "Reject all" decision on reload. Exempted from post-reject leak penalties so compliant sites
# using standard CMPs are not penalized for remembering the user's refusal.
_CMP_HOST_DOMAINS = (
    "cookielaw.org",
    "onetrust.com",
    "cookiebot.com",
    "privacy-center.org",
    "didomi.io",
    "sp-prod.net",
    "sourcepoint.net",
    "consensu.org",
    "usercentrics.eu",
    "trustarc.com",
    "osano.com",
    "civiccomputing.com",
    "iubenda.com",
    "cookieyes.com",
    "termly.io",
)


def _matches_domain(host: str, suffix: str) -> bool:
    return host == suffix or host.endswith("." + suffix)


def is_cmp_host(host: str) -> bool:
    """True when `host` belongs to a known Consent Management Platform."""
    h = host.lower().rstrip(".")
    return any(_matches_domain(h, dom) for dom in _CMP_HOST_DOMAINS)


def classify_service_role(
    domain: str,
    host: str,
    *,
    cookies: int,
    gleif_match: str | None,
    parent_name: str | None,
    holder: str | None,
) -> ServiceRole:
    """Classify an endpoint's functional role from verifiable technical and legal signals."""
    h = host.lower().rstrip(".")
    d = domain.lower().rstrip(".")
    if h == d or h.endswith("." + d):
        return "first_party"

    if gleif_match == "public_eu":
        return "public_academic"

    org_text = f"{parent_name or ''} {holder or ''}".casefold()
    if any(tok in org_text for tok in _PUBLIC_ACADEMIC_TOKENS):
        return "public_academic"

    if cookies > 0 or any(_matches_domain(h, tok) for tok in _TRACKER_HOST_TOKENS):
        return "analytics_tracker"

    if (
        h.startswith(_CDN_HOST_PREFIXES)
        or any(_matches_domain(h, dom) for dom in _CDN_HOST_DOMAINS)
        or any(tok in org_text for tok in _CDN_OPERATOR_TOKENS)
    ):
        return "cdn_infra"

    return "third_party"


def assess_coherence(
    domain: str,
    sector: str,
    *,
    physical_country: str | None,
    parent_country: str | None,
    parent_known: bool,
    role: ServiceRole,
) -> bool:
    """Determine whether sending traffic to `physical_country` is geographically/legally coherent.

    - EEA and GDPR Art. 45 adequate destinations are coherent for European visitors.
    - For global/non-EU native websites (e.g. openai.com, github.com), hosting their own
      first-party servers in their corporate home country is coherent (not an unexpected leak).
    - For EU-targeted websites (.es, .cat, .eu, EU public/banking/university sectors), routing
      first-party or adtech traffic directly outside EEA/GDPR-adequate jurisdictions is incoherent.
    """
    if not physical_country:
        return True
    if is_eea(physical_country) or is_gdpr_adequate(physical_country):
        return True

    eu_site = is_eu_targeted_domain(domain, sector)
    if role == "first_party":
        if eu_site:
            return False
        # Native non-EU site hosted in its own parent's country (or US global service) is coherent.
        if parent_known and parent_country and parent_country.upper() == physical_country.upper():
            return True
        return physical_country.upper() == "US"

    if role == "public_academic":
        return True

    if role == "cdn_infra":
        return not eu_site

    return False
