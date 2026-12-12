"use client";

import { ExternalLink } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AnycastGapChart } from "@/components/analytics/anycast-gap-chart";
import { DomainsTable } from "@/components/analytics/domains-table";
import { TrendsChart } from "@/components/analytics/trends-chart";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { Starfield } from "@/components/globe/starfield";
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
  const featured = ranked.slice(0, 4);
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
            <Link href="/admin" className="font-mono text-xs text-cobalt-ink hover:underline">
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
    <main className="relative min-h-[calc(100dvh-68px)] overflow-hidden bg-canvas">
      <Starfield density={120} className="opacity-45" />

      <div className="relative z-10 mx-auto max-w-[1140px] space-y-12 px-6 pt-8 pb-24">
        {/* Top Overview Band — Zero 5-box KPI grid */}
        <section className="space-y-6 border-b border-white/10 pb-8">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="space-y-2">
              <div className="flex flex-wrap items-center gap-3">
                <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
                  European Sovereignty Analytics
                </p>
                <FreshnessNotice meta={summary} />
              </div>

              <h1 className="font-sans text-[clamp(1.85rem,3.6vw,2.65rem)] leading-[1.12] font-medium tracking-[-0.03em] text-ink">
                {summary.anycastIllusionPct !== null ? (
                  <>
                    Across {summary.scannedDomains} European sites,{" "}
                    <span className="text-amber-ink">{summary.anycastIllusionPct}%</span> of flows
                    hide US control behind EU servers.
                  </>
                ) : (
                  <>{summary.scannedDomains} sites scanned. No server locations resolved yet.</>
                )}
              </h1>
            </div>

            {grade && gradeMeta ? (
              <div className="flex items-end gap-4">
                <div className="pb-1 text-right">
                  <p className={cn("text-lg font-semibold tracking-tight", gradeMeta.textClass)}>
                    {gradeMeta.label}
                  </p>
                  <p className="font-mono text-xs text-muted tabular-nums">
                    Avg <span className="font-semibold text-ink">{summary.avgScore}</span> / 100
                  </p>
                </div>
                <span
                  className={cn(
                    "select-none font-grade text-[4.75rem] leading-[0.82] font-extrabold tracking-[-0.04em]",
                    gradeMeta.textClass,
                  )}
                >
                  {grade}
                </span>
              </div>
            ) : null}
          </div>

          {/* Single Proportional Sovereignty Spectrum Bar */}
          <div className="space-y-2.5">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/8">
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

            <div className="flex flex-wrap items-center justify-between gap-4 font-mono text-xs">
              <div className="flex flex-wrap items-center gap-5">
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-2 rounded-full bg-[#34d399]" />
                  <strong className="font-semibold text-ink tabular-nums">
                    {summary.euSovereignPct ?? "—"}%
                  </strong>{" "}
                  EU Sovereign
                </span>
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-2 rounded-full bg-[#f2be5c]" />
                  <strong className="font-semibold text-ink tabular-nums">
                    {summary.anycastIllusionPct ?? "—"}%
                  </strong>{" "}
                  Anycast Illusion (EU Edge · US Parent)
                </span>
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-2 rounded-full bg-[#e85a5a]" />
                  <strong className="font-semibold text-ink tabular-nums">
                    {summary.nonEuDirectPct ?? "—"}%
                  </strong>{" "}
                  Non-EU Direct
                </span>
              </div>

              <span className="text-[11px] text-muted">Browser probe × RIPEstat × GLEIF</span>
            </div>
          </div>
        </section>

        {/* Orbital Flow Explorer + Clean Hairline Inspector */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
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
                      "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                      isActive
                        ? "border-white/35 bg-white/12 text-ink"
                        : "border-white/10 bg-transparent text-muted hover:border-white/25 hover:text-ink",
                    )}
                  >
                    {item.grade ? <GradeBadge grade={item.grade} className="text-xs" /> : null}
                    {item.domain}
                  </button>
                );
              })}

              {activeDomain ? (
                <Link
                  href={`/domains/${encodeURIComponent(activeDomain)}`}
                  className="ml-2 inline-flex items-center gap-1 font-mono text-xs text-cobalt-ink hover:underline"
                >
                  Full report
                  <ExternalLink className="size-3" />
                </Link>
              ) : null}
            </div>

            <fieldset
              aria-label="Scan consent phase"
              className="inline-flex rounded-full border border-white/12 bg-[#060b16]/80 p-1"
            >
              <button
                type="button"
                onClick={() => {
                  setPhase("pre_consent");
                  setSelectedArcId(null);
                }}
                className={cn(
                  "cursor-pointer rounded-full px-3.5 py-1 font-mono text-[11px] transition-colors",
                  phase === "pre_consent"
                    ? "bg-white/14 font-medium text-ink"
                    : "text-muted hover:text-ink",
                )}
              >
                Before consent ({preConsentCount})
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhase("post_reject");
                  setSelectedArcId(null);
                }}
                className={cn(
                  "cursor-pointer rounded-full px-3.5 py-1 font-mono text-[11px] transition-colors",
                  phase === "post_reject"
                    ? "bg-white/14 font-medium text-ink"
                    : "text-muted hover:text-ink",
                )}
              >
                After reject ({postRejectCount})
              </button>
            </fieldset>
          </div>

          <div className="grid gap-7 lg:grid-cols-[1.45fr_0.95fr]">
            {/* Orbital Globe */}
            <div className="relative h-[430px] overflow-hidden rounded-2xl border border-white/10">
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
              <div className="pointer-events-none absolute top-3.5 left-3.5 z-20 flex items-center gap-2.5 rounded-full border border-white/12 bg-[#03060c]/80 px-3.5 py-1.5 text-xs text-body backdrop-blur-md">
                {dossier?.grade ? <GradeBadge grade={dossier.grade} className="text-sm" /> : null}
                <span className="font-medium text-ink">{activeDomain}</span>
                {dossier?.score != null ? (
                  <>
                    <span className="text-muted">·</span>
                    <span className="font-mono tabular-nums">{dossier.score}/100</span>
                  </>
                ) : null}
              </div>
            </div>

            {/* Clean Hairline Endpoint List (zero nested card boxes) */}
            <div className="flex h-[430px] flex-col">
              <div className="flex items-center justify-between border-b border-white/10 pb-3">
                <h2 className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                  Third-Party Connections ({visibleArcs.length})
                </h2>
                <span className="font-mono text-[10.5px] text-muted/75">Click to focus map</span>
              </div>

              <div className="flex-1 divide-y divide-white/8 overflow-y-auto pr-1">
                {dossierQuery.isLoading ? (
                  <p className="py-6 font-mono text-xs text-muted">Loading connections…</p>
                ) : null}
                {!dossierQuery.isLoading && visibleArcs.length === 0 ? (
                  <p className="py-6 font-mono text-xs text-muted">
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
                        "py-3.5 transition-colors",
                        isSelected && "bg-white/[0.03] -mx-3 px-3 rounded-lg",
                      )}
                    >
                      <button
                        type="button"
                        onClick={() => setSelectedArcId(isSelected ? null : arc.id)}
                        className="flex w-full cursor-pointer items-start justify-between gap-3 text-left"
                      >
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span
                              aria-hidden="true"
                              className={cn(
                                "size-2 shrink-0 rounded-full",
                                DOT_COLOR[arc.category],
                              )}
                            />
                            <span className="truncate font-mono text-xs font-medium text-ink">
                              {arc.targetDomain}
                            </span>
                          </div>
                          <p className="mt-1 pl-4 font-mono text-[11px] text-muted">
                            {arc.physicalCity ? `${arc.physicalCity}, ` : ""}
                            {arc.physicalCountry} →{" "}
                            {arc.legalParent
                              ? `${arc.legalParent} (${arc.legalJurisdiction})`
                              : "parent not resolved"}
                          </p>
                        </div>

                        <span
                          className={cn("shrink-0 font-mono text-[11px]", shortVerdict.className)}
                        >
                          {shortVerdict.label}
                        </span>
                      </button>

                      {isSelected ? (
                        <div className="mt-2 space-y-1 pl-4 font-mono text-[11px] text-muted">
                          <p>
                            {arc.ip} · {arc.asn ?? "ASN n/a"} · {arc.requests} req · Cookies:{" "}
                            {arc.cookiesSet}
                            {arc.jsInitiator ? ` · ${arc.jsInitiator}` : ""}
                          </p>
                          {arc.advice ? (
                            <p className="font-sans text-xs text-body/90">{arc.advice}</p>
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

        {/* Overlay Comparison Charts (Recharts v3) — Airy editorial divider, no heavy card soup */}
        <section className="grid gap-10 border-t border-white/10 pt-10 lg:grid-cols-2">
          <article>
            <p className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              Anycast Gap · RIPEstat vs. GLEIF
            </p>
            <h2 className="mt-1 font-serif text-2xl font-normal text-ink">
              Physical EU Edge vs. True Legal Control
            </h2>
            <p className="mt-1 mb-5 text-xs text-muted">
              Share of connections served from EEA datacenters, compared with those operated by
              entities whose ultimate parent is in the EEA (GLEIF).
            </p>
            {gapQuery.data && gapQuery.data.points.length > 0 ? (
              <AnycastGapChart data={gapQuery.data.points} />
            ) : (
              <ChartEmpty loading={gapQuery.isLoading} />
            )}
          </article>

          <article>
            <p className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              Historical Evolution · Scheduled ETLs
            </p>
            <h2 className="mt-1 font-serif text-2xl font-normal text-ink">
              Sovereignty Score &amp; Pre-Consent Leaks
            </h2>
            <p className="mt-1 mb-5 text-xs text-muted">Daily averages over stored scans.</p>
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
    <main className="relative min-h-[calc(100dvh-68px)] overflow-hidden bg-canvas">
      <Starfield density={120} className="opacity-45" />
      <div className="relative z-10 mx-auto max-w-[1140px] px-6 pt-24 pb-24">{children}</div>
    </main>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer font-mono text-xs text-cobalt-ink hover:underline"
    >
      Try again
    </button>
  );
}

function ChartEmpty({ loading, message }: { loading: boolean; message?: string }) {
  return (
    <p className="flex h-[260px] items-center justify-center text-center font-mono text-xs text-muted">
      {loading ? "Loading…" : (message ?? "Not enough data yet.")}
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
