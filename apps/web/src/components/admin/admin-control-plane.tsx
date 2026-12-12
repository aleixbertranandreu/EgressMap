"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Play, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { UsageTelemetryChart } from "@/components/admin/usage-telemetry-chart";
import { Starfield } from "@/components/globe/starfield";
import { DataNotice } from "@/components/ui/data-state";
import { ApiRequestError, fetchApiJson } from "@/lib/api/client";
import { useEtlHistory, useSystemHealth, useUsersList } from "@/lib/api/hooks";
import { followRun, startEtlRun } from "@/lib/api/stream";
import { useAuthSession } from "@/lib/api/use-auth";
import type { EndpointUsageStat, EtlStreamEvent, RunStatus, UserRecord } from "@/lib/types";
import { cn } from "@/lib/utils";

type AdminTab = "pipelines" | "users";
type Source = "ripestat" | "gleif";

const TABS: ReadonlyArray<{ id: AdminTab; label: string }> = [
  { id: "pipelines", label: "Pipelines" },
  { id: "users", label: "Users & Usage" },
];

const STATUS_CLASS: Record<RunStatus, string> = {
  queued: "text-muted",
  running: "text-cobalt-ink",
  completed: "text-eu-ink",
  partial: "text-amber-ink",
  failed: "text-crimson-ink",
};

export function AdminControlPlane() {
  const session = useAuthSession();
  const queryClient = useQueryClient();
  const healthQuery = useSystemHealth();
  const ripeHistory = useEtlHistory("ripestat");
  const gleifHistory = useEtlHistory("gleif");
  const usersQuery = useUsersList();
  const usageQuery = useQuery<EndpointUsageStat[], Error>({
    queryKey: ["admin", "usage"],
    queryFn: () => fetchApiJson<EndpointUsageStat[]>("/admin/usage"),
    enabled: session?.role === "admin",
    retry: false,
  });

  const [activeTab, setActiveTab] = useState<AdminTab>("pipelines");
  const [events, setEvents] = useState<EtlStreamEvent[]>([]);
  const [runningSource, setRunningSource] = useState<Source | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const [userError, setUserError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);

  const history = [...(ripeHistory.data ?? []), ...(gleifHistory.data ?? [])].sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  );
  const last = events.at(-1);

  async function triggerEtl(source: Source) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunningSource(source);
    setRunError(null);
    setEvents([]);
    try {
      const { runId } = await startEtlRun(source);
      await followRun(
        runId,
        (event) => setEvents((prev) => [...prev.slice(-199), event]),
        controller.signal,
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setRunError(
          err instanceof ApiRequestError ? err.message : "Lost contact with the ingestion service.",
        );
      }
    } finally {
      setRunningSource(null);
      await queryClient.invalidateQueries();
    }
  }

  async function changeRole(user: UserRecord) {
    setUserError(null);
    try {
      await fetchApiJson(`/users/${user.id}/role`, {
        method: "PUT",
        body: JSON.stringify({ role: user.role === "admin" ? "user" : "admin" }),
      });
      await usersQuery.refetch();
    } catch (err) {
      setUserError(err instanceof ApiRequestError ? err.message : "Could not change the role.");
    }
  }

  async function softDelete(user: UserRecord) {
    setUserError(null);
    try {
      await fetchApiJson(`/users/${user.id}`, { method: "DELETE" });
      await usersQuery.refetch();
    } catch (err) {
      setUserError(err instanceof ApiRequestError ? err.message : "Could not delete the user.");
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
            required to trigger ingestion pipelines or manage users.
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
        <header className="space-y-1.5 pb-6">
          <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
            Operations &amp; Control Plane
          </p>
          <h1 className="font-sans text-[clamp(1.85rem,3.4vw,2.45rem)] leading-tight font-medium tracking-[-0.03em] text-ink">
            Admin
          </h1>
        </header>

        <section
          aria-label="System health"
          className="flex flex-wrap items-center gap-x-6 gap-y-2.5 border-y border-white/10 py-3.5 font-mono text-xs"
        >
          {healthQuery.data ? (
            healthQuery.data.services.map((svc) => (
              <div key={svc.name} title={svc.detail} className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-2 rounded-full",
                    svc.status === "healthy"
                      ? "bg-eu-ink"
                      : svc.status === "degraded"
                        ? "bg-amber-ink"
                        : "bg-crimson-ink",
                  )}
                />
                <span className="text-body">{svc.name}</span>
                <span
                  className={cn(
                    "tabular-nums",
                    svc.status === "healthy" ? "text-muted" : "text-amber-ink",
                  )}
                >
                  {svc.circuitState ?? (svc.latencyMs != null ? `${svc.latencyMs}ms` : svc.status)}
                </span>
              </div>
            ))
          ) : (
            <span className="text-muted">
              {healthQuery.isLoading ? "Checking services…" : "API unreachable"}
            </span>
          )}
        </section>

        <div
          role="tablist"
          aria-label="Admin sections"
          className="mt-6 flex gap-6 border-b border-white/10"
        >
          {TABS.map((tab) => (
            <button
              key={tab.id}
              role="tab"
              type="button"
              aria-selected={activeTab === tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={cn(
                "-mb-px cursor-pointer border-b-2 pb-3 text-sm font-medium transition-colors",
                activeTab === tab.id
                  ? "border-ink text-ink"
                  : "border-transparent text-muted hover:text-body",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>

        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 4 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.18, ease: "easeOut" }}
        >
          {activeTab === "pipelines" ? (
            <section role="tabpanel" className="mt-8 space-y-8">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div>
                  <h2 className="text-lg font-medium text-ink">ETL pipelines</h2>
                  <p className="mt-0.5 text-xs text-muted">
                    RIPEstat scans every watchlist site in a real browser; GLEIF resolves each
                    server operator to its legal parent. Progress streams live.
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
                    Scan watchlist
                  </button>
                  <button
                    type="button"
                    disabled={runningSource !== null}
                    onClick={() => triggerEtl("gleif")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-white/15 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-white/35 disabled:opacity-50"
                  >
                    <Play className="size-3.5" />
                    Resolve legal owners
                  </button>
                </div>
              </div>

              <div className="space-y-3">
                <div className="flex items-center justify-between font-mono text-[11px] text-muted">
                  <span>
                    {runningSource
                      ? `Running ${runningSource}…`
                      : last
                        ? `Last run ${last.status}`
                        : "Idle"}
                  </span>
                  {last ? (
                    <span className="tabular-nums">
                      fetched {last.fetched} · stored {last.stored} · errors {last.errors}
                    </span>
                  ) : null}
                </div>
                {runError ? (
                  <p role="alert" className="font-mono text-xs text-crimson-ink">
                    {runError}
                  </p>
                ) : null}
                <div
                  aria-live="polite"
                  className="max-h-56 overflow-y-auto rounded-xl border border-white/10 bg-[#02050b]/90 p-4 font-mono text-xs leading-relaxed"
                >
                  {events.length === 0 ? (
                    <p className="text-muted">Start a run to follow it here, event by event.</p>
                  ) : (
                    events.map((evt) => (
                      <div key={evt.id} className={STATUS_CLASS[evt.status]}>
                        <span className="text-muted">[{evt.timestamp.slice(11, 19)}]</span>{" "}
                        <span className="font-semibold">{evt.stage}</span> — {evt.message}
                      </div>
                    ))
                  )}
                </div>
              </div>

              <div className="space-y-3 border-t border-white/10 pt-6">
                <h3 className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                  Recent runs
                </h3>
                {history.length === 0 ? (
                  <p className="font-mono text-xs text-muted">No runs recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left font-mono text-xs">
                      <thead>
                        <tr className="border-b border-white/10 text-[10.5px] text-muted uppercase">
                          <th className="py-2.5 pr-4">Started</th>
                          <th className="px-3 py-2.5">Source</th>
                          <th className="px-3 py-2.5">Status</th>
                          <th className="px-3 py-2.5 text-right">Fetched</th>
                          <th className="px-3 py-2.5 text-right">Stored</th>
                          <th className="py-2.5 pl-3 text-right">Errors</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8">
                        {history.map((run) => (
                          <tr key={run.runId} title={run.errorSummary ?? run.runId}>
                            <td className="py-3 pr-4 text-ink tabular-nums">
                              {run.startedAt.slice(0, 16).replace("T", " ")}
                            </td>
                            <td className="px-3 py-3 text-cobalt-ink">{run.source}</td>
                            <td className={cn("px-3 py-3 uppercase", STATUS_CLASS[run.status])}>
                              {run.status}
                            </td>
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
                )}
              </div>
            </section>
          ) : (
            <section role="tabpanel" className="mt-8 space-y-10">
              <div>
                <h2 className="text-lg font-medium text-ink">Endpoint usage (24h)</h2>
                <p className="mt-0.5 mb-5 text-xs text-muted">
                  Request volume, error rate and p95 latency, measured by the API itself.
                </p>
                {usageQuery.data && usageQuery.data.length > 0 ? (
                  <UsageTelemetryChart data={usageQuery.data} />
                ) : (
                  <DataNotice
                    kind={usageQuery.isLoading ? "loading" : usageQuery.error ? "error" : "empty"}
                    title={
                      usageQuery.isLoading
                        ? "Loading usage"
                        : usageQuery.error
                          ? "Usage unavailable"
                          : "No requests recorded in the last 24h"
                    }
                  />
                )}
              </div>

              <div className="border-t border-white/10 pt-8">
                <h2 className="text-lg font-medium text-ink">Users &amp; roles</h2>
                <p className="mt-0.5 mb-4 text-xs text-muted">
                  Promote or demote accounts, or soft-delete them (sessions are revoked).
                </p>
                {userError ? (
                  <p role="alert" className="mb-3 font-mono text-xs text-crimson-ink">
                    {userError}
                  </p>
                ) : null}
                <div className="divide-y divide-white/8">
                  {(usersQuery.data ?? []).map((user) => (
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
                          onClick={() => changeRole(user)}
                          className="cursor-pointer font-mono text-[11px] text-body transition-colors hover:text-ink"
                        >
                          Switch to {user.role === "admin" ? "user" : "admin"}
                        </button>
                        <button
                          type="button"
                          aria-label={`Soft delete ${user.email}`}
                          onClick={() => softDelete(user)}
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
          )}
        </motion.div>
      </div>
    </main>
  );
}
