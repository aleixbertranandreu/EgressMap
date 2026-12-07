"use client";

import { AlertTriangle, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AnycastGapChart } from "@/components/analytics/anycast-gap-chart";
import { DomainsTable } from "@/components/analytics/domains-table";
import { TrendsChart } from "@/components/analytics/trends-chart";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { Starfield } from "@/components/globe/starfield";
import { GradeBadge } from "@/components/ui/grade-scale";
import {
  useAnalyticsDomains,
  useAnalyticsSummary,
  useAnalyticsTrends,
  useAnycastGap,
  useDomainDossier,
} from "@/lib/api/hooks";
import { GRADE_META, scoreToGrade } from "@/lib/grades";
import type { ScanPhase, SovereigntyCategory } from "@/lib/types";
import { cn, formatAge } from "@/lib/utils";

const FEATURED_DOMAINS = [
  { domain: "bcn.cat", grade: "S" },
  { domain: "udl.cat", grade: "A" },
  { domain: "caixabank.es", grade: "B" },
  { domain: "elperiodico.com", grade: "D" },
] as const;

const DOT_COLOR: Record<SovereigntyCategory, string> = {
  EU_SOVEREIGN: "bg-eu-ink",
  EU_EDGE_US_PARENT: "bg-amber-ink",
  NON_EU_DIRECT: "bg-crimson-ink",
};

const CATEGORY_SHORT: Record<SovereigntyCategory, { label: string; className: string }> = {
  EU_SOVEREIGN: { label: "EU Sovereign", className: "text-eu-ink" },
  EU_EDGE_US_PARENT: { label: "CLOUD Act", className: "text-amber-ink" },
  NON_EU_DIRECT: { label: "Non-EU", className: "text-crimson-ink" },
};

export function DashboardWorkbench() {
  const [activeDomain, setActiveDomain] = useState<string>("elperiodico.com");
  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);

  const summaryQuery = useAnalyticsSummary();
  const domainsQuery = useAnalyticsDomains();
  const dossierQuery = useDomainDossier(activeDomain);
  const gapQuery = useAnycastGap();
  const trendsQuery = useAnalyticsTrends();

  const isPreview = summaryQuery.isPreview || dossierQuery.isPreview;
  const globalGrade = scoreToGrade(summaryQuery.data.avgScore);
  const globalGradeMeta = GRADE_META[globalGrade];

  const preConsentCount = useMemo(
    () => dossierQuery.data.arcs.filter((arc) => arc.phase === "pre_consent").length,
    [dossierQuery.data.arcs],
  );
  const postRejectCount = useMemo(
    () => dossierQuery.data.arcs.filter((arc) => arc.phase === "post_reject").length,
    [dossierQuery.data.arcs],
  );

  const visibleArcs = useMemo(
    () => dossierQuery.data.arcs.filter((arc) => arc.phase === phase),
    [dossierQuery.data.arcs, phase],
  );

  const selectedArc = useMemo(
    () => visibleArcs.find((arc) => arc.id === selectedArcId) ?? null,
    [visibleArcs, selectedArcId],
  );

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
                {isPreview || summaryQuery.data.stale ? (
                  <span className="inline-flex items-center gap-1.5 text-xs text-amber-ink">
                    <AlertTriangle className="size-3.5" />
                    {isPreview
                      ? "Preview data · API offline"
                      : `Cached snapshot (${formatAge(summaryQuery.data.dataAgeSeconds)})`}
                  </span>
                ) : null}
              </div>

              <h1 className="font-sans text-[clamp(1.85rem,3.6vw,2.65rem)] leading-[1.12] font-medium tracking-[-0.03em] text-ink">
                Across {summaryQuery.data.totalDomains} European sites,{" "}
                <span className="text-amber-ink">{summaryQuery.data.anycastIllusionPct}%</span> of
                flows hide US control behind EU servers.
              </h1>
            </div>

            <div className="flex items-end gap-4">
              <div className="pb-1 text-right">
                <p
                  className={cn("text-lg font-semibold tracking-tight", globalGradeMeta.textClass)}
                >
                  {globalGradeMeta.label}
                </p>
                <p className="font-mono text-xs text-muted tabular-nums">
                  Avg <span className="font-semibold text-ink">{summaryQuery.data.avgScore}</span> /
                  100
                </p>
              </div>
              <span
                className={cn(
                  "select-none font-grade text-[4.75rem] leading-[0.82] font-extrabold tracking-[-0.04em]",
                  globalGradeMeta.textClass,
                )}
              >
                {globalGrade}
              </span>
            </div>
          </div>

          {/* Single Proportional Sovereignty Spectrum Bar */}
          <div className="space-y-2.5">
            <div className="flex h-2.5 w-full overflow-hidden rounded-full bg-white/8">
              <div
                style={{ width: `${summaryQuery.data.euSovereignPct}%` }}
                className="h-full bg-[#34d399]"
              />
              <div
                style={{ width: `${summaryQuery.data.anycastIllusionPct}%` }}
                className="h-full bg-[#f2be5c]"
              />
              <div
                style={{ width: `${summaryQuery.data.nonEuDirectPct}%` }}
                className="h-full bg-[#e85a5a]"
              />
            </div>

            <div className="flex flex-wrap items-center justify-between gap-4 font-mono text-xs">
              <div className="flex flex-wrap items-center gap-5">
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-2 rounded-full bg-[#34d399]" />
                  <strong className="font-semibold text-ink tabular-nums">
                    {summaryQuery.data.euSovereignPct}%
                  </strong>{" "}
                  EU Sovereign
                </span>
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-2 rounded-full bg-[#f2be5c]" />
                  <strong className="font-semibold text-ink tabular-nums">
                    {summaryQuery.data.anycastIllusionPct}%
                  </strong>{" "}
                  Anycast Illusion (EU Edge · US Parent)
                </span>
                <span className="inline-flex items-center gap-2 text-body">
                  <span aria-hidden="true" className="size-2 rounded-full bg-[#e85a5a]" />
                  <strong className="font-semibold text-ink tabular-nums">
                    {summaryQuery.data.nonEuDirectPct}%
                  </strong>{" "}
                  Non-EU Direct
                </span>
              </div>

              <span className="text-[11px] text-muted">RIPEstat × GLEIF LEI</span>
            </div>
          </div>
        </section>

        {/* Orbital Flow Explorer + Clean Hairline Inspector */}
        <section className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              {FEATURED_DOMAINS.map((item) => {
                const isActive = activeDomain === item.domain;
                return (
                  <button
                    key={item.domain}
                    type="button"
                    onClick={() => {
                      setActiveDomain(item.domain);
                      setSelectedArcId(null);
                    }}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-2 rounded-full border px-3 py-1 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                      isActive
                        ? "border-white/35 bg-white/12 text-ink"
                        : "border-white/10 bg-transparent text-muted hover:border-white/25 hover:text-ink",
                    )}
                  >
                    <GradeBadge grade={item.grade} className="text-xs" />
                    {item.domain}
                  </button>
                );
              })}

              <Link
                href={`/domains/${encodeURIComponent(activeDomain)}`}
                className="ml-2 inline-flex items-center gap-1 font-mono text-xs text-cobalt-ink hover:underline"
              >
                Full report
                <ExternalLink className="size-3" />
              </Link>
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
                <GradeBadge grade={dossierQuery.data.grade} className="text-sm" />
                <span className="font-medium text-ink">{dossierQuery.data.domain}</span>
                <span className="text-muted">·</span>
                <span className="font-mono tabular-nums">{dossierQuery.data.score}/100</span>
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
                            {arc.physicalCity}, {arc.physicalCountry} → {arc.legalParent} (
                            {arc.legalJurisdiction})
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
                            {arc.ip} · {arc.asn} · Cookies: {arc.cookiesSet} · {arc.jsInitiator}
                          </p>
                          <p className="font-sans text-xs text-body/90">{arc.quickFix}</p>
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
              Percentage of traffic landing in EU datacenters compared against ownership by EU
              Ultimate Parents.
            </p>
            <AnycastGapChart data={gapQuery.data} />
          </article>

          <article>
            <p className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
              Historical Evolution · Scheduled ETLs
            </p>
            <h2 className="mt-1 font-serif text-2xl font-normal text-ink">
              Sovereignty Score &amp; Pre-Consent Leaks
            </h2>
            <p className="mt-1 mb-5 text-xs text-muted">
              Longitudinal trend across automated watchlist sweeps.
            </p>
            <TrendsChart data={trendsQuery.data} />
          </article>
        </section>

        {/* Sortable Watchlist Table */}
        <DomainsTable rows={domainsQuery.data} />
      </div>
    </main>
  );
}
