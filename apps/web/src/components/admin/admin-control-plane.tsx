"use client";

import {
  Activity,
  AlertTriangle,
  Atom,
  Play,
  ShieldAlert,
  ShieldCheck,
  Trash2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { UsageTelemetryChart } from "@/components/admin/usage-telemetry-chart";
import { SovereigntyBadge } from "@/components/ui/sovereignty-badge";
import { fetchApiJson, getApiBaseUrl } from "@/lib/api/client";
import { useEtlHistory, useSystemHealth, useUsersList } from "@/lib/api/hooks";
import {
  PREVIEW_DOMAINS,
  PREVIEW_ENDPOINT_USAGE,
  PREVIEW_QUANTUM_JOB,
} from "@/lib/api/preview-data";
import type { EtlStreamEvent, QuantumJobResult, UserRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

const RAW_SAMPLE_RIPESTAT = {
  source: "ripestat",
  endpoint: "https://stat.ripe.net/data/network-info/data.json?resource=142.250.185.200",
  cached_in_valkey: true,
  ttl_seconds: 84210,
  data: {
    asns: ["15169"],
    prefix: "142.250.184.0/23",
    holder: "GOOGLE, US",
    geo: { city: "Frankfurt", country: "DE", lat: 50.1109, lon: 8.6821 },
  },
};

const RAW_SAMPLE_GLEIF = {
  source: "gleif",
  endpoint: "https://api.gleif.org/api/v1/lei-records/5493006MHB84DD0ZWV18/ultimate-parent",
  license: "CC0 Public Domain",
  cached_in_valkey: true,
  ttl_seconds: 2591100,
  data: {
    lei: "5493006MHB84DD0ZWV18",
    legalName: "Alphabet Inc.",
    jurisdiction: "US",
    cloudActExposed: true,
  },
};

export function AdminControlPlane() {
  const healthQuery = useSystemHealth();
  const ripeHistory = useEtlHistory("ripestat");
  const gleifHistory = useEtlHistory("gleif");
  const usersQuery = useUsersList();

  const [users, setUsers] = useState<UserRecord[] | null>(null);
  const [rawTab, setRawTab] = useState<"ripestat" | "gleif">("ripestat");
  const [simulatedOutage, setSimulatedOutage] = useState(false);

  // Live ETL SSE stream state
  const [streamEvents, setStreamEvents] = useState<EtlStreamEvent[]>([]);
  const [runningSource, setRunningSource] = useState<"ripestat" | "gleif" | null>(null);
  const [progressPct, setProgressPct] = useState(0);
  const eventSourceRef = useRef<EventSource | null>(null);
  const simTimersRef = useRef<number[]>([]);

  // Quantum QAOA state
  const [selectedQuantumDomains, setSelectedQuantumDomains] = useState<string[]>(
    PREVIEW_DOMAINS.map((d) => d.domain),
  );
  const [quantumJob, setQuantumJob] = useState<QuantumJobResult>(PREVIEW_QUANTUM_JOB);
  const [quantumRunning, setQuantumRunning] = useState(false);

  const displayedUsers = users ?? usersQuery.data;
  const allHistory = [...ripeHistory.data, ...gleifHistory.data];
  const displayedServices = healthQuery.data.services.map((svc) => {
    if (!simulatedOutage) return svc;
    if (svc.name.includes("gRPC") || svc.name.includes("RIPEstat")) {
      return {
        ...svc,
        status: "down" as const,
        circuitState: svc.circuitState ? ("open" as const) : undefined,
        detail: "Simulated N1 outage — cached fallback active",
      };
    }
    return svc;
  });

  useEffect(() => {
    return () => {
      eventSourceRef.current?.close();
      for (const timer of simTimersRef.current) {
        window.clearTimeout(timer);
      }
    };
  }, []);

  function clearStreamTimers() {
    eventSourceRef.current?.close();
    eventSourceRef.current = null;
    for (const timer of simTimersRef.current) {
      window.clearTimeout(timer);
    }
    simTimersRef.current = [];
  }

  async function triggerEtl(source: "ripestat" | "gleif") {
    clearStreamTimers();
    setRunningSource(source);
    setProgressPct(8);
    setStreamEvents([
      {
        id: crypto.randomUUID(),
        timestamp: new Date().toISOString().slice(11, 19),
        stage: "START",
        message: `Dispatching StartRun(source="${source}") via internal gRPC with Idempotency-Key…`,
        level: "info",
        fetched: 0,
        stored: 0,
        errors: 0,
        progressPct: 8,
        finished: false,
      },
    ]);

    try {
      const idempotencyKey = crypto.randomUUID();
      const res = await fetchApiJson<{ run_id: string }>(`/etl/${source}/run`, {
        method: "POST",
        headers: { "Idempotency-Key": idempotencyKey },
      });

      const es = new EventSource(`${getApiBaseUrl()}/etl/runs/${res.run_id}/stream`);
      eventSourceRef.current = es;

      es.onmessage = (evt) => {
        try {
          const payload = JSON.parse(evt.data) as Partial<EtlStreamEvent>;
          const nextPct = payload.finished ? 100 : Math.min(95, payload.progressPct ?? 45);
          setProgressPct(nextPct);
          setStreamEvents((prev) => [
            ...prev,
            {
              id: crypto.randomUUID(),
              timestamp: new Date().toISOString().slice(11, 19),
              stage: payload.stage ?? "STREAM",
              message: payload.message ?? evt.data,
              level: payload.finished ? "ok" : "info",
              fetched: payload.fetched ?? 0,
              stored: payload.stored ?? 0,
              errors: payload.errors ?? 0,
              progressPct: nextPct,
              finished: Boolean(payload.finished),
            },
          ]);
          if (payload.finished) {
            es.close();
            setRunningSource(null);
          }
        } catch {
          // Ignore malformed keepalive frames
        }
      };

      es.onerror = () => {
        es.close();
        setRunningSource(null);
      };
    } catch {
      // Interactive preview stream when FastAPI + gRPC aren't started yet
      const steps: Array<{ delay: number; event: Omit<EtlStreamEvent, "id" | "timestamp"> }> = [
        {
          delay: 600,
          event: {
            stage: "PREVIEW_SSE",
            message: `API offline — simulating gRPC WatchRun stream for ${source}.`,
            level: "warn",
            fetched: 12,
            stored: 12,
            errors: 0,
            progressPct: 30,
            finished: false,
          },
        },
        {
          delay: 1300,
          event: {
            stage: source === "ripestat" ? "PLAYWRIGHT_PROBE" : "GLEIF_LEI_RESOLVE",
            message:
              source === "ripestat"
                ? "Probed pre_consent & post_reject across watchlist (Valkey IP cache hit 89%)."
                : "Resolved Ultimate Parent jurisdictions via api.gleif.org (≤60 req/min bucket).",
            level: "info",
            fetched: 64,
            stored: 63,
            errors: 1,
            progressPct: 68,
            finished: false,
          },
        },
        {
          delay: 2100,
          event: {
            stage: "CRDB_UPSERT",
            message: `Idempotent CockroachDB UPSERT finished for ${source}.`,
            level: "ok",
            fetched: 96,
            stored: 95,
            errors: 1,
            progressPct: 100,
            finished: true,
          },
        },
      ];

      for (const step of steps) {
        const id = window.setTimeout(() => {
          setProgressPct(step.event.progressPct);
          setStreamEvents((prev) => [
            ...prev,
            {
              ...step.event,
              id: crypto.randomUUID(),
              timestamp: new Date().toISOString().slice(11, 19),
            },
          ]);
          if (step.event.finished) {
            setRunningSource(null);
          }
        }, step.delay);
        simTimersRef.current.push(id);
      }
    }
  }

  async function toggleUserRole(user: UserRecord) {
    const nextRole = user.role === "admin" ? "user" : "admin";
    try {
      await fetchApiJson(`/users/${user.id}/role`, {
        method: "PUT",
        body: JSON.stringify({ role: nextRole }),
      });
    } catch {
      // Optimistic preview update when offline
    }
    setUsers(displayedUsers.map((u) => (u.id === user.id ? { ...u, role: nextRole } : u)));
  }

  async function softDeleteUser(userId: string) {
    try {
      await fetchApiJson(`/users/${userId}`, { method: "DELETE" });
    } catch {
      // Optimistic preview update when offline
    }
    setUsers(displayedUsers.filter((u) => u.id !== userId));
  }

  function toggleQuantumDomain(domain: string) {
    setSelectedQuantumDomains((prev) => {
      if (prev.includes(domain)) {
        return prev.length > 4 ? prev.filter((d) => d !== domain) : prev;
      }
      return prev.length < 10 ? [...prev, domain] : prev;
    });
  }

  async function launchQuantumJob() {
    setQuantumRunning(true);
    try {
      const created = await fetchApiJson<QuantumJobResult>("/quantum/jobs", {
        method: "POST",
        body: JSON.stringify({ domains: selectedQuantumDomains, depth: 2 }),
      });
      setQuantumJob(created);
    } catch {
      // Preview local partition simulation
      const half = Math.ceil(selectedQuantumDomains.length / 2);
      setQuantumJob({
        ...PREVIEW_QUANTUM_JOB,
        jobId: `qjob_${Math.random().toString(36).slice(2, 10).toUpperCase()}`,
        domains: selectedQuantumDomains,
        groupA: selectedQuantumDomains.slice(0, half),
        groupB: selectedQuantumDomains.slice(half),
        createdAt: new Date().toISOString(),
      });
    } finally {
      setQuantumRunning(false);
    }
  }

  return (
    <main className="mx-auto max-w-[1220px] space-y-6 px-6 pt-8 pb-20">
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
            Module C2 · Admin Control Plane (RBAC · gRPC · Quantum F)
          </p>
          <h1 className="font-serif text-[clamp(2rem,3.8vw,2.9rem)] leading-tight font-normal tracking-[-0.02em] text-ink">
            Operations, Live Ingestion &amp; Quantum QAOA
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => setSimulatedOutage((prev) => !prev)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 rounded-full border px-3.5 py-1.5 font-mono text-[11px] transition-colors",
              simulatedOutage
                ? "border-crimson-ink/50 bg-crimson-bg text-crimson-ink"
                : "border-border-strong bg-white/6 text-body hover:text-ink",
            )}
          >
            <ShieldAlert className="size-3.5" />
            {simulatedOutage ? "Recover N1 Outage" : "Simulate N1 Outage"}
          </button>
          <SovereigntyBadge category="QUANTUM" label="Admin Role" />
        </div>
      </header>

      {healthQuery.isPreview ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-ink/30 bg-amber-bg px-4 py-3 text-xs text-amber-ink"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" />
            Admin preview mode — FastAPI backend not detected on port 8000. All controls are
            interactive and wired to the production REST/SSE endpoints.
          </span>
          <span className="font-mono text-[11px] uppercase">Preview Mode</span>
        </div>
      ) : null}

      {/* System & Upstream Source Health Strip (N1) */}
      <section aria-label="System health" className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        {displayedServices.map((svc) => (
          <div
            key={svc.name}
            className="rounded-xl border border-border bg-surface p-4 backdrop-blur-md"
          >
            <div className="flex items-center justify-between gap-2">
              <p className="font-mono text-[10.5px] text-muted">{svc.name}</p>
              <Activity
                className={cn(
                  "size-3.5 shrink-0",
                  svc.status === "healthy"
                    ? "text-eu-ink"
                    : svc.status === "degraded"
                      ? "text-amber-ink"
                      : "text-crimson-ink",
                )}
              />
            </div>
            <p
              className={cn(
                "mt-1.5 font-mono text-sm font-semibold uppercase",
                svc.status === "healthy"
                  ? "text-eu-ink"
                  : svc.status === "degraded"
                    ? "text-amber-ink"
                    : "text-crimson-ink",
              )}
            >
              {svc.status}
              {svc.circuitState ? ` · ${svc.circuitState}` : ""}
            </p>
            <p className="mt-1 font-mono text-[11px] text-muted">
              {svc.detail}
              {svc.latencyMs != null ? ` · ${svc.latencyMs}ms` : ""}
            </p>
          </div>
        ))}
      </section>

      {/* ETL Triggers + Live WatchRun SSE Console */}
      <section className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
              Module A3 + E2 · gRPC StartRun &amp; WatchRun SSE
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-normal text-ink">
              ETL Pipelines &amp; Live Progress Stream
            </h2>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              disabled={runningSource !== null}
              onClick={() => triggerEtl("ripestat")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-medium text-[#03060c] transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Play className="size-3.5" />
              Run RIPEstat ETL
            </button>

            <button
              type="button"
              disabled={runningSource !== null}
              onClick={() => triggerEtl("gleif")}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border-strong bg-white/8 px-4 py-2 text-xs font-medium text-ink transition-colors hover:bg-white/14 disabled:opacity-50"
            >
              <Play className="size-3.5" />
              Run GLEIF LEI ETL
            </button>
          </div>
        </div>

        {/* Progress Bar */}
        <div className="mt-4 space-y-2">
          <div className="flex items-center justify-between font-mono text-[11px] text-muted">
            <span>
              {runningSource
                ? `Streaming WatchRun (${runningSource})…`
                : "Idle — ready for trigger"}
            </span>
            <span className="tabular-nums">{progressPct}%</span>
          </div>
          <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/8">
            <div
              className="h-full rounded-full bg-cobalt-ink transition-all duration-300"
              style={{ width: `${progressPct}%` }}
            />
          </div>
        </div>

        {/* Live SSE Terminal */}
        <div className="mt-4 max-h-52 overflow-y-auto rounded-xl border border-border bg-[#02050b] p-4 font-mono text-xs leading-relaxed">
          {streamEvents.length === 0 ? (
            <p className="text-muted">
              Click “Run RIPEstat ETL” or “Run GLEIF LEI ETL” to observe real-time gRPC WatchRun
              events bridged over SSE.
            </p>
          ) : (
            streamEvents.map((evt) => (
              <div
                key={evt.id}
                className={cn(
                  evt.level === "ok"
                    ? "text-eu-ink"
                    : evt.level === "warn"
                      ? "text-amber-ink"
                      : evt.level === "err"
                        ? "text-crimson-ink"
                        : "text-body",
                )}
              >
                <span className="text-muted">[{evt.timestamp}]</span>{" "}
                <span className="font-semibold">{evt.stage}</span> — {evt.message}{" "}
                <span className="text-muted">
                  (fetched={evt.fetched} stored={evt.stored} errors={evt.errors})
                </span>
              </div>
            ))
          )}
        </div>

        {/* Recent ETL History */}
        <div className="mt-5 overflow-x-auto">
          <table className="w-full border-collapse text-left font-mono text-xs">
            <thead>
              <tr className="border-b border-border text-[10.5px] text-muted uppercase">
                <th className="py-2 pr-3">Run ID</th>
                <th className="px-3 py-2">Source</th>
                <th className="px-3 py-2">Status</th>
                <th className="px-3 py-2 text-right">Fetched</th>
                <th className="px-3 py-2 text-right">Stored</th>
                <th className="py-2 pl-3 text-right">Errors</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {allHistory.map((run) => (
                <tr key={run.runId}>
                  <td className="py-2.5 pr-3 text-ink">{run.runId}</td>
                  <td className="px-3 py-2.5 text-cobalt-ink">{run.source}</td>
                  <td className="px-3 py-2.5 uppercase">{run.status}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{run.fetched}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{run.stored}</td>
                  <td className="py-2.5 pl-3 text-right tabular-nums">
                    <span className={run.errors > 0 ? "text-amber-ink" : "text-eu-ink"}>
                      {run.errors}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* API Usage & Error Telemetry Chart (C2 + N3) */}
      <section className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
              Module C2 + N3 · Usage Telemetry
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-normal text-ink">
              Requests per Endpoint, Error Rates &amp; p95 Latency
            </h2>
          </div>
          <span className="font-mono text-xs text-muted">
            Structured structlog metrics · last 24h
          </span>
        </div>
        <UsageTelemetryChart data={PREVIEW_ENDPOINT_USAGE} />
      </section>

      {/* Two-Column: Users RBAC + Raw Source Data */}
      <section className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
          <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
            Module B1 · RBAC &amp; Usage Telemetry
          </p>
          <h2 className="mt-0.5 font-serif text-2xl font-normal text-ink">Users &amp; Roles</h2>

          <div className="mt-4 divide-y divide-border">
            {displayedUsers.map((user) => (
              <div
                key={user.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs"
              >
                <div>
                  <p className="font-mono font-medium text-ink">{user.email}</p>
                  <p className="font-mono text-[11px] text-muted">
                    {user.requestsLast24h} req/24h · Role:{" "}
                    <span className="text-body uppercase">{user.role}</span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => toggleUserRole(user)}
                    className="inline-flex cursor-pointer items-center gap-1 rounded-full border border-border-strong bg-white/6 px-3 py-1 font-mono text-[11px] text-ink hover:bg-white/12"
                  >
                    <ShieldCheck className="size-3" />
                    Make {user.role === "admin" ? "user" : "admin"}
                  </button>

                  <button
                    type="button"
                    aria-label={`Soft delete ${user.email}`}
                    onClick={() => softDeleteUser(user.id)}
                    className="cursor-pointer rounded-full border border-crimson-ink/30 bg-crimson-bg p-1.5 text-crimson-ink hover:border-crimson-ink/60"
                  >
                    <Trash2 className="size-3.5" />
                  </button>
                </div>
              </div>
            ))}
          </div>
        </article>

        <article className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
                Module C2 · Raw Upstream Payloads
              </p>
              <h2 className="mt-0.5 font-serif text-2xl font-normal text-ink">
                RIPEstat &amp; GLEIF Inspector
              </h2>
            </div>

            <div className="inline-flex rounded-full border border-border-strong bg-canvas/80 p-1">
              <button
                type="button"
                onClick={() => setRawTab("ripestat")}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 font-mono text-[11px]",
                  rawTab === "ripestat" ? "bg-white/15 text-ink" : "text-muted hover:text-ink",
                )}
              >
                RIPEstat
              </button>
              <button
                type="button"
                onClick={() => setRawTab("gleif")}
                className={cn(
                  "cursor-pointer rounded-full px-3 py-1 font-mono text-[11px]",
                  rawTab === "gleif" ? "bg-white/15 text-ink" : "text-muted hover:text-ink",
                )}
              >
                GLEIF LEI
              </button>
            </div>
          </div>

          <pre className="mt-4 max-h-60 overflow-auto rounded-xl border border-border bg-[#02050b] p-4 font-mono text-[11.5px] leading-relaxed text-body">
            {JSON.stringify(
              rawTab === "ripestat" ? RAW_SAMPLE_RIPESTAT : RAW_SAMPLE_GLEIF,
              null,
              2,
            )}
          </pre>
        </article>
      </section>

      {/* Quantum QAOA Max-Cut Workbench (Module F) */}
      <section className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
        <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-4">
          <div>
            <p className="font-mono text-[10.5px] tracking-[0.1em] text-cobalt-ink uppercase">
              Module F · Qiskit 2.6 QAOA Max-Cut (Infrastructure Diversification)
            </p>
            <h2 className="mt-0.5 font-serif text-2xl font-normal text-ink">
              Quantum Resilience Partitioner
            </h2>
            <p className="mt-1 text-xs text-muted">
              Select 4–10 domains to partition into two maximally independent infrastructure groups
              using Jaccard dissimilarity over shared ASNs and legal parents.
            </p>
          </div>

          <button
            type="button"
            disabled={quantumRunning}
            onClick={launchQuantumJob}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full border border-cobalt-ink/40 bg-cobalt-bg px-4 py-2 text-xs font-medium text-cobalt-ink transition-colors hover:border-cobalt-ink disabled:opacity-50"
          >
            <Atom className="size-4" />
            {quantumRunning ? "Running QAOA…" : "Submit QAOA Job (Local Sim)"}
          </button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          {PREVIEW_DOMAINS.map((item) => {
            const active = selectedQuantumDomains.includes(item.domain);
            return (
              <button
                key={item.domain}
                type="button"
                onClick={() => toggleQuantumDomain(item.domain)}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 font-mono text-xs transition-colors",
                  active
                    ? "border-cobalt-ink/60 bg-cobalt-bg text-cobalt-ink"
                    : "border-border bg-subtle text-muted hover:text-ink",
                )}
              >
                {item.domain}
              </button>
            );
          })}
        </div>

        <div className="mt-5 grid gap-4 md:grid-cols-3">
          <div className="rounded-xl border border-border bg-subtle p-4">
            <p className="font-mono text-[10.5px] text-eu-ink uppercase">Partition Group A</p>
            <ul className="mt-2 space-y-1 font-mono text-xs text-ink">
              {quantumJob.groupA.map((domain) => (
                <li key={domain}>• {domain}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-border bg-subtle p-4">
            <p className="font-mono text-[10.5px] text-cobalt-ink uppercase">Partition Group B</p>
            <ul className="mt-2 space-y-1 font-mono text-xs text-ink">
              {quantumJob.groupB.map((domain) => (
                <li key={domain}>• {domain}</li>
              ))}
            </ul>
          </div>

          <div className="rounded-xl border border-border bg-subtle p-4 font-mono text-xs">
            <p className="text-[10.5px] text-muted uppercase">Job Telemetry ({quantumJob.jobId})</p>
            <div className="mt-2 space-y-1.5 text-body tabular-nums">
              <p>
                QAOA Cut: <span className="text-ink">{quantumJob.qaoaCutValue.toFixed(2)}</span> /
                Exact: <span className="text-ink">{quantumJob.exactOptimum.toFixed(2)}</span>
              </p>
              <p>
                Approx. Ratio:{" "}
                <span className="font-semibold text-eu-ink">
                  {(quantumJob.approximationRatio * 100).toFixed(1)}%
                </span>
              </p>
              <p className="text-[11px] text-muted">
                Backend: {quantumJob.backend} (p={quantumJob.depth}, {quantumJob.shots} shots)
              </p>
            </div>
          </div>
        </div>
      </section>
    </main>
  );
}
