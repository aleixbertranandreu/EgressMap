"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ChevronDown } from "lucide-react";
import Link from "next/link";
import { useCallback, useEffect, useMemo, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { DataNotice } from "@/components/ui/data-state";
import { GradeBadge, GradeSpectrumBar } from "@/components/ui/grade-scale";
import { ApiRequestError, fetchApiJson } from "@/lib/api/client";
import { useAnalyticsDomains, useDomainDossier, useScanQuota } from "@/lib/api/hooks";
import { followRun, startDomainScan } from "@/lib/api/stream";
import { useAuthSession } from "@/lib/api/use-auth";
import { GRADE_META } from "@/lib/grades";
import type { DomainDossier, EgressArc, ScanPhase, SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useDeviceLocation } from "@/lib/viewer-location";

const DOSSIER_GLOBE_CENTER: [number, number] = [-18, 41];

/** Plain-English verdict per category: what a visitor needs to know, no jargon. */
const CATEGORY_META: Record<SovereigntyCategory, { label: string; textClass: string }> = {
  NON_EU_DIRECT: { label: "Server outside the EU", textClass: "text-crimson-ink" },
  EU_EDGE_US_PARENT: { label: "EU server, non-EU company", textClass: "text-amber-ink" },
  EU_EDGE_UNCONFIRMED: { label: "EU server, owner unknown", textClass: "text-cobalt-ink" },
  EU_SOVEREIGN: { label: "EU server, EU company", textClass: "text-eu-ink" },
};
const APPROXIMATE_META = { label: "Location approximate", textClass: "text-muted" };
const GDPR_ADEQUATE_META = { label: "GDPR-adequate country (Art. 45)", textClass: "text-eu-ink" };

const GEO_SOURCE_LABELS: Record<string, string> = {
  cdn_pop: "CDN PoP header",
  rdns: "Reverse DNS",
  ripestat_geoloc: "RIPEstat OpenIPMap",
  maxmind_city: "RIPEstat GeoLite",
  anycast_rtt: "Anycast RTT guard",
  maxmind_country: "Country fallback",
};

const ROLE_LABELS: Record<string, string> = {
  first_party: "First-party",
  public_academic: "Public / academic",
  cdn_infra: "CDN / static infra",
  analytics_tracker: "Tracker / adtech",
  third_party: "Third-party service",
};

const CATEGORY_ORDER: readonly (SovereigntyCategory | null)[] = [
  "NON_EU_DIRECT",
  "EU_EDGE_US_PARENT",
  "EU_EDGE_UNCONFIRMED",
  "EU_SOVEREIGN",
  null,
];

interface CompanyGroup {
  key: string;
  company: string;
  country: string | null;
  worstCategory: SovereigntyCategory | null;
  arcs: EgressArc[];
}

function verdictOf(arc: EgressArc) {
  if (arc.jurisdictionTier === "gdpr_adequate" && arc.category === "NON_EU_DIRECT") {
    return GDPR_ADEQUATE_META;
  }
  return arc.category ? CATEGORY_META[arc.category] : APPROXIMATE_META;
}

interface DomainDossierViewProps {
  domain: string;
}

export function DomainDossierView({ domain }: DomainDossierViewProps) {
  const queryClient = useQueryClient();
  const query = useDomainDossier(domain, { keepPrevious: true });
  const recentDomainsQuery = useAnalyticsDomains(12);
  const { viewer, requestExactLocation } = useDeviceLocation();
  const signedIn = useAuthSession() !== null;
  const quota = useScanQuota();
  // Unknown quota (loading/offline) lets the click through: the server is the one that decides.
  const scanAccess: ScanAccess = signedIn
    ? "member"
    : quota.data && (quota.data.remaining ?? 0) <= 0
      ? "trial_used"
      : "free_trial";
  // If an unscanned domain returns 404, don't show the previous domain's dossier behind it
  const dossier = query.error === "not_found" ? undefined : query.data;

  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
  const [showAllOwnerLegs, setShowAllOwnerLegs] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [scan, setScan] = useState<{ running: boolean; message: string | null }>({
    running: false,
    message: null,
  });

  // Reset per-domain UI state cleanly when switching between scanned sites
  // biome-ignore lint/correctness/useExhaustiveDependencies: intentionally reset selection state whenever the target domain changes
  useEffect(() => {
    setPhase("pre_consent");
    setSelectedArcId(null);
    setShowAll(false);
    setScan({ running: false, message: null });
  }, [domain]);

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

  function copyValue(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1500);
  }

  const arcs = dossier?.arcs;
  const phaseArcs = useMemo(() => arcs?.filter((a) => a.phase === phase) ?? [], [arcs, phase]);
  const rows = useMemo(
    () =>
      [...phaseArcs].sort((a, b) => {
        const diff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
        return diff !== 0 ? diff : b.requests - a.requests;
      }),
    [phaseArcs],
  );
  const companyGroups = useMemo<CompanyGroup[]>(() => {
    const byCompany = new Map<string, CompanyGroup>();
    for (const arc of rows) {
      const company = arc.legalParent ?? "Owner not confirmed";
      const key = `${company}::${arc.ownerCountry ?? ""}`;
      const existing = byCompany.get(key);
      if (existing) {
        existing.arcs.push(arc);
        if (CATEGORY_ORDER.indexOf(arc.category) < CATEGORY_ORDER.indexOf(existing.worstCategory)) {
          existing.worstCategory = arc.category;
        }
      } else {
        byCompany.set(key, {
          key,
          company,
          country: arc.ownerCountry,
          worstCategory: arc.category,
          arcs: [arc],
        });
      }
    }
    return Array.from(byCompany.values()).sort((a, b) => {
      const diff =
        CATEGORY_ORDER.indexOf(a.worstCategory) - CATEGORY_ORDER.indexOf(b.worstCategory);
      return diff !== 0 ? diff : b.arcs.length - a.arcs.length;
    });
  }, [rows]);
  const phaseUnlocated = useMemo(
    () => dossier?.unlocated.filter((u) => u.phase === phase) ?? [],
    [dossier?.unlocated, phase],
  );
  const persisting = useMemo(
    () => new Set(dossier?.summary.persistingHosts ?? []),
    [dossier?.summary.persistingHosts],
  );
  const selectedArc = useMemo(
    () => phaseArcs.find((arc) => arc.id === selectedArcId) ?? null,
    [phaseArcs, selectedArcId],
  );
  const otherScanned = useMemo(
    () => (recentDomainsQuery.data ?? []).filter((row) => row.grade !== null).slice(0, 8),
    [recentDomainsQuery.data],
  );

  async function runScan() {
    setScan({ running: true, message: "Queuing scan…" });
    try {
      const { runId } = await startDomainScan(`https://${domain}`);
      await followRun(runId, (event) => {
        setScan({ running: true, message: event.message });
        if (
          event.stage.startsWith("stored:") ||
          event.stage.startsWith("gleif:") ||
          event.finished
        ) {
          void queryClient.invalidateQueries({ queryKey: ["analytics"] });
        }
      });
      await queryClient.invalidateQueries({ queryKey: ["analytics"] });
      setScan({ running: false, message: null });
    } catch (err) {
      setScan({
        running: false,
        message:
          err instanceof ApiRequestError
            ? err.status === 401
              ? "Sign in to run a scan."
              : err.message
            : "Could not reach the scan service.",
      });
    } finally {
      // the free try may have just been spent (or refused): refresh what the buttons show
      void queryClient.invalidateQueries({ queryKey: ["scan-quota"] });
    }
  }

  function exportJsonReport() {
    if (!dossier) return;
    const payload = { exportedAt: new Date().toISOString(), dossier };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `egressmap-${dossier.domain}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!dossier) {
    return (
      <main className="min-h-[calc(100dvh-48px)] bg-canvas">
        <div className="mx-auto max-w-[920px] px-6 pt-12 pb-24">
          <div className="mb-8">
            <Link href="/dashboard" className="text-xs text-muted transition-colors hover:text-ink">
              Back to rankings
            </Link>
          </div>
          {query.isLoading ? (
            <DataNotice kind="loading" title={`Loading ${domain}`} />
          ) : query.error === "not_found" ? (
            <DataNotice
              kind="empty"
              title={`${domain} has not been checked yet`}
              action={<ScanButton running={scan.running} access={scanAccess} onScan={runScan} />}
            >
              {scan.running
                ? (scan.message ?? "Scanning…")
                : (scan.message ??
                  "A scan opens this website in a browser, records every outside service it contacts before and after you reject cookies, and finds where those servers are and who owns them.")}
            </DataNotice>
          ) : (
            <DataNotice
              kind="offline"
              title="Report unavailable"
              action={
                <button
                  type="button"
                  onClick={query.refetch}
                  className="cursor-pointer rounded-[4px] border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                >
                  Try again
                </button>
              }
            >
              The EgressMap API did not respond.
            </DataNotice>
          )}
        </div>
      </main>
    );
  }

  const { summary, status } = dossier;
  const gradeMeta = dossier.grade ? GRADE_META[dossier.grade] : null;
  const visibleGroups = showAll ? companyGroups : companyGroups.slice(0, 4);
  const placeLine = [dossier.originCity, dossier.originCountry].filter(Boolean).join(", ");
  const unplacedTotal = summary.approximate + summary.unlocated;

  return (
    <main className="min-h-[calc(100dvh-48px)] bg-canvas">
      <div className="mx-auto grid max-w-[1440px] lg:grid-cols-[330px_1fr]">
        {/* LEFT STICKY DOSSIER SUMMARY RAIL */}
        <aside className="border-b border-border px-6 py-7 lg:sticky lg:top-12 lg:h-[calc(100dvh-48px)] lg:overflow-y-auto lg:border-r lg:border-b-0">
          <div className="space-y-6">
            <div className="flex items-center justify-between gap-2 text-xs">
              <Link href="/dashboard" className="text-muted transition-colors hover:text-ink">
                Back to rankings
              </Link>
              {query.isFetching ? (
                <span className="font-mono text-[11px] text-cobalt-ink">Updating…</span>
              ) : null}
            </div>

            {/* Domain identity & Grade */}
            <section aria-labelledby="verdict-title" className="space-y-4">
              <div className="space-y-1">
                <h1
                  id="verdict-title"
                  className="truncate text-2xl font-semibold tracking-[-0.03em] text-ink"
                >
                  {dossier.domain}
                </h1>
                <p className="text-xs text-muted">
                  {dossier.sector}
                  {placeLine ? ` · hosted in ${placeLine}` : ""}
                </p>
              </div>

              {dossier.grade && gradeMeta ? (
                <div className="space-y-3 pt-1">
                  <div className="flex items-end justify-between gap-4">
                    <span
                      className={cn(
                        "block select-none font-grade text-[4.5rem] leading-[0.8] font-extrabold tracking-[-0.04em]",
                        gradeMeta.textClass,
                      )}
                    >
                      {dossier.grade}
                    </span>
                    <div className="pb-1 text-right">
                      <p className={cn("text-xs font-semibold", gradeMeta.textClass)}>
                        {gradeMeta.label}
                      </p>
                      <p className="font-mono text-xs text-muted tabular-nums">
                        <strong className="text-ink">{dossier.score}</strong>/100
                      </p>
                    </div>
                  </div>
                  <GradeSpectrumBar grade={dossier.grade} />
                </div>
              ) : (
                <p className="text-xs text-muted">Not graded</p>
              )}

              <p className="text-sm leading-snug text-ink">{summary.headline}</p>
            </section>

            {/* Compact Editorial Key-Value Ledger (no KPI tile boxes) */}
            <dl className="divide-y divide-border border-y border-border text-xs">
              <div
                className="flex items-baseline justify-between gap-3 py-2.5"
                title="Third-party hosts this site loads before you answer the cookie banner."
              >
                <dt className="text-muted">Outside services</dt>
                <dd className="font-mono font-medium text-ink tabular-nums">{summary.contacted}</dd>
              </div>
              <div
                className="flex items-baseline justify-between gap-3 py-2.5"
                title="Located third-party services whose parent company is based outside the EU."
              >
                <dt className="text-muted">Non-EU owned</dt>
                <dd
                  className={cn(
                    "font-mono font-medium tabular-nums",
                    summary.nonEuOwned > 0 ? "text-amber-ink" : "text-ink",
                  )}
                >
                  {summary.nonEuOwned}
                </dd>
              </div>
              <div
                className="flex items-baseline justify-between gap-3 py-2.5"
                title="Drawn only at country level, or not placed at all. They do not count in the grade."
              >
                <dt className="text-muted">Approximate or unplaced</dt>
                <dd className="font-mono font-medium text-ink tabular-nums">{unplacedTotal}</dd>
              </div>
              {dossier.breakdown.infrastructureScore != null ? (
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-muted">Own infrastructure (35%)</dt>
                  <dd className="font-mono font-medium text-ink tabular-nums">
                    {dossier.breakdown.infrastructureScore}/100
                  </dd>
                </div>
              ) : null}
              {dossier.breakdown.thirdPartyScore != null ? (
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-muted">Third parties (40%)</dt>
                  <dd className="font-mono font-medium text-ink tabular-nums">
                    {dossier.breakdown.thirdPartyScore}/100
                  </dd>
                </div>
              ) : null}
              {dossier.breakdown.consentScore != null ? (
                <div className="flex items-baseline justify-between gap-3 py-2.5">
                  <dt className="text-muted">Consent &amp; cookies (25%)</dt>
                  <dd className="font-mono font-medium text-ink tabular-nums">
                    {dossier.breakdown.consentScore}/100
                  </dd>
                </div>
              ) : null}
            </dl>

            {/* Status & Scoring Methodology */}
            <div className="space-y-3 text-xs">
              {dossier.breakdown.coherenceNote ? (
                <p className="text-body">{dossier.breakdown.coherenceNote}</p>
              ) : null}
              <p className={status.kind === "complete" ? "text-muted" : "text-amber-ink"}>
                {status.reason}
              </p>

              <details className="text-muted">
                <summary className="cursor-pointer select-none hover:text-ink">
                  How is the grade calculated?
                </summary>
                <p className="mt-2 leading-relaxed">{dossier.breakdown.formula}</p>
              </details>
            </div>

            {/* Direct Actions */}
            <div className="space-y-2.5 border-t border-border pt-5">
              {scan.message ? (
                <p className={cn("text-xs", scan.running ? "text-cobalt-ink" : "text-amber-ink")}>
                  {scan.message}
                </p>
              ) : null}

              <div className="flex flex-wrap items-center gap-2">
                {scanAccess === "trial_used" ? (
                  <Link
                    href="/login"
                    className="inline-flex flex-1 items-center justify-center rounded-[4px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85"
                  >
                    Sign in to scan again
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={scan.running}
                    onClick={runScan}
                    className="flex-1 cursor-pointer rounded-[4px] bg-ink px-3.5 py-2 text-center text-xs font-medium text-canvas transition-opacity hover:opacity-85 disabled:opacity-45"
                  >
                    {scan.running
                      ? "Scanning…"
                      : scanAccess === "free_trial"
                        ? "Scan again (free try)"
                        : "Scan again"}
                  </button>
                )}
                <button
                  type="button"
                  onClick={exportJsonReport}
                  className="cursor-pointer rounded-[4px] border border-border-strong px-3 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
                >
                  JSON
                </button>
              </div>
            </div>

            {/* Quick Domain Switcher */}
            {otherScanned.length > 1 ? (
              <nav aria-label="Scanned sites" className="space-y-2 border-t border-border pt-5">
                <p className="text-[11px] font-medium text-muted">Other scanned sites</p>
                <ul className="divide-y divide-border">
                  {otherScanned.map((row) => {
                    const isCurrent = row.domain === dossier.domain;
                    return (
                      <li key={row.domain}>
                        <Link
                          href={`/domains/${encodeURIComponent(row.domain)}`}
                          onMouseEnter={() => handlePrefetchDomain(row.domain)}
                          className={cn(
                            "flex items-center justify-between gap-2 py-1.5 text-xs transition-colors",
                            isCurrent ? "font-medium text-ink" : "text-muted hover:text-ink",
                          )}
                        >
                          <span className="truncate font-mono">{row.domain}</span>
                          {row.grade ? (
                            <GradeBadge grade={row.grade} className="shrink-0 text-xs" />
                          ) : null}
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </nav>
            ) : null}
          </div>
        </aside>

        {/* RIGHT MAIN WORKSPACE: PROPORTIONED MAP + COMPANY LEDGER */}
        <div className="min-w-0 divide-y divide-border">
          {/* 1. Route Map (proportioned so data stays prominent) */}
          <section aria-labelledby="map-title" className="space-y-3 px-6 py-7">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div className="flex flex-wrap items-baseline gap-3">
                <h2 id="map-title" className="text-sm font-semibold text-ink">
                  Where the data goes
                </h2>
                {viewer?.canRequestExact ? (
                  <button
                    type="button"
                    onClick={requestExactLocation}
                    className="cursor-pointer text-[11px] text-muted underline underline-offset-4 transition-colors hover:text-ink"
                  >
                    Use exact device location
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => setShowAllOwnerLegs((v) => !v)}
                  className="cursor-pointer text-[11px] text-muted underline underline-offset-4 transition-colors hover:text-ink"
                >
                  {showAllOwnerLegs ? "Hide all HQ lines" : "Show all HQ lines"}
                </button>
              </div>
              <MapLegend />
            </div>

            <div className="h-[310px] overflow-hidden border border-border">
              <OrbitalGlobeDynamic
                arcs={phaseArcs}
                viewer={viewer ? { coords: viewer.coords, label: viewer.label } : null}
                originCoords={dossier.originCoords}
                originLabel={placeLine ? `${dossier.domain} (${placeLine})` : dossier.domain}
                initialCenter={DOSSIER_GLOBE_CENTER}
                initialZoom={1.5}
                focusCenter={selectedArc ? selectedArc.targetCoords : null}
                autoRotate={false}
                showControls
                showAttribution={false}
                selectedArcId={selectedArcId}
                showAllOwnerLegs={showAllOwnerLegs}
                onSelectArc={handleSelectArc}
                className="size-full"
              />
            </div>
          </section>

          {/* 2. Who receives the data */}
          <section aria-labelledby="services-title" className="space-y-5 px-6 py-7">
            <div className="space-y-4">
              <div className="space-y-1">
                <h2 id="services-title" className="text-sm font-semibold text-ink">
                  Who receives the data
                </h2>
                <p
                  className={cn(
                    "max-w-[680px] text-sm",
                    summary.persistingCount ? "text-crimson-ink" : "text-body",
                  )}
                >
                  {summary.afterReject}
                </p>
              </div>

              {/* Flat Underlined Phase Tabs (zero boxed pill toggle) */}
              <div
                role="tablist"
                aria-label="Cookie choice"
                className="flex gap-6 border-b border-border text-xs"
              >
                {(
                  [
                    ["pre_consent", "Before you answer"],
                    ["post_reject", "After rejecting cookies"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    role="tab"
                    type="button"
                    aria-selected={phase === value}
                    onClick={() => {
                      setPhase(value);
                      setSelectedArcId(null);
                      setShowAll(false);
                    }}
                    className={cn(
                      "-mb-px cursor-pointer border-b-2 pb-2.5 transition-colors",
                      phase === value
                        ? "border-ink font-medium text-ink"
                        : "border-transparent text-muted hover:text-ink",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>

            {rows.length === 0 ? (
              <p className="py-8 text-sm text-muted">
                {phase === "post_reject"
                  ? "No outside service was contacted after rejecting cookies."
                  : "No outside service was recorded for this scan."}
              </p>
            ) : (
              <div className="space-y-6">
                {visibleGroups.map((group) => {
                  const groupVerdict = group.worstCategory
                    ? CATEGORY_META[group.worstCategory]
                    : APPROXIMATE_META;
                  return (
                    <div key={group.key} className="space-y-1">
                      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
                        <div className="flex items-baseline gap-2">
                          <h3 className="text-sm font-semibold text-ink">{group.company}</h3>
                          {group.country ? (
                            <span className="font-mono text-xs text-muted">{group.country}</span>
                          ) : null}
                        </div>
                        <div className="flex items-center gap-3 text-xs">
                          <span className={cn("font-medium", groupVerdict.textClass)}>
                            {groupVerdict.label}
                          </span>
                          <span className="font-mono text-muted tabular-nums">
                            {group.arcs.length} {group.arcs.length === 1 ? "service" : "services"}
                          </span>
                        </div>
                      </div>

                      <div className="divide-y divide-border">
                        {group.arcs.map((arc) => (
                          <ServiceRow
                            key={arc.id}
                            arc={arc}
                            stillContacted={
                              phase === "pre_consent" && persisting.has(arc.targetDomain)
                            }
                            expanded={selectedArcId === arc.id}
                            copiedKey={copiedKey}
                            onToggle={() =>
                              setSelectedArcId(selectedArcId === arc.id ? null : arc.id)
                            }
                            onCopy={copyValue}
                          />
                        ))}
                      </div>
                    </div>
                  );
                })}

                {companyGroups.length > 4 ? (
                  <button
                    type="button"
                    onClick={() => setShowAll((v) => !v)}
                    className="cursor-pointer text-xs font-medium text-ink underline underline-offset-4"
                  >
                    {showAll
                      ? "Show fewer companies"
                      : `Show all ${companyGroups.length} companies (${rows.length} services)`}
                  </button>
                ) : null}
              </div>
            )}

            {phaseUnlocated.length > 0 ? (
              <details className="border-t border-border pt-4 text-xs text-muted">
                <summary className="cursor-pointer select-none hover:text-ink">
                  {phaseUnlocated.length} contact{phaseUnlocated.length === 1 ? "" : "s"} could not
                  be placed on the map
                </summary>
                <ul className="mt-2 space-y-1 font-mono">
                  {phaseUnlocated.map((u) => (
                    <li key={`${u.phase}:${u.host}:${u.ip}`}>
                      {u.host} <span className="text-muted/70">({u.ip})</span>
                    </li>
                  ))}
                </ul>
              </details>
            ) : null}
          </section>
        </div>
      </div>
    </main>
  );
}

function MapLegend() {
  const items: [string, string][] = [
    ["bg-[rgb(56,189,248)]", "Your device to website server"],
    ["bg-eu-ink", "EU server / GDPR-adequate"],
    ["bg-amber-ink", "EU server, non-EU company"],
    ["bg-crimson-ink", "Server outside EU/GDPR"],
    ["bg-[rgb(20,184,166)]", "Company HQ (select service or show all)"],
    ["bg-[rgb(148,155,168)]", "Country only"],
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
      {items.map(([swatch, label]) => (
        <li key={label} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("h-0.5 w-3.5", swatch)} />
          {label}
        </li>
      ))}
    </ul>
  );
}

function ServiceRow({
  arc,
  stillContacted,
  expanded,
  copiedKey,
  onToggle,
  onCopy,
}: {
  arc: EgressArc;
  stillContacted: boolean;
  expanded: boolean;
  copiedKey: string | null;
  onToggle: () => void;
  onCopy: (key: string, value: string) => void;
}) {
  const verdict = verdictOf(arc);
  const place = arc.physicalCity
    ? `${arc.physicalCity}, ${arc.physicalCountry}`
    : arc.physicalCountry;

  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="grid w-full cursor-pointer grid-cols-1 items-center gap-1 py-2.5 text-left transition-colors hover:bg-subtle/70 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1.3fr)_20px] md:gap-3"
      >
        <div className="min-w-0">
          <span className="block truncate font-mono text-[12.5px] font-medium text-ink">
            {arc.targetDomain}
          </span>
          {stillContacted ? (
            <span className="block text-[11px] text-crimson-ink">
              Still contacted after rejecting cookies
            </span>
          ) : null}
        </div>
        <div className="truncate text-xs text-body">
          {place}
          {arc.precision === "country" ? <span className="text-muted"> (approx.)</span> : null}
        </div>
        <div className={cn("text-xs font-medium", verdict.textClass)}>{verdict.label}</div>
        <div className="hidden justify-end text-muted md:flex">
          <ChevronDown
            className={cn(
              "size-3.5 transition-transform duration-150",
              expanded && "rotate-180 text-ink",
            )}
          />
        </div>
      </button>

      {expanded ? <ForensicDrawer arc={arc} copiedKey={copiedKey} onCopy={onCopy} /> : null}
    </div>
  );
}

function ForensicDrawer({
  arc,
  copiedKey,
  onCopy,
}: {
  arc: EgressArc;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}) {
  const ipKey = `ip-${arc.id}`;
  const leiKey = `lei-${arc.id}`;

  return (
    <div className="bg-subtle px-4 py-3.5 text-xs">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <p className="text-[11px] text-muted">IP address</p>
          <div className="flex items-center gap-2.5">
            <span className="font-mono text-ink">{arc.ip}</span>
            <button
              type="button"
              onClick={() => onCopy(ipKey, arc.ip)}
              className={cn(
                "cursor-pointer text-[11px] transition-colors",
                copiedKey === ipKey ? "text-eu-ink" : "text-muted hover:text-ink",
              )}
            >
              {copiedKey === ipKey ? "Copied" : "Copy"}
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-[11px] text-muted">Network (ASN)</p>
          <p className="font-mono text-ink">{arc.asn ?? "Not resolved"}</p>
        </div>

        <div className="space-y-1">
          <p className="text-[11px] text-muted">GLEIF LEI</p>
          {arc.lei ? (
            <div className="flex items-center gap-2.5">
              <span className="truncate font-mono text-ink">{arc.lei}</span>
              <button
                type="button"
                onClick={() => onCopy(leiKey, arc.lei ?? "")}
                className={cn(
                  "shrink-0 cursor-pointer text-[11px] transition-colors",
                  copiedKey === leiKey ? "text-eu-ink" : "text-muted hover:text-ink",
                )}
              >
                {copiedKey === leiKey ? "Copied" : "Copy"}
              </button>
            </div>
          ) : (
            <p className="text-muted">Unresolved</p>
          )}
        </div>

        <div className="space-y-1">
          <p className="text-[11px] text-muted">JS initiator</p>
          <p className="truncate font-mono text-body" title={arc.jsInitiator ?? undefined}>
            {arc.jsInitiator ?? "Document / direct"}
          </p>
        </div>
      </div>

      {arc.geoSource || arc.serviceRole || arc.ownerCity ? (
        <div className="mt-3 flex flex-wrap gap-x-6 gap-y-1 border-t border-border pt-2.5 text-[11px] text-muted">
          {arc.geoSource ? (
            <span>
              Location source:{" "}
              <span className="font-mono text-ink">
                {GEO_SOURCE_LABELS[arc.geoSource] ?? arc.geoSource}
                {arc.edgePop ? ` (${arc.edgePop})` : ""}
                {arc.rttMs != null ? ` · ${Math.round(arc.rttMs)}ms` : ""}
              </span>
            </span>
          ) : null}
          {arc.serviceRole ? (
            <span>
              Role:{" "}
              <span className="text-ink">{ROLE_LABELS[arc.serviceRole] ?? arc.serviceRole}</span>
            </span>
          ) : null}
          {arc.ownerCity ? (
            <span>
              HQ:{" "}
              <span className="text-ink">
                {arc.ownerCity}
                {arc.ownerRegion ? `, ${arc.ownerRegion}` : ""}
              </span>
            </span>
          ) : null}
        </div>
      ) : null}

      {arc.advice ? (
        <div className="mt-3 border-t border-border pt-2.5">
          <p className="leading-relaxed text-body">{arc.advice}</p>
        </div>
      ) : null}
    </div>
  );
}

type ScanAccess = "member" | "free_trial" | "trial_used";

function ScanButton({
  running,
  access,
  onScan,
}: {
  running: boolean;
  access: ScanAccess;
  onScan: () => void;
}) {
  if (access === "trial_used") {
    return (
      <div className="flex flex-col items-start gap-1.5">
        <Link
          href="/login"
          className="inline-flex rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85"
        >
          Sign in to scan this site
        </Link>
        <span className="text-[11px] text-muted">Your free scan has been used.</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-start gap-1.5">
      <button
        type="button"
        disabled={running}
        onClick={onScan}
        className="cursor-pointer rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85 disabled:opacity-50"
      >
        {running ? "Scanning…" : access === "free_trial" ? "Run your free scan" : "Scan now"}
      </button>
      {access === "free_trial" && !running ? (
        <span className="text-[11px] text-muted">No account needed · 1 free scan per visitor</span>
      ) : null}
    </div>
  );
}
