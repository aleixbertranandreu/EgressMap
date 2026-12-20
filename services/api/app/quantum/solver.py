"""Module F: Quantum QAOA Max-Cut solver (Qiskit 2.6+ Primitives V2 + SciPy local optimizer).

Formulates infrastructure diversification across 4..10 monitored domains as a weighted Max-Cut
problem where edge weights are Jaccard infrastructure dissimilarity over observed third-party
ASNs and GLEIF ultimate legal parents:

    w_ij = 1 - |S_i ∩ S_j| / |S_i ∪ S_j|

Parameter optimization ALWAYS runs locally via StatevectorEstimator + COBYLA; sampling runs
on StatevectorSampler by default (ENABLE_IBM_QUANTUM=false) with exact brute-force verification.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from typing import Any, cast

import numpy as np
from qiskit.circuit.library import qaoa_ansatz
from qiskit.primitives import StatevectorEstimator, StatevectorSampler
from qiskit.quantum_info import SparsePauliOp
from scipy.optimize import minimize


@dataclass(frozen=True, slots=True)
class EdgeDetail:
    source: str
    target: str
    dissimilarity: float
    shared_providers: list[str]


@dataclass(frozen=True, slots=True)
class QaoaResult:
    backend: str
    domains: list[str]
    group_a: list[str]
    group_b: list[str]
    exact_group_a: list[str]
    exact_group_b: list[str]
    qaoa_cut_value: float
    exact_optimum: float
    approximation_ratio: float
    depth: int
    shots: int
    degraded_to_simulator: bool
    degradation_reason: str | None
    execution_time_seconds: float
    edges: list[EdgeDetail]
    interpretation: str


def build_dissimilarity_graph(
    domains: list[str], signatures: dict[str, set[str]]
) -> tuple[list[tuple[int, int, float]], list[EdgeDetail]]:
    """Build weighted undirected dissimilarity graph over `domains`."""
    edges: list[tuple[int, int, float]] = []
    details: list[EdgeDetail] = []
    n = len(domains)
    for i in range(n):
        si = signatures.get(domains[i], set())
        for j in range(i + 1, n):
            sj = signatures.get(domains[j], set())
            union = si | sj
            inter = si & sj
            weight = 1.0 if not union else round(1.0 - (len(inter) / len(union)), 4)
            edges.append((i, j, weight))
            details.append(
                EdgeDetail(
                    source=domains[i],
                    target=domains[j],
                    dissimilarity=weight,
                    shared_providers=sorted(inter),
                )
            )
    return edges, details


def cut_weight(bitmask: int, edges: list[tuple[int, int, float]]) -> float:
    total = 0.0
    for i, j, w in edges:
        if ((bitmask >> i) & 1) != ((bitmask >> j) & 1):
            total += w
    return round(total, 4)


def exact_max_cut(
    n: int, edges: list[tuple[int, int, float]]
) -> tuple[float, list[int], list[int]]:
    """Deterministic classical optimum over all 2^(n-1) non-symmetric bipartitions."""
    best_val = -1.0
    best_mask = 0
    # Fix node 0 in Group A (bit 0 = 0) to break symmetry
    for mask in range(0, 1 << n, 2):
        val = cut_weight(mask, edges)
        if val > best_val:
            best_val = val
            best_mask = mask
    group_a = [i for i in range(n) if ((best_mask >> i) & 1) == 0]
    group_b = [i for i in range(n) if ((best_mask >> i) & 1) == 1]
    return round(max(0.0, best_val), 4), group_a, group_b


def _cost_hamiltonian(n: int, edges: list[tuple[int, int, float]]) -> SparsePauliOp:
    """Ising Hamiltonian H_C = sum_{(i,j)} 0.5 * w_ij * Z_i Z_j (minimizing <H_C> maximizes cut)."""
    terms: list[tuple[str, float]] = []
    for i, j, w in edges:
        if w <= 0:
            continue
        # Qiskit Pauli strings are little-endian (rightmost character = qubit 0)
        chars = ["I"] * n
        chars[n - 1 - i] = "Z"
        chars[n - 1 - j] = "Z"
        terms.append(("".join(chars), 0.5 * w))
    if not terms:
        terms.append(("I" * n, 0.0))
    return SparsePauliOp.from_list(terms)


def _partition_from_bitstring(
    bitstring: str, domains: list[str]
) -> tuple[int, list[str], list[str]]:
    """Decode Qiskit little-endian bitstring into bitmask and (group_a, group_b)."""
    n = len(domains)
    mask = 0
    for i in range(n):
        bit = int(bitstring[n - 1 - i])
        if bit:
            mask |= 1 << i
    # Canonicalize so domains[0] is always in Group A
    if mask & 1:
        mask ^= (1 << n) - 1
    group_a = [domains[i] for i in range(n) if ((mask >> i) & 1) == 0]
    group_b = [domains[i] for i in range(n) if ((mask >> i) & 1) == 1]
    return mask, group_a, group_b


def solve_qaoa_max_cut(
    domains: list[str],
    signatures: dict[str, set[str]],
    *,
    depth: int = 1,
    shots: int = 2048,
    seed: int = 42,
    degraded_to_simulator: bool = False,
    degradation_reason: str | None = None,
) -> QaoaResult:
    """Solve infrastructure-dissimilarity Max-Cut with Qiskit 2.6 QAOA + exact verification."""
    t0 = time.perf_counter()
    n = len(domains)
    edges, edge_details = build_dissimilarity_graph(domains, signatures)
    exact_opt, exact_a_idx, exact_b_idx = exact_max_cut(n, edges)

    hamiltonian = _cost_hamiltonian(n, edges)
    ansatz = qaoa_ansatz(hamiltonian, reps=depth)

    # 1. Local variational parameter optimization (COBYLA on exact StatevectorEstimator)
    estimator = StatevectorEstimator()
    x0 = np.array([0.4 + 0.15 * k for k in range(ansatz.num_parameters)], dtype=float)

    def objective(params: np.ndarray) -> float:
        bound = ansatz.assign_parameters(params)
        res = estimator.run([(bound, hamiltonian)]).result()[0]
        return float(cast(Any, res.data).evs)

    opt = minimize(objective, x0, method="COBYLA", options={"maxiter": 60 if depth == 1 else 90})

    # 2. Sample the optimized QAOA circuit via Primitives V2 StatevectorSampler
    measured = ansatz.assign_parameters(opt.x)
    measured.measure_all()
    sampler = StatevectorSampler(seed=seed)
    sample_res = sampler.run([measured], shots=shots).result()[0]
    counts: dict[str, int] = cast(Any, sample_res.data).meas.get_counts()

    # Evaluate the top-10 most frequently sampled bitstrings and pick best observed cut
    top_bitstrings = sorted(counts.items(), key=lambda kv: -kv[1])[:10]
    best_qaoa_cut = -1.0
    best_a: list[str] = []
    best_b: list[str] = []
    for bits, _freq in top_bitstrings:
        mask, ga, gb = _partition_from_bitstring(bits, domains)
        val = cut_weight(mask, edges)
        if val > best_qaoa_cut:
            best_qaoa_cut = val
            best_a, best_b = ga, gb

    ratio = 1.0 if exact_opt == 0 else round(min(1.0, best_qaoa_cut / exact_opt), 4)
    elapsed = round(time.perf_counter() - t0, 3)

    exact_a = [domains[i] for i in exact_a_idx]
    exact_b = [domains[i] for i in exact_b_idx]
    interpretation = (
        f"QAOA (p={depth}, {shots} shots) partitioned {n} domains into Group A "
        f"({', '.join(best_a)}) and Group B ({', '.join(best_b)}), achieving a cross-group "
        f"infrastructure dissimilarity cut of {best_qaoa_cut:.2f} vs. classical exact optimum "
        f"{exact_opt:.2f} (approximation ratio {ratio * 100:.1f}%). Domains in opposite groups "
        f"share minimal third-party ASNs and corporate parents."
    )

    return QaoaResult(
        backend="qiskit_statevector_simulator",
        domains=domains,
        group_a=best_a,
        group_b=best_b,
        exact_group_a=exact_a,
        exact_group_b=exact_b,
        qaoa_cut_value=round(best_qaoa_cut, 4),
        exact_optimum=exact_opt,
        approximation_ratio=ratio,
        depth=depth,
        shots=shots,
        degraded_to_simulator=degraded_to_simulator,
        degradation_reason=degradation_reason,
        execution_time_seconds=elapsed,
        edges=edge_details,
        interpretation=interpretation,
    )
