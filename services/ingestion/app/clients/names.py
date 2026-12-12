"""Name normalisation shared by the ASN-holder -> GLEIF matching."""

import re
import unicodedata

_NON_ALNUM = re.compile(r"[^0-9a-z]+")


def normalize(text: str) -> str:
    """Case-, accent- and punctuation-insensitive form used for exact comparison."""
    folded = unicodedata.normalize("NFKD", text).encode("ascii", "ignore").decode().casefold()
    return _NON_ALNUM.sub(" ", folded).strip()


_HANDLE = re.compile(r"[A-Za-z0-9_-]+")


def holder_candidates(holder: str) -> list[str]:
    """Legal-name candidates for an ASN holder, most specific first.

    Formats seen in RIPEstat: 'GOOGLE - Google LLC' (handle, dash, name) and
    'HETZNER-AS Hetzner Online GmbH' (handle, space, name). For the second form both the
    remainder and the whole string are candidates; matching stays exact so extras are harmless.
    """
    handle, sep, organisation = holder.partition(" - ")
    if sep:
        return [organisation.strip()]
    first, _, rest = holder.strip().partition(" ")
    if rest and _HANDLE.fullmatch(first):
        return [rest.strip(), holder.strip()]
    return [holder.strip()]
