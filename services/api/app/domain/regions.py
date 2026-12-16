"""Jurisdiction helpers. EEA = EU-27 + Iceland, Liechtenstein, Norway (UK/CH are NOT EEA)."""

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


def is_eea(country: str | None) -> bool:
    return country is not None and country.upper() in EEA


# Approximate geographic centre (lon, lat) per ISO-3166 alpha-2 country. Used only to draw an
# honest "somewhere in this country" marker when a fact is known at country level; never scored.
COUNTRY_CENTROIDS: dict[str, tuple[float, float]] = {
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
    "VN": (106.0, 16.0),
    "ZA": (25.0, -29.0),
}


def country_centroid(country: str | None) -> tuple[float, float] | None:
    return COUNTRY_CENTROIDS.get(country.upper()) if country else None


COUNTRY_NAMES: dict[str, str] = {
    "AE": "the United Arab Emirates", "AL": "Albania", "AM": "Armenia", "AR": "Argentina",
    "AT": "Austria", "AU": "Australia", "AZ": "Azerbaijan", "BA": "Bosnia and Herzegovina",
    "BE": "Belgium", "BG": "Bulgaria", "BR": "Brazil", "BY": "Belarus", "CA": "Canada",
    "CH": "Switzerland", "CL": "Chile", "CN": "China", "CO": "Colombia", "CY": "Cyprus",
    "CZ": "Czechia", "DE": "Germany", "DK": "Denmark", "EE": "Estonia", "EG": "Egypt",
    "ES": "Spain", "FI": "Finland", "FR": "France", "GB": "the United Kingdom", "GE": "Georgia",
    "GR": "Greece", "HK": "Hong Kong", "HR": "Croatia", "HU": "Hungary", "ID": "Indonesia",
    "IE": "Ireland", "IL": "Israel", "IN": "India", "IS": "Iceland", "IT": "Italy",
    "JP": "Japan", "KR": "South Korea", "KZ": "Kazakhstan", "LI": "Liechtenstein",
    "LT": "Lithuania", "LU": "Luxembourg", "LV": "Latvia", "MD": "Moldova", "ME": "Montenegro",
    "MK": "North Macedonia", "MT": "Malta", "MX": "Mexico", "MY": "Malaysia", "NG": "Nigeria",
    "NL": "the Netherlands", "NO": "Norway", "NZ": "New Zealand", "PH": "the Philippines",
    "PL": "Poland", "PT": "Portugal", "RO": "Romania", "RS": "Serbia", "RU": "Russia",
    "SA": "Saudi Arabia", "SE": "Sweden", "SG": "Singapore", "SI": "Slovenia", "SK": "Slovakia",
    "TH": "Thailand", "TR": "Turkey", "TW": "Taiwan", "UA": "Ukraine", "US": "the United States",
    "VN": "Vietnam", "ZA": "South Africa",
}  # fmt: skip


def country_name(country: str | None) -> str:
    if not country:
        return "an unknown country"
    return COUNTRY_NAMES.get(country.upper(), country.upper())
