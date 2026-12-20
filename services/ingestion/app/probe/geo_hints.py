"""Pure, zero-I/O network geolocation hints: CDN PoP headers, rDNS datacenter patterns, and RTT.

None of this calls an external API or uses a restricted dataset:
- IATA 3-letter airport codes are public civil-aviation identifiers emitted directly by CDNs
  (`cf-ray`, `x-amz-cf-pop`, `x-served-by`, `x-vercel-id`) to name the serving edge PoP.
- Reverse DNS PTR patterns follow public naming conventions of Google (`1e100.net`), AWS
  (`compute.amazonaws.com`), OVH, and Hetzner.
- Speed-of-light RTT guard catches obvious Anycast illusions where GeoLite2 maps a local European
  edge IP (responding in <50 ms from Europe) to an intercontinental registrant country (e.g. US).
"""

import importlib.util
import re
import sys
from collections.abc import Mapping
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path
from typing import Any


@dataclass(frozen=True, slots=True)
class GeoFix:
    country: str
    city: str
    lat: float
    lon: float
    code: str


# Public IATA airport / metro codes commonly returned in CDN edge headers and PTR records.
# Coordinates are (country, city, lat, lon).
_IATA_RAW: dict[str, tuple[str, str, float, float]] = {
    # Spain & Portugal
    "MAD": ("ES", "Madrid", 40.4168, -3.7038),
    "BCN": ("ES", "Barcelona", 41.3874, 2.1686),
    "VLC": ("ES", "Valencia", 39.4699, -0.3763),
    "BIO": ("ES", "Bilbao", 43.2630, -2.9350),
    "SVQ": ("ES", "Seville", 37.3891, -5.9845),
    "ZAZ": ("ES", "Zaragoza", 41.6488, -0.8891),
    "LIS": ("PT", "Lisbon", 38.7223, -9.1393),
    "OPO": ("PT", "Porto", 41.1579, -8.6291),
    # France & Benelux
    "CDG": ("FR", "Paris", 48.8566, 2.3522),
    "PAR": ("FR", "Paris", 48.8566, 2.3522),
    "MRS": ("FR", "Marseille", 43.2965, 5.3698),
    "LYS": ("FR", "Lyon", 45.7640, 4.8357),
    "BOD": ("FR", "Bordeaux", 44.8378, -0.5792),
    "TLS": ("FR", "Toulouse", 43.6047, 1.4442),
    "AMS": ("NL", "Amsterdam", 52.3676, 4.9041),
    "RTM": ("NL", "Rotterdam", 51.9244, 4.4777),
    "BRU": ("BE", "Brussels", 50.8503, 4.3517),
    "LUX": ("LU", "Luxembourg", 49.6116, 6.1319),
    # Germany, Switzerland & Austria
    "FRA": ("DE", "Frankfurt", 50.1109, 8.6821),
    "MUC": ("DE", "Munich", 48.1351, 11.5820),
    "HAM": ("DE", "Hamburg", 53.5511, 9.9937),
    "DUS": ("DE", "Dusseldorf", 51.2277, 6.7735),
    "BER": ("DE", "Berlin", 52.5200, 13.4050),
    "TXL": ("DE", "Berlin", 52.5200, 13.4050),
    "STR": ("DE", "Stuttgart", 48.7758, 9.1829),
    "NUE": ("DE", "Nuremberg", 49.4521, 11.0767),
    "ZRH": ("CH", "Zurich", 47.3769, 8.5417),
    "GVA": ("CH", "Geneva", 46.2044, 6.1432),
    "VIE": ("AT", "Vienna", 48.2082, 16.3738),
    # Italy
    "MIL": ("IT", "Milan", 45.4642, 9.1900),
    "MXP": ("IT", "Milan", 45.4642, 9.1900),
    "LIN": ("IT", "Milan", 45.4642, 9.1900),
    "ROM": ("IT", "Rome", 41.9028, 12.4964),
    "FCO": ("IT", "Rome", 41.9028, 12.4964),
    "PMO": ("IT", "Palermo", 38.1157, 13.3615),
    # UK & Ireland
    "LHR": ("GB", "London", 51.5074, -0.1278),
    "LON": ("GB", "London", 51.5074, -0.1278),
    "LGW": ("GB", "London", 51.5074, -0.1278),
    "MAN": ("GB", "Manchester", 53.4808, -2.2426),
    "EDI": ("GB", "Edinburgh", 55.9533, -3.1883),
    "DUB": ("IE", "Dublin", 53.3498, -6.2603),
    # Nordics & Baltics
    "CPH": ("DK", "Copenhagen", 55.6761, 12.5683),
    "ARN": ("SE", "Stockholm", 59.3293, 18.0686),
    "GOT": ("SE", "Gothenburg", 57.7089, 11.9746),
    "OSL": ("NO", "Oslo", 59.9139, 10.7522),
    "HEL": ("FI", "Helsinki", 60.1699, 24.9384),
    "TLL": ("EE", "Tallinn", 59.4370, 24.7536),
    "RIX": ("LV", "Riga", 56.9496, 24.1052),
    "VNO": ("LT", "Vilnius", 54.6872, 25.2797),
    "KEF": ("IS", "Reykjavik", 64.1466, -21.9426),
    # Central & Eastern Europe
    "WAW": ("PL", "Warsaw", 52.2297, 21.0122),
    "PRG": ("CZ", "Prague", 50.0755, 14.4378),
    "BUD": ("HU", "Budapest", 47.4979, 19.0402),
    "OTP": ("RO", "Bucharest", 44.4268, 26.1025),
    "SOF": ("BG", "Sofia", 42.6977, 23.3219),
    "ATH": ("GR", "Athens", 37.9838, 23.7275),
    "SKG": ("GR", "Thessaloniki", 40.6401, 22.9444),
    "ZAG": ("HR", "Zagreb", 45.8150, 15.9819),
    "LJU": ("SI", "Ljubljana", 46.0569, 14.5058),
    "BTS": ("SK", "Bratislava", 48.1486, 17.1077),
    "MLA": ("MT", "Valletta", 35.8989, 14.5146),
    "LCA": ("CY", "Larnaca", 34.9003, 33.6232),
    "IST": ("TR", "Istanbul", 41.0082, 28.9784),
    "BEG": ("RS", "Belgrade", 44.7866, 20.4489),
    "KBP": ("UA", "Kyiv", 50.4501, 30.5234),
    # North America
    "IAD": ("US", "Ashburn", 39.0438, -77.4874),
    "DCA": ("US", "Washington", 38.9072, -77.0369),
    "EWR": ("US", "Newark", 40.7357, -74.1724),
    "JFK": ("US", "New York", 40.7128, -74.0060),
    "LGA": ("US", "New York", 40.7128, -74.0060),
    "BOS": ("US", "Boston", 42.3601, -71.0589),
    "ORD": ("US", "Chicago", 41.8781, -87.6298),
    "DFW": ("US", "Dallas", 32.7767, -96.7970),
    "IAH": ("US", "Houston", 29.7604, -95.3698),
    "ATL": ("US", "Atlanta", 33.7490, -84.3880),
    "MIA": ("US", "Miami", 25.7617, -80.1918),
    "SEA": ("US", "Seattle", 47.6062, -122.3321),
    "SFO": ("US", "San Francisco", 37.7749, -122.4194),
    "SJC": ("US", "San Jose", 37.3382, -121.8863),
    "LAX": ("US", "Los Angeles", 34.0522, -118.2437),
    "DEN": ("US", "Denver", 39.7392, -104.9903),
    "PHX": ("US", "Phoenix", 33.4484, -112.0740),
    "MSP": ("US", "Minneapolis", 44.9778, -93.2650),
    "DTW": ("US", "Detroit", 42.3314, -83.0458),
    "CLT": ("US", "Charlotte", 35.2271, -80.8431),
    "PDX": ("US", "Portland", 45.5152, -122.6784),
    "YYZ": ("CA", "Toronto", 43.6532, -79.3832),
    "YUL": ("CA", "Montreal", 45.5017, -73.5673),
    "YVR": ("CA", "Vancouver", 49.2827, -123.1207),
    "MEX": ("MX", "Mexico City", 19.4326, -99.1332),
    # South America
    "GRU": ("BR", "Sao Paulo", -23.5505, -46.6333),
    "GIG": ("BR", "Rio de Janeiro", -22.9068, -43.1729),
    "EZE": ("AR", "Buenos Aires", -34.6037, -58.3816),
    "SCL": ("CL", "Santiago", -33.4489, -70.6693),
    "BOG": ("CO", "Bogota", 4.7110, -74.0721),
    "LIM": ("PE", "Lima", -12.0464, -77.0428),
    # Asia-Pacific & Middle East & Africa
    "NRT": ("JP", "Tokyo", 35.6762, 139.6503),
    "HND": ("JP", "Tokyo", 35.6762, 139.6503),
    "KIX": ("JP", "Osaka", 34.6937, 135.5023),
    "ICN": ("KR", "Seoul", 37.5665, 126.9780),
    "SIN": ("SG", "Singapore", 1.3521, 103.8198),
    "HKG": ("HK", "Hong Kong", 22.3193, 114.1694),
    "TPE": ("TW", "Taipei", 25.0330, 121.5654),
    "SYD": ("AU", "Sydney", -33.8688, 151.2093),
    "MEL": ("AU", "Melbourne", -37.8136, 144.9631),
    "AKL": ("NZ", "Auckland", -36.8485, 174.7633),
    "BOM": ("IN", "Mumbai", 19.0760, 72.8777),
    "DEL": ("IN", "New Delhi", 28.6139, 77.2090),
    "MAA": ("IN", "Chennai", 13.0827, 80.2707),
    "DXB": ("AE", "Dubai", 25.2048, 55.2708),
    "DOH": ("QA", "Doha", 25.2854, 51.5310),
    "TLV": ("IL", "Tel Aviv", 32.0853, 34.7818),
    "JNB": ("ZA", "Johannesburg", -26.2041, 28.0473),
    "CPT": ("ZA", "Cape Town", -33.9249, 18.4241),
    "CAI": ("EG", "Cairo", 30.0444, 31.2357),
}

# Cloud provider region and datacenter tokens found in rDNS PTRs.
_CLOUD_REGION_RAW: dict[str, tuple[str, str, float, float]] = {
    # AWS regions
    "eu-central-1": ("DE", "Frankfurt", 50.1109, 8.6821),
    "eu-central-2": ("CH", "Zurich", 47.3769, 8.5417),
    "eu-west-1": ("IE", "Dublin", 53.3498, -6.2603),
    "eu-west-2": ("GB", "London", 51.5074, -0.1278),
    "eu-west-3": ("FR", "Paris", 48.8566, 2.3522),
    "eu-north-1": ("SE", "Stockholm", 59.3293, 18.0686),
    "eu-south-1": ("IT", "Milan", 45.4642, 9.1900),
    "eu-south-2": ("ES", "Zaragoza", 41.6488, -0.8891),
    "us-east-1": ("US", "Ashburn", 39.0438, -77.4874),
    "us-east-2": ("US", "Columbus", 39.9612, -82.9988),
    "us-west-1": ("US", "San Jose", 37.3382, -121.8863),
    "us-west-2": ("US", "Boardman", 45.8399, -119.7006),
    "ca-central-1": ("CA", "Montreal", 45.5017, -73.5673),
    "ap-northeast-1": ("JP", "Tokyo", 35.6762, 139.6503),
    "ap-northeast-2": ("KR", "Seoul", 37.5665, 126.9780),
    "ap-southeast-1": ("SG", "Singapore", 1.3521, 103.8198),
    "ap-southeast-2": ("AU", "Sydney", -33.8688, 151.2093),
    "sa-east-1": ("BR", "Sao Paulo", -23.5505, -46.6333),
    # OVH datacenters
    "ovh:rbx": ("FR", "Roubaix", 50.6942, 3.1746),
    "ovh:gra": ("FR", "Gravelines", 50.9866, 2.1282),
    "ovh:sbg": ("FR", "Strasbourg", 48.5734, 7.7521),
    "ovh:lim": ("DE", "Limburg", 50.3883, 8.0620),
    "ovh:waw": ("PL", "Warsaw", 52.2297, 21.0122),
    "ovh:eri": ("GB", "London", 51.5074, -0.1278),
    "ovh:bhs": ("CA", "Beauharnois", 45.3167, -73.8667),
    # Hetzner datacenters
    "hetzner:fsn": ("DE", "Falkenstein", 50.4779, 12.3709),
    "hetzner:nbg": ("DE", "Nuremberg", 49.4521, 11.0767),
    "hetzner:hel": ("FI", "Helsinki", 60.1699, 24.9384),
    "hetzner:ash": ("US", "Ashburn", 39.0438, -77.4874),
    "hetzner:hil": ("US", "Hillsboro", 45.5229, -122.9898),
    # BunnyCDN edge zones (e.g. BunnyCDN-ES1-1042)
    "bunny:es": ("ES", "Madrid", 40.4168, -3.7038),
    "bunny:de": ("DE", "Frankfurt", 50.1109, 8.6821),
    "bunny:fr": ("FR", "Paris", 48.8566, 2.3522),
    "bunny:nl": ("NL", "Amsterdam", 52.3676, 4.9041),
    "bunny:uk": ("GB", "London", 51.5074, -0.1278),
    "bunny:it": ("IT", "Milan", 45.4642, 9.1900),
    "bunny:se": ("SE", "Stockholm", 59.3293, 18.0686),
    "bunny:pl": ("PL", "Warsaw", 52.2297, 21.0122),
}

# Countries whose minimum physical fiber RTT from Western/Central Europe exceeds 50 ms.
# Even at the vacuum speed of light (~300 km/ms; ~200 km/ms in glass fiber -> 100 km/ms RTT),
# a 50 ms RTT caps distance at <=5,000 km (~3,500 km real routing), making transatlantic or
# trans-Eurasian routes physically impossible.
_INTERCONTINENTAL_FROM_EU = frozenset(
    {
        "AR",
        "AU",
        "BR",
        "CA",
        "CL",
        "CN",
        "CO",
        "HK",
        "ID",
        "IN",
        "JP",
        "KR",
        "MX",
        "MY",
        "NZ",
        "PE",
        "PH",
        "SG",
        "TH",
        "TW",
        "US",
        "VN",
        "ZA",
    }
)

# Conservative speed-of-light RTT ceiling (ms) below which an EU probe cannot hit US/APAC.
EU_RTT_INTERCONTINENTAL_MIN_MS = 50.0

_CF_RAY_RE = re.compile(r"^[0-9a-f]+-([A-Za-z]{3})$")
_AMZ_POP_RE = re.compile(r"^([A-Za-z]{3})\d")
_FASTLY_POP_RE = re.compile(r"cache-[a-z0-9-]+-([A-Za-z]{3})(?:\b|,|$)")
_VERCEL_POP_RE = re.compile(r"(?:^|::)([a-z]{3})\d+::")
_BUNNY_SERVER_RE = re.compile(r"BunnyCDN-([A-Za-z]{2})\d*", re.IGNORECASE)
_GOOGLE_RDNS_RE = re.compile(r"^([a-z]{3})\d+s\d+-in-[a-z0-9]+\.1e100\.net\.?$")
_AWS_RDNS_RE = re.compile(r"\.([a-z]{2}-[a-z]+-\d)\.compute\.amazonaws\.com\.?$")
_OVH_RDNS_RE = re.compile(r"(?:^|[.-])(rbx|gra|sbg|lim|waw|eri|bhs)\d*(?:[.-].*)?\.ovh\.net\.?$")
_HETZNER_RDNS_RE = re.compile(
    r"(?:^|[.-])(fsn|nbg|hel|ash|hil)\d*(?:[.-].*)?\.(?:your-server\.de|hetzner\.com)\.?$"
)


def resolve_pop_code(code: str | None) -> GeoFix | None:
    """Resolve a known IATA or provider PoP token to verified coordinates."""
    if not code:
        return None
    token = code.strip()
    upper = token.upper()
    if upper in _IATA_RAW:
        country, city, lat, lon = _IATA_RAW[upper]
        return GeoFix(country=country, city=city, lat=lat, lon=lon, code=upper)
    lower = token.lower()
    if lower in _CLOUD_REGION_RAW:
        country, city, lat, lon = _CLOUD_REGION_RAW[lower]
        return GeoFix(country=country, city=city, lat=lat, lon=lon, code=lower)
    return None


def extract_pop_from_headers(headers: Mapping[str, str]) -> str | None:
    """Extract a verifiable CDN edge PoP token from HTTP response headers."""
    if not headers:
        return None
    low = {k.lower(): v.strip() for k, v in headers.items() if v}

    # 1. Cloudflare: `cf-ray: 8f123abc98765432-MAD`
    if (cf_ray := low.get("cf-ray")) and (m := _CF_RAY_RE.match(cf_ray)):
        code = m.group(1).upper()
        if code in _IATA_RAW:
            return code

    # 2. AWS CloudFront: `x-amz-cf-pop: MAD53-P2`
    if (amz_pop := low.get("x-amz-cf-pop")) and (m := _AMZ_POP_RE.match(amz_pop)):
        code = m.group(1).upper()
        if code in _IATA_RAW:
            return code

    # 3. Fastly: `x-served-by: cache-mad22045-MAD` (may be comma-separated; last is edge PoP)
    if served_by := low.get("x-served-by"):
        matches = _FASTLY_POP_RE.findall(served_by)
        for candidate in reversed(matches):
            code = candidate.upper()
            if code in _IATA_RAW:
                return code

    # 4. Vercel Edge: `x-vercel-id: mad1::iad1::abcde-1234` (first region is edge PoP)
    if (vercel_id := low.get("x-vercel-id")) and (m := _VERCEL_POP_RE.search(vercel_id.lower())):
        code = m.group(1).upper()
        if code in _IATA_RAW:
            return code

    # 5. Generic explicit PoP headers (`x-edge-location`, `x-fastly-pop`, `x-cdn-pop`)
    for header_name in ("x-edge-location", "x-fastly-pop", "x-cdn-pop"):
        if val := low.get(header_name):
            token = re.split(r"[^A-Za-z]", val.strip())[0].upper()
            if len(token) == 3 and token in _IATA_RAW:
                return token

    # 6. BunnyCDN: `server: BunnyCDN-ES1-1042`
    if (server := low.get("server")) and (m := _BUNNY_SERVER_RE.search(server)):
        key = f"bunny:{m.group(1).lower()}"
        if key in _CLOUD_REGION_RAW:
            return key

    return None


def extract_geo_from_rdns(hostname: str | None) -> GeoFix | None:
    """Derive a physical datacenter fix from well-known ISP/cloud reverse DNS PTR conventions."""
    if not hostname:
        return None
    host = hostname.strip().lower().rstrip(".")
    if not host:
        return None

    # Google Anycast / GFE: `mad07s25-in-f14.1e100.net`
    if m := _GOOGLE_RDNS_RE.match(host):
        return resolve_pop_code(m.group(1).upper())

    # AWS EC2 / CloudFront origin: `ec2-18-192-1-2.eu-central-1.compute.amazonaws.com`
    if m := _AWS_RDNS_RE.search(host):
        return resolve_pop_code(m.group(1))

    # OVHcloud PTRs
    if m := _OVH_RDNS_RE.search(host):
        return resolve_pop_code(f"ovh:{m.group(1)}")

    # Hetzner PTRs
    if m := _HETZNER_RDNS_RE.search(host):
        return resolve_pop_code(f"hetzner:{m.group(1)}")

    return None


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


def is_rtt_contradicting_country(rtt_ms: float | None, country: str | None) -> bool:
    """True when TCP RTT from an EU probe makes a claimed intercontinental location impossible."""
    if rtt_ms is None or rtt_ms <= 0 or not country:
        return False
    mod = _verified_module()
    if mod is not None and (client := mod.get_client()) is not None:
        return bool(client.is_rtt_contradicting_country(rtt_ms, country))
    return rtt_ms < EU_RTT_INTERCONTINENTAL_MIN_MS and country.upper() in _INTERCONTINENTAL_FROM_EU
