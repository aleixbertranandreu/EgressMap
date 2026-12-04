---
name: egressmap-quantum-qaoa
description: >-
  Quantum job service skill for EgressMap Module F (Qiskit 2.6+ and qiskit-ibm-runtime 0.52+):
  infrastructure-dissimilarity Max-Cut formulation, QAOA depth 1-2 hybrid local-optimizer loop,
  exact brute-force verification, async CockroachDB job lifecycle, and safe IBM Quantum fallback.
  Use whenever implementing or testing quantum endpoints or QAOA solvers.
---

# EgressMap Quantum Job Service (Module F — Qiskit 2.6+ QAOA Max-Cut)

Always query `context7` for **Qiskit 2.6+** and **`qiskit-ibm-runtime`** Primitives V2 (`SamplerV2`, `EstimatorV2`, `generate_preset_pass_manager`) before writing quantum code — Qiskit 2.x removed legacy `execute()`, `BackendV1`, and Primitives V1 APIs.

## 1. Domain Problem Formulation (Infrastructure Diversification Max-Cut)

- Input: `4 <= N <= 10` monitored domains or infrastructure providers from CockroachDB (plus optional date window).
- For each node $i$, extract its dependency signature $S_i$ = union of observed third-party ASNs and GLEIF Ultimate Parent LEIs.
- Build an undirected weighted graph $G = (V, E, w)$ where edge weight is **infrastructure dissimilarity**:
  $$w_{ij} = 1 - \frac{|S_i \cap S_j|}{|S_i \cup S_j|}$$
  (with $w_{ij} = 1.0$ if both sets are empty or disjoint).
- **Max-Cut goal:** Partition the $N$ nodes into two maximally independent groups $(A, B)$ so total cross-group dissimilarity is maximized — identifying resilient vendor/domain pairs with minimal shared single points of failure.

## 2. Exact Classical Baseline (Brute Force)

- Because $N \le 10$, there are at most $2^{N-1} \le 512$ distinct bipartitions (at most $2^{10} = 1,024$ bitstrings).
- Always compute the **exact classical optimum** `exact_cut_value` and `exact_groups` deterministically in milliseconds.
- Compute the **approximation ratio**: `approximation_ratio = quantum_cut_value / exact_cut_value` (handle `exact_cut_value == 0` gracefully as `1.0`).

## 3. Hybrid QAOA Pipeline (Qiskit 2.6+ Primitives V2)

1. Encode the Max-Cut cost Hamiltonian as a `SparsePauliOp` over $N$ qubits.
2. Construct the QAOA ansatz (`qaoa_ansatz` / explicit cost + mixer layers) with configurable depth `p ∈ {1, 2}` (default `p = 1`).
3. **Local Parameter Optimization (ALWAYS local — NEVER run the optimization loop against IBM hardware):**
   - Optimize variational parameters $(\vec{\gamma}, \vec{\beta})$ using SciPy (`COBYLA` / `Powell`) on a local statevector/simulator estimator (`StatevectorEstimator`).
4. **Final Sampling:**
   - Default (`ENABLE_IBM_QUANTUM=false`): sample the optimized circuit locally with `StatevectorSampler` (`shots <= 4000`, e.g. `2048`).
   - Optional hardware (`ENABLE_IBM_QUANTUM=true` + valid `IBM_QUANTUM_TOKEN` & `IBM_QUANTUM_INSTANCE`): transpile with `generate_preset_pass_manager(optimization_level=3, backend=backend)` and submit **one** final `SamplerV2` job (`shots <= 4000`), persisting `ibm_job_id` in CockroachDB so API restarts never lose track of it.
5. **Hard Safety Caps & Graceful Degradation:**
   - Track total hardware jobs sent in CockroachDB and refuse to exceed **5 hardware jobs total** across the project, automatically degrading to local simulator with `degraded_to_simulator: true` and `degradation_reason`.
   - If IBM Quantum is unreachable, quota is exhausted, or queue exceeds `QUANTUM_HARDWARE_TIMEOUT_SECONDS`, complete on local simulator and record `backend_used`, `queue_time_seconds`, `execution_time_seconds`, and `shots`.

## 4. Async API Contract (`services/api`)

- `POST /quantum/jobs` (Admin or tightly rate-limited user): validates `4 <= len(items) <= 10`, persists row (`status="queued"`), schedules background worker task, returns **`202 Accepted`** with `job_id` immediately (never blocks HTTP).
- `GET /quantum/jobs/{job_id}`: returns status (`queued`, `running`, `done`, `failed`), graph summary, `groups`, `cut_value`, `exact_cut_value`, `approximation_ratio`, `backend_used`, `degraded_to_simulator`, `shots`, `queue_time_seconds`, `execution_time_seconds`, and domain interpretation.
- Never leak `IBM_QUANTUM_TOKEN` or `IBM_QUANTUM_INSTANCE` in logs, error payloads, or API responses.
