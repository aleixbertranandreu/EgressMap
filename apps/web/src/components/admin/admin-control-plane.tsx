"use client";

import { AlertTriangle, Atom, Lock, Play, ShieldAlert, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { UsageTelemetryChart } from "@/components/admin/usage-telemetry-chart";
import { Starfield } from "@/components/globe/starfield";
import { fetchApiJson, getApiBaseUrl } from "@/lib/api/client";
import { useEtlHistory, useSystemHealth, useUsersList } from "@/lib/api/hooks";
import {
  PREVIEW_DOMAINS,
  PREVIEW_ENDPOINT_USAGE,
  PREVIEW_QUANTUM_JOB,
} from "@/lib/api/preview-data";
import { useAuthSession } from "@/lib/api/use-auth";
import type { EtlStreamEvent, QuantumJobResult, UserRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

type AdminTab = "pipelines" | "users" | "raw" | "quantum";

const TABS: ReadonlyArray<{ id: AdminTab; label: string }> = [
  { id: "pipelines", label: "Pipelines" },
  { id: "users", label: "Users & Usage" },
  { id: "raw", label: "Raw Data" },
  { id: "quantum", label: "Quantum QAOA" },
];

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
  const session = useAuthSession();
  const healthQuery = useSystemHealth();
  const ripeHistory = useEtlHistory("ripestat");
  const gleifHistory = useEtlHistory("gleif");
  const usersQuery = useUsersList();

  const [activeTab, setActiveTab] = useState<AdminTab>("pipelines");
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
        detail: "Simulated outage",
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

  // RBAC Gate (Module B1/C2): block signed-in non-admin users cleanly
  if (session && session.role !== "admin") {
    return (
      <main className="relative flex min-h-[calc(100dvh-68px)] items-center justify-center overflow-hidden bg-canvas px-6 text-center">
        <Starfield density={150} className="opacity-55" />
        <section className="relative z-10 max-w-md space-y-4">
          <div className="mx-auto grid size-10 place-items-center rounded-full border border-white/15 text-muted">
            <Lock className="size-4" />
          </div>
          <p className="font-mono text-[11px] tracking-[0.16em] text-crimson-ink uppercase">
            403 · Admin Access Required
          </p>
          <h1 className="text-2xl font-medium tracking-[-0.03em] text-ink">
            Restricted control plane
          </h1>
          <p className="text-sm text-muted">
            Signed in as <span className="font-mono text-body">{session.email}</span> (
            <span className="font-mono">{session.role}</span>). Administrator privileges are
            required to trigger ingestion pipelines, edit roles, or launch quantum jobs.
          </p>
          <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
            <Link
              href="/dashboard"
              className="rounded-full bg-ink px-5 py-2 text-xs font-medium text-[#03060c] transition-opacity hover:opacity-90"
            >
              Open Analytics
            </Link>
            <Link
              href="/account"
              className="rounded-full border border-white/15 px-5 py-2 text-xs font-medium text-ink transition-colors hover:border-white/35"
            >
              Account settings
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="relative min-h-[calc(100dvh-68px)] overflow-hidden bg-canvas">
      <Starfield density={110} className="opacity-40" />

      <div className="relative z-10 mx-auto max-w-[1100px] px-6 pt-8 pb-24">
        {/* Clean Header */}
        <header className="flex flex-wrap items-end justify-between gap-4 pb-6">
          <div className="space-y-1.5">
            <div className="flex flex-wrap items-center gap-3">
              <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                Operations &amp; Control Plane
              </p>
              {healthQuery.isPreview ? (
                <span className="inline-flex items-center gap-1.5 text-xs text-amber-ink">
                  <AlertTriangle className="size-3.5" />
                  Preview mode · API offline
                </span>
              ) : null}
            </div>
            <h1 className="font-sans text-[clamp(1.85rem,3.4vw,2.45rem)] leading-tight font-medium tracking-[-0.03em] text-ink">
              Admin
            </h1>
          </div>

          <button
            type="button"
            onClick={() => setSimulatedOutage((prev) => !prev)}
            className={cn(
              "inline-flex cursor-pointer items-center gap-1.5 font-mono text-xs transition-colors",
              simulatedOutage ? "text-crimson-ink" : "text-muted hover:text-ink",
            )}
          >
            <ShieldAlert className="size-3.5" />
            {simulatedOutage ? "Recover N1 outage" : "Simulate N1 outage"}
          </button>
        </header>

        {/* Always-Visible Slim N1 Health Strip — zero heavy cards */}
        <section
          aria-label="System health"
          className="flex flex-wrap items-center gap-x-6 gap-y-2.5 border-y border-white/10 py-3.5 font-mono text-xs"
        >
          {displayedServices.map((svc) => {
            const dotClass =
              svc.status === "healthy"
                ? "bg-eu-ink"
                : svc.status === "degraded"
                  ? "bg-amber-ink"
                  : "bg-crimson-ink";
            const statusClass =
              svc.status === "healthy"
                ? "text-muted"
                : svc.status === "degraded"
                  ? "text-amber-ink"
                  : "text-crimson-ink";

            return (
              <div key={svc.name} className="inline-flex items-center gap-2">
                <span aria-hidden="true" className={cn("size-2 rounded-full", dotClass)} />
                <span className="text-body">
                  {svc.name.replace(" (3-Node Raft)", "").replace(" (Module E)", "")}
                </span>
                <span className={cn("tabular-nums", statusClass)}>
                  {svc.status === "down"
                    ? svc.circuitState
                      ? `down · ${svc.circuitState}`
                      : "down"
                    : svc.circuitState
                      ? svc.circuitState
                      : svc.latencyMs != null
                        ? `${svc.latencyMs}ms`
                        : "ok"}
                </span>
              </div>
            );
          })}
        </section>

        {/* Minimalist Tab Bar */}
        <div
          role="tablist"
          aria-label="Admin sections"
          className="mt-6 flex flex-wrap gap-6 border-b border-white/10"
        >
          {TABS.map((tab) => {
            const isSelected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={isSelected}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "-mb-px cursor-pointer border-b-2 pb-3 text-sm font-medium transition-colors",
                  isSelected
                    ? "border-ink text-ink"
                    : "border-transparent text-muted hover:text-body",
                )}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          {/* TAB 1: Pipelines (ETL + Live gRPC WatchRun SSE) */}
          {activeTab === "pipelines" ? (
            <section role="tabpanel" className="mt-8 space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-medium text-ink">
                    ETL Pipelines &amp; Live gRPC Stream
                  </h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Idempotent <code className="font-mono">StartRun</code> triggers bridged over SSE
                    from internal <code className="font-mono">WatchRun</code>.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={runningSource !== null}
                    onClick={() => triggerEtl("ripestat")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-xs font-medium text-[#03060c] transition-opacity hover:opacity-90 disabled:opacity-50"
                  >
                    <Play className="size-3.5" />
                    Run RIPEstat
                  </button>

                  <button
                    type="button"
                    disabled={runningSource !== null}
                    onClick={() => triggerEtl("gleif")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-white/35 disabled:opacity-50"
                  >
                    <Play className="size-3.5" />
                    Run GLEIF LEI
                  </button>
                </div>
              </div>

              {/* Slim Progress + Live Console */}
              <div className="space-y-3">
                <div className="flex items-center justify-between font-mono text-[11px] text-muted">
                  <span>
                    {runningSource ? `Streaming WatchRun (${runningSource})…` : "Idle — ready"}
                  </span>
                  <span className="tabular-nums">{progressPct}%</span>
                </div>
                <div className="h-1 w-full overflow-hidden rounded-full bg-white/8">
                  <div
                    className="h-full rounded-full bg-cobalt-ink transition-all duration-300"
                    style={{ width: `${progressPct}%` }}
                  />
                </div>

                <div className="max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-[#02050b]/90 p-4 font-mono text-xs leading-relaxed">
                  {streamEvents.length === 0 ? (
                    <p className="text-muted">
                      Trigger RIPEstat or GLEIF above to observe real-time gRPC WatchRun events.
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
              </div>

              {/* Run History */}
              <div className="space-y-3 border-t border-white/10 pt-6">
                <h3 className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                  Recent Runs
                </h3>
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left font-mono text-xs">
                    <thead>
                      <tr className="border-b border-white/10 text-[10.5px] text-muted uppercase">
                        <th className="py-2.5 pr-4">Run ID</th>
                        <th className="px-3 py-2.5">Source</th>
                        <th className="px-3 py-2.5">Status</th>
                        <th className="px-3 py-2.5 text-right">Fetched</th>
                        <th className="px-3 py-2.5 text-right">Stored</th>
                        <th className="py-2.5 pl-3 text-right">Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/8">
                      {allHistory.map((run) => (
                        <tr key={run.runId}>
                          <td className="py-3 pr-4 text-ink">{run.runId}</td>
                          <td className="px-3 py-3 text-cobalt-ink">{run.source}</td>
                          <td className="px-3 py-3 uppercase">{run.status}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{run.fetched}</td>
                          <td className="px-3 py-3 text-right tabular-nums">{run.stored}</td>
                          <td className="py-3 pl-3 text-right tabular-nums">
                            <span className={run.errors > 0 ? "text-amber-ink" : "text-eu-ink"}>
                              {run.errors}
                            </span>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </section>
          ) : null}

          {/* TAB 2: Users & API Usage Telemetry */}
          {activeTab === "users" ? (
            <section role="tabpanel" className="mt-8 space-y-10">
              <div>
                <h2 className="text-lg font-medium text-ink">Endpoint Usage Telemetry (24h)</h2>
                <p className="mt-0.5 mb-5 text-xs text-muted">
                  Request volume, error rates, and p95 latency from structured JSON logs.
                </p>
                <UsageTelemetryChart data={PREVIEW_ENDPOINT_USAGE} />
              </div>

              <div className="border-t border-white/10 pt-8">
                <h2 className="text-lg font-medium text-ink">Users &amp; Roles (RBAC)</h2>
                <p className="mt-0.5 mb-4 text-xs text-muted">
                  Promote/demote roles or soft-delete accounts via{" "}
                  <code className="font-mono">/users</code>.
                </p>

                <div className="divide-y divide-white/8">
                  {displayedUsers.map((user) => (
                    <div
                      key={user.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="font-mono font-medium text-ink">{user.email}</span>
                        <span
                          className={cn(
                            "font-mono text-[11px] uppercase",
                            user.role === "admin" ? "text-cobalt-ink" : "text-muted",
                          )}
                        >
                          {user.role}
                        </span>
                        <span className="font-mono text-[11px] text-muted tabular-nums">
                          {user.requestsLast24h} req/24h
                        </span>
                      </div>

                      <div className="flex items-center gap-4">
                        <button
                          type="button"
                          onClick={() => toggleUserRole(user)}
                          className="cursor-pointer font-mono text-[11px] text-body transition-colors hover:text-ink"
                        >
                          Switch to {user.role === "admin" ? "user" : "admin"}
                        </button>

                        <button
                          type="button"
                          aria-label={`Soft delete ${user.email}`}
                          onClick={() => softDeleteUser(user.id)}
                          className="cursor-pointer text-muted transition-colors hover:text-crimson-ink"
                        >
                          <Trash2 className="size-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </section>
          ) : null}

          {/* TAB 3: Raw Upstream Data */}
          {activeTab === "raw" ? (
            <section role="tabpanel" className="mt-8 space-y-5">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-medium text-ink">Raw Upstream Payloads</h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Inspect live cached records from RIPEstat and GLEIF Global LEI (CC0).
                  </p>
                </div>

                <div className="inline-flex rounded-full border border-white/12 bg-[#060b16]/80 p-1">
                  <button
                    type="button"
                    onClick={() => setRawTab("ripestat")}
                    className={cn(
                      "cursor-pointer rounded-full px-3.5 py-1 font-mono text-xs transition-colors",
                      rawTab === "ripestat" ? "bg-white/14 text-ink" : "text-muted hover:text-ink",
                    )}
                  >
                    RIPEstat
                  </button>
                  <button
                    type="button"
                    onClick={() => setRawTab("gleif")}
                    className={cn(
                      "cursor-pointer rounded-full px-3.5 py-1 font-mono text-xs transition-colors",
                      rawTab === "gleif" ? "bg-white/14 text-ink" : "text-muted hover:text-ink",
                    )}
                  >
                    GLEIF LEI
                  </button>
                </div>
              </div>

              <pre className="overflow-auto rounded-xl border border-white/10 bg-[#02050b]/90 p-5 font-mono text-xs leading-relaxed text-body">
                {JSON.stringify(
                  rawTab === "ripestat" ? RAW_SAMPLE_RIPESTAT : RAW_SAMPLE_GLEIF,
                  null,
                  2,
                )}
              </pre>
            </section>
          ) : null}

          {/* TAB 4: Quantum QAOA Max-Cut (Module F) */}
          {activeTab === "quantum" ? (
            <section role="tabpanel" className="mt-8 space-y-7">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-medium text-ink">Quantum QAOA Max-Cut Partitioner</h2>
                  <p className="mt-0.5 max-w-xl text-xs text-muted">
                    Select 4–10 monitored domains to partition into two maximally independent
                    infrastructure groups by ASN and legal parent dissimilarity (Qiskit 2.6 local
                    simulator default).
                  </p>
                </div>

                <button
                  type="button"
                  disabled={quantumRunning}
                  onClick={launchQuantumJob}
                  className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-ink px-4 py-2 text-xs font-medium text-[#03060c] transition-opacity hover:opacity-90 disabled:opacity-50"
                >
                  <Atom className="size-3.5" />
                  {quantumRunning ? "Running QAOA…" : "Run QAOA Job"}
                </button>
              </div>

              <div className="flex flex-wrap gap-2">
                {PREVIEW_DOMAINS.map((item) => {
                  const active = selectedQuantumDomains.includes(item.domain);
                  return (
                    <button
                      key={item.domain}
                      type="button"
                      onClick={() => toggleQuantumDomain(item.domain)}
                      className={cn(
                        "cursor-pointer rounded-full border px-3.5 py-1 font-mono text-xs transition-colors",
                        active
                          ? "border-white/35 bg-white/12 text-ink"
                          : "border-white/10 text-muted hover:border-white/25 hover:text-ink",
                      )}
                    >
                      {item.domain}
                    </button>
                  );
                })}
              </div>

              <div className="grid gap-8 border-t border-white/10 pt-6 md:grid-cols-2">
                <div>
                  <p className="font-mono text-[11px] tracking-[0.1em] text-eu-ink uppercase">
                    Partition Group A
                  </p>
                  <ul className="mt-3 divide-y divide-white/8 font-mono text-xs text-ink">
                    {quantumJob.groupA.map((domain) => (
                      <li key={domain} className="py-2.5">
                        {domain}
                      </li>
                    ))}
                  </ul>
                </div>

                <div>
                  <p className="font-mono text-[11px] tracking-[0.1em] text-cobalt-ink uppercase">
                    Partition Group B
                  </p>
                  <ul className="mt-3 divide-y divide-white/8 font-mono text-xs text-ink">
                    {quantumJob.groupB.map((domain) => (
                      <li key={domain} className="py-2.5">
                        {domain}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-x-8 gap-y-2 border-t border-white/10 pt-5 font-mono text-xs text-muted tabular-nums">
                <span>
                  Job <strong className="font-medium text-ink">{quantumJob.jobId}</strong>
                </span>
                <span>
                  QAOA Cut{" "}
                  <strong className="font-medium text-ink">
                    {quantumJob.qaoaCutValue.toFixed(2)}
                  </strong>{" "}
                  / Exact{" "}
                  <strong className="font-medium text-ink">
                    {quantumJob.exactOptimum.toFixed(2)}
                  </strong>
                </span>
                <span>
                  Approx. Ratio{" "}
                  <strong className="font-semibold text-eu-ink">
                    {(quantumJob.approximationRatio * 100).toFixed(1)}%
                  </strong>
                </span>
                <span>
                  {quantumJob.backend} (p={quantumJob.depth}, {quantumJob.shots} shots)
                </span>
              </div>
            </section>
          ) : null}
        </motion.div>
      </div>
    </main>
  );
}
