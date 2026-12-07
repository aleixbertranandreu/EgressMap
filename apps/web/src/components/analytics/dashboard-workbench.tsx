"use client";

import { AlertTriangle, ExternalLink } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { AnycastGapChart } from "@/components/analytics/anycast-gap-chart";
import { DomainsTable } from "@/components/analytics/domains-table";
import { TrendsChart } from "@/components/analytics/trends-chart";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { SovereigntyBadge } from "@/components/ui/sovereignty-badge";
import {
  useAnalyticsDomains,
  useAnalyticsSummary,
  useAnalyticsTrends,
  useAnycastGap,
  useDomainDossier,
} from "@/lib/api/hooks";
import type { ScanPhase } from "@/lib/types";
import { cn, formatAge } from "@/lib/utils";

const FEATURED_DOMAINS = ["elperiodico.com", "caixabank.es", "udl.cat"] as const;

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

  const visibleArcs = useMemo(
    () => dossierQuery.data.arcs.filter((arc) => arc.phase === phase),
    [dossierQuery.data.arcs, phase],
  );

  const selectedArc = useMemo(
    () => visibleArcs.find((arc) => arc.id === selectedArcId) ?? null,
    [visibleArcs, selectedArcId],
  );

  return (
    <main className="mx-auto max-w-[1220px] space-y-6 px-6 pt-8 pb-20">
      {/* Header */}
      <header className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-1.5">
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
            Module C1 · User Analytics Workbench
          </p>
          <h1 className="font-serif text-[clamp(2rem,3.8vw,2.9rem)] leading-tight font-normal tracking-[-0.02em] text-ink">
            European Sovereignty &amp; Orbital Flow Explorer
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <SovereigntyBadge category="EU_SOVEREIGN" />
          <SovereigntyBadge category="EU_EDGE_US_PARENT" />
          <SovereigntyBadge category="NON_EU_DIRECT" />
        </div>
      </header>

      {/* N1 Graceful Degradation / Offline Preview Notice */}
      {isPreview || summaryQuery.data.stale ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-ink/30 bg-amber-bg px-4 py-3 text-xs text-amber-ink"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="size-4 shrink-0" />
            <span>
              {isPreview
                ? "FastAPI backend is offline — displaying interactive preview dataset. Start services/api on port 8000 to stream live CockroachDB + RIPEstat × GLEIF analytics."
                : `Degraded mode (N1): serving cached sovereignty snapshot (${formatAge(summaryQuery.data.dataAgeSeconds)}).`}
            </span>
          </div>
          <span className="font-mono text-[11px] uppercase">
            {isPreview ? "Preview Mode" : "stale: true"}
          </span>
        </div>
      ) : null}

      {/* 5-KPI Summary Strip */}
      <section
        aria-label="Global sovereignty summary"
        className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5"
      >
        <div className="rounded-xl border border-border bg-surface p-4 backdrop-blur-md">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
            Monitored Domains
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
            {summaryQuery.data.totalDomains}
          </p>
          <p className="mt-1 text-[11px] text-muted">Active EU watchlist</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 backdrop-blur-md">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
            Avg Sovereignty Score
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-ink tabular-nums">
            {summaryQuery.data.avgScore}
            <span className="text-sm font-normal text-muted">/100</span>
          </p>
          <p className="mt-1 text-[11px] text-muted">RIPEstat × GLEIF index</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 backdrop-blur-md">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
            EU Sovereign
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-eu-ink tabular-nums">
            {summaryQuery.data.euSovereignPct}%
          </p>
          <p className="mt-1 text-[11px] text-muted">EU Edge + EU Parent</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 backdrop-blur-md">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
            Anycast Illusion
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-amber-ink tabular-nums">
            {summaryQuery.data.anycastIllusionPct}%
          </p>
          <p className="mt-1 text-[11px] text-muted">EU Edge · US CLOUD Act</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4 backdrop-blur-md">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
            Non-EU Direct
          </p>
          <p className="mt-1.5 font-mono text-2xl font-semibold text-crimson-ink tabular-nums">
            {summaryQuery.data.nonEuDirectPct}%
          </p>
          <p className="mt-1 text-[11px] text-muted">Direct transatlantic egress</p>
        </div>
      </section>

      {/* Main Orbital Map + Endpoint Inspector */}
      <section className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3 border-b border-border pb-4">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-mono text-[11px] text-muted uppercase">Domain:</span>
            {FEATURED_DOMAINS.map((domain) => (
              <button
                key={domain}
                type="button"
                onClick={() => {
                  setActiveDomain(domain);
                  setSelectedArcId(null);
                }}
                className={cn(
                  "cursor-pointer rounded-full border px-3 py-1 font-mono text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  activeDomain === domain
                    ? "border-ink bg-ink text-[#03060c]"
                    : "border-border bg-subtle text-body hover:border-border-strong hover:text-ink",
                )}
              >
                {domain}
              </button>
            ))}

            <Link
              href={`/domains/${encodeURIComponent(activeDomain)}`}
              className="ml-1 inline-flex items-center gap-1 font-mono text-[11px] text-cobalt-ink hover:underline"
            >
              Full dossier
              <ExternalLink className="size-3" />
            </Link>
          </div>

          {/* Pre-Consent <-> Post-Reject Phase Toggle */}
          <fieldset
            aria-label="Scan consent phase"
            className="inline-flex rounded-full border border-border-strong bg-canvas/80 p-1"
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
                  ? "bg-white/15 font-semibold text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              Pre-Consent (0 clicks)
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
                  ? "bg-white/15 font-semibold text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              Post-Reject (Autoconsent)
            </button>
          </fieldset>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.45fr_0.95fr]">
          {/* Interactive Orbital Globe */}
          <div className="relative h-[440px] overflow-hidden rounded-xl border border-border">
            <OrbitalGlobeDynamic
              arcs={visibleArcs}
              initialCenter={[-18, 41]}
              initialZoom={1.75}
              focusCenter={selectedArc ? selectedArc.targetCoords : null}
              autoRotate={false}
              showControls
              selectedArcId={selectedArcId}
              onSelectArc={(arc) => setSelectedArcId(arc.id)}
              className="size-full"
            />
            <div className="pointer-events-none absolute top-3 left-3 z-20 flex items-center gap-2 rounded-full border border-border bg-[#03060c]/75 px-3 py-1 font-mono text-[11px] text-body backdrop-blur-md">
              <span>{dossierQuery.data.domain}</span>
              <span className="text-muted">·</span>
              <span className="text-ink">
                Score {dossierQuery.data.score} ({dossierQuery.data.grade})
              </span>
              <span className="text-muted">·</span>
              <span>{visibleArcs.length} flows</span>
            </div>
          </div>

          {/* Endpoint & Initiator Inspector */}
          <div className="flex h-[440px] flex-col">
            <div className="mb-2.5 flex items-center justify-between">
              <h2 className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                Observed Third-Party Endpoints ({visibleArcs.length})
              </h2>
              <span className="font-mono text-[10.5px] text-muted">Click to highlight arc</span>
            </div>

            <div className="flex-1 space-y-2.5 overflow-y-auto pr-1">
              {visibleArcs.map((arc) => {
                const isSelected = selectedArcId === arc.id;
                return (
                  <button
                    key={arc.id}
                    type="button"
                    onClick={() => setSelectedArcId(isSelected ? null : arc.id)}
                    className={cn(
                      "w-full cursor-pointer rounded-xl border p-3.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                      isSelected
                        ? "border-ink/60 bg-white/10"
                        : "border-border bg-subtle hover:border-border-strong",
                    )}
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-mono text-xs font-semibold text-ink">
                        {arc.targetDomain}
                      </span>
                      <SovereigntyBadge category={arc.category} />
                    </div>

                    <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 font-mono text-[11px] text-muted">
                      <span>
                        Edge:{" "}
                        <strong className="font-normal text-body">
                          {arc.physicalCity}, {arc.physicalCountry}
                        </strong>
                      </span>
                      <span>
                        Parent:{" "}
                        <strong className="font-normal text-body">
                          {arc.legalParent} ({arc.legalJurisdiction})
                        </strong>
                      </span>
                      <span>{arc.asn}</span>
                      <span>Cookies: {arc.cookiesSet}</span>
                    </div>

                    <p className="mt-2 rounded-lg border border-border bg-canvas/70 px-2.5 py-1.5 text-[11.5px] text-body">
                      <span className="font-mono text-[10.5px] text-muted">
                        Init {arc.jsInitiator} ·{" "}
                      </span>
                      {arc.quickFix}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Recharts v3 Overlay Comparison Charts */}
      <section className="grid gap-5 lg:grid-cols-2">
        <article className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
          <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
            GET /analytics/correlation/anycast-gap
          </p>
          <h2 className="mt-1 font-serif text-2xl font-normal text-ink">
            The Anycast Illusion (Physical EU vs. Legal EU)
          </h2>
          <p className="mt-1 mb-4 text-xs text-muted">
            Share of requests terminating physically in the EU (RIPEstat) overlaid against true EU
            Ultimate Parent control (GLEIF).
          </p>
          <AnycastGapChart data={gapQuery.data} />
        </article>

        <article className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
          <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
            GET /analytics/trends
          </p>
          <h2 className="mt-1 font-serif text-2xl font-normal text-ink">
            Sovereignty Score &amp; Pre-Consent Leak Trends
          </h2>
          <p className="mt-1 mb-4 text-xs text-muted">
            Historical evolution across scheduled ETL sweeps.
          </p>
          <TrendsChart data={trendsQuery.data} />
        </article>
      </section>

      {/* Sortable & Filterable Domain Watchlist Table (TanStack Table v9) */}
      <DomainsTable rows={domainsQuery.data} />
    </main>
  );
}
