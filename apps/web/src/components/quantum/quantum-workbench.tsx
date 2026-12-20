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

function statusTone(status: QuantumJobResponse["status"]): string {
  switch (status) {
    case "done":
      return "text-eu-ink";
    case "failed":
      return "text-crimson-ink";
    case "running":
      return "text-cobalt-ink";
    default:
      return "text-amber-ink";
  }
}

const STATUS_LABEL: Record<QuantumJobResponse["status"], string> = {
  queued: "Queued",
  running: "Running",
  done: "Done",
  failed: "Failed",
};

/** Segmented control in the style of Orbit's phase switch. */
function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
  format = String,
}: {
  label: string;
  value: T;
  options: readonly T[];
  onChange: (next: T) => void;
  format?: (option: T) => string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[11.5px] text-muted">{label}</span>
      <div className="grid auto-cols-fr grid-flow-col gap-1 rounded-[8px] border border-border bg-subtle p-1 text-xs">
        {options.map((option) => (
          <button
            key={option}
            type="button"
            aria-pressed={value === option}
            onClick={() => onChange(option)}
            className={cn(
              "cursor-pointer rounded-[6px] py-1.5 font-mono text-[11px] transition-colors",
              value === option
                ? "border border-border-strong bg-canvas text-ink"
                : "text-muted hover:text-ink",
            )}
          >
            {format(option)}
          </button>
        ))}
      </div>
    </div>
  );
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
      <div className="relative">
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
                  {edge.source} and {edge.target}: dissimilarity {edge.dissimilarity.toFixed(2)}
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
            Cut between groups
          </span>
        </div>
        {hoveredEdge ? (
          <span className="text-[11.5px] text-ink">
            {hoveredEdge.source} and {hoveredEdge.target}{" "}
            <span className="font-mono text-muted">(w {hoveredEdge.dissimilarity.toFixed(2)})</span>
            {hoveredEdge.sharedProviders.length > 0
              ? `, both use ${hoveredEdge.sharedProviders.slice(0, 3).join(", ")}`
              : ", no hosting in common"}
          </span>
        ) : (
          <span>Point at a cut below to see what the two sites share</span>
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
                    "cursor-pointer rounded-[6px] px-2 py-1 font-mono text-[10.5px] transition-colors",
                    active
                      ? "bg-subtle text-amber-ink"
                      : "text-muted hover:bg-subtle hover:text-ink",
                  )}
                >
                  {edge.source} – {edge.target}{" "}
                  <span className="text-muted">{edge.dissimilarity.toFixed(2)}</span>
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
  const isAdmin = session?.role === "admin";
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
      setErrorMessage("Select between 4 and 10 measured sites.");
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
            ? "Sign in to run a new job. Finished jobs stay visible to everyone."
            : err.status === 403
              ? "Only administrators can run new jobs. Finished jobs stay visible to everyone."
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
    <main className="mx-auto w-full max-w-6xl px-4 pt-14 pb-16 sm:px-6 lg:px-8">
      <header className="pb-6">
        <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">Quantum</h1>
        <p className="mt-1 max-w-3xl text-[13px] leading-relaxed text-muted">
          Splits measured sites into two groups that share as little hosting as possible, the split
          you would want if one provider failed. QAOA runs on a quantum simulator and every answer
          is checked against the exact optimum.
        </p>
      </header>

      <section className="grid grid-cols-1 border-t border-border lg:grid-cols-[minmax(0,21rem)_minmax(0,1fr)]">
        {/* Job builder */}
        <div className="flex flex-col gap-6 py-6 lg:pr-8">
          <div className="flex flex-col gap-3">
            <div className="flex items-baseline justify-between">
              <h2 className="text-[13px] font-medium text-ink">Sites</h2>
              <span className="font-mono text-[11px] text-muted tabular-nums">
                {selected.length} of 4 to 10
              </span>
            </div>

            {domainsQuery.isLoading ? (
              <p className="text-xs text-muted">Loading measured sites…</p>
            ) : availableDomains.length < 4 ? (
              <p className="text-xs leading-relaxed text-amber-ink">
                At least 4 measured sites are needed. Run the watchlist scan from{" "}
                <Link href="/admin" className="underline underline-offset-4">
                  Admin
                </Link>{" "}
                first.
              </p>
            ) : (
              <>
                <div className="flex max-h-52 flex-wrap gap-1 overflow-y-auto pr-1">
                  {availableDomains.map((domain) => {
                    const isPicked = selected.includes(domain);
                    return (
                      <button
                        key={domain}
                        type="button"
                        aria-pressed={isPicked}
                        onClick={() => toggleDomain(domain)}
                        className={cn(
                          "cursor-pointer rounded-[6px] border px-2 py-1 font-mono text-[11px] transition-colors",
                          isPicked
                            ? "border-border-strong bg-subtle text-ink"
                            : "border-transparent text-muted hover:text-ink",
                        )}
                      >
                        {domain}
                      </button>
                    );
                  })}
                </div>
                <div className="flex items-center gap-4 text-[11.5px]">
                  <button
                    type="button"
                    onClick={() =>
                      setSelected(availableDomains.slice(0, Math.min(6, availableDomains.length)))
                    }
                    className="cursor-pointer text-muted hover:text-ink"
                  >
                    Pick the first 6
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelected([])}
                    className="cursor-pointer text-muted hover:text-ink"
                  >
                    Clear
                  </button>
                </div>
              </>
            )}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <Segmented
              label="QAOA depth"
              value={depth}
              options={[1, 2] as const}
              onChange={setDepth}
              format={(p) => `p = ${p}`}
            />
            <Segmented label="Shots" value={shots} options={SHOT_PRESETS} onChange={setShots} />
          </div>

          <div className="flex flex-col gap-2.5">
            <button
              type="button"
              disabled={submitting || selected.length < 4 || !isAdmin}
              onClick={handleSubmit}
              className="cursor-pointer rounded-[8px] bg-ink px-4 py-2.5 text-xs font-medium text-canvas transition-opacity hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-40"
            >
              {submitting ? "Queueing…" : `Run on ${selected.length} sites`}
            </button>
            {errorMessage ? (
              <p className="text-xs leading-relaxed text-crimson-ink">{errorMessage}</p>
            ) : null}
            {!session ? (
              <p className="text-xs leading-relaxed text-muted">
                <Link href="/login" className="text-ink underline underline-offset-4">
                  Sign in
                </Link>{" "}
                to run a new job. Finished jobs stay visible to everyone.
              </p>
            ) : !isAdmin ? (
              <p className="text-xs leading-relaxed text-muted">
                Only administrators can run new jobs. Finished jobs stay visible to everyone.
              </p>
            ) : null}
          </div>

          <div className="flex flex-col gap-2 border-t border-border pt-5">
            <h2 className="text-[13px] font-medium text-ink">Recent runs</h2>
            {loadingJobs ? (
              <p className="text-xs text-muted">Loading…</p>
            ) : jobs.length === 0 ? (
              <p className="text-xs text-muted">No run yet.</p>
            ) : (
              <ul className="-mx-2 flex max-h-64 flex-col overflow-y-auto">
                {jobs.map((job) => {
                  const isCurrent = activeJob?.jobId === job.jobId;
                  return (
                    <li key={job.jobId}>
                      <button
                        type="button"
                        onClick={() => setActiveJob(job)}
                        className={cn(
                          "grid w-full cursor-pointer grid-cols-[minmax(0,1fr)_auto] items-baseline gap-3 rounded-[6px] px-2 py-2 text-left text-xs transition-colors",
                          isCurrent ? "bg-subtle" : "hover:bg-subtle/60",
                        )}
                      >
                        <span className="min-w-0 truncate text-body">
                          {job.domains.length} sites, p = {job.depth}
                          <span className="ml-2 font-mono text-[10.5px] text-muted">
                            {job.jobId.slice(0, 8)}
                          </span>
                        </span>
                        <span
                          className={cn(
                            "font-mono text-[11px] tabular-nums",
                            statusTone(job.status),
                          )}
                        >
                          {job.status === "done"
                            ? formatRatio(job.approximationRatio)
                            : STATUS_LABEL[job.status]}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
        </div>

        {/* Selected job */}
        <div className="flex flex-col gap-6 border-border py-6 max-lg:border-t lg:border-l lg:pl-8">
          {!activeJob ? (
            <div className="flex min-h-[360px] flex-col items-center justify-center gap-2 text-center">
              <p className="text-sm font-medium text-ink">No run selected</p>
              <p className="max-w-md text-xs text-muted">
                Pick 4 to 10 sites and run the job to see how they split.
              </p>
            </div>
          ) : (
            <>
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <p className="text-xs text-muted">
                  <span className={cn("font-medium", statusTone(activeJob.status))}>
                    {STATUS_LABEL[activeJob.status]}
                  </span>
                  <span className="ml-2 font-mono text-[11px]">
                    {activeJob.jobId.slice(0, 8)}, {activeJob.backend ?? "qiskit simulator"}
                  </span>
                </p>
                {activeJob.executionTimeSeconds !== null ? (
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    solved in {activeJob.executionTimeSeconds.toFixed(2)} s
                  </span>
                ) : null}
              </div>

              {activeJob.degradedToSimulator && activeJob.degradationReason ? (
                <p className="text-xs leading-relaxed text-amber-ink">
                  {activeJob.degradationReason}
                </p>
              ) : null}

              {activeJob.status === "failed" ? (
                <p className="text-xs leading-relaxed text-crimson-ink">
                  The job failed: {activeJob.error ?? "unknown solver error"}.
                </p>
              ) : activeJob.status !== "done" ? (
                <div className="flex min-h-[260px] flex-col items-center justify-center gap-2 text-center">
                  <p className="text-xs text-ink">
                    Optimising the circuit and sampling {activeJob.shots} shots…
                  </p>
                  <p className="text-[11.5px] text-muted">This page refreshes by itself.</p>
                </div>
              ) : (
                <>
                  {activeJob.interpretation ? (
                    <p className="max-w-3xl text-[14px] leading-relaxed text-body">
                      {activeJob.interpretation}
                    </p>
                  ) : null}

                  <dl className="grid grid-cols-2 border-y border-border sm:grid-cols-4">
                    {[
                      ["QAOA cut", activeJob.qaoaCutValue.toFixed(2), "text-ink"],
                      ["Exact optimum", activeJob.exactOptimum.toFixed(2), "text-ink"],
                      [
                        "Approximation ratio",
                        formatRatio(activeJob.approximationRatio),
                        activeJob.approximationRatio >= 0.99 ? "text-eu-ink" : "text-amber-ink",
                      ],
                      ["Depth, shots", `p${activeJob.depth}, ${activeJob.shots}`, "text-ink"],
                    ].map(([label, value, tone], idx) => (
                      <div
                        key={label}
                        className={cn(
                          "px-4 py-3.5",
                          idx > 0 && "sm:border-l sm:border-border",
                          idx % 2 === 1 && "max-sm:border-l max-sm:border-border",
                        )}
                      >
                        <dt className="text-[11.5px] text-muted">{label}</dt>
                        <dd className={cn("mt-1 font-mono text-[17px] tabular-nums", tone)}>
                          {value}
                        </dd>
                      </div>
                    ))}
                  </dl>

                  <DissimilarityGraph job={activeJob} />

                  <div className="grid grid-cols-1 gap-6 border-t border-border pt-5 sm:grid-cols-2">
                    {(
                      [
                        ["Group A", activeJob.groupA, "text-eu-ink"],
                        ["Group B", activeJob.groupB, "text-cobalt-ink"],
                      ] as const
                    ).map(([title, members, tone]) => (
                      <div key={title}>
                        <p className={cn("text-xs font-medium", tone)}>
                          {title}{" "}
                          <span className="font-mono text-[11px] text-muted">{members.length}</span>
                        </p>
                        <p className="mt-1.5 font-mono text-xs leading-relaxed text-body">
                          {members.join(", ")}
                        </p>
                      </div>
                    ))}
                  </div>
                </>
              )}
            </>
          )}
        </div>
      </section>
    </main>
  );
}
