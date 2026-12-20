"use client";

import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { ApiRequestError, fetchApiJson } from "@/lib/api/client";
import { useAnalyticsDomains } from "@/lib/api/hooks";
import { useAuthSession } from "@/lib/api/use-auth";
import { cn } from "@/lib/utils";

interface QuantumEdge {
  source: string;
  target: string;
  dissimilarity: number;
  sharedProviders: string[];
}

interface QuantumJobAccepted {
  jobId: string;
  status: "queued" | "running" | "done" | "failed";
  domains: string[];
  depth: number;
  shots: number;
}

interface QuantumJobResponse {
  jobId: string;
  status: "queued" | "running" | "done" | "failed";
  backend: string | null;
  domains: string[];
  groupA: string[];
  groupB: string[];
  exactGroupA: string[];
  exactGroupB: string[];
  qaoaCutValue: number;
  exactOptimum: number;
  approximationRatio: number;
  depth: number;
  shots: number;
  degradedToSimulator: boolean;
  degradationReason: string | null;
  executionTimeSeconds: number | null;
  edges: QuantumEdge[];
  interpretation: string | null;
  error: string | null;
  createdAt: string;
  finishedAt: string | null;
}

const SHOT_PRESETS = [1024, 2048, 4000] as const;

function statusBadgeClass(status: QuantumJobResponse["status"]): string {
  switch (status) {
    case "done":
      return "border-eu-border bg-eu-bg text-eu-ink";
    case "failed":
      return "border-crimson-border bg-crimson-bg text-crimson-ink";
    case "running":
      return "border-cobalt-border bg-cobalt-bg text-cobalt-ink";
    default:
      return "border-amber-border bg-amber-bg text-amber-ink";
  }
}

function formatRatio(ratio: number): string {
  return `${(ratio * 100).toFixed(1)}%`;
}

function DissimilarityGraph({ job }: { job: QuantumJobResponse }) {
  const [hoveredEdge, setHoveredEdge] = useState<QuantumEdge | null>(null);
  const groupASet = useMemo(() => new Set(job.groupA), [job.groupA]);

  const nodes = useMemo(() => {
    const n = job.domains.length;
    const cx = 240;
    const cy = 185;
    const radius = n <= 5 ? 105 : 112;
    const labelRadius = radius + 26;
    return job.domains.map((domain, idx) => {
      const angle = (2 * Math.PI * idx) / Math.max(n, 1) - Math.PI / 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      const anchor: "start" | "middle" | "end" =
        Math.abs(cos) < 0.25 ? "middle" : cos > 0 ? "start" : "end";
      return {
        domain,
        x: cx + radius * cos,
        y: cy + radius * sin,
        lx: cx + labelRadius * cos,
        ly: cy + labelRadius * sin + (Math.abs(sin) > 0.85 ? (sin > 0 ? 6 : -2) : 3),
        anchor,
        group: groupASet.has(domain) ? "A" : "B",
      };
    });
  }, [job.domains, groupASet]);

  const posMap = useMemo(() => new Map(nodes.map((node) => [node.domain, node])), [nodes]);

  return (
    <div className="flex flex-col gap-3">
      <div className="relative overflow-hidden rounded-[8px] border border-border bg-subtle/60">
        <svg
          viewBox="0 0 480 370"
          className="h-[340px] w-full select-none"
          role="img"
          aria-label="QAOA Max-Cut infrastructure dissimilarity graph"
        >
          {job.edges.map((edge) => {
            const a = posMap.get(edge.source);
            const b = posMap.get(edge.target);
            if (!a || !b) return null;
            const isCut = a.group !== b.group;
            const isHovered =
              hoveredEdge?.source === edge.source && hoveredEdge?.target === edge.target;
            const strokeWidth = isHovered ? 3.2 : isCut ? 1.2 + edge.dissimilarity * 2.2 : 1;
            return (
              <line
                key={`${edge.source}-${edge.target}`}
                x1={a.x}
                y1={a.y}
                x2={b.x}
                y2={b.y}
                stroke={
                  isHovered ? "var(--ink)" : isCut ? "var(--amber-ink)" : "var(--border-strong)"
                }
                strokeOpacity={isHovered ? 1 : isCut ? 0.35 + edge.dissimilarity * 0.55 : 0.45}
                strokeWidth={strokeWidth}
                strokeDasharray={isCut ? undefined : "4 4"}
              >
                <title>
                  {edge.source} ↔ {edge.target} (dissimilarity {edge.dissimilarity.toFixed(2)})
                </title>
              </line>
            );
          })}

          {nodes.map((node) => {
            const isA = node.group === "A";
            return (
              <g key={node.domain}>
                <circle
                  cx={node.x}
                  cy={node.y}
                  r={12}
                  fill={isA ? "var(--eu-bg)" : "var(--cobalt-bg)"}
                  stroke={isA ? "var(--eu-ink)" : "var(--cobalt-ink)"}
                  strokeWidth={2}
                />
                <text
                  x={node.x}
                  y={node.y + 4}
                  textAnchor="middle"
                  className="fill-ink font-mono text-[10px] font-semibold"
                >
                  {node.group}
                </text>
                <text
                  x={node.lx}
                  y={node.ly}
                  textAnchor={node.anchor}
                  className="fill-body font-mono text-[10.5px]"
                >
                  {node.domain}
                </text>
              </g>
            );
          })}
        </svg>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
        <div className="flex flex-wrap items-center gap-4">
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-eu-ink bg-eu-bg" />
            Group A ({job.groupA.length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-2.5 w-2.5 rounded-full border border-cobalt-ink bg-cobalt-bg" />
            Group B ({job.groupB.length})
          </span>
          <span className="inline-flex items-center gap-1.5">
            <span className="h-0.5 w-4 bg-amber-ink" />
            Cross-group cut edge
          </span>
        </div>
        {hoveredEdge ? (
          <span className="font-mono text-[11px] text-ink">
            {hoveredEdge.source} ↔ {hoveredEdge.target}: w={hoveredEdge.dissimilarity.toFixed(2)}
            {hoveredEdge.sharedProviders.length > 0
              ? ` · shared: ${hoveredEdge.sharedProviders.slice(0, 3).join(", ")}`
              : " · disjoint infrastructure"}
          </span>
        ) : (
          <span>Select a cut edge below to inspect shared hosting</span>
        )}
      </div>

      {job.edges.length > 0 ? (
        <div className="flex flex-wrap gap-1.5">
          {job.edges
            .filter((edge) => {
              const a = posMap.get(edge.source);
              const b = posMap.get(edge.target);
              return a && b && a.group !== b.group;
            })
            .slice(0, 8)
            .map((edge) => {
              const active =
                hoveredEdge?.source === edge.source && hoveredEdge?.target === edge.target;
              return (
                <button
                  key={`${edge.source}-${edge.target}`}
                  type="button"
                  onMouseEnter={() => setHoveredEdge(edge)}
                  onMouseLeave={() => setHoveredEdge(null)}
                  onFocus={() => setHoveredEdge(edge)}
                  onBlur={() => setHoveredEdge(null)}
                  onClick={() => setHoveredEdge(active ? null : edge)}
                  className={cn(
                    "cursor-pointer rounded-[4px] border px-2 py-0.5 font-mono text-[10.5px] transition-colors",
                    active
                      ? "border-amber-border bg-amber-bg text-amber-ink"
                      : "border-border bg-subtle text-muted hover:text-ink",
                  )}
                >
                  {edge.source} ↔ {edge.target} ({edge.dissimilarity.toFixed(2)})
                </button>
              );
            })}
        </div>
      ) : null}
    </div>
  );
}

export function QuantumWorkbench() {
  const session = useAuthSession();
  const domainsQuery = useAnalyticsDomains(100);

  const availableDomains = useMemo(
    () => (domainsQuery.data ?? []).map((row) => row.domain).sort(),
    [domainsQuery.data],
  );

  const [selected, setSelected] = useState<string[]>([]);
  const [depth, setDepth] = useState<1 | 2>(1);
  const [shots, setShots] = useState<number>(2048);
  const [jobs, setJobs] = useState<QuantumJobResponse[]>([]);
  const [activeJob, setActiveJob] = useState<QuantumJobResponse | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [loadingJobs, setLoadingJobs] = useState(true);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (selected.length === 0 && availableDomains.length >= 4) {
      setSelected(availableDomains.slice(0, Math.min(6, availableDomains.length)));
    }
  }, [availableDomains, selected.length]);

  const loadJobs = useCallback(async () => {
    try {
      const list = await fetchApiJson<QuantumJobResponse[]>("/quantum/jobs?limit=15");
      setJobs(list);
      setActiveJob((prev) => {
        if (prev) {
          return list.find((item) => item.jobId === prev.jobId) ?? prev;
        }
        return list[0] ?? null;
      });
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMessage(err.message);
      }
    } finally {
      setLoadingJobs(false);
    }
  }, []);

  useEffect(() => {
    void loadJobs();
  }, [loadJobs]);

  useEffect(() => {
    if (!activeJob || (activeJob.status !== "queued" && activeJob.status !== "running")) {
      return;
    }
    const timer = window.setInterval(async () => {
      try {
        const updated = await fetchApiJson<QuantumJobResponse>(`/quantum/jobs/${activeJob.jobId}`);
        setActiveJob(updated);
        setJobs((prev) =>
          prev.some((j) => j.jobId === updated.jobId)
            ? prev.map((j) => (j.jobId === updated.jobId ? updated : j))
            : [updated, ...prev],
        );
      } catch {
        // Keep polling until the API recovers or timeout elapses
      }
    }, 800);
    return () => window.clearInterval(timer);
  }, [activeJob]);

  function toggleDomain(domain: string) {
    setSelected((prev) => {
      if (prev.includes(domain)) {
        return prev.filter((item) => item !== domain);
      }
      if (prev.length >= 10) return prev;
      return [...prev, domain];
    });
  }

  async function handleSubmit() {
    if (selected.length < 4 || selected.length > 10) {
      setErrorMessage("Select between 4 and 10 scanned domains to form a QAOA Max-Cut graph.");
      return;
    }
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const accepted = await fetchApiJson<QuantumJobAccepted>("/quantum/jobs", {
        method: "POST",
        body: JSON.stringify({ domains: selected, depth, shots }),
      });
      const initial = await fetchApiJson<QuantumJobResponse>(`/quantum/jobs/${accepted.jobId}`);
      setActiveJob(initial);
      setJobs((prev) => [initial, ...prev.filter((j) => j.jobId !== initial.jobId)]);
    } catch (err) {
      if (err instanceof ApiRequestError) {
        setErrorMessage(
          err.status === 401
            ? "Sign in first to launch a new QAOA quantum job (viewing completed jobs is public)."
            : err.message,
        );
      } else {
        setErrorMessage("Could not reach POST /quantum/jobs.");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto flex w-full max-w-6xl flex-col gap-6 px-4 py-8 sm:px-6 lg:px-8">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-5">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">
            Infrastructure diversification
          </h1>
          <p className="mt-1 max-w-2xl text-[13px] text-muted">
            Splits 4 to 10 sites into two groups with minimal shared hosting, comparing QAOA against
            the exact optimum.
          </p>
        </div>
        <Link
          href="/ranking"
          className="text-xs font-medium text-muted underline-offset-4 hover:text-ink hover:underline"
        >
          Back to Ranking
        </Link>
      </header>

      <section className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,22rem)_minmax(0,1fr)]">
        {/* Left column: Job builder */}
        <div className="flex flex-col gap-5 rounded-[8px] border border-border bg-surface p-5">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">1. Select Domains (4–10)</h2>
            <span className="font-mono text-xs text-muted">{selected.length}/10 selected</span>
          </div>

          {domainsQuery.isLoading ? (
            <p className="text-xs text-muted">Loading scanned domains…</p>
          ) : availableDomains.length < 4 ? (
            <div className="rounded-[6px] border border-amber-border bg-amber-bg p-3 text-xs text-amber-ink">
              At least 4 scanned domains are needed. Run a batch scan from{" "}
              <Link href="/admin" className="underline">
                /admin
              </Link>{" "}
              first.
            </div>
          ) : (
            <>
              <div className="flex max-h-52 flex-wrap gap-1.5 overflow-y-auto pr-1">
                {availableDomains.map((domain) => {
                  const isPicked = selected.includes(domain);
                  return (
                    <button
                      key={domain}
                      type="button"
                      onClick={() => toggleDomain(domain)}
                      className={cn(
                        "cursor-pointer rounded-[6px] border px-2.5 py-1 font-mono text-xs transition-colors",
                        isPicked
                          ? "border-cobalt-border bg-cobalt-bg text-cobalt-ink"
                          : "border-border bg-subtle text-body hover:border-border-strong hover:text-ink",
                      )}
                    >
                      {domain}
                    </button>
                  );
                })}
              </div>
              <div className="flex items-center gap-3 text-xs">
                <button
                  type="button"
                  onClick={() =>
                    setSelected(availableDomains.slice(0, Math.min(6, availableDomains.length)))
                  }
                  className="cursor-pointer text-cobalt-ink hover:underline"
                >
                  Pick first 6
                </button>
                <button
                  type="button"
                  onClick={() => setSelected([])}
                  className="cursor-pointer text-muted hover:text-ink hover:underline"
                >
                  Clear
                </button>
              </div>
            </>
          )}

          <div className="grid grid-cols-2 gap-3 border-t border-border pt-4">
            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">QAOA Depth (p)</span>
              <div className="flex gap-1.5">
                {([1, 2] as const).map((p) => (
                  <button
                    key={p}
                    type="button"
                    onClick={() => setDepth(p)}
                    className={cn(
                      "flex-1 cursor-pointer rounded-[6px] border py-1.5 font-mono text-xs",
                      depth === p
                        ? "border-cobalt-border bg-cobalt-bg text-cobalt-ink"
                        : "border-border bg-subtle text-body hover:border-border-strong",
                    )}
                  >
                    p = {p}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-col gap-1.5">
              <span className="text-xs font-medium text-muted">Sampler Shots</span>
              <div className="flex gap-1.5">
                {SHOT_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => setShots(preset)}
                    className={cn(
                      "flex-1 cursor-pointer rounded-[6px] border py-1.5 font-mono text-[11px]",
                      shots === preset
                        ? "border-cobalt-border bg-cobalt-bg text-cobalt-ink"
                        : "border-border bg-subtle text-body hover:border-border-strong",
                    )}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {errorMessage ? (
            <div className="rounded-[6px] border border-crimson-border bg-crimson-bg p-3 text-xs text-crimson-ink">
              {errorMessage}
            </div>
          ) : null}

          {!session ? (
            <div className="rounded-[6px] border border-border bg-subtle p-3 text-xs text-muted">
              Sign in via{" "}
              <Link href="/admin" className="font-medium text-ink underline">
                Admin / Sign In
              </Link>{" "}
              to queue a new QAOA job. Existing jobs remain visible below.
            </div>
          ) : null}

          <button
            type="button"
            disabled={submitting || selected.length < 4 || !session}
            onClick={handleSubmit}
            className="cursor-pointer rounded-[6px] bg-ink px-4 py-2.5 text-xs font-semibold text-canvas transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-45"
          >
            {submitting
              ? "Queueing QAOA Job…"
              : `Run QAOA Max-Cut (${selected.length} domains, p=${depth})`}
          </button>

          {/* Recent jobs */}
          <div className="flex flex-col gap-2 border-t border-border pt-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-muted">
              Recent Quantum Jobs
            </h2>
            {loadingJobs ? (
              <p className="text-xs text-muted">Loading job history…</p>
            ) : jobs.length === 0 ? (
              <p className="text-xs text-muted">
                No jobs recorded yet. Launch your first QAOA Max-Cut job above.
              </p>
            ) : (
              <ul className="flex max-h-60 flex-col divide-y divide-border overflow-y-auto rounded-[6px] border border-border">
                {jobs.map((job) => {
                  const isCurrent = activeJob?.jobId === job.jobId;
                  return (
                    <li key={job.jobId}>
                      <button
                        type="button"
                        onClick={() => setActiveJob(job)}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between gap-2 px-3 py-2 text-left text-xs transition-colors",
                          isCurrent
                            ? "bg-subtle text-ink"
                            : "bg-surface text-body hover:bg-subtle/60",
                        )}
                      >
                        <div className="min-w-0">
                          <div className="truncate font-mono text-[11px] text-ink">
                            {job.domains.length} domains · p={job.depth}
                          </div>
                          <div className="truncate font-mono text-[10px] text-muted">
                            {job.jobId.slice(0, 8)} ·{" "}
                            {job.status === "done"
                              ? `ratio ${formatRatio(job.approximationRatio)}`
                              : job.status}
                          </div>
                        </div>
                        <span
                          className={cn(
                            "shrink-0 rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px]",
                            statusBadgeClass(job.status),
                          )}
                        >
                          {job.status}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Right column: Active Job Results */}
        <div className="flex flex-col gap-5 rounded-[8px] border border-border bg-surface p-5">
          {!activeJob ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center gap-2 text-center">
              <p className="text-sm font-medium text-ink">No QAOA job selected</p>
              <p className="max-w-md text-xs text-muted">
                Pick 4–10 monitored domains on the left and launch a QAOA Max-Cut optimization to
                visualize the resulting infrastructure-diversified partition.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border pb-3">
                <div className="flex items-center gap-2.5">
                  <span
                    className={cn(
                      "rounded-[4px] border px-2 py-0.5 font-mono text-[11px] font-medium uppercase",
                      statusBadgeClass(activeJob.status),
                    )}
                  >
                    {activeJob.status}
                  </span>
                  <span className="font-mono text-xs text-muted">
                    Job {activeJob.jobId.slice(0, 8)} · {activeJob.backend ?? "qiskit simulator"}
                  </span>
                </div>
                {activeJob.executionTimeSeconds !== null ? (
                  <span className="font-mono text-xs text-muted">
                    Solved in {activeJob.executionTimeSeconds.toFixed(3)}s
                  </span>
                ) : null}
              </div>

              {activeJob.degradedToSimulator && activeJob.degradationReason ? (
                <div className="rounded-[6px] border border-amber-border bg-amber-bg p-3 text-xs text-amber-ink">
                  {activeJob.degradationReason}
                </div>
              ) : null}

              {activeJob.status === "failed" ? (
                <div className="rounded-[6px] border border-crimson-border bg-crimson-bg p-4 text-xs text-crimson-ink">
                  Job failed: {activeJob.error ?? "Unknown solver error"}
                </div>
              ) : activeJob.status !== "done" ? (
                <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 text-center">
                  <p className="font-mono text-xs text-cobalt-ink">
                    Optimizing variational QAOA parameters (COBYLA) & sampling {activeJob.shots}{" "}
                    shots…
                  </p>
                  <p className="text-xs text-muted">Auto-refreshing from CockroachDB…</p>
                </div>
              ) : (
                <>
                  {/* KPI strip */}
                  <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                    <div className="rounded-[6px] border border-border bg-subtle/60 p-3">
                      <div className="text-[11px] text-muted">QAOA Cut</div>
                      <div className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                        {activeJob.qaoaCutValue.toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-[6px] border border-border bg-subtle/60 p-3">
                      <div className="text-[11px] text-muted">Exact Optimum</div>
                      <div className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                        {activeJob.exactOptimum.toFixed(2)}
                      </div>
                    </div>
                    <div className="rounded-[6px] border border-border bg-subtle/60 p-3">
                      <div className="text-[11px] text-muted">Approximation Ratio</div>
                      <div className="mt-1 font-mono text-lg font-semibold text-eu-ink tabular-nums">
                        {formatRatio(activeJob.approximationRatio)}
                      </div>
                    </div>
                    <div className="rounded-[6px] border border-border bg-subtle/60 p-3">
                      <div className="text-[11px] text-muted">Circuit / Shots</div>
                      <div className="mt-1 font-mono text-lg font-semibold text-ink tabular-nums">
                        p={activeJob.depth} · {activeJob.shots}
                      </div>
                    </div>
                  </div>

                  {/* Graph */}
                  <DissimilarityGraph job={activeJob} />

                  {/* Partition lists */}
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                    <div className="rounded-[6px] border border-eu-border bg-eu-bg/40 p-3.5">
                      <div className="font-mono text-xs font-semibold text-eu-ink">
                        Group A ({activeJob.groupA.length})
                      </div>
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {activeJob.groupA.map((domain) => (
                          <li
                            key={domain}
                            className="rounded-[4px] border border-eu-border bg-surface px-2 py-0.5 font-mono text-xs text-ink"
                          >
                            {domain}
                          </li>
                        ))}
                      </ul>
                    </div>
                    <div className="rounded-[6px] border border-cobalt-border bg-cobalt-bg/40 p-3.5">
                      <div className="font-mono text-xs font-semibold text-cobalt-ink">
                        Group B ({activeJob.groupB.length})
                      </div>
                      <ul className="mt-2 flex flex-wrap gap-1.5">
                        {activeJob.groupB.map((domain) => (
                          <li
                            key={domain}
                            className="rounded-[4px] border border-cobalt-border bg-surface px-2 py-0.5 font-mono text-xs text-ink"
                          >
                            {domain}
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  {activeJob.interpretation ? (
                    <p className="rounded-[6px] border border-border bg-subtle/50 p-3.5 text-xs leading-relaxed text-body">
                      {activeJob.interpretation}
                    </p>
                  ) : null}
                </>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
