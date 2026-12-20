"""Pydantic v2 schemas for Module F (Quantum QAOA Max-Cut jobs)."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator
from pydantic.alias_generators import to_camel


class CamelModel(BaseModel):
    model_config = ConfigDict(alias_generator=to_camel, populate_by_name=True)


class QuantumJobCreate(CamelModel):
    domains: list[str] = Field(min_length=4, max_length=10)
    depth: Literal[1, 2] = 1
    shots: int = Field(default=2048, ge=128, le=4000)

    @field_validator("domains")
    @classmethod
    def _clean_unique_domains(cls, value: list[str]) -> list[str]:
        cleaned = []
        seen: set[str] = set()
        for raw in value:
            d = raw.strip().lower().rstrip(".")
            if not d or "." not in d:
                raise ValueError(f"invalid domain: {raw!r}")
            if d not in seen:
                seen.add(d)
                cleaned.append(d)
        if len(cleaned) < 4 or len(cleaned) > 10:
            raise ValueError("provide between 4 and 10 distinct domains")
        return cleaned


class QuantumEdge(CamelModel):
    source: str
    target: str
    dissimilarity: float
    shared_providers: list[str]


class QuantumJobAccepted(CamelModel):
    job_id: str
    status: Literal["queued", "running", "done", "failed"]
    domains: list[str]
    depth: int
    shots: int


class QuantumJobResponse(CamelModel):
    job_id: str
    status: Literal["queued", "running", "done", "failed"]
    backend: str | None = None
    domains: list[str]
    group_a: list[str] = Field(default_factory=list)
    group_b: list[str] = Field(default_factory=list)
    exact_group_a: list[str] = Field(default_factory=list)
    exact_group_b: list[str] = Field(default_factory=list)
    qaoa_cut_value: float = 0.0
    exact_optimum: float = 0.0
    approximation_ratio: float = 0.0
    depth: int = 1
    shots: int = 2048
    degraded_to_simulator: bool = False
    degradation_reason: str | None = None
    execution_time_seconds: float | None = None
    edges: list[QuantumEdge] = Field(default_factory=list)
    interpretation: str | None = None
    error: str | None = None
    created_at: datetime
    finished_at: datetime | None = None
