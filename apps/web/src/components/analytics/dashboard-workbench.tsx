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

  // The globe follows the user's pick, defaulting to the best-ranked scanned site.
  const ranked = useMemo(
    () => (domainsQuery.data ?? []).filter((row) => row.grade !== null),
    [domainsQuery.data],
  );
  const featured = ranked.slice(0, 5);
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
              className="text-xs font-medium text-cobalt-ink transition-colors hover:underline"
            >
              Run the first scan from the admin console
            </Link>
          }
        >
          {summary.totalDomains} sites are on the watchlist. Every figure here is measured from a
          real browser scan, so the dashboard fills in as soon as the first ETL run completes.
        </DataNotice>
      </DashboardShell>
    );
  }

  const grade = summary.avgScore === null ? null : scoreToGrade(summary.avgScore);
  const gradeMeta = grade ? GRADE_META[grade] : null;

  return (
    <main className="min-h-[calc(100dvh-56px)] bg-canvas">
      <div className="mx-auto max-w-[1160px] space-y-12 px-6 pt-10 pb-24">
        {/* Top Overview Band — Proportional Summary, Zero KPI Box Grid */}
        <section className="space-y-6 border-b border-white/10 pb-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="max-w-3xl space-y-2.5">
              <div className="flex flex-wrap items-center gap-3">
                <span className="text-xs font-medium text-muted">
                  European Watchlist ·{" "}
                  <span className="font-mono text-body tabular-nums">{summary.scannedDomains}</span>{" "}
                  of{" "}
                  <span className="font-mono text-body tabular-nums">{summary.totalDomains}</span>{" "}
                  scanned
                </span>
                <FreshnessNotice meta={summary} />
              </div>

              <h1 className="font-sans text-[clamp(1.75rem,3.2vw,2.45rem)] leading-[1.15] font-medium tracking-[-0.03em] text-ink">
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
                  <p className={cn("text-sm font-medium", gradeMeta.textClass)}>
                    {gradeMeta.label}
                  </p>
                  <p className="text-xs text-muted">
                    Average{" "}
                    <span className="font-mono font-medium text-ink tabular-nums">
                      {summary.avgScore}
                    </span>
                    <span className="font-mono text-muted/70 tabular-nums"> / 100</span>
                  </p>
                </div>
                <span
                  className={cn(
                    "select-none font-grade text-[4.25rem] leading-[0.82] font-extrabold tracking-[-0.04em]",
                    gradeMeta.textClass,
                  )}
                >
                  {grade}
                </span>
              </div>
            ) : null}
          </div>

          {/* Straight-Edge Proportional Sovereignty Bar */}
          <div className="space-y-3">
            <div className="flex h-2 w-full overflow-hidden rounded-[2px] bg-white/8">
              <div
                style={{ width: `${summary.euSovereignPct ?? 0}%` }}
                className="h-full bg-[#34d399]"
              />
              <div
                style={{ width: `${summary.anycastIllusionPct ?? 0}%` }}
                className="h-full bg-[#f2be5c]"
              />
              <div
                style={{ width: `${summary.nonEuDirectPct ?? 0}%` }}
                className="h-full bg-[#e85a5a]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-[#34d399]" />
                  <strong className="font-mono font-semibold text-ink tabular-nums">
                    {summary.euSovereignPct ?? "—"}%
                  </strong>{" "}
                  EU Sovereign
                </span>
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-[#f2be5c]" />
                  <strong className="font-mono font-semibold text-ink tabular-nums">
                    {summary.anycastIllusionPct ?? "—"}%
                  </strong>{" "}
                  Anycast Illusion (EU edge, US parent)
                </span>
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-1.5 rounded-full bg-[#e85a5a]" />
                  <strong className="font-mono font-semibold text-ink tabular-nums">
                    {summary.nonEuDirectPct ?? "—"}%
                  </strong>{" "}
                  Non-EU Direct
                </span>
              </div>

              <span className="text-muted">Measured via Playwright, RIPEstat, and GLEIF</span>
            </div>
          </div>
        </section>

        {/* Flow Explorer + Hairline Connection Inspector */}
        <section className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-white/10 pb-3">
            <div className="flex flex-wrap items-center gap-1.5">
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
                      "inline-flex cursor-pointer items-center gap-2 rounded-md border px-2.5 py-1.5 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                      isActive
                        ? "border-white/25 bg-white/10 text-ink"
                        : "border-white/10 bg-transparent text-muted hover:border-white/20 hover:text-ink",
                    )}
                  >
                    {item.grade ? <GradeBadge grade={item.grade} className="text-xs" /> : null}
                    {item.domain}
                  </button>
                );
              })}
            </div>

            <div role="tablist" aria-label="Scan consent phase" className="-mb-3 flex gap-5">
              <button
                role="tab"
                type="button"
                aria-selected={phase === "pre_consent"}
                onClick={() => {
                  setPhase("pre_consent");
                  setSelectedArcId(null);
                }}
                className={cn(
                  "-mb-px cursor-pointer border-b-2 pb-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  phase === "pre_consent"
                    ? "border-ink text-ink"
                    : "border-transparent text-muted hover:text-body",
                )}
              >
                Before consent{" "}
                <span className="ml-1 font-mono text-[11px] text-muted tabular-nums">
                  {preConsentCount}
                </span>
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
                  "-mb-px cursor-pointer border-b-2 pb-3 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  phase === "post_reject"
                    ? "border-ink text-ink"
                    : "border-transparent text-muted hover:text-body",
                )}
              >
                After reject{" "}
                <span className="ml-1 font-mono text-[11px] text-muted tabular-nums">
                  {postRejectCount}
                </span>
              </button>
            </div>
          </div>

          <div className="grid gap-7 lg:grid-cols-[1.45fr_0.95fr]">
            {/* Globe Panel with Flush Header Bar (no floating pill over the globe) */}
            <div className="flex h-[450px] flex-col overflow-hidden rounded-lg border border-white/10 bg-surface-solid">
              <div className="flex items-center justify-between gap-3 border-b border-white/10 bg-[#080c14] px-4 py-2.5 text-xs">
                <div className="flex min-w-0 items-center gap-2.5">
                  {dossier?.grade ? <GradeBadge grade={dossier.grade} className="text-sm" /> : null}
                  <span className="truncate font-mono font-medium text-ink">
                    {activeDomain ?? "No site selected"}
                  </span>
                  {dossier?.score != null ? (
                    <span className="font-mono text-muted tabular-nums">{dossier.score}/100</span>
                  ) : null}
                </div>

                {activeDomain ? (
                  <Link
                    href={`/domains/${encodeURIComponent(activeDomain)}`}
                    className="inline-flex shrink-0 items-center gap-1 font-medium text-cobalt-ink transition-colors hover:underline"
                  >
                    Open dossier
                    <ArrowUpRight className="size-3.5" />
                  </Link>
                ) : null}
              </div>

              <div className="relative flex-1">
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
            </div>

            {/* Clean Hairline Endpoint List */}
            <div className="flex h-[450px] flex-col">
              <div className="flex items-baseline justify-between border-b border-white/10 pb-2.5">
                <h2 className="text-sm font-medium text-ink">
                  Third-party connections{" "}
                  <span className="ml-1 font-mono text-xs font-normal text-muted tabular-nums">
                    {visibleArcs.length}
                  </span>
                </h2>
                <span className="text-xs text-muted">Select row to focus map</span>
              </div>

              <div className="flex-1 divide-y divide-white/8 overflow-y-auto pr-1">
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
                    <div
                      key={arc.id}
                      className={cn(
                        "py-3 transition-colors",
                        isSelected && "-mx-2.5 rounded-md bg-white/[0.035] px-2.5",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedArcId(isSelected ? null : arc.id)}
                        className="flex w-full cursor-pointer items-start justify-between gap-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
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
                          <p className="mt-1 pl-3.5 text-xs text-muted">
                            {arc.physicalCity ? `${arc.physicalCity}, ` : ""}
                            {arc.physicalCountry} →{" "}
                            {arc.legalParent
                              ? `${arc.legalParent} (${arc.legalJurisdiction})`
                              : "Parent unresolved"}
                          </p>
                        </div>

                        <span
                          className={cn("shrink-0 text-xs font-medium", shortVerdict.className)}
                        >
                          {shortVerdict.label}
                        </span>
                      </button>

                      {isSelected ? (
                        <div className="mt-2 space-y-1.5 pl-3.5 text-xs text-muted">
                          <p className="font-mono text-[11px] tabular-nums">
                            {arc.ip} · {arc.asn ?? "ASN n/a"} · {arc.requests} req ·{" "}
                            {arc.cookiesSet} cookies
                            {arc.jsInitiator ? ` · ${arc.jsInitiator}` : ""}
                          </p>
                          {arc.advice ? (
                            <p className="leading-relaxed text-body">{arc.advice}</p>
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

        {/* Cross-Source Comparison Charts */}
        <section className="grid gap-10 border-t border-white/10 pt-10 lg:grid-cols-2">
          <article>
            <h2 className="text-lg font-medium tracking-[-0.02em] text-ink">
              Physical EU edge vs. legal EU control
            </h2>
            <p className="mt-1 mb-5 text-xs leading-relaxed text-muted">
              Share of connections served from EEA datacenters (RIPEstat) compared with operators
              whose ultimate corporate parent is in the EEA (GLEIF).
            </p>
            {gapQuery.data && gapQuery.data.points.length > 0 ? (
              <AnycastGapChart data={gapQuery.data.points} />
            ) : (
              <ChartEmpty loading={gapQuery.isLoading} />
            )}
          </article>

          <article>
            <h2 className="text-lg font-medium tracking-[-0.02em] text-ink">
              Sovereignty score &amp; pre-consent third parties
            </h2>
            <p className="mt-1 mb-5 text-xs leading-relaxed text-muted">
              Daily averages across scheduled scans.
            </p>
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

        {/* Sortable Watchlist Table */}
        <DomainsTable rows={domainsQuery.data ?? []} />
      </div>
    </main>
  );
}

function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-[calc(100dvh-56px)] bg-canvas">
      <div className="mx-auto max-w-[1160px] px-6 pt-20 pb-24">{children}</div>
    </main>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer text-xs font-medium text-cobalt-ink hover:underline"
    >
      Try again
    </button>
  );
}

function ChartEmpty({ loading, message }: { loading: boolean; message?: string }) {
  return (
    <p className="flex h-[260px] items-center justify-center rounded-lg border border-white/8 bg-surface-solid/60 px-6 text-center text-xs text-muted">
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
