"""Editorial inputs: the monitored sites and the verified ASN-holder legal-name aliases.

These files are *inputs* (which sites to watch, and which legal name GLEIF knows an operator
by). They never contain results: jurisdictions, LEIs and locations always come from the APIs.
"""

import json
from pathlib import Path

DATA_DIR = Path(__file__).resolve().parents[2] / "data"


def load_watchlist(path: Path = DATA_DIR / "watchlist.json") -> list[dict[str, str]]:
    return [
        {"domain": e["domain"].lower(), "sector": e["sector"]} for e in json.loads(path.read_text())
    ]


def load_aliases(path: Path = DATA_DIR / "holder_aliases.json") -> dict[str, str]:
    """normalised ASN-holder organisation -> legal name to search in GLEIF."""
    return {k: v for k, v in json.loads(path.read_text()).items() if not k.startswith("_")}


def load_public_eu_operators(
    path: Path = DATA_DIR / "public_eu_operators.json",
) -> dict[str, tuple[str, str]]:
    """normalised EEA public/academic ASN operator -> (verified display name, ISO-2 country)."""
    if not path.exists():
        return {}
    raw = json.loads(path.read_text())
    return {
        k: (str(v["name"]), str(v["country"]).upper())
        for k, v in raw.items()
        if not k.startswith("_")
    }
