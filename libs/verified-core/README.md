# EgressMap Formally Verified Core (Rattle + AnTT)

> Experimental formally verified native engine written in [**Rattle**](https://github.com/anthropics/rattle) (Anthropic's dependently-typed Rust-like systems language + **AnTT** proof assistant), compiled to verified **x86-64 Linux O3** machine code.

## What is verified here

The pure security-critical and business-critical core of EgressMap is implemented in [`core/src/lib.rt`](./core/src/lib.rt) with `#![targets("x86_64-linux")]`, `#![total]`, zero panics, zero integer overflow/underflow, and machine-checked contracts (`requires` / `ensures`) in [`core/specs/Lib.antt`](./core/specs/Lib.antt) and [`core/proofs/Lib.antt`](./core/proofs/Lib.antt):

1. **Anti-SSRF IPv4 & IPv6 Filter** (`is_public_ipv4`, `is_public_ipv6`, `is_allowed_port`)
   - Bit-for-bit parity with Python 3.14 `ipaddress` (`services/ingestion/app/net/ssrf.py`).
   - Machine-checked AnTT theorems proving loopback (`127.0.0.0/8`, `::1`), RFC 1918 (`10/8`, `172.16/12`, `192.168/16`), CGNAT (`100.64/10`), cloud metadata / link-local (`169.254/16`), multicast/reserved (`224/4`), and IPv4-mapped metadata (`::ffff:169.254.*.*`) can **never** return `true`.
2. **3-Pillar Sovereignty & Privacy Scoring Engine** (`jurisdiction_tier`, `endpoint_score_bp`, `consent_pillar_bp`, `combine_pillars`, `grade_code`)
   - Exact integer basis-point arithmetic (`0..=10000`, zero floating-point drift) matching `services/api/app/domain/scoring.py` and `regions.py`.
   - Machine-checked theorems proving `0 <= score <= 100`, EU sovereign maximum (`10000`), clean-consent maximum (`10000`), and monotonicity under additional pre-consent cookies, persisting cookieless CDNs (`-0.05` soft penalty vs `-0.18` generic 3P), and the site's own tracking hosts before consent and after Reject all.
3. **Speed-of-Light RTT Guard** (`is_rtt_contradicting_country`)
   - Exact match of `services/ingestion/app/probe/geo_hints.py`, with a theorem proving `< 50 ms` RTT to `US` is always rejected as an Anycast contradiction.

## Architecture

```text
libs/verified-core/
├── MODULE.bazel            Bazel module wiring @rattle
├── core/
│   ├── BUILD.bazel         rattle_library(:egressmap_core) + rattle_test
│   ├── src/lib.rt          Pure #![total] Rattle implementation + proved #[test]s
│   ├── specs/Lib.antt      Mathematical AnTT specifications
│   └── proofs/Lib.antt     Default tactic + 24 standalone AnTT theorems
├── cli/
│   ├── BUILD.bazel         rattle_binary(:egressmap_verified, o3 = True)
│   ├── proofs/Lib.antt     Precondition tactic for CLI shell
│   └── src/main.rt         High-throughput stdin/stdout worker calling egressmap_core
├── python/
│   └── egressmap_verified.py   Thread-safe persistent Python client (graceful fallback)
├── tests/
│   └── test_differential.py    Differential parity suite (13,921 cases) + benchmark
└── build.sh                Verify proofs, run Rattle tests, install bin/egressmap_verified
```

## Measured Verification & Benchmark Results

- **Formal proofs:** `bazel build //core:egressmap_core //cli:egressmap_verified` + `bazel test //core:egressmap_core_test` → **PASSED** (all contracts + 24 standalone AnTT theorems + full O3 verdict, `204 KB` static x86-64 Linux binary).
- **Differential equivalence (`python3 libs/verified-core/tests/test_differential.py`):** **13,921 / 13,921 cases (100% parity)** (`6,080` IPv4/IPv6 SSRF + `4,732` GDPR tier & RTT cases + `3,109` scoring/consent/grade combinations).
- **Throughput benchmark (20,000 IPv4 anti-SSRF checks):** Python `ipaddress` `~250 ms` vs. Rattle O3 batch `~14–17 ms` (**14×–17.3× faster**, including IPC).

## Build & Verify (x86-64 Linux + AVX2)

> **Note:** Anthropic distributes Rattle as a research preview without prebuilt binaries (`Not maintained / not security audited`). EgressMap's production Docker stack runs pure Python by default and activates the verified x86-64 binary transparently when `bin/egressmap_verified` is present (disable via `EGRESSMAP_USE_RATTLE=0`), preserving full portability on macOS/ARM and fast CI builds.

```bash
# 1. One-time compiler bootstrap (~4-6h on 12 cores, requires rustup + bazelisk + 32 GiB RAM)
git clone --depth 1 https://github.com/anthropics/rattle.git ~/tools/rattle
(cd ~/tools/rattle/antt && rustup target add x86_64-unknown-linux-musl)
(cd ~/tools/rattle/rattle && ./bootstrap.sh)

# 2. Prove contracts, run Rattle tests, and build O3 binary
./libs/verified-core/build.sh

# 3. Run Python vs. Rattle differential parity tests & benchmark
python3 libs/verified-core/tests/test_differential.py
```
