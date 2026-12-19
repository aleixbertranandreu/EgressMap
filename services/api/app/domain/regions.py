"""Jurisdiction helpers, GDPR Art. 45 adequacy tiers, and HQ city/region coordinate lookup.

- EEA = EU-27 + Iceland, Liechtenstein, Norway (direct GDPR scope).
- GDPR_ADEQUATE = Countries with official European Commission adequacy decisions (Art. 45 GDPR):
  Andorra, Argentina, Canada, Switzerland, Faroe Islands, United Kingdom, Guernsey, Israel,
  Isle of Man, Jersey, Japan, South Korea, New Zealand, Uruguay.
"""

import importlib.util
import sys
from functools import lru_cache
from pathlib import Path
from typing import Any, Literal, cast

EU_27 = frozenset(
    [
        "AT",
        "BE",
        "BG",
        "HR",
        "CY",
        "CZ",
        "DK",
        "EE",
        "FI",
        "FR",
        "DE",
        "GR",
        "HU",
        "IE",
        "IT",
        "LV",
        "LT",
        "LU",
        "MT",
        "NL",
        "PL",
        "PT",
        "RO",
        "SK",
        "SI",
        "ES",
        "SE",
    ]
)
EEA = EU_27 | {"IS", "LI", "NO"}

# European Commission GDPR Art. 45 adequacy decisions (excluding partial US DPF due to CLOUD Act).
GDPR_ADEQUATE = frozenset(
    {"AD", "AR", "CA", "CH", "FO", "GB", "GG", "IL", "IM", "JE", "JP", "KR", "NZ", "UY"}
)

JurisdictionTier = Literal["eea", "gdpr_adequate", "transfer_framework", "third_country"]

# European ccTLDs & regional TLDs where EEA data residency is strongly expected.
EU_CCTLDS = frozenset(
    {
        "at",
        "be",
        "bg",
        "cat",
        "cy",
        "cz",
        "de",
        "dk",
        "ee",
        "es",
        "eu",
        "eus",
        "fi",
        "fr",
        "gal",
        "gr",
        "hr",
        "hu",
        "ie",
        "is",
        "it",
        "li",
        "lt",
        "lu",
        "lv",
        "mt",
        "nl",
        "no",
        "pl",
        "pt",
        "ro",
        "se",
        "si",
        "sk",
    }
)

EU_EXPECTED_SECTORS = frozenset(
    {"public", "government", "university", "universities", "education", "healthcare", "banking"}
)


def is_eea(country: str | None) -> bool:
    return country is not None and country.upper() in EEA


def is_gdpr_adequate(country: str | None) -> bool:
    return country is not None and country.upper() in GDPR_ADEQUATE


@lru_cache(maxsize=1)
def _verified_module() -> Any | None:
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


def verified_client() -> Any | None:
    """Return the shared compiled Rattle worker when available and enabled."""
    mod = _verified_module()
    return mod.get_client() if mod is not None else None


def jurisdiction_tier(country: str | None) -> JurisdictionTier:
    if not country:
        return "third_country"
    if (client := verified_client()) is not None:
        return cast(JurisdictionTier, client.jurisdiction_tier(country))
    code = country.upper()
    if code in EEA:
        return "eea"
    if code in GDPR_ADEQUATE:
        return "gdpr_adequate"
    if code == "US":
        return "transfer_framework"
    return "third_country"


def is_eu_targeted_domain(domain: str, sector: str = "") -> bool:
    """True when the domain TLD or sector clearly represents a European public/regional service."""
    tld = domain.lower().rstrip(".").rsplit(".", 1)[-1] if "." in domain else ""
    if tld in EU_CCTLDS:
        return True
    return sector.strip().lower() in EU_EXPECTED_SECTORS


# Approximate geographic centre (lon, lat) per ISO-3166 alpha-2 country. Used only to draw an
# honest "somewhere in this country" marker when no finer city/region is known.
COUNTRY_CENTROIDS: dict[str, tuple[float, float]] = {
    "AD": (1.52, 42.5),
    "AE": (54.0, 24.0),
    "AL": (20.0, 41.0),
    "AM": (45.0, 40.0),
    "AR": (-64.0, -34.0),
    "AT": (14.5, 47.5),
    "AU": (134.0, -25.0),
    "AZ": (47.5, 40.5),
    "BA": (17.8, 44.2),
    "BE": (4.5, 50.6),
    "BG": (25.5, 42.7),
    "BR": (-52.0, -10.0),
    "BY": (28.0, 53.5),
    "CA": (-96.0, 58.0),
    "CH": (8.2, 46.8),
    "CL": (-71.0, -33.0),
    "CN": (104.0, 35.0),
    "CO": (-74.0, 4.0),
    "CY": (33.0, 35.0),
    "CZ": (15.5, 49.8),
    "DE": (10.4, 51.1),
    "DK": (10.0, 56.0),
    "EE": (25.5, 58.7),
    "EG": (30.0, 27.0),
    "ES": (-3.7, 40.2),
    "FI": (26.0, 64.0),
    "FR": (2.5, 46.6),
    "GB": (-2.0, 54.0),
    "GE": (43.5, 42.0),
    "GR": (22.0, 39.0),
    "HK": (114.2, 22.3),
    "HR": (16.0, 45.1),
    "HU": (19.5, 47.2),
    "ID": (118.0, -2.0),
    "IE": (-8.0, 53.3),
    "IL": (35.0, 31.5),
    "IN": (79.0, 22.0),
    "IS": (-19.0, 65.0),
    "IT": (12.6, 42.8),
    "JP": (138.0, 37.0),
    "KR": (127.8, 36.5),
    "KZ": (67.0, 48.0),
    "LI": (9.55, 47.15),
    "LT": (23.9, 55.2),
    "LU": (6.1, 49.8),
    "LV": (24.6, 56.9),
    "MD": (28.5, 47.2),
    "ME": (19.3, 42.8),
    "MK": (21.7, 41.6),
    "MT": (14.4, 35.9),
    "MX": (-102.0, 23.0),
    "MY": (102.0, 4.0),
    "NG": (8.0, 9.0),
    "NL": (5.3, 52.1),
    "NO": (9.0, 62.0),
    "NZ": (172.0, -41.0),
    "PH": (122.0, 13.0),
    "PL": (19.4, 52.0),
    "PT": (-8.0, 39.6),
    "RO": (25.0, 45.9),
    "RS": (20.8, 44.0),
    "RU": (96.0, 60.0),
    "SA": (45.0, 24.0),
    "SE": (16.0, 62.0),
    "SG": (103.8, 1.35),
    "SI": (14.8, 46.1),
    "SK": (19.7, 48.7),
    "TH": (101.0, 15.0),
    "TR": (35.0, 39.0),
    "TW": (121.0, 23.7),
    "UA": (31.0, 49.0),
    "US": (-98.0, 39.0),
    "UY": (-56.0, -33.0),
    "VN": (106.0, 16.0),
    "ZA": (25.0, -29.0),
}

# Real corporate headquarters city coordinates (lon, lat) used when GLEIF supplies `parent_city`.
# Eliminates collapsing every US company onto Kansas (-98, 39).
HQ_CITY_COORDS: dict[tuple[str, str], tuple[float, float]] = {
    # United States hubs
    ("US", "mountain view"): (-122.0839, 37.3861),
    ("US", "menlo park"): (-122.1817, 37.4530),
    ("US", "san francisco"): (-122.4194, 37.7749),
    ("US", "cupertino"): (-122.0322, 37.3230),
    ("US", "san jose"): (-121.8863, 37.3382),
    ("US", "santa clara"): (-121.9552, 37.3541),
    ("US", "palo alto"): (-122.1430, 37.4419),
    ("US", "sunnyvale"): (-122.0363, 37.3688),
    ("US", "los angeles"): (-118.2437, 34.0522),
    ("US", "seattle"): (-122.3321, 47.6062),
    ("US", "redmond"): (-122.1215, 47.6740),
    ("US", "new york"): (-74.0060, 40.7128),
    ("US", "cambridge"): (-71.1097, 42.3736),
    ("US", "boston"): (-71.0589, 42.3601),
    ("US", "wilmington"): (-75.5398, 39.7391),
    ("US", "dover"): (-75.5244, 39.1582),
    ("US", "ashburn"): (-77.4874, 39.0438),
    ("US", "reston"): (-77.3570, 38.9586),
    ("US", "austin"): (-97.7431, 30.2672),
    ("US", "dallas"): (-96.7970, 32.7767),
    ("US", "chicago"): (-87.6298, 41.8781),
    ("US", "atlanta"): (-84.3880, 33.7490),
    ("US", "miami"): (-80.1918, 25.7617),
    ("US", "phoenix"): (-112.0740, 33.4484),
    ("US", "denver"): (-104.9903, 39.7392),
    # Europe & UK & Switzerland
    ("ES", "madrid"): (-3.7038, 40.4168),
    ("ES", "barcelona"): (2.1686, 41.3874),
    ("ES", "lleida"): (0.6200, 41.6176),
    ("ES", "bilbao"): (-2.9350, 43.2630),
    ("ES", "valencia"): (-0.3763, 39.4699),
    ("FR", "paris"): (2.3522, 48.8566),
    ("FR", "roubaix"): (3.1746, 50.6942),
    ("FR", "lyon"): (4.8357, 45.7640),
    ("DE", "frankfurt"): (8.6821, 50.1109),
    ("DE", "frankfurt am main"): (8.6821, 50.1109),
    ("DE", "gunzenhausen"): (10.7540, 49.1147),
    ("DE", "munich"): (11.5820, 48.1351),
    ("DE", "munchen"): (11.5820, 48.1351),
    ("DE", "berlin"): (13.4050, 52.5200),
    ("DE", "hamburg"): (9.9937, 53.5511),
    ("DE", "bonn"): (7.0982, 50.7374),
    ("DE", "walldorf"): (8.6428, 49.3064),
    ("NL", "amsterdam"): (4.9041, 52.3676),
    ("NL", "rotterdam"): (4.4777, 51.9244),
    ("IE", "dublin"): (-6.2603, 53.3498),
    ("GB", "london"): (-0.1278, 51.5074),
    ("CH", "zurich"): (8.5417, 47.3769),
    ("CH", "geneva"): (6.1432, 46.2044),
    ("CH", "geneve"): (6.1432, 46.2044),
    ("SE", "stockholm"): (18.0686, 59.3293),
    ("NO", "oslo"): (10.7522, 59.9139),
    ("FI", "helsinki"): (24.9384, 60.1699),
    ("DK", "copenhagen"): (12.5683, 55.6761),
    ("BE", "brussels"): (4.3517, 50.8503),
    ("LU", "luxembourg"): (6.1319, 49.6116),
    ("IT", "milan"): (9.1900, 45.4642),
    ("IT", "milano"): (9.1900, 45.4642),
    ("IT", "rome"): (12.4964, 41.9028),
    ("IT", "roma"): (12.4964, 41.9028),
    ("AT", "vienna"): (16.3738, 48.2082),
    ("AT", "wien"): (16.3738, 48.2082),
    ("PL", "warsaw"): (21.0122, 52.2297),
    ("CZ", "prague"): (14.4378, 50.0755),
    ("PT", "lisbon"): (-9.1393, 38.7223),
    # Global
    ("CA", "toronto"): (-79.3832, 43.6532),
    ("CA", "montreal"): (-73.5673, 45.5017),
    ("CA", "ottawa"): (-75.6972, 45.4215),
    ("JP", "tokyo"): (139.6503, 35.6762),
    ("KR", "seoul"): (126.9780, 37.5665),
    ("SG", "singapore"): (103.8198, 1.3521),
    ("AU", "sydney"): (151.2093, -33.8688),
    ("CN", "beijing"): (116.4074, 39.9042),
    ("CN", "shenzhen"): (114.0579, 22.5431),
    ("CN", "hangzhou"): (120.1551, 30.2741),
}

# ISO-3166-2 region fallback coords (lon, lat) when GLEIF gives a state without a known city.
HQ_REGION_COORDS: dict[str, tuple[float, float]] = {
    "US-CA": (-122.15, 37.45),
    "US-WA": (-122.33, 47.61),
    "US-NY": (-74.01, 40.71),
    "US-MA": (-71.06, 42.36),
    "US-DE": (-75.54, 39.74),
    "US-TX": (-97.74, 30.27),
    "US-VA": (-77.49, 39.04),
    "US-IL": (-87.63, 41.88),
    "US-GA": (-84.39, 33.75),
    "US-FL": (-80.19, 25.76),
    "US-CO": (-104.99, 39.74),
    "US-NJ": (-74.17, 40.74),
    "US-PA": (-75.17, 39.95),
    "DE-HE": (8.68, 50.11),
    "DE-BY": (11.58, 48.14),
    "DE-BE": (13.41, 52.52),
    "ES-MD": (-3.70, 40.42),
    "ES-CT": (2.17, 41.39),
    "FR-IDF": (2.35, 48.86),
    "CH-ZH": (8.54, 47.38),
    "CH-GE": (6.14, 46.20),
    "GB-ENG": (-0.13, 51.51),
}


def country_centroid(country: str | None) -> tuple[float, float] | None:
    return COUNTRY_CENTROIDS.get(country.upper()) if country else None


def hq_coords(
    country: str | None,
    region: str | None = None,
    city: str | None = None,
) -> tuple[tuple[float, float] | None, bool]:
    """Resolve GLEIF headquarters coordinates `(lon, lat)` + `approximate` flag.

    Prefers exact city match -> ISO-3166-2 region -> country centroid fallback.
    """
    if not country:
        return None, True
    cc = country.upper()
    if city:
        clean_city = " ".join(city.casefold().split())
        if (exact := HQ_CITY_COORDS.get((cc, clean_city))) is not None:
            return exact, False
    if region and (reg := HQ_REGION_COORDS.get(region.strip().upper())) is not None:
        return reg, False
    return country_centroid(cc), True


COUNTRY_NAMES: dict[str, str] = {
    "AD": "Andorra", "AE": "the United Arab Emirates", "AL": "Albania", "AM": "Armenia",
    "AR": "Argentina", "AT": "Austria", "AU": "Australia", "AZ": "Azerbaijan",
    "BA": "Bosnia and Herzegovina", "BE": "Belgium", "BG": "Bulgaria", "BR": "Brazil",
    "BY": "Belarus", "CA": "Canada", "CH": "Switzerland", "CL": "Chile", "CN": "China",
    "CO": "Colombia", "CY": "Cyprus", "CZ": "Czechia", "DE": "Germany", "DK": "Denmark",
    "EE": "Estonia", "EG": "Egypt", "ES": "Spain", "FI": "Finland", "FR": "France",
    "GB": "the United Kingdom", "GE": "Georgia", "GR": "Greece", "HK": "Hong Kong",
    "HR": "Croatia", "HU": "Hungary", "ID": "Indonesia", "IE": "Ireland", "IL": "Israel",
    "IN": "India", "IS": "Iceland", "IT": "Italy", "JP": "Japan", "KR": "South Korea",
    "KZ": "Kazakhstan", "LI": "Liechtenstein", "LT": "Lithuania", "LU": "Luxembourg",
    "LV": "Latvia", "MD": "Moldova", "ME": "Montenegro", "MK": "North Macedonia", "MT": "Malta",
    "MX": "Mexico", "MY": "Malaysia", "NG": "Nigeria", "NL": "the Netherlands", "NO": "Norway",
    "NZ": "New Zealand", "PH": "the Philippines", "PL": "Poland", "PT": "Portugal",
    "RO": "Romania", "RS": "Serbia", "RU": "Russia", "SA": "Saudi Arabia", "SE": "Sweden",
    "SG": "Singapore", "SI": "Slovenia", "SK": "Slovakia", "TH": "Thailand", "TR": "Turkey",
    "TW": "Taiwan", "UA": "Ukraine", "US": "the United States", "UY": "Uruguay",
    "VN": "Vietnam", "ZA": "South Africa",
}  # fmt: skip


def country_name(country: str | None) -> str:
    if not country:
        return "an unknown country"
    return COUNTRY_NAMES.get(country.upper(), country.upper())
