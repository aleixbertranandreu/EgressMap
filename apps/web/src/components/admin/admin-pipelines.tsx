"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { ApiRequestError } from "@/lib/api/client";
import { useAnalyticsSummary, useEtlHistory } from "@/lib/api/hooks";
import { followRun, startEtlRun } from "@/lib/api/stream";
import type { EtlRunRecord, EtlStreamEvent, RunStatus } from "@/lib/types";
import { cn } from "@/lib/utils";

type Source = "ripestat" | "gleif";

export const STATUS_TONE: Record<RunStatus, string> = {
  queued: "text-muted",
  running: "text-cobalt-ink",
  completed: "text-eu-ink",
  partial: "text-amber-ink",
  failed: "text-crimson-ink",
};

const DATE = new Intl.DateTimeFormat("en-GB", {
  day: "2-digit",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
});

function duration(run: EtlRunRecord): string {
  if (!run.finishedAt) return "—";
  const s = Math.round((Date.parse(run.finishedAt) - Date.parse(run.startedAt)) / 1000);
  return s < 90 ? `${s}s` : `${Math.floor(s / 60)}m ${String(s % 60).padStart(2, "0")}s`;
}

export function AdminPipelines() {
  const queryClient = useQueryClient();
  const summary = useAnalyticsSummary();
  const ripe = useEtlHistory("ripestat");
  const gleif = useEtlHistory("gleif");

  const [events, setEvents] = useState<EtlStreamEvent[]>([]);
  const [running, setRunning] = useState<Source | null>(null);
  const [runError, setRunError] = useState<string | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const logRef = useRef<HTMLOListElement | null>(null);

  useEffect(() => () => abortRef.current?.abort(), []);
  useEffect(() => {
    const el = logRef.current;
    if (el && events.length > 0) el.scrollTop = el.scrollHeight;
  }, [events]);

  const history = [...(ripe.data ?? []), ...(gleif.data ?? [])].sort((a, b) =>
    b.startedAt.localeCompare(a.startedAt),
  );
  const last = events.at(-1);
  const watchlist = summary.data?.totalDomains ?? null;
  const progress =
    running === "ripestat" && watchlist && last
      ? Math.min(1, events.filter((e) => e.stage.startsWith("stored:")).length / watchlist)
      : null;

  async function trigger(source: Source) {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setRunning(source);
    setRunError(null);
    setEvents([]);
    try {
      const { runId } = await startEtlRun(source);
      await followRun(
        runId,
        (event) => setEvents((prev) => [...prev.slice(-299), event]),
        controller.signal,
      );
    } catch (err) {
      if (!controller.signal.aborted) {
        setRunError(
          err instanceof ApiRequestError ? err.message : "Lost contact with the ingestion service.",
        );
      }
    } finally {
      setRunning(null);
      await queryClient.invalidateQueries();
    }
  }

  return (
    <div className="space-y-16">
      <section className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div>
          <h3 className="border-b border-border pb-2.5 text-sm font-semibold text-ink">
            Run a pipeline
          </h3>
          <PipelineAction
            title="Scan the watchlist"
            detail={`Playwright probe and RIPEstat geolocation${watchlist ? `, ${watchlist} sites on the watchlist` : ""}`}
            note="Loads every site before consent and after “Reject all”. Takes a few minutes."
            busy={running === "ripestat"}
            disabled={running !== null}
            onRun={() => trigger("ripestat")}
          />
          <PipelineAction
            title="Resolve legal owners"
            detail="GLEIF Level 1 and Level 2 lookups"
            note="Matches every new network operator to its legal parent and jurisdiction."
            busy={running === "gleif"}
            disabled={running !== null}
            onRun={() => trigger("gleif")}
          />
        </div>

        <div className="min-w-0">
          <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-2.5">
            <h3 className="text-sm font-semibold text-ink">Live run events</h3>
            <span
              className={cn(
                "font-mono text-[11px]",
                last ? STATUS_TONE[last.status] : "text-muted",
              )}
            >
              {running
                ? `${running} · ${last?.status ?? "queued"}`
                : last
                  ? `last run ${last.status}`
                  : "idle"}
            </span>
          </div>

          <div className="relative h-px bg-border">
            <div
              className={cn(
                "absolute inset-y-0 left-0 bg-cobalt-ink transition-[width] duration-500 ease-out",
                running && progress === null && "w-1/4 animate-pulse",
              )}
              style={progress !== null ? { width: `${progress * 100}%` } : undefined}
            />
          </div>

          <dl className="grid grid-cols-3 border-b border-border">
            {(
              [
                ["Fetched", last?.fetched],
                ["Stored", last?.stored],
                ["Errors", last?.errors],
              ] as const
            ).map(([label, value]) => (
              <div
                key={label}
                className="py-4 pr-4 not-first:border-l not-first:border-border not-first:pl-4"
              >
                <dt className="text-[12px] text-muted">{label}</dt>
                <dd
                  className={cn(
                    "mt-1 font-mono text-[22px] font-medium leading-none tabular-nums",
                    label === "Errors" && (value ?? 0) > 0 ? "text-amber-ink" : "text-ink",
                  )}
                >
                  {value ?? "—"}
                </dd>
              </div>
            ))}
          </dl>

          {runError ? (
            <p role="alert" className="mt-3 text-[13px] text-crimson-ink">
              {runError}
            </p>
          ) : null}

          <ol
            ref={logRef}
            aria-live="polite"
            aria-label="Run events"
            className="mt-3 h-72 overflow-y-auto font-mono text-[11.5px] leading-[1.7]"
          >
            {events.length === 0 ? (
              <li className="pt-6 font-sans text-[13px] text-muted">
                Start a pipeline and every event the ingestion service emits over gRPC will print
                here as it happens.
              </li>
            ) : (
              events.map((evt) => (
                <li key={evt.id} className="grid grid-cols-[4.5rem_minmax(0,1fr)] gap-3">
                  <span className="text-muted tabular-nums">{evt.timestamp.slice(11, 19)}</span>
                  <span className={cn("truncate", STATUS_TONE[evt.status])} title={evt.message}>
                    <span className="text-ink">{evt.stage}</span>
                    <span className="text-muted"> — </span>
                    {evt.message}
                  </span>
                </li>
              ))
            )}
          </ol>
        </div>
      </section>

      <section>
        <div className="flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-2.5">
          <h3 className="text-sm font-semibold text-ink">Run history</h3>
          <span className="text-[12px] text-muted">{history.length} recorded runs</span>
        </div>
        {history.length === 0 ? (
          <p className="py-8 text-[13px] text-muted">
            {ripe.isLoading || gleif.isLoading ? "Loading runs…" : "No runs recorded yet."}
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] border-collapse text-left text-[13px]">
              <thead>
                <tr className="border-b border-border text-[11.5px] text-muted">
                  <th className="py-2.5 pr-4 font-normal">Started</th>
                  <th className="px-3 py-2.5 font-normal">Source</th>
                  <th className="px-3 py-2.5 font-normal">Status</th>
                  <th className="px-3 py-2.5 text-right font-normal">Duration</th>
                  <th className="px-3 py-2.5 text-right font-normal">Fetched</th>
                  <th className="px-3 py-2.5 text-right font-normal">Stored</th>
                  <th className="py-2.5 pl-3 text-right font-normal">Errors</th>
                </tr>
              </thead>
              <tbody>
                {history.map((run) => (
                  <tr
                    key={run.runId}
                    title={run.errorSummary ?? run.runId}
                    className="border-b border-border/70 transition-colors hover:bg-subtle/60"
                  >
                    <td className="py-2.5 pr-4 font-mono text-[12px] text-ink tabular-nums">
                      {DATE.format(new Date(run.startedAt))}
                    </td>
                    <td className="px-3 py-2.5 text-body">
                      {run.source === "ripestat" ? "Probe + RIPEstat" : "GLEIF owners"}
                    </td>
                    <td className={cn("px-3 py-2.5", STATUS_TONE[run.status])}>
                      <span className="inline-flex items-center gap-1.5 capitalize">
                        <span aria-hidden="true" className="size-1.5 rounded-full bg-current" />
                        {run.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[12px] text-muted tabular-nums">
                      {duration(run)}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[12px] text-body tabular-nums">
                      {run.fetched.toLocaleString("en")}
                    </td>
                    <td className="px-3 py-2.5 text-right font-mono text-[12px] text-body tabular-nums">
                      {run.stored.toLocaleString("en")}
                    </td>
                    <td
                      className={cn(
                        "py-2.5 pl-3 text-right font-mono text-[12px] tabular-nums",
                        run.errors > 0 ? "text-amber-ink" : "text-muted",
                      )}
                    >
                      {run.errors}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}

function PipelineAction({
  title,
  detail,
  note,
  busy,
  disabled,
  onRun,
}: {
  title: string;
  detail: string;
  note: string;
  busy: boolean;
  disabled: boolean;
  onRun: () => void;
}) {
  return (
    <div className="border-b border-border py-6">
      <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">{title}</h3>
      <p className="mt-1 font-mono text-[11px] text-muted">{detail}</p>
      <p className="mt-3 text-[13.5px] leading-relaxed text-body">{note}</p>
      <button
        type="button"
        onClick={onRun}
        disabled={disabled}
        className="mt-4 inline-flex cursor-pointer items-center gap-2 rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:cursor-not-allowed disabled:opacity-40"
      >
        {busy ? (
          <>
            <span aria-hidden="true" className="size-1.5 animate-pulse rounded-full bg-canvas" />
            Running…
          </>
        ) : (
          <>Run now</>
        )}
      </button>
    </div>
  );
}
