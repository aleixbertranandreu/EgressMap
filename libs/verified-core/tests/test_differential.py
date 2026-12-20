"""Differential equivalence suite & benchmark: Python reference vs. Rattle x86-64 O3 binary.

Run via:
  python3 libs/verified-core/tests/test_differential.py
"""

from __future__ import annotations

import importlib.util
import ipaddress
import os
import random
import string
import sys
import time
from pathlib import Path

# Force Python reference implementations to run pure Python (never delegate back to Rattle)
os.environ["EGRESSMAP_USE_RATTLE"] = "0"

ROOT = Path(__file__).resolve().parents[3]
sys.path.insert(0, str(ROOT / "libs" / "verified-core" / "python"))
sys.path.insert(0, str(ROOT / "services" / "api"))
sys.path.insert(0, str(ROOT / "services" / "ingestion"))

from egressmap_verified import VerifiedCoreClient, is_available  # noqa: E402


def _load(name: str, path: Path):
    spec = importlib.util.spec_from_file_location(name, path)
    assert spec and spec.loader
    mod = importlib.util.module_from_spec(spec)
    sys.modules[name] = mod
    spec.loader.exec_module(mod)
    return mod


# Ensure services/api/app is importable for scoring.py's internal imports
regions = _load("app.domain.regions", ROOT / "services" / "api" / "app" / "domain" / "regions.py")
reputation = _load(
    "app.domain.reputation", ROOT / "services" / "api" / "app" / "domain" / "reputation.py"
)
scoring = _load("app.domain.scoring", ROOT / "services" / "api" / "app" / "domain" / "scoring.py")
ssrf = _load("ing_ssrf", ROOT / "services" / "ingestion" / "app" / "net" / "ssrf.py")
geo_hints = _load(
    "ing_geo_hints", ROOT / "services" / "ingestion" / "app" / "probe" / "geo_hints.py"
)


def test_ssrf_differential(client: VerifiedCoreClient) -> int:
    rng = random.Random(2026)  # noqa: S311
    edge_v4 = [
        "0.0.0.0", "0.255.255.255", "1.0.0.0", "1.1.1.1", "8.8.8.8",  # noqa: S104
        "10.0.0.0", "10.255.255.255", "100.63.255.255", "100.64.0.0",
        "100.127.255.255", "100.128.0.0", "127.0.0.1", "127.255.255.255",
        "169.253.255.255", "169.254.0.0", "169.254.169.254", "169.255.0.0",
        "172.15.255.255", "172.16.0.0", "172.31.255.255", "172.32.0.0",
        "192.0.0.0", "192.0.0.8", "192.0.0.9", "192.0.0.10", "192.0.0.11",
        "192.0.0.170", "192.0.0.171", "192.0.2.1", "192.168.0.1", "192.168.255.255",
        "198.17.255.255", "198.18.0.0", "198.19.255.255", "198.20.0.0",
        "198.51.100.1", "203.0.113.1", "223.255.255.255", "224.0.0.1",
        "239.255.255.255", "240.0.0.0", "255.255.255.255",
    ]
    random_v4 = [
        f"{rng.randint(0, 255)}.{rng.randint(0, 255)}.{rng.randint(0, 255)}.{rng.randint(0, 255)}"
        for _ in range(5000)
    ]
    edge_v6 = [
        "::", "::1", "::2", "::ffff:127.0.0.1", "::ffff:10.0.0.1", "::ffff:169.254.169.254",
        "::ffff:8.8.8.8", "::ffff:192.0.0.9", "64:ff9b:1::1", "64:ff9b::1",
        "100::1", "100:0:0:1::1", "2001:db8::1", "2001:0::1", "2001:1::1",
        "2001:1::2", "2001:1::3", "2001:3::1", "2001:4:112::1", "2001:20::1",
        "2001:2f::1", "2001:30::1", "2001:3f::1", "2001:40::1", "2001:200::1",
        "2002::1", "2a00:1450:4001:81b::200e", "3fff::1", "3fff:0fff::1",
        "3fff:1000::1", "fc00::1", "fdff::1", "fe00::1", "fe80::1", "febf::1",
        "fec0::1", "ff00::1", "ff02::1",
    ]
    random_v6 = [
        str(ipaddress.IPv6Address(rng.getrandbits(128))) for _ in range(1000)
    ]

    all_ips = edge_v4 + random_v4 + edge_v6 + random_v6
    cmds = []
    expected = []
    for s in all_ips:
        expected.append(ssrf.is_public_ip(s))
        ip = ipaddress.ip_address(s)
        if isinstance(ip, ipaddress.IPv4Address):
            a, b, c, d = ip.packed
            cmds.append(f"V4 {a} {b} {c} {d}")
        else:
            raw = ip.packed
            segs = [int.from_bytes(raw[i : i + 2], "big") for i in range(0, 16, 2)]
            cmds.append("V6 " + " ".join(str(x) for x in segs))

    got = [r == "1" for r in client.batch(cmds)]
    for s, exp, act in zip(all_ips, expected, got, strict=True):
        assert exp == act, f"SSRF mismatch for {s}: python={exp} rattle={act}"
    return len(all_ips)


def test_tiers_and_rtt_differential(client: VerifiedCoreClient) -> int:
    codes = [a + b for a in string.ascii_uppercase for b in string.ascii_uppercase]
    tier_cmds = [f"TIER {ord(c[0])} {ord(c[1])}" for c in codes]
    tier_map = {0: "eea", 1: "gdpr_adequate", 2: "transfer_framework", 3: "third_country"}
    got_tiers = [tier_map[int(r)] for r in client.batch(tier_cmds)]
    for c, got in zip(codes, got_tiers, strict=True):
        exp = regions.jurisdiction_tier(c)
        assert exp == got, f"Tier mismatch for {c}: python={exp} rattle={got}"

    rtt_samples = [0.0, 1.0, 12.5, 49.99, 50.0, 85.0]
    rtt_cmds = []
    rtt_meta = []
    for rtt in rtt_samples:
        for c in codes:
            rtt_cmds.append(f"RTT {round(rtt * 100)} {ord(c[0])} {ord(c[1])}")
            rtt_meta.append((rtt, c))
    got_rtt = [r == "1" for r in client.batch(rtt_cmds)]
    for (rtt, c), got in zip(rtt_meta, got_rtt, strict=True):
        exp = geo_hints.is_rtt_contradicting_country(rtt, c)
        assert exp == got, f"RTT mismatch for ({rtt}, {c}): python={exp} rattle={got}"
    return len(codes) + len(rtt_meta)


def test_scoring_differential(client: VerifiedCoreClient) -> int:
    # Exhaustive endpoint_score (4 phys * 2 known * 4 parent * 5 roles * 2 coherent = 320)
    tier_sample = {
        "eea": "ES",
        "gdpr_adequate": "CH",
        "transfer_framework": "US",
        "third_country": "CN",
    }
    roles = ["first_party", "public_academic", "cdn_infra", "third_party", "analytics_tracker"]
    count = 0
    for phys_cc in tier_sample.values():
        for p_known in (False, True):
            for par_cc in tier_sample.values():
                for role in roles:
                    for coh in (False, True):
                        exp = scoring.endpoint_score(
                            physical_country=phys_cc,
                            parent_country=par_cc if p_known else None,
                            parent_known=p_known,
                            role=role,
                            coherent=coh,
                        )
                        act = client.endpoint_score(
                            physical_country=phys_cc,
                            parent_country=par_cc if p_known else None,
                            parent_known=p_known,
                            role=role,
                            coherent=coh,
                        )
                        assert exp is not None and act is not None
                        assert abs(exp - act) < 1e-9, (
                            f"endpoint_score mismatch ({phys_cc},{p_known},{par_cc},{role},{coh}): "
                            f"python={exp} rattle={act}"
                        )
                        count += 1

    # Exhaustive consent_pillar_score grid (including cookieless CDN persisting counts)
    for pre in range(0, 6):
        for outcome in ("clicked", "no_banner", "failed", "not_attempted"):
            for ptot in range(0, 6):
                for ptrk in range(0, ptot + 1):
                    for pcdn in range(0, ptot - ptrk + 1):
                        for ht in (False, True):
                            exp = scoring.consent_pillar_score(
                                pre_cookie_third_parties=pre,
                                reject_outcome=outcome,
                                persisting_third_parties=ptot,
                                persisting_trackers=ptrk,
                                has_third_party_trackers=ht,
                                persisting_cdn_infra=pcdn,
                            )
                            act = client.consent_pillar_score(
                                pre_cookie_third_parties=pre,
                                reject_outcome=outcome,
                                persisting_third_parties=ptot,
                                persisting_trackers=ptrk,
                                has_third_party_trackers=ht,
                                persisting_cdn_infra=pcdn,
                            )
                            assert abs(exp - act) < 1e-6, (
                                f"consent mismatch ({pre},{outcome},{ptot},{ptrk},{pcdn},{ht}): "
                                f"python={exp} rattle={act}"
                            )
                            count += 1

    # Exhaustive grade thresholds (0..100)
    for s in range(0, 101):
        sc, gr = client.combine_pillars(
            fp_score=s / 100.0, tp_score=s / 100.0, consent_score=s / 100.0
        )
        assert sc == s and gr == scoring.grade(s), f"grade mismatch for {s}: got {(sc, gr)}"
        count += 1
    return count


def benchmark(client: VerifiedCoreClient) -> None:
    rng = random.Random(42)  # noqa: S311
    ips = [
        f"{rng.randint(0, 255)}.{rng.randint(0, 255)}.{rng.randint(0, 255)}.{rng.randint(0, 255)}"
        for _ in range(20_000)
    ]
    cmds = []
    for s in ips:
        a, b, c, d = ipaddress.IPv4Address(s).packed
        cmds.append(f"V4 {a} {b} {c} {d}")

    t0 = time.perf_counter()
    py_res = [ssrf.is_public_ip(s) for s in ips]
    t_py = (time.perf_counter() - t0) * 1000

    t0 = time.perf_counter()
    rt_res = [r == "1" for r in client.batch(cmds)]
    t_rt = (time.perf_counter() - t0) * 1000

    assert py_res == rt_res
    print(
        f"Benchmark (20,000 IPv4 anti-SSRF checks): "
        f"Python={t_py:.1f}ms | Rattle O3 batch={t_rt:.1f}ms ({t_py / t_rt:.2f}x)"
    )


def main() -> None:
    if not is_available():
        print("SKIP: Rattle binary not built yet. Run libs/verified-core/build.sh first.")
        sys.exit(2)
    client = VerifiedCoreClient()
    assert client.ping(), "PING failed"
    n1 = test_ssrf_differential(client)
    n2 = test_tiers_and_rtt_differential(client)
    n3 = test_scoring_differential(client)
    total = n1 + n2 + n3
    print(
        f"PASS: 100% differential parity across {total:,} test cases "
        f"(SSRF={n1}, Tiers+RTT={n2}, Scoring={n3})"
    )
    benchmark(client)


if __name__ == "__main__":
    main()
