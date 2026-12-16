"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { AnycastGapChart } from "@/components/analytics/anycast-gap-chart";
import { DomainsTable } from "@/components/analytics/domains-table";
import { TrendsChart } from "@/components/analytics/trends-chart";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { DataNotice, FreshnessNotice } from "@/components/ui/data-state";
import { GradeBadge } from "@/components/ui/grade-scale";
import { DOT_COLOR } from "@/components/ui/sovereignty-category";
import { fetchApiJson } from "@/lib/api/client";
import {
  useAnalyticsDomains,
  useAnalyticsSummary,
  useAnalyticsTrends,
  useAnycastGap,
  useDomainDossier,
} from "@/lib/api/hooks";
import { GRADE_META, scoreToGrade } from "@/lib/grades";
import type {
  DomainDossier,
  EgressArc,
  RejectOutcome,
  ScanPhase,
  SovereigntyCategory,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const DASHBOARD_GLOBE_CENTER: [number, number] = [-18, 41];

const CATEGORY_SHORT: Record<SovereigntyCategory, { label: string; className: string }> = {
  EU_SOVEREIGN: { label: "EU", className: "text-eu-ink" },
  EU_EDGE_US_PARENT: { label: "CLOUD Act", className: "text-amber-ink" },
  EU_EDGE_UNCONFIRMED: { label: "EU edge", className: "text-cobalt-ink" },
  NON_EU_DIRECT: { label: "Non-EU", className: "text-crimson-ink" },
};

export function DashboardWorkbench() {
  const queryClient = useQueryClient();
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);

  const handleSelectArc = useCallback((arc: EgressArc) => {
    setSelectedArcId(arc.id);
  }, []);

  const handlePrefetchDomain = useCallback(
    (targetDomain: string) => {
      void queryClient.prefetchQuery({
        queryKey: ["analytics", "domain-map", targetDomain],
        queryFn: () =>
          fetchApiJson<DomainDossier>(`/analytics/domains/${encodeURIComponent(targetDomain)}/map`),
        staleTime: 60_000,
      });
    },
    [queryClient],
  );

  const summaryQuery = useAnalyticsSummary();
  const domainsQuery = useAnalyticsDomains();
  const gapQuery = useAnycastGap();
  const trendsQuery = useAnalyticsTrends();

  const ranked = useMemo(
    () => (domainsQuery.data ?? []).filter((row) => row.grade !== null),
    [domainsQuery.data],
  );
  const activeDomain = selectedDomain ?? ranked[0]?.domain ?? null;
  const dossierQuery = useDomainDossier(activeDomain, { keepPrevious: true });
  const dossier = dossierQuery.data;
  const arcs = dossier?.arcs;

  const preConsentCount = useMemo(
    () => arcs?.filter((arc) => arc.phase === "pre_consent").length ?? 0,
    [arcs],
  );
  const postRejectCount = useMemo(
    () => arcs?.filter((arc) => arc.phase === "post_reject").length ?? 0,
    [arcs],
  );
  const visibleArcs = useMemo(
    () => arcs?.filter((arc) => arc.phase === phase) ?? [],
    [arcs, phase],
  );
  const selectedArc = useMemo(
    () => visibleArcs.find((arc) => arc.id === selectedArcId) ?? null,
    [visibleArcs, selectedArcId],
  );

  const summary = summaryQuery.data;
  if (summaryQuery.isLoading) {
    return (
      <DashboardShell>
        <DataNotice kind="loading" title="Loading analytics" />
      </DashboardShell>
    );
  }
  if (summaryQuery.error || !summary) {
    return (
      <DashboardShell>
        <DataNotice
          kind="offline"
          title="Analytics unavailable"
          action={<RetryButton onClick={summaryQuery.refetch} />}
        >
          The EgressMap API did not answer. Nothing is shown rather than stale or invented figures.
        </DataNotice>
      </DashboardShell>
    );
  }
  if (summary.scannedDomains === 0) {
    return (
      <DashboardShell>
        <DataNotice
          kind="empty"
          title="No sites scanned yet"
          action={
            <Link
              href="/admin"
              className="inline-flex rounded-[4px] bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas transition-opacity hover:opacity-85"
            >
              Open admin console
            </Link>
          }
        >
          {summary.totalDomains} sites are on the watchlist. Every figure here is measured from a
          real browser scan, so the dashboard fills in as soon as the first scan completes.
        </DataNotice>
      </DashboardShell>
    );
  }

  const grade = summary.avgScore === null ? null : scoreToGrade(summary.avgScore);
  const gradeMeta = grade ? GRADE_META[grade] : null;

  return (
    <main className="min-h-[calc(100dvh-48px)] bg-canvas">
      <div className="mx-auto max-w-[1440px]">
        {/* Compact Top Masthead Strip */}
        <section className="border-b border-border px-5 py-6">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-2xl space-y-1.5">
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                <span>
                  Watchlist ·{" "}
                  <span className="font-mono text-ink tabular-nums">{summary.scannedDomains}</span>{" "}
                  of <span className="font-mono text-ink tabular-nums">{summary.totalDomains}</span>{" "}
                  scanned
                </span>
                <FreshnessNotice meta={summary} />
              </div>

              <h1 className="text-[clamp(1.45rem,2.5vw,1.95rem)] leading-[1.15] font-semibold tracking-[-0.03em] text-ink">
                {summary.anycastIllusionPct !== null ? (
                  <>
                    <span className="font-mono text-amber-ink tabular-nums">
                      {summary.anycastIllusionPct}%
                    </span>{" "}
                    of flows across{" "}
                    <span className="font-mono tabular-nums">{summary.scannedDomains}</span>{" "}
                    European sites sit on EU servers owned from outside the EU.
                  </>
                ) : (
                  <>
                    <span className="font-mono tabular-nums">{summary.scannedDomains}</span> sites
                    scanned. No server locations resolved yet.
                  </>
                )}
              </h1>
            </div>

            <div className="flex flex-wrap items-end gap-8">
              <div className="w-64 space-y-2">
                <div className="flex h-1 w-full overflow-hidden bg-border">
                  <div
                    style={{ width: `${summary.euSovereignPct ?? 0}%` }}
                    className="h-full bg-eu-ink"
                  />
                  <div
                    style={{ width: `${summary.anycastIllusionPct ?? 0}%` }}
                    className="h-full bg-amber-ink"
                  />
                  <div
                    style={{ width: `${summary.euEdgeUnconfirmedPct ?? 0}%` }}
                    className="h-full bg-cobalt-ink"
                  />
                  <div
                    style={{ width: `${summary.nonEuDirectPct ?? 0}%` }}
                    className="h-full bg-crimson-ink"
                  />
                </div>
                <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                  <span className="text-eu-ink">{summary.euSovereignPct ?? "—"}% EU</span>
                  <span className="text-amber-ink">{summary.anycastIllusionPct ?? "—"}% Edge</span>
                  <span className="text-cobalt-ink">{summary.euEdgeUnconfirmedPct ?? "—"}% ?</span>
                  <span className="text-crimson-ink">{summary.nonEuDirectPct ?? "—"}% Non-EU</span>
                </div>
              </div>

              {grade && gradeMeta ? (
                <div className="flex items-end gap-3 border-l border-border pl-6">
                  <div className="pb-0.5 text-right">
                    <p className={cn("text-xs font-semibold", gradeMeta.textClass)}>
                      {gradeMeta.label}
                    </p>
                    <p className="font-mono text-[11px] text-muted tabular-nums">
                      Avg <strong className="text-ink">{summary.avgScore}</strong>/100
                    </p>
                  </div>
                  <span
                    className={cn(
                      "select-none font-grade text-[3.1rem] leading-[0.8] font-extrabold tracking-[-0.04em]",
                      gradeMeta.textClass,
                    )}
                  >
                    {grade}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </section>

        {/* PRIMARY SPLIT WORKSPACE: Rankings Table (Left) + Live Globe Inspector (Right) */}
        <section className="grid border-b border-border lg:grid-cols-[1.22fr_0.78fr]">
          {/* Left: Watchlist Rankings Front & Center */}
          <div className="min-w-0 border-b border-border px-5 py-6 lg:border-r lg:border-b-0">
            <DomainsTable
              rows={domainsQuery.data ?? []}
              activeDomain={activeDomain}
              onHoverDomain={handlePrefetchDomain}
              onSelectDomain={(domain) => {
                if (domain === activeDomain) {
                  dossierQuery.refetch();
                } else {
                  setSelectedDomain(domain);
                }
                setSelectedArcId(null);
              }}
            />
          </div>

          {/* Right: Synchronized Live Preview Pane */}
          <aside className="flex flex-col px-5 py-6">
            <div className="flex items-baseline justify-between gap-3 border-b border-border pb-3">
              <div className="flex min-w-0 items-baseline gap-2.5">
                {dossier?.grade ? <GradeBadge grade={dossier.grade} className="text-sm" /> : null}
                <h2 className="truncate font-mono text-sm font-semibold text-ink">
                  {activeDomain ?? "Select a site"}
                </h2>
                {dossier?.score != null ? (
                  <span className="font-mono text-xs text-muted tabular-nums">
                    {dossier.score}/100
                  </span>
                ) : null}
              </div>

              {activeDomain ? (
                <div className="flex shrink-0 items-center gap-3">
                  {dossierQuery.isFetching ? (
                    <span className="font-mono text-[11px] text-cobalt-ink">Updating…</span>
                  ) : null}
                  <Link
                    href={`/domains/${encodeURIComponent(activeDomain)}`}
                    className="inline-flex items-center gap-1 text-xs font-medium text-cobalt-ink hover:underline"
                  >
                    Full report
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                </div>
              ) : null}
            </div>

            <div className="mt-4 h-[265px] overflow-hidden border border-border">
              <OrbitalGlobeDynamic
                arcs={visibleArcs}
                initialCenter={DASHBOARD_GLOBE_CENTER}
                initialZoom={1.45}
                focusCenter={selectedArc ? selectedArc.targetCoords : null}
                autoRotate={false}
                showControls
                showAttribution={false}
                selectedArcId={selectedArcId}
                onSelectArc={handleSelectArc}
                className="size-full"
              />
            </div>

            <div className="mt-4 flex items-center justify-between border-b border-border pb-2.5 text-xs">
              <div
                role="tablist"
                aria-label="Preview consent phase"
                className="flex items-center gap-4"
              >
                <button
                  role="tab"
                  type="button"
                  aria-selected={phase === "pre_consent"}
                  onClick={() => {
                    setPhase("pre_consent");
                    setSelectedArcId(null);
                  }}
                  className={cn(
                    "cursor-pointer transition-colors",
                    phase === "pre_consent"
                      ? "font-semibold text-ink underline underline-offset-4"
                      : "text-muted hover:text-ink",
                  )}
                >
                  Before consent{" "}
                  <span className="font-mono text-[11px] tabular-nums">{preConsentCount}</span>
                </button>
                <button
                  role="tab"
                  type="button"
                  aria-selected={phase === "post_reject"}
                  onClick={() => {
                    setPhase("post_reject");
                    setSelectedArcId(null);
                  }}
                  className={cn(
                    "cursor-pointer transition-colors",
                    phase === "post_reject"
                      ? "font-semibold text-ink underline underline-offset-4"
                      : "text-muted hover:text-ink",
                  )}
                >
                  After reject{" "}
                  <span className="font-mono text-[11px] tabular-nums">{postRejectCount}</span>
                </button>
              </div>
              <span className="text-[11px] text-muted">Click to focus</span>
            </div>

            <div className="max-h-[260px] flex-1 divide-y divide-border overflow-y-auto">
              {dossierQuery.isLoading ? (
                <p className="py-5 text-xs text-muted">Loading connections…</p>
              ) : null}
              {!dossierQuery.isLoading && visibleArcs.length === 0 ? (
                <p className="py-5 text-xs leading-relaxed text-muted">
                  {phase === "post_reject"
                    ? rejectExplanation(dossier?.rejectOutcome)
                    : "No located connections for this site."}
                </p>
              ) : null}
              {visibleArcs.map((arc) => {
                const isSelected = selectedArcId === arc.id;
                const shortVerdict = arc.category
                  ? CATEGORY_SHORT[arc.category]
                  : { label: "Approximate", className: "text-muted" };
                return (
                  <button
                    key={arc.id}
                    type="button"
                    onClick={() => setSelectedArcId(isSelected ? null : arc.id)}
                    className={cn(
                      "flex w-full cursor-pointer items-center justify-between gap-3 py-2 text-left text-xs transition-colors hover:bg-subtle/70",
                      isSelected && "bg-subtle px-2",
                    )}
                  >
                    <div className="flex min-w-0 items-center gap-2">
                      <span
                        aria-hidden="true"
                        className={cn(
                          "size-1.5 shrink-0 rounded-full",
                          arc.category ? DOT_COLOR[arc.category] : "bg-muted",
                        )}
                      />
                      <span className="truncate font-mono text-ink">{arc.targetDomain}</span>
                    </div>
                    <div className="flex shrink-0 items-center gap-3">
                      <span className="hidden font-mono text-[11px] text-muted sm:inline">
                        {arc.physicalCountry}
                        {arc.legalJurisdiction ? `→${arc.legalJurisdiction}` : ""}
                      </span>
                      <span className={cn("text-[11px] font-medium", shortVerdict.className)}>
                        {shortVerdict.label}
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>
          </aside>
        </section>

        {/* LOWER 2-COLUMN ANALYTICAL STRIP */}
        <section className="grid divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <article className="px-5 py-7">
            <h2 className="text-sm font-semibold text-ink">
              Physical EU edge vs. legal EU control
            </h2>
            <p className="mt-0.5 mb-5 text-xs text-muted">
              EEA datacenters (RIPEstat) compared with EEA ultimate corporate parents (GLEIF).
            </p>
            {gapQuery.data && gapQuery.data.points.length > 0 ? (
              <AnycastGapChart data={gapQuery.data.points} />
            ) : (
              <ChartEmpty loading={gapQuery.isLoading} />
            )}
          </article>

          <article className="px-5 py-7">
            <h2 className="text-sm font-semibold text-ink">
              Sovereignty score &amp; pre-consent third parties
            </h2>
            <p className="mt-0.5 mb-5 text-xs text-muted">Daily averages across scheduled scans.</p>
            {trendsQuery.data && trendsQuery.data.points.length > 1 ? (
              <TrendsChart data={trendsQuery.data.points} />
            ) : (
              <ChartEmpty
                loading={trendsQuery.isLoading}
                message="A trend needs at least two scan days. It builds up as scheduled scans run."
              />
            )}
          </article>
        </section>
      </div>
    </main>
  );
}

function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-[calc(100dvh-48px)] bg-canvas">
      <div className="mx-auto max-w-[1080px] px-6 pt-16 pb-24">{children}</div>
    </main>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-[4px] border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
    >
      Try again
    </button>
  );
}

function ChartEmpty({ loading, message }: { loading: boolean; message?: string }) {
  return (
    <p className="flex h-[240px] items-center justify-center border-y border-border px-6 text-center text-xs text-muted">
      {loading ? "Loading chart data…" : (message ?? "Not enough data yet.")}
    </p>
  );
}

function rejectExplanation(outcome: RejectOutcome | undefined): string {
  switch (outcome) {
    case "no_banner":
      return "No cookie banner was recognised, so the reject flow was not evaluated.";
    case "failed":
      return "A cookie banner was found but rejecting it did not succeed.";
    case "not_attempted":
      return "The reject flow was not evaluated for this scan.";
    default:
      return "After rejecting, no located connections remained.";
  }
}
