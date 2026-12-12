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
