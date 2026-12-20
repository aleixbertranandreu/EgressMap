"""Module F tests: infrastructure dissimilarity graph, exact Max-Cut, QAOA depth 1-2, schemas."""

import pytest
from pydantic import ValidationError

from app.quantum.solver import build_dissimilarity_graph, exact_max_cut, solve_qaoa_max_cut
from app.schemas.quantum import QuantumJobCreate


def test_dissimilarity_graph_and_exact_max_cut():
    domains = ["a.eu", "b.eu", "c.us", "d.us"]
    sigs = {
        "a.eu": {"AS1", "ORG:EUCloud"},
        "b.eu": {"AS1", "ORG:EUCloud"},
        "c.us": {"AS2", "ORG:USCloud"},
        "d.us": {"AS2", "ORG:USCloud"},
    }
    edges, details = build_dissimilarity_graph(domains, sigs)
    assert len(edges) == 6
    assert len(details) == 6
    opt, ga, gb = exact_max_cut(4, edges)
    # Separating {a,b} from {c,d} cuts all 4 cross-edges of weight 1.0 -> exact optimum = 4.0
    assert opt == pytest.approx(4.0)
    assert ({domains[i] for i in ga}, {domains[i] for i in gb}) in (
        ({"a.eu", "b.eu"}, {"c.us", "d.us"}),
        ({"c.us", "d.us"}, {"a.eu", "b.eu"}),
    )


def test_qaoa_solver_achieves_high_approximation_ratio_on_bipartite_clusters():
    domains = ["udl.cat", "gencat.cat", "elpais.com", "marca.com"]
    sigs = {
        "udl.cat": {"AS766", "ORG:Red.es"},
        "gencat.cat": {"AS766", "ORG:Red.es"},
        "elpais.com": {"AS13335", "ORG:Cloudflare", "ORG:Alphabet"},
        "marca.com": {"AS13335", "ORG:Cloudflare", "ORG:Alphabet"},
    }
    res = solve_qaoa_max_cut(domains, sigs, depth=1, shots=1024, seed=42)
    assert res.backend == "qiskit_statevector_simulator"
    assert res.exact_optimum == pytest.approx(4.0)
    assert res.qaoa_cut_value >= 3.5
    assert 0.85 <= res.approximation_ratio <= 1.0
    assert set(res.group_a) | set(res.group_b) == set(domains)
    assert not (set(res.group_a) & set(res.group_b))
    assert res.degraded_to_simulator is False


def test_qaoa_depth_2_and_degradation_metadata():
    domains = ["s1.eu", "s2.eu", "s3.eu", "s4.eu", "s5.eu"]
    sigs = {
        "s1.eu": {"AS1"},
        "s2.eu": {"AS1", "AS2"},
        "s3.eu": {"AS2", "AS3"},
        "s4.eu": {"AS3", "AS4"},
        "s5.eu": {"AS4"},
    }
    res = solve_qaoa_max_cut(
        domains,
        sigs,
        depth=2,
        shots=512,
        seed=7,
        degraded_to_simulator=True,
        degradation_reason="IBM hardware cap reached",
    )
    assert res.depth == 2
    assert res.shots == 512
    assert res.degraded_to_simulator is True
    assert res.degradation_reason == "IBM hardware cap reached"
    assert res.approximation_ratio >= 0.8


def test_quantum_job_create_validates_bounds_and_deduplicates():
    with pytest.raises(ValidationError):
        QuantumJobCreate(domains=["a.eu", "b.eu", "c.eu"])
    with pytest.raises(ValidationError):
        QuantumJobCreate(domains=[f"d{i}.eu" for i in range(11)])
    with pytest.raises(ValidationError):
        QuantumJobCreate(domains=["a.eu", "a.eu", "b.eu", "c.eu"])
    with pytest.raises(ValidationError):
        QuantumJobCreate(domains=["a.eu", "b.eu", "c.eu", "d.eu"], shots=5000)

    ok = QuantumJobCreate(domains=["UDL.CAT", "gencat.cat", "elpais.com", "marca.com"])
    assert ok.domains[0] == "udl.cat"


async def test_only_admins_can_submit_quantum_jobs(api, admin_headers):
    body = {"domains": ["a.es", "b.es", "c.es", "d.es"], "depth": 1, "shots": 1024}
    assert (await api.post("/quantum/jobs", json=body)).status_code == 401
    tokens = (
        await api.post(
            "/auth/register", json={"email": "quantum@example.com", "password": "correct-horse-9"}
        )
    ).json()
    user = {"Authorization": f"Bearer {tokens['access_token']}"}
    denied = await api.post("/quantum/jobs", json=body, headers=user)
    assert denied.status_code == 403
