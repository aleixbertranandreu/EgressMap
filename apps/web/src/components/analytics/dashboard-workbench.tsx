"use client";

import { ArrowUpRight } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AnycastGapChart } from "@/components/analytics/anycast-gap-chart";
import { DomainsTable } from "@/components/analytics/domains-table";
import { TrendsChart } from "@/components/analytics/trends-chart";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { DataNotice, FreshnessNotice } from "@/components/ui/data-state";
import { GradeBadge } from "@/components/ui/grade-scale";
import { DOT_COLOR } from "@/components/ui/sovereignty-category";
import {
  useAnalyticsDomains,
  useAnalyticsSummary,
  useAnalyticsTrends,
  useAnycastGap,
  useDomainDossier,
} from "@/lib/api/hooks";
import { GRADE_META, scoreToGrade } from "@/lib/grades";
import type { RejectOutcome, ScanPhase, SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

const CATEGORY_SHORT: Record<SovereigntyCategory, { label: string; className: string }> = {
  EU_SOVEREIGN: { label: "EU Sovereign", className: "text-eu-ink" },
  EU_EDGE_US_PARENT: { label: "CLOUD Act", className: "text-amber-ink" },
  NON_EU_DIRECT: { label: "Non-EU", className: "text-crimson-ink" },
};

export function DashboardWorkbench() {
  const [selectedDomain, setSelectedDomain] = useState<string | null>(null);
  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);

  const summaryQuery = useAnalyticsSummary();
  const domainsQuery = useAnalyticsDomains();
  const gapQuery = useAnycastGap();
  const trendsQuery = useAnalyticsTrends();

  const ranked = useMemo(
    () => (domainsQuery.data ?? []).filter((row) => row.grade !== null),
    [domainsQuery.data],
  );
  const featured = ranked.slice(0, 6);
  const activeDomain = selectedDomain ?? ranked[0]?.domain ?? null;
  const dossierQuery = useDomainDossier(activeDomain);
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
              className="inline-flex rounded-[4px] bg-ink px-3.5 py-1.5 text-xs font-medium text-[#f7f6f2] transition-opacity hover:opacity-85"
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
    <main className="paper-surface min-h-[calc(100dvh-48px)]">
      <div className="mx-auto max-w-[1080px] space-y-14 px-6 pt-10 pb-24">
        {/* Editorial Summary Header — Directly on Paper */}
        <section className="space-y-7 border-b border-border pb-9">
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div className="max-w-3xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-3 text-xs text-muted">
                <span>
                  Watchlist ·{" "}
                  <span className="font-mono text-ink tabular-nums">{summary.scannedDomains}</span>{" "}
                  of <span className="font-mono text-ink tabular-nums">{summary.totalDomains}</span>{" "}
                  scanned
                </span>
                <FreshnessNotice meta={summary} />
              </div>

              <h1 className="text-[clamp(1.75rem,3.4vw,2.45rem)] leading-[1.12] font-semibold tracking-[-0.035em] text-ink">
                {summary.anycastIllusionPct !== null ? (
                  <>
                    Across <span className="font-mono tabular-nums">{summary.scannedDomains}</span>{" "}
                    European sites,{" "}
                    <span className="font-mono text-amber-ink tabular-nums">
                      {summary.anycastIllusionPct}%
                    </span>{" "}
                    of flows hide US control behind EU servers.
                  </>
                ) : (
                  <>
                    <span className="font-mono tabular-nums">{summary.scannedDomains}</span> sites
                    scanned. No server locations resolved yet.
                  </>
                )}
              </h1>
            </div>

            {grade && gradeMeta ? (
              <div className="flex items-end gap-4">
                <div className="pb-1 text-right">
                  <p className={cn("text-xs font-semibold", gradeMeta.textClass)}>
                    {gradeMeta.label}
                  </p>
                  <p className="mt-0.5 text-xs text-muted">
                    Avg{" "}
                    <span className="font-mono font-semibold text-ink tabular-nums">
                      {summary.avgScore}
                    </span>
                    <span className="font-mono text-muted tabular-nums"> / 100</span>
                  </p>
                </div>
                <span
                  className={cn(
                    "select-none font-grade text-[4.5rem] leading-[0.78] font-extrabold tracking-[-0.04em]",
                    gradeMeta.textClass,
                  )}
                >
                  {grade}
                </span>
              </div>
            ) : null}
          </div>

          {/* Flat 4px Proportional Sovereignty Rule */}
          <div className="space-y-3">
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
                style={{ width: `${summary.nonEuDirectPct ?? 0}%` }}
                className="h-full bg-crimson-ink"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-1.5">
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-eu-ink" />
                  <strong className="font-mono font-semibold text-ink tabular-nums">
                    {summary.euSovereignPct ?? "—"}%
                  </strong>{" "}
                  EU sovereign
                </span>
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-amber-ink" />
                  <strong className="font-mono font-semibold text-ink tabular-nums">
                    {summary.anycastIllusionPct ?? "—"}%
                  </strong>{" "}
                  Anycast illusion (EU edge, US parent)
                </span>
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-crimson-ink" />
                  <strong className="font-mono font-semibold text-ink tabular-nums">
                    {summary.nonEuDirectPct ?? "—"}%
                  </strong>{" "}
                  Non-EU direct
                </span>
              </div>

              <span className="text-muted">Playwright · RIPEstat · GLEIF</span>
            </div>
          </div>
        </section>

        {/* Flow Explorer — Editorial Figure + Rule-Separated Endpoint List */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border pb-3">
            <div className="flex flex-wrap items-center gap-5">
              {featured.map((item) => {
                const isActive = activeDomain === item.domain;
                return (
                  <button
                    key={item.domain}
                    type="button"
                    onClick={() => {
                      setSelectedDomain(item.domain);
                      setSelectedArcId(null);
                    }}
                    className={cn(
                      "-mb-[13px] inline-flex cursor-pointer items-baseline gap-1.5 border-b-2 pb-3 font-mono text-xs transition-colors",
                      isActive
                        ? "border-ink font-semibold text-ink"
                        : "border-transparent text-muted hover:text-ink",
                    )}
                  >
                    {item.grade ? <GradeBadge grade={item.grade} className="text-xs" /> : null}
                    {item.domain}
                  </button>
                );
              })}
            </div>

            <div className="flex items-center gap-4 text-xs">
              <div
                role="tablist"
                aria-label="Scan consent phase"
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

              {activeDomain ? (
                <Link
                  href={`/domains/${encodeURIComponent(activeDomain)}`}
                  className="inline-flex items-center gap-1 border-l border-border pl-4 font-medium text-cobalt-ink hover:underline"
                >
                  Full report
                  <ArrowUpRight className="size-3.5" />
                </Link>
              ) : null}
            </div>
          </div>

          <div className="grid gap-8 lg:grid-cols-[1.35fr_0.95fr]">
            {/* Dark Earth Figure Printed Cleanly on Paper */}
            <div className="h-[420px] overflow-hidden border border-border-strong bg-[#05070c]">
              <OrbitalGlobeDynamic
                arcs={visibleArcs}
                initialCenter={[-18, 41]}
                initialZoom={1.7}
                focusCenter={selectedArc ? selectedArc.targetCoords : null}
                autoRotate={false}
                showControls
                selectedArcId={selectedArcId}
                onSelectArc={(arc) => setSelectedArcId(arc.id)}
                className="size-full"
              />
            </div>

            {/* Open Hairline Endpoint List Directly on Paper */}
            <div className="flex h-[420px] flex-col">
              <div className="flex items-baseline justify-between border-b border-border pb-2.5 text-xs">
                <span className="font-semibold text-ink">
                  Third-party connections{" "}
                  <span className="ml-1 font-mono font-normal text-muted tabular-nums">
                    ({visibleArcs.length})
                  </span>
                </span>
                <span className="text-muted">Click to focus map</span>
              </div>

              <div className="flex-1 divide-y divide-border overflow-y-auto pr-1">
                {dossierQuery.isLoading ? (
                  <p className="py-6 text-xs text-muted">Loading connections…</p>
                ) : null}
                {!dossierQuery.isLoading && visibleArcs.length === 0 ? (
                  <p className="py-6 text-xs leading-relaxed text-muted">
                    {phase === "post_reject"
                      ? rejectExplanation(dossier?.rejectOutcome)
                      : "No located connections for this site."}
                  </p>
                ) : null}
                {visibleArcs.map((arc) => {
                  const isSelected = selectedArcId === arc.id;
                  const shortVerdict = CATEGORY_SHORT[arc.category];

                  return (
                    <div key={arc.id} className={cn(isSelected && "bg-subtle")}>
                      <button
                        type="button"
                        onClick={() => setSelectedArcId(isSelected ? null : arc.id)}
                        className="flex w-full cursor-pointer items-start justify-between gap-3 px-2 py-2.5 text-left transition-colors hover:bg-subtle/70"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "size-1.5 shrink-0 rounded-full",
                                DOT_COLOR[arc.category],
                              )}
                            />
                            <span className="truncate font-mono text-xs font-medium text-ink">
                              {arc.targetDomain}
                            </span>
                          </div>
                          <p className="mt-0.5 pl-3.5 text-[11px] text-muted">
                            {arc.physicalCity ? `${arc.physicalCity}, ` : ""}
                            {arc.physicalCountry} →{" "}
                            {arc.legalParent
                              ? `${arc.legalParent} (${arc.legalJurisdiction})`
                              : "Unresolved"}
                          </p>
                        </div>

                        <span
                          className={cn("shrink-0 text-[11px] font-medium", shortVerdict.className)}
                        >
                          {shortVerdict.label}
                        </span>
                      </button>

                      {isSelected ? (
                        <div className="px-5 pb-3 text-[11px] text-muted">
                          <p className="font-mono tabular-nums">
                            {arc.ip} · {arc.asn ?? "ASN n/a"} · {arc.requests} req ·{" "}
                            {arc.cookiesSet} cookies
                          </p>
                          {arc.advice ? (
                            <p className="mt-1 leading-relaxed text-body">{arc.advice}</p>
                          ) : null}
                        </div>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </section>

        {/* Cross-Source Comparison Charts — Directly on Paper, Zero Boxes */}
        <section className="grid gap-12 border-t border-border pt-10 lg:grid-cols-2">
          <article>
            <h2 className="text-base font-semibold tracking-[-0.02em] text-ink">
              Physical EU edge vs. legal EU control
            </h2>
            <p className="mt-1 mb-5 text-xs text-muted">
              Share of connections served from EEA datacenters (RIPEstat) compared with operators
              owned by an EEA parent (GLEIF).
            </p>
            {gapQuery.data && gapQuery.data.points.length > 0 ? (
              <AnycastGapChart data={gapQuery.data.points} />
            ) : (
              <ChartEmpty loading={gapQuery.isLoading} />
            )}
          </article>

          <article>
            <h2 className="text-base font-semibold tracking-[-0.02em] text-ink">
              Sovereignty score &amp; pre-consent third parties
            </h2>
            <p className="mt-1 mb-5 text-xs text-muted">Daily averages across scheduled scans.</p>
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

        {/* Rankings Table Directly on Paper */}
        <DomainsTable rows={domainsQuery.data ?? []} />
      </div>
    </main>
  );
}

function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="paper-surface min-h-[calc(100dvh-48px)]">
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
      return "No cookie banner was recognised, so the reject flow was not evaluated. The site may use a custom banner or a pay-or-consent wall.";
    case "failed":
      return "A cookie banner was found but rejecting it did not succeed.";
    case "not_attempted":
      return "The reject flow was not evaluated for this scan.";
    default:
      return "After rejecting, no located connections remained.";
  }
}
