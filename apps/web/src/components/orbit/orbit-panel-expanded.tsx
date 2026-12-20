"use client";

import { type FormEvent, useMemo, useState } from "react";
import { CountUp } from "@/components/ui/count-up";
import { GradeBadge, GradeSpectrumBar } from "@/components/ui/grade-scale";
import {
  type ConsentFilter,
  type JurisdictionSplit,
  parseSiteInput,
  type RegionFilter,
  type ScanAccess,
  type TrafficCategoryStat,
} from "@/hooks/use-orbit-workspace";
import { GRADE_META } from "@/lib/grades";
import { ownLabel, ownTrackingNote, receiverOf } from "@/lib/receiver";
import type { DomainDossier, EgressArc } from "@/lib/types";
import { cn } from "@/lib/utils";

const PURPOSE_LABELS: Record<string, string> = {
  first_party: "Own hosting",
  public_academic: "Public or academic",
  cdn_infra: "CDN",
  analytics_tracker: "Analytics or tracking",
  third_party: "Third-party service",
};

const GEO_SOURCE_LABELS: Record<string, string> = {
  cdn_pop: "CDN PoP",
  rdns: "rDNS",
  ripestat_geoloc: "OpenIPMap",
  maxmind_city: "GeoLite",
  anycast_rtt: "RTT guard",
  maxmind_country: "Country",
};

interface OrbitPanelExpandedProps {
  activeDomain: string | null;
  dossier: DomainDossier | undefined;
  consentFilter: ConsentFilter;
  regionFilter: RegionFilter;
  allCount: number;
  preCount: number;
  postCount: number;
  rows: EgressArc[];
  persistingHosts: Set<string>;
  jurisdictionSplit: JurisdictionSplit;
  trafficSummary: TrafficCategoryStat[];
  scan: { running: boolean; message: string | null };
  scanAccess: ScanAccess;
  onBackToOrbit: () => void;
  onCollapseToGlobe: () => void;
  onTraceSite: (site: { domain: string; url: string }) => void;
  onConsentChange: (next: ConsentFilter) => void;
  onRegionChange: (next: RegionFilter) => void;
  onRunScan: () => void;
  onExportJson: () => void;
}

export function OrbitPanelExpanded({
  activeDomain,
  dossier,
  consentFilter,
  regionFilter,
  allCount,
  preCount,
  postCount,
  rows,
  persistingHosts,
  jurisdictionSplit,
  trafficSummary,
  scan,
  scanAccess,
  onBackToOrbit,
  onCollapseToGlobe,
  onTraceSite,
  onConsentChange,
  onRegionChange,
  onRunScan,
  onExportJson,
}: OrbitPanelExpandedProps) {
  const [searchInput, setSearchInput] = useState("");
  const [tableFilter, setTableFilter] = useState("");
  const [searchError, setSearchError] = useState<string | null>(null);

  const visibleRows = useMemo(() => {
    const q = tableFilter.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (arc) =>
        arc.targetDomain.toLowerCase().includes(q) ||
        (arc.legalParent?.toLowerCase().includes(q) ?? false) ||
        (arc.asn?.toLowerCase().includes(q) ?? false) ||
        (arc.physicalCity?.toLowerCase().includes(q) ?? false) ||
        arc.physicalCountry.toLowerCase().includes(q),
    );
  }, [rows, tableFilter]);

  const unlocatedForPhase = useMemo(
    () =>
      dossier?.unlocated.filter((u) =>
        consentFilter === "all" ? true : u.phase === consentFilter,
      ) ?? [],
    [dossier?.unlocated, consentFilter],
  );

  function handleDomainSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = parseSiteInput(searchInput);
    if (!parsed) {
      setSearchError("Enter a valid domain (e.g. udl.cat)");
      return;
    }
    setSearchError(null);
    setSearchInput("");
    onTraceSite(parsed);
  }

  const gradeMeta = dossier?.grade ? GRADE_META[dossier.grade] : null;
  const placeLine = [dossier?.originCity, dossier?.originCountry].filter(Boolean).join(", ");

  return (
    <div className="flex h-dvh w-full flex-col bg-canvas text-body">
      {/* Top Bar: Back to Orbit + Domain + Integrated Search + 3-Phase Toggle */}
      <header className="sticky top-0 z-20 border-b border-border bg-canvas">
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-x-6 gap-y-3 px-6 py-3.5 lg:px-8">
          <div className="flex min-w-0 items-center gap-3.5">
            <button
              type="button"
              onClick={onBackToOrbit}
              className="shrink-0 cursor-pointer text-xs font-medium text-ink transition-colors hover:text-body"
            >
              Back to Orbit
            </button>

            <button
              type="button"
              onClick={onCollapseToGlobe}
              className="hidden shrink-0 cursor-pointer text-xs text-muted transition-colors hover:text-ink sm:inline"
            >
              Full globe
            </button>

            <span aria-hidden="true" className="h-4 w-px shrink-0 bg-border" />

            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="truncate font-mono text-sm font-semibold text-ink">
                  {dossier?.domain ?? activeDomain ?? "Select a domain"}
                </h1>
                {dossier?.stale ? (
                  <span className="shrink-0 text-[11px] text-amber-ink">Stale data</span>
                ) : null}
              </div>
              {dossier ? (
                <p className="mt-0.5 truncate text-[11px] text-muted">
                  {[
                    dossier.sector,
                    placeLine,
                    dossier.cmpName ? `consent banner by ${dossier.cmpName}` : null,
                  ]
                    .filter(Boolean)
                    .join(", ")}
                </p>
              ) : null}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <form onSubmit={handleDomainSearch} className="flex items-center gap-1.5" noValidate>
              <input
                type="text"
                value={searchInput}
                onChange={(e) => {
                  setSearchInput(e.target.value);
                  if (searchError) setSearchError(null);
                }}
                placeholder="Trace another site"
                aria-label="Trace another site"
                className="w-44 rounded-[8px] border border-border bg-subtle px-3 py-1.5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted focus:border-border-strong focus:outline-none xl:w-52"
              />
              <button
                type="submit"
                className="cursor-pointer rounded-[8px] border border-border-strong px-2.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
              >
                Trace
              </button>
            </form>

            <div
              role="tablist"
              aria-label="Consent phase"
              className="grid grid-cols-3 gap-1 rounded-[8px] border border-border bg-subtle p-0.5 text-xs"
            >
              <button
                role="tab"
                type="button"
                aria-selected={consentFilter === "all"}
                onClick={() => onConsentChange("all")}
                className={cn(
                  "cursor-pointer rounded-[6px] px-2.5 py-1 font-medium transition-colors",
                  consentFilter === "all"
                    ? "border border-border-strong bg-canvas text-ink"
                    : "text-muted hover:text-ink",
                )}
              >
                All <span className="font-mono text-[11px] tabular-nums">({allCount})</span>
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={consentFilter === "pre_consent"}
                onClick={() => onConsentChange("pre_consent")}
                className={cn(
                  "cursor-pointer rounded-[6px] px-2.5 py-1 font-medium transition-colors",
                  consentFilter === "pre_consent"
                    ? "border border-border-strong bg-canvas text-cobalt-ink"
                    : "text-muted hover:text-ink",
                )}
              >
                Pre <span className="font-mono text-[11px] tabular-nums">({preCount})</span>
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={consentFilter === "post_reject"}
                onClick={() => onConsentChange("post_reject")}
                className={cn(
                  "cursor-pointer rounded-[6px] px-2.5 py-1 font-medium transition-colors",
                  consentFilter === "post_reject"
                    ? "border border-border-strong bg-canvas text-amber-ink"
                    : "text-muted hover:text-ink",
                )}
              >
                Reject <span className="font-mono text-[11px] tabular-nums">({postCount})</span>
              </button>
            </div>

            {dossier ? (
              <div className="flex items-center gap-2">
                {scanAccess !== "trial_used" ? (
                  <button
                    type="button"
                    disabled={scan.running}
                    onClick={onRunScan}
                    className="cursor-pointer rounded-[8px] bg-ink px-3 py-1.5 text-xs font-medium text-canvas transition-opacity hover:opacity-90 disabled:opacity-45"
                  >
                    {scan.running ? "Scanning" : "Scan again"}
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={onExportJson}
                  className="cursor-pointer rounded-[8px] border border-border-strong px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                >
                  Export JSON
                </button>
              </div>
            ) : null}
          </div>
        </div>
        {searchError ? (
          <p className="mx-auto max-w-[1440px] px-6 pb-2.5 font-mono text-[11px] text-crimson-ink lg:px-8">
            {searchError}
          </p>
        ) : null}
      </header>

      {/* Scrollable Fullscreen Content */}
      <div className="flex-1 overflow-y-auto">
        {!dossier ? (
          <div className="mx-auto max-w-[1440px] px-6 py-16 text-sm text-muted lg:px-8">
            Select or trace a domain from the top bar or return to Orbit to inspect a site.
          </div>
        ) : (
          <div className="mx-auto max-w-[1440px]">
            {/* 3-Column Hairline Summary Row */}
            <section className="grid divide-y divide-border border-b border-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
              {/* Col 1: Privacy Grade */}
              <div className="space-y-4 px-6 py-7 lg:px-8">
                <p className="text-xs font-semibold text-ink">Score</p>
                {dossier.score !== null && dossier.grade && gradeMeta ? (
                  <>
                    <div className="flex items-baseline justify-between gap-4">
                      <div className="flex items-baseline gap-2 font-mono tabular-nums">
                        <CountUp
                          value={dossier.score}
                          className="text-4xl leading-none font-semibold tracking-[-0.04em] text-ink"
                        />
                        <span className="text-sm text-muted">/ 100</span>
                      </div>
                      <div className="flex items-baseline gap-2">
                        <span className={cn("text-[12px] font-medium", gradeMeta.textClass)}>
                          {gradeMeta.label}
                        </span>
                        <GradeBadge grade={dossier.grade} className="text-[30px] leading-none" />
                      </div>
                    </div>

                    <GradeSpectrumBar grade={dossier.grade} />

                    <dl className="grid grid-cols-3 gap-4 border-t border-border pt-4 font-mono text-xs tabular-nums">
                      <div>
                        <dt className="font-sans text-[11px] text-muted">Own servers 35%</dt>
                        <dd className="mt-1 text-ink">
                          {dossier.breakdown.infrastructureScore == null ? (
                            "—"
                          ) : (
                            <CountUp value={dossier.breakdown.infrastructureScore} />
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-muted">Third parties 40%</dt>
                        <dd className="mt-1 text-ink">
                          {dossier.breakdown.thirdPartyScore == null ? (
                            "—"
                          ) : (
                            <CountUp value={dossier.breakdown.thirdPartyScore} />
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt className="font-sans text-[11px] text-muted">Consent 25%</dt>
                        <dd className="mt-1 text-ink">
                          {dossier.breakdown.consentScore == null ? (
                            "—"
                          ) : (
                            <CountUp value={dossier.breakdown.consentScore} />
                          )}
                        </dd>
                      </div>
                    </dl>
                  </>
                ) : (
                  <p className="text-xs text-muted">
                    Not graded: none of its servers could be located.
                  </p>
                )}

                {dossier.breakdown.coherenceNote ? (
                  <p className="text-xs leading-relaxed text-muted">
                    {dossier.breakdown.coherenceNote}
                  </p>
                ) : null}
              </div>

              {/* Col 2: Jurisdiction & Legal Compliance */}
              <div className="space-y-4 px-6 py-7 lg:px-8">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs font-semibold text-ink">Jurisdiction</p>
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {jurisdictionSplit.total} located servers
                  </span>
                </div>

                <div className="space-y-2.5">
                  <div className="flex h-2.5 w-full overflow-hidden rounded-[3px] bg-subtle">
                    <div
                      style={{ width: `${jurisdictionSplit.euPct}%` }}
                      className="h-full bg-eu-ink transition-[width] duration-300"
                    />
                    <div
                      style={{ width: `${jurisdictionSplit.usPct}%` }}
                      className="h-full bg-amber-ink transition-[width] duration-300"
                    />
                    <div
                      style={{ width: `${jurisdictionSplit.otherPct}%` }}
                      className="h-full bg-slate-ink transition-[width] duration-300"
                    />
                  </div>
                  <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                    <span className="text-eu-ink">
                      EU <CountUp value={jurisdictionSplit.euPct} />% ({jurisdictionSplit.euCount})
                    </span>
                    <span className="text-amber-ink">
                      US <CountUp value={jurisdictionSplit.usPct} />% ({jurisdictionSplit.usCount})
                    </span>
                    <span className="text-slate-ink">
                      Other <CountUp value={jurisdictionSplit.otherPct} />% (
                      {jurisdictionSplit.otherCount})
                    </span>
                  </div>
                </div>

                <dl className="grid grid-cols-2 gap-x-6 gap-y-2.5 border-t border-border pt-4 text-xs">
                  <div className="flex items-baseline justify-between">
                    <dt className="text-muted">EU owned</dt>
                    <dd className="font-mono text-eu-ink tabular-nums">
                      {dossier.breakdown.euSovereign}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <dt className="text-muted">EU edge, non-EU owner</dt>
                    <dd className="font-mono text-amber-ink tabular-nums">
                      {dossier.breakdown.euEdgeUsParent}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <dt className="text-muted">GDPR adequate</dt>
                    <dd className="font-mono text-eu-ink tabular-nums">
                      {dossier.breakdown.gdprAdequateEndpoints ?? 0}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between">
                    <dt className="text-muted">Outside the EU</dt>
                    <dd className="font-mono text-crimson-ink tabular-nums">
                      {dossier.breakdown.nonEuDirect}
                    </dd>
                  </div>
                </dl>

                <p
                  className={cn(
                    "text-xs leading-relaxed",
                    dossier.summary.persistingCount ? "text-amber-ink" : "text-muted",
                  )}
                >
                  {dossier.summary.afterReject}
                </p>
                {ownTrackingNote(dossier) ? (
                  <p className="text-xs leading-relaxed text-amber-ink">
                    {ownTrackingNote(dossier)}
                  </p>
                ) : null}
              </div>

              {/* Col 3: Traffic Summary */}
              <div className="space-y-4 px-6 py-7 lg:px-8">
                <div className="flex items-baseline justify-between gap-2">
                  <p className="text-xs font-semibold text-ink">Traffic</p>
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {dossier.summary.contacted} third-party hosts
                  </span>
                </div>

                <div className="space-y-3.5">
                  {trafficSummary.map((item) => (
                    <div key={item.key} className="space-y-1.5">
                      <div className="flex items-baseline justify-between text-xs">
                        <span className="text-body">{item.label}</span>
                        <span className="font-mono text-[11px] text-muted tabular-nums">
                          <strong className="text-ink">{item.requests}</strong> req ·{" "}
                          {item.sharePct}%
                        </span>
                      </div>
                      <div className="h-1.5 w-full overflow-hidden rounded-[2px] bg-subtle">
                        <div
                          style={{ width: `${item.sharePct}%` }}
                          className={cn("h-full transition-[width] duration-300", item.barClass)}
                        />
                      </div>
                    </div>
                  ))}
                </div>

                <p className="text-xs leading-relaxed text-muted">{dossier.summary.headline}</p>
              </div>
            </section>

            {/* Every connection */}
            <section className="px-6 py-7 lg:px-8">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-4">
                <h2 className="text-sm font-semibold text-ink">Every connection</h2>

                <div className="flex items-center gap-3">
                  <input
                    type="search"
                    value={tableFilter}
                    onChange={(e) => setTableFilter(e.target.value)}
                    placeholder="Filter by host, owner or network"
                    aria-label="Filter connections"
                    className="w-56 rounded-[8px] border border-border bg-subtle px-3 py-1.5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted focus:border-border-strong focus:outline-none"
                  />
                  <span className="font-mono text-xs text-muted tabular-nums">
                    {visibleRows.length} rows
                  </span>
                </div>
              </div>

              {/* Clean dedicated hairline tab strip so underlines never misalign on wrap */}
              <div className="mb-4 flex items-center gap-6 border-b border-border text-xs">
                {(
                  [
                    ["all", "All phases"],
                    ["pre", "Before consent"],
                    ["post", "After Reject all"],
                    ["non_eu", "Outside EU"],
                  ] as const
                ).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => onRegionChange(id)}
                    className={cn(
                      "-mb-px cursor-pointer border-b-2 pb-2.5 font-medium transition-colors",
                      regionFilter === id
                        ? "border-ink text-ink"
                        : "border-transparent text-muted hover:text-ink",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full border-collapse text-left text-xs">
                  <thead>
                    <tr className="border-b border-border text-[11px] text-muted">
                      <th className="py-2.5 pr-3 font-medium">#</th>
                      <th className="px-3 py-2.5 font-medium">Country</th>
                      <th className="px-3 py-2.5 font-medium">Host</th>
                      <th className="px-3 py-2.5 font-medium">Receiver (GLEIF owner)</th>
                      <th className="px-3 py-2.5 font-medium">Network</th>
                      <th className="px-3 py-2.5 text-right font-medium">Requests</th>
                      <th className="px-3 py-2.5 font-medium">Role</th>
                      <th className="py-2.5 pl-3 text-right font-medium">Consent</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-border">
                    {visibleRows.length === 0 ? (
                      <tr>
                        <td colSpan={8} className="py-12 text-center text-xs text-muted">
                          {regionFilter === "post" || consentFilter === "post_reject"
                            ? dossier.summary.afterReject
                            : "No egress hops match the active filter."}
                        </td>
                      </tr>
                    ) : (
                      visibleRows.map((arc, idx) => {
                        const persists =
                          arc.phase === "post_reject" || persistingHosts.has(arc.targetDomain);
                        const stopped =
                          !persists &&
                          dossier.rejectOutcome === "clicked" &&
                          arc.phase === "pre_consent";
                        const hqText = arc.ownerCity
                          ? `${arc.ownerCity}, ${arc.ownerCountry}`
                          : arc.ownerCountry;
                        const receiver = receiverOf(arc);
                        return (
                          <tr key={arc.id} className="transition-colors hover:bg-subtle/60">
                            <td className="py-3 pr-3 font-mono text-[11px] text-muted tabular-nums">
                              #{String(idx + 1).padStart(2, "0")}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap">
                              <span className="font-mono font-semibold text-ink">
                                {arc.physicalCountry}
                              </span>
                              <span className="ml-1.5 text-muted">
                                {arc.physicalCity ?? "Approx."}
                                {arc.edgePop ? ` (${arc.edgePop})` : ""}
                              </span>
                              {arc.geoSource ? (
                                <span className="mt-0.5 block font-mono text-[10px] text-muted">
                                  {GEO_SOURCE_LABELS[arc.geoSource] ?? arc.geoSource}
                                  {arc.rttMs != null ? ` · ${Math.round(arc.rttMs)}ms` : ""}
                                </span>
                              ) : null}
                            </td>
                            <td className="max-w-[260px] px-3 py-3">
                              <span className="block truncate font-mono font-medium text-ink">
                                {arc.targetDomain}
                              </span>
                              <span className="mt-0.5 block font-mono text-[10.5px] text-muted">
                                {arc.ip}
                              </span>
                            </td>
                            <td className="max-w-[250px] px-3 py-3">
                              <span className="block truncate font-medium text-ink">
                                {receiver.own
                                  ? receiver.name
                                  : (arc.legalParent ?? "Unconfirmed owner")}
                                {receiver.own ? (
                                  <span
                                    className={cn(
                                      "font-normal",
                                      receiver.tracking ? "text-amber-ink" : "text-muted",
                                    )}
                                  >
                                    {" "}
                                    · {ownLabel(receiver)}
                                  </span>
                                ) : null}
                              </span>
                              <span className="mt-0.5 block truncate font-mono text-[10.5px] text-muted">
                                {receiver.own && receiver.host ? `on ${receiver.host}, ` : ""}
                                {hqText ?? "—"}
                                {arc.lei ? ` · ${arc.lei}` : ""}
                              </span>
                            </td>
                            <td className="max-w-[190px] px-3 py-3">
                              <span className="block font-mono text-ink">{arc.asn ?? "—"}</span>
                              <span className="mt-0.5 block truncate text-[10.5px] text-muted">
                                {arc.asnHolder ?? "—"}
                              </span>
                            </td>
                            <td className="px-3 py-3 text-right font-mono tabular-nums">
                              <span className="text-ink">{arc.requests}</span>
                              {arc.cookiesSet > 0 ? (
                                <span className="mt-0.5 block text-[10px] text-amber-ink">
                                  {arc.cookiesSet} cookies
                                </span>
                              ) : null}
                            </td>
                            <td className="px-3 py-3 whitespace-nowrap text-body">
                              {arc.firstPartyTracking
                                ? "Own tracking"
                                : arc.serviceRole
                                  ? (PURPOSE_LABELS[arc.serviceRole] ?? arc.serviceRole)
                                  : "Third-party service"}
                            </td>
                            <td className="py-3 pl-3 text-right font-mono text-[11px] whitespace-nowrap">
                              <span
                                className={cn(
                                  "font-medium",
                                  persists
                                    ? "text-amber-ink"
                                    : stopped
                                      ? "text-eu-ink"
                                      : "text-cobalt-ink",
                                )}
                              >
                                {persists ? "Persists" : stopped ? "Stopped" : "Before consent"}
                              </span>
                            </td>
                          </tr>
                        );
                      })
                    )}
                  </tbody>
                </table>
              </div>

              {/* Footer Disclosures */}
              <div className="mt-8 flex flex-wrap items-start justify-between gap-6 border-t border-border pt-6 text-xs text-muted">
                <details className="max-w-2xl">
                  <summary className="cursor-pointer select-none hover:text-ink">
                    How is the grade calculated?
                  </summary>
                  <p className="mt-2 leading-relaxed">{dossier.breakdown.formula}</p>
                </details>

                {unlocatedForPhase.length > 0 ? (
                  <details>
                    <summary className="cursor-pointer select-none hover:text-ink">
                      {unlocatedForPhase.length} unlocated contact
                      {unlocatedForPhase.length === 1 ? "" : "s"}
                    </summary>
                    <ul className="mt-2 space-y-1 font-mono text-[11px]">
                      {unlocatedForPhase.map((u) => (
                        <li key={`${u.phase}:${u.host}:${u.ip}`}>
                          {u.host} ({u.ip})
                        </li>
                      ))}
                    </ul>
                  </details>
                ) : null}
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
