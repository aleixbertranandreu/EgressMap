"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Play, Trash2 } from "lucide-react";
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

  if (session && session.role !== "admin") {
    return (
      <main className="paper-surface min-h-[calc(100dvh-48px)]">
        <div className="mx-auto max-w-[680px] px-6 pt-20 pb-24">
          <div className="space-y-4 border-y border-border py-12">
            <p className="text-xs font-medium text-crimson-ink">Admin access required</p>
            <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink">
              Restricted control plane
            </h1>
            <p className="text-sm leading-relaxed text-muted">
              Signed in as <span className="font-mono text-ink">{session.email}</span> (
              <span className="text-body">{session.role}</span>). Administrator privileges are
              required to run ingestion pipelines or manage accounts.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link
                href="/dashboard"
                className="rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-[#f7f6f2] transition-opacity hover:opacity-85"
              >
                Open Analytics
              </Link>
              <Link
                href="/account"
                className="rounded-[4px] border border-border-strong px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
              >
                Account settings
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="paper-surface min-h-[calc(100dvh-48px)]">
      <div className="mx-auto max-w-[1020px] px-6 pt-10 pb-24">
        {/* Header + Health Strip */}
        <header className="space-y-5 border-b border-border pb-6">
          <div className="flex flex-wrap items-baseline justify-between gap-4">
            <div>
              <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink">Admin</h1>
              <p className="mt-1 text-xs text-muted">
                Ingestion pipelines, service health, API usage, and user roles.
              </p>
            </div>

            <section
              aria-label="System health"
              className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs"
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
                    <span className="font-medium text-ink">{svc.name}</span>
                    <span
                      className={cn(
                        "font-mono text-[11px] tabular-nums",
                        svc.status === "healthy" ? "text-muted" : "text-amber-ink",
                      )}
                    >
                      {svc.circuitState ??
                        (svc.latencyMs != null ? `${svc.latencyMs}ms` : svc.status)}
                    </span>
                  </div>
                ))
              ) : (
                <span className="text-muted">
                  {healthQuery.isLoading ? "Checking services…" : "API unreachable"}
                </span>
              )}
            </section>
          </div>

          <div role="tablist" aria-label="Admin sections" className="flex gap-6">
            {TABS.map((tab) => (
              <button
                key={tab.id}
                role="tab"
                type="button"
                aria-selected={activeTab === tab.id}
                onClick={() => setActiveTab(tab.id)}
                className={cn(
                  "-mb-[25px] cursor-pointer border-b-2 pb-3 text-sm font-medium transition-colors",
                  activeTab === tab.id
                    ? "border-ink text-ink"
                    : "border-transparent text-muted hover:text-ink",
                )}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </header>

        {activeTab === "pipelines" ? (
          <section role="tabpanel" className="mt-10 space-y-12">
            {/* Live Pipeline Runner */}
            <div className="space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-4">
                <div>
                  <h2 className="text-base font-semibold text-ink">ETL pipelines</h2>
                  <p className="mt-0.5 text-xs text-muted">
                    Scan watchlist domains in Chromium + RIPEstat, or resolve corporate owners via
                    GLEIF.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    disabled={runningSource !== null}
                    onClick={() => triggerEtl("ripestat")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] bg-ink px-3.5 py-1.5 text-xs font-medium text-[#f7f6f2] transition-opacity hover:opacity-85 disabled:opacity-45"
                  >
                    <Play className="size-3.5" />
                    Scan watchlist
                  </button>
                  <button
                    type="button"
                    disabled={runningSource !== null}
                    onClick={() => triggerEtl("gleif")}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink disabled:opacity-45"
                  >
                    <Play className="size-3.5" />
                    Resolve legal owners
                  </button>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                <span>
                  {runningSource
                    ? `Streaming ${runningSource} pipeline…`
                    : last
                      ? `Last run: ${last.status}`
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
                className="max-h-56 overflow-y-auto border border-border bg-subtle p-4 font-mono text-xs leading-relaxed"
              >
                {events.length === 0 ? (
                  <p className="font-sans text-muted">
                    Start a run above to stream live ingestion events here.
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

            {/* Run History Table Directly on Paper */}
            <div className="space-y-4 border-t border-border pt-10">
              <h3 className="text-base font-semibold text-ink">Recent runs</h3>
              {history.length === 0 ? (
                <p className="text-xs text-muted">No runs recorded yet.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left text-xs">
                    <thead>
                      <tr className="border-b border-border text-[11px] text-muted">
                        <th className="py-2.5 pr-4 font-medium">Started</th>
                        <th className="px-3 py-2.5 font-medium">Source</th>
                        <th className="px-3 py-2.5 font-medium">Status</th>
                        <th className="px-3 py-2.5 text-right font-medium">Fetched</th>
                        <th className="px-3 py-2.5 text-right font-medium">Stored</th>
                        <th className="py-2.5 pl-3 text-right font-medium">Errors</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-border">
                      {history.map((run) => (
                        <tr
                          key={run.runId}
                          title={run.errorSummary ?? run.runId}
                          className="transition-colors hover:bg-subtle/70"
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
          <section role="tabpanel" className="mt-10 space-y-12">
            <div>
              <h2 className="text-base font-semibold text-ink">Endpoint usage (24h)</h2>
              <p className="mt-0.5 mb-5 text-xs text-muted">
                Request volume, error rate, and p95 latency measured by the API.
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

            <div className="border-t border-border pt-10">
              <h2 className="text-base font-semibold text-ink">Users &amp; roles</h2>
              <p className="mt-0.5 mb-5 text-xs text-muted">
                Promote or demote accounts, or soft-delete them to revoke active sessions.
              </p>

              {userError ? (
                <p role="alert" className="mb-3 text-xs text-crimson-ink">
                  {userError}
                </p>
              ) : null}

              <div className="divide-y divide-border border-t border-border">
                {(usersQuery.data ?? []).map((user) => (
                  <div
                    key={user.id}
                    className="flex flex-wrap items-center justify-between gap-4 py-3 text-xs"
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
                        className="cursor-pointer rounded-[4px] border border-border-strong px-2.5 py-1 text-xs text-body transition-colors hover:border-ink hover:text-ink"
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
      </div>
    </main>
  );
}
