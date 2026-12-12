"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Lock, Play, Trash2 } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { UsageTelemetryChart } from "@/components/admin/usage-telemetry-chart";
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

  // RBAC gate: block signed-in non-admin users cleanly
  if (session && session.role !== "admin") {
    return (
      <main className="flex min-h-[calc(100dvh-56px)] items-center justify-center bg-canvas px-6">
        <section className="w-full max-w-md space-y-4 rounded-lg border border-white/10 bg-surface-solid p-7">
          <div className="flex items-center gap-2.5 text-crimson-ink">
            <Lock className="size-4 shrink-0" />
            <span className="text-xs font-medium">Admin access required</span>
          </div>

          <div className="space-y-2">
            <h1 className="text-xl font-medium tracking-[-0.025em] text-ink">
              Restricted control plane
            </h1>
            <p className="text-sm leading-relaxed text-muted">
              Signed in as <span className="font-mono text-xs text-body">{session.email}</span> (
              <span className="text-body">{session.role}</span>). Administrator privileges are
              required to trigger ingestion pipelines or manage user accounts.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 pt-2">
            <Link
              href="/dashboard"
              className="rounded-md bg-ink px-4 py-2 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90"
            >
              Open Analytics
            </Link>
            <Link
              href="/account"
              className="rounded-md border border-white/14 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-white/30"
            >
              Account settings
            </Link>
          </div>
        </section>
      </main>
    );
  }

  return (
    <main className="min-h-[calc(100dvh-56px)] bg-canvas">
      <div className="mx-auto max-w-[1100px] px-6 pt-10 pb-24">
        <header className="flex flex-wrap items-baseline justify-between gap-4 pb-6">
          <div className="space-y-1">
            <h1 className="text-[clamp(1.65rem,3vw,2.2rem)] leading-tight font-medium tracking-[-0.03em] text-ink">
              Admin
            </h1>
            <p className="text-xs text-muted">
              Ingestion pipelines, service health, API usage, and user roles.
            </p>
          </div>
        </header>

        {/* Horizontal Service Health Strip */}
        <section
          aria-label="System health"
          className="flex flex-wrap items-center gap-x-6 gap-y-2.5 border-y border-white/10 py-3.5 text-xs"
        >
          {healthQuery.data ? (
            healthQuery.data.services.map((svc) => (
              <div key={svc.name} title={svc.detail} className="inline-flex items-center gap-2">
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 rounded-full",
                    svc.status === "healthy"
                      ? "bg-eu-ink"
                      : svc.status === "degraded"
                        ? "bg-amber-ink"
                        : "bg-crimson-ink",
                  )}
                />
                <span className="font-medium text-body">{svc.name}</span>
                <span
                  className={cn(
                    "font-mono text-[11px] tabular-nums",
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

        {/* Flush Underlined Tabs */}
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
                "-mb-px cursor-pointer border-b-2 pb-3 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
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
          transition={{ duration: 0.16, ease: "easeOut" }}
        >
          {activeTab === "pipelines" ? (
            <section role="tabpanel" className="mt-8 space-y-8">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div className="max-w-xl">
                  <h2 className="text-base font-medium text-ink">ETL pipelines</h2>
                  <p className="mt-1 text-xs leading-relaxed text-muted">
                    RIPEstat scans every watchlist site in a real browser; GLEIF resolves each
                    server operator to its ultimate legal parent. Progress streams live below.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    disabled={runningSource !== null}
                    onClick={() => triggerEtl("ripestat")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-ink px-3.5 py-2 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Play className="size-3.5" />
                    Scan watchlist
                  </button>
                  <button
                    type="button"
                    disabled={runningSource !== null}
                    onClick={() => triggerEtl("gleif")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/14 bg-surface-solid px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:border-white/30 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    <Play className="size-3.5" />
                    Resolve legal owners
                  </button>
                </div>
              </div>

              {/* Live SSE Log Output */}
              <div className="space-y-2.5">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <span>
                    {runningSource
                      ? `Running ${runningSource} pipeline…`
                      : last
                        ? `Last run ${last.status}`
                        : "Idle"}
                  </span>
                  {last ? (
                    <span className="font-mono text-[11px] tabular-nums">
                      fetched {last.fetched} · stored {last.stored} · errors {last.errors}
                    </span>
                  ) : null}
                </div>

                {runError ? (
                  <p role="alert" className="text-xs text-crimson-ink">
                    {runError}
                  </p>
                ) : null}

                <div
                  aria-live="polite"
                  className="max-h-56 overflow-y-auto rounded-lg border border-white/10 bg-[#070a11] p-4 font-mono text-xs leading-relaxed"
                >
                  {events.length === 0 ? (
                    <p className="font-sans text-muted">
                      Start a run to follow its live stream event by event.
                    </p>
                  ) : (
                    events.map((evt) => (
                      <div key={evt.id} className={STATUS_CLASS[evt.status]}>
                        <span className="text-muted tabular-nums">
                          [{evt.timestamp.slice(11, 19)}]
                        </span>{" "}
                        <span className="font-semibold">{evt.stage}</span> — {evt.message}
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Run History Table */}
              <div className="space-y-3 border-t border-white/10 pt-8">
                <h3 className="text-sm font-medium text-ink">Recent runs</h3>
                {history.length === 0 ? (
                  <p className="text-xs text-muted">No runs recorded yet.</p>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full border-collapse text-left text-xs">
                      <thead>
                        <tr className="border-b border-white/12 text-xs text-muted">
                          <th className="py-2.5 pr-4 font-medium">Started</th>
                          <th className="px-3 py-2.5 font-medium">Source</th>
                          <th className="px-3 py-2.5 font-medium">Status</th>
                          <th className="px-3 py-2.5 text-right font-medium">Fetched</th>
                          <th className="px-3 py-2.5 text-right font-medium">Stored</th>
                          <th className="py-2.5 pl-3 text-right font-medium">Errors</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/8">
                        {history.map((run) => (
                          <tr
                            key={run.runId}
                            title={run.errorSummary ?? run.runId}
                            className="transition-colors hover:bg-white/[0.03]"
                          >
                            <td className="py-3 pr-4 font-mono text-ink tabular-nums">
                              {run.startedAt.slice(0, 16).replace("T", " ")}
                            </td>
                            <td className="px-3 py-3 font-mono text-cobalt-ink">{run.source}</td>
                            <td
                              className={cn(
                                "px-3 py-3 font-medium capitalize",
                                STATUS_CLASS[run.status],
                              )}
                            >
                              {run.status}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-body tabular-nums">
                              {run.fetched}
                            </td>
                            <td className="px-3 py-3 text-right font-mono text-body tabular-nums">
                              {run.stored}
                            </td>
                            <td className="py-3 pl-3 text-right font-mono tabular-nums">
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
                <h2 className="text-base font-medium text-ink">Endpoint usage (24h)</h2>
                <p className="mt-1 mb-5 text-xs text-muted">
                  Request volume, error rate, and p95 latency measured directly by the API.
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
                <h2 className="text-base font-medium text-ink">Users &amp; roles</h2>
                <p className="mt-1 mb-4 text-xs text-muted">
                  Promote or demote accounts, or soft-delete them to revoke active sessions.
                </p>

                {userError ? (
                  <p role="alert" className="mb-3 text-xs text-crimson-ink">
                    {userError}
                  </p>
                ) : null}

                <div className="divide-y divide-white/8 border-t border-white/10">
                  {(usersQuery.data ?? []).map((user) => (
                    <div
                      key={user.id}
                      className="flex flex-wrap items-center justify-between gap-4 py-3.5 text-xs"
                    >
                      <div className="flex flex-wrap items-center gap-4">
                        <span className="font-mono font-medium text-ink">{user.email}</span>
                        <span
                          className={cn(
                            "font-medium capitalize",
                            user.role === "admin" ? "text-cobalt-ink" : "text-muted",
                          )}
                        >
                          {user.role}
                        </span>
                        <span className="font-mono text-[11px] text-muted tabular-nums">
                          {user.requestsLast24h} req / 24h
                        </span>
                      </div>

                      <div className="flex items-center gap-4">
                        <button
                          type="button"
                          onClick={() => changeRole(user)}
                          className="cursor-pointer rounded-md border border-white/10 px-2.5 py-1 text-xs text-body transition-colors hover:border-white/25 hover:text-ink"
                        >
                          Switch to {user.role === "admin" ? "user" : "admin"}
                        </button>
                        <button
                          type="button"
                          aria-label={`Soft delete ${user.email}`}
                          onClick={() => softDelete(user)}
                          className="cursor-pointer p-1 text-muted transition-colors hover:text-crimson-ink"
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
