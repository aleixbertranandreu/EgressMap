"use client";

import Link from "next/link";
import { useState } from "react";
import { CountUp } from "@/components/ui/count-up";
import { GradeBadge, GradeSpectrumBar } from "@/components/ui/grade-scale";
import type {
  ConsentFilter,
  JurisdictionSplit,
  RegionFilter,
  ScanAccess,
  ScanState,
} from "@/hooks/use-orbit-workspace";
import { GRADE_META } from "@/lib/grades";
import { ownLabel, ownTrackingNote, receiverOf } from "@/lib/receiver";
import type { DomainDossier, EgressArc } from "@/lib/types";
import { cn } from "@/lib/utils";

const GEO_SOURCE_SHORT: Record<string, string> = {
  cdn_pop: "CDN PoP",
  rdns: "rDNS",
  ripestat_geoloc: "OpenIPMap",
  maxmind_city: "GeoLite",
  anycast_rtt: "RTT guard",
  maxmind_country: "Country",
};

const ROLE_SHORT: Record<string, string> = {
  first_party: "First-party",
  public_academic: "Public / Edu",
  cdn_infra: "CDN",
  analytics_tracker: "Tracker",
  third_party: "Third-party",
};

interface OrbitPanelSidebarProps {
  activeDomain: string | null;
  dossier: DomainDossier | undefined;
  isLoading: boolean;
  isFetching: boolean;
  error: "not_found" | "offline" | "error" | null;
  consentFilter: ConsentFilter;
  regionFilter: RegionFilter;
  allCount: number;
  preCount: number;
  postCount: number;
  rows: EgressArc[];
  persistingHosts: Set<string>;
  selectedArcId: string | null;
  showAllOwnerLegs: boolean;
  jurisdictionSplit: JurisdictionSplit;
  scan: ScanState;
  scanAccess: ScanAccess;
  onExpand: () => void;
  onClose: () => void;
  onConsentChange: (next: ConsentFilter) => void;
  onRegionChange: (next: RegionFilter) => void;
  onSelectArc: (arcId: string | null) => void;
  /** A row under the pointer, highlighted on the globe. */
  onHoverArc?: (arcId: string | null) => void;
  onToggleAllOwnerLegs: () => void;
  onRunScan: () => void;
  onRetry: () => void;
}

function ageLabel(iso: string | null | undefined): string | null {
  if (!iso) return null;
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86_400)} days ago`;
}

const textButton =
  "cursor-pointer rounded-[6px] px-2 py-1 text-[11.5px] font-medium text-muted transition-colors hover:bg-subtle hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

/** The panel only ever describes the site that was traced: switching site happens in search. */
export function OrbitPanelSidebar({
  activeDomain,
  dossier,
  isLoading,
  isFetching,
  error,
  consentFilter,
  regionFilter,
  allCount,
  preCount,
  postCount,
  rows,
  persistingHosts,
  selectedArcId,
  showAllOwnerLegs,
  jurisdictionSplit,
  scan,
  scanAccess,
  onExpand,
  onClose,
  onConsentChange,
  onRegionChange,
  onSelectArc,
  onHoverArc,
  onToggleAllOwnerLegs,
  onRunScan,
  onRetry,
}: OrbitPanelSidebarProps) {
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  function copyValue(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1400);
  }

  if (!activeDomain) return null;

  const placeLine = dossier
    ? [dossier.originCity, dossier.originCountry].filter(Boolean).join(", ")
    : "";
  const meta = dossier
    ? [dossier.sector, placeLine, dossier.cmpName ? `consent banner by ${dossier.cmpName}` : null]
        .filter(Boolean)
        .join(", ")
    : null;

  const header = (
    <header className="shrink-0 border-b border-border px-5 pt-4 pb-3.5">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h2 className="truncate font-mono text-base font-semibold tracking-[-0.02em] text-ink">
            {activeDomain}
          </h2>
          {meta ? <p className="mt-0.5 truncate text-[11.5px] text-muted">{meta}</p> : null}
        </div>
        <div className="-mr-2 flex shrink-0 items-center">
          {dossier ? (
            <button type="button" onClick={onExpand} className={textButton}>
              Expand
            </button>
          ) : null}
          <button type="button" onClick={onClose} className={textButton}>
            Close
          </button>
        </div>
      </div>
      {dossier ? (
        <div className="mt-2 flex items-center gap-3 text-[11px] text-muted">
          <span className={cn(dossier.stale && "text-amber-ink")}>
            {isFetching
              ? "Updating"
              : `Measured ${ageLabel(dossier.lastScannedAt) ?? "recently"}${dossier.stale ? ", stale" : ""}`}
          </span>
          {scanAccess !== "trial_used" ? (
            <button
              type="button"
              disabled={scan.running}
              onClick={onRunScan}
              className="cursor-pointer font-medium text-body underline decoration-border-strong underline-offset-4 transition-colors hover:text-ink hover:decoration-ink disabled:no-underline disabled:opacity-60"
            >
              {scan.running ? "Scanning" : "Scan again"}
            </button>
          ) : null}
        </div>
      ) : null}
      {dossier && scan.running ? <ScanLog scan={scan} className="mt-3" /> : null}
    </header>
  );

  // ---- Loading, not measured yet, or offline ----
  if (!dossier) {
    return (
      <div className="flex h-full flex-col bg-canvas text-body">
        {header}
        <div className="space-y-4 px-5 py-6 text-xs">
          {isLoading ? (
            <p className="animate-pulse text-muted">Loading the measurements</p>
          ) : error === "not_found" ? (
            <>
              <div>
                <h3 className="text-sm font-semibold text-ink">Not measured yet</h3>
                <p className="mt-1 leading-relaxed text-muted">
                  A live scan opens the site in an isolated browser, records every connection before
                  the cookie banner is answered and after Reject all, then locates and identifies
                  each server. The globe draws them as they are stored.
                </p>
              </div>
              {scan.running || scan.log.length > 0 ? <ScanLog scan={scan} /> : null}
              {!scan.running && scan.message ? (
                <p className="text-crimson-ink">{scan.message}</p>
              ) : null}
              {scanAccess === "trial_used" ? (
                <div className="space-y-2">
                  <Link
                    href="/login"
                    className="inline-flex rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-90"
                  >
                    Sign in to scan this site
                  </Link>
                  <p className="text-[11px] text-muted">The free scan has been used.</p>
                </div>
              ) : (
                <div className="space-y-2">
                  <button
                    type="button"
                    disabled={scan.running}
                    onClick={onRunScan}
                    className="cursor-pointer rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-90 disabled:opacity-45"
                  >
                    {scan.running
                      ? "Scanning"
                      : scanAccess === "free_trial"
                        ? "Run a free live scan"
                        : "Run a live scan"}
                  </button>
                  {scanAccess === "free_trial" && !scan.running ? (
                    <p className="text-[11px] text-muted">One free scan without an account.</p>
                  ) : null}
                </div>
              )}
            </>
          ) : (
            <div className="space-y-3">
              <p className="text-muted">The EgressMap API did not respond.</p>
              <button
                type="button"
                onClick={onRetry}
                className="cursor-pointer rounded-[8px] border border-border-strong px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
              >
                Try again
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  const ownTracking = ownTrackingNote(dossier);

  const gradeMeta = dossier.grade ? GRADE_META[dossier.grade] : null;
  const pillars = [
    ["Own servers", "35%", dossier.breakdown.infrastructureScore],
    ["Third parties", "40%", dossier.breakdown.thirdPartyScore],
    ["Consent", "25%", dossier.breakdown.consentScore],
  ] as const;

  return (
    <div className="flex h-full flex-col bg-canvas text-body">
      {header}

      <div className="flex-1 overflow-y-auto">
        <section key={dossier.domain} className="space-y-4 border-b border-border px-5 py-4">
          {dossier.score !== null && dossier.grade && gradeMeta ? (
            <div className="flex items-end justify-between gap-3">
              <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                <CountUp
                  value={dossier.score}
                  className="text-[34px] leading-none font-semibold tracking-[-0.04em] text-ink"
                />
                <span className="text-xs text-muted">/ 100</span>
              </div>
              <div className="flex items-baseline gap-2">
                <span className={cn("text-[12px] font-medium", gradeMeta.textClass)}>
                  {gradeMeta.label}
                </span>
                <GradeBadge grade={dossier.grade} className="text-[26px] leading-none" />
              </div>
            </div>
          ) : (
            <p className="text-xs text-muted">Not graded: none of its servers could be located.</p>
          )}

          {dossier.grade ? <GradeSpectrumBar grade={dossier.grade} /> : null}

          {pillars.some(([, , v]) => v != null) ? (
            <div className="grid grid-cols-3 gap-3 pt-1 font-mono text-xs tabular-nums">
              {pillars.map(([label, weight, v]) => (
                <div key={label} className="border-t border-border pt-2">
                  <span className="block font-sans text-[10.5px] text-muted">
                    {label} <span className="text-muted/70">{weight}</span>
                  </span>
                  {v != null ? (
                    <CountUp value={v} className="mt-0.5 block text-ink" />
                  ) : (
                    <span className="mt-0.5 block text-muted">n/a</span>
                  )}
                </div>
              ))}
            </div>
          ) : null}
        </section>

        {/* 3. Segmented Consent Phase Toggle: All | Pre-cookie | After Reject */}
        <section className="space-y-2.5 border-b border-border px-5 py-4">
          <div
            role="tablist"
            aria-label="Consent traffic phase"
            className="grid grid-cols-3 gap-1 rounded-[8px] border border-border bg-subtle p-1 text-[11.5px]"
          >
            <button
              role="tab"
              type="button"
              aria-selected={consentFilter === "all"}
              onClick={() => onConsentChange("all")}
              className={cn(
                "cursor-pointer rounded-[6px] py-1.5 font-medium transition-colors",
                consentFilter === "all"
                  ? "border border-border-strong bg-canvas text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              All <span className="font-mono text-[10.5px] tabular-nums">({allCount})</span>
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={consentFilter === "pre_consent"}
              onClick={() => onConsentChange("pre_consent")}
              className={cn(
                "cursor-pointer rounded-[6px] py-1.5 font-medium transition-colors",
                consentFilter === "pre_consent"
                  ? "border border-border-strong bg-canvas text-cobalt-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              Pre <span className="font-mono text-[10.5px] tabular-nums">({preCount})</span>
            </button>
            <button
              role="tab"
              type="button"
              aria-selected={consentFilter === "post_reject"}
              onClick={() => onConsentChange("post_reject")}
              className={cn(
                "cursor-pointer rounded-[6px] py-1.5 font-medium transition-colors",
                consentFilter === "post_reject"
                  ? "border border-border-strong bg-canvas text-amber-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              Reject <span className="font-mono text-[10.5px] tabular-nums">({postCount})</span>
            </button>
          </div>

          <p
            className={cn(
              "text-[11.5px] leading-relaxed",
              dossier.summary.persistingCount ? "text-amber-ink" : "text-muted",
            )}
          >
            {dossier.summary.afterReject}
          </p>
          {ownTracking ? (
            <p className="text-[11.5px] leading-relaxed text-amber-ink">{ownTracking}</p>
          ) : null}
        </section>

        {/* 4. Horizontal Stacked Jurisdiction Bar */}
        <section className="space-y-2.5 border-b border-border px-5 py-4">
          <div className="flex items-center justify-between text-[11.5px]">
            <span className="font-medium text-ink">Jurisdiction split</span>
            <button
              type="button"
              onClick={onToggleAllOwnerLegs}
              className="cursor-pointer text-[11px] text-muted underline underline-offset-4 transition-colors hover:text-ink"
            >
              {showAllOwnerLegs ? "Hide owner headquarters" : "Show owner headquarters"}
            </button>
          </div>

          <div className="flex h-2 w-full overflow-hidden rounded-[3px] bg-subtle">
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

          <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
            <span className="text-eu-ink">
              EU <CountUp value={jurisdictionSplit.euPct} />%
            </span>
            <span className="text-amber-ink">
              US <CountUp value={jurisdictionSplit.usPct} />%
            </span>
            <span className="text-slate-ink">
              Other <CountUp value={jurisdictionSplit.otherPct} />%
            </span>
          </div>
        </section>

        {/* 5. Sticky Line-tab Filters + Destinations List */}
        <div className="sticky top-0 z-10 flex items-center gap-4 border-b border-border bg-canvas px-5 text-xs">
          {(
            [
              ["all", "All"],
              ["pre", "Pre"],
              ["post", "Reject"],
              ["non_eu", "Non-EU"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => onRegionChange(id)}
              className={cn(
                "-mb-px cursor-pointer border-b-2 py-2.5 text-[11.5px] font-medium transition-colors",
                regionFilter === id
                  ? "border-ink text-ink"
                  : "border-transparent text-muted hover:text-ink",
              )}
            >
              {label}
            </button>
          ))}
          <span className="ml-auto font-mono text-[10.5px] text-muted tabular-nums">
            {rows.length} hops
          </span>
        </div>

        <div className="divide-y divide-border">
          {rows.length === 0 ? (
            <p className="px-5 py-8 text-xs leading-relaxed text-muted">
              {consentFilter === "post_reject" || regionFilter === "post"
                ? dossier.summary.afterReject
                : "No matching egress destinations in this filter."}
            </p>
          ) : (
            rows.map((arc) => {
              const isSelected = selectedArcId === arc.id;
              const persists = arc.phase === "post_reject" || persistingHosts.has(arc.targetDomain);
              const stopped =
                !persists && dossier.rejectOutcome === "clicked" && arc.phase === "pre_consent";
              const receiver = receiverOf(arc);
              const cityLabel = arc.physicalCity
                ? `${arc.physicalCity}${arc.edgePop ? ` (${arc.edgePop})` : ""}`
                : "Country approx.";

              return (
                <div key={arc.id}>
                  <button
                    type="button"
                    aria-expanded={isSelected}
                    onClick={() => onSelectArc(isSelected ? null : arc.id)}
                    onMouseEnter={() => onHoverArc?.(arc.id)}
                    onMouseLeave={() => onHoverArc?.(null)}
                    onFocus={() => onHoverArc?.(arc.id)}
                    onBlur={() => onHoverArc?.(null)}
                    className={cn(
                      "grid w-full cursor-pointer grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/75",
                      isSelected && "bg-subtle",
                    )}
                  >
                    <span className="rounded-[4px] border border-border bg-subtle py-0.5 text-center font-mono text-[10.5px] font-semibold text-ink">
                      {arc.physicalCountry}
                    </span>

                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-ink">
                        {receiver.name}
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
                      </div>
                      <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted">
                        {arc.targetDomain} · {cityLabel}
                        {receiver.host ? ` · on ${receiver.host}` : ""}
                      </div>
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-0.5">
                      <span className="font-mono text-[11px] text-ink tabular-nums">
                        {arc.requests} req
                      </span>
                      <span
                        className={cn(
                          "font-mono text-[10px] font-medium",
                          persists ? "text-amber-ink" : stopped ? "text-eu-ink" : "text-cobalt-ink",
                        )}
                      >
                        {persists ? "Persists" : stopped ? "Stopped" : "Pre"}
                      </span>
                    </div>
                  </button>

                  {isSelected ? (
                    <div className="space-y-2.5 border-t border-border bg-subtle/60 px-5 py-3.5 text-[11px]">
                      <div className="grid grid-cols-2 gap-3 font-mono">
                        <div>
                          <span className="block font-sans text-[10px] text-muted">IP / ASN</span>
                          <button
                            type="button"
                            onClick={() => copyValue(`ip-${arc.id}`, arc.ip)}
                            className="mt-0.5 cursor-pointer text-left text-ink hover:underline"
                            title="Copy IP"
                          >
                            {copiedKey === `ip-${arc.id}` ? "Copied IP" : arc.ip}
                          </button>
                          {arc.asn ? <span className="ml-1.5 text-muted">{arc.asn}</span> : null}
                        </div>
                        <div>
                          <span className="block font-sans text-[10px] text-muted">
                            {receiver.own ? "Host HQ / Role" : "HQ / Role"}
                          </span>
                          <span className="mt-0.5 block text-ink">
                            {arc.ownerCity
                              ? `${arc.ownerCity}, ${arc.ownerCountry}`
                              : (arc.ownerCountry ?? "Unconfirmed")}
                            {arc.serviceRole ? (
                              <span className="ml-1.5 font-sans text-muted">
                                · {ROLE_SHORT[arc.serviceRole] ?? arc.serviceRole}
                              </span>
                            ) : null}
                          </span>
                        </div>
                      </div>

                      {arc.geoSource ? (
                        <p className="font-mono text-[10.5px] text-muted">
                          Geo: {GEO_SOURCE_SHORT[arc.geoSource] ?? arc.geoSource}
                          {arc.rttMs != null ? ` · ${Math.round(arc.rttMs)}ms RTT` : ""}
                          {arc.cookiesSet > 0 ? ` · ${arc.cookiesSet} cookies` : ""}
                        </p>
                      ) : null}

                      {arc.advice ? (
                        <p className="leading-relaxed text-body">{arc.advice}</p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}

function ScanLog({ scan, className }: { scan: ScanState; className?: string }) {
  return (
    <div className={cn("space-y-2", className)} aria-live="polite">
      {scan.running ? (
        <div className="relative h-[2px] overflow-hidden rounded-full bg-subtle">
          <span className="absolute inset-y-0 left-0 w-1/3 animate-[scan-sweep_1.6s_ease-in-out_infinite] bg-cobalt-ink" />
        </div>
      ) : null}
      <ol className="space-y-0.5 font-mono text-[10.5px] leading-relaxed">
        {scan.log.map((line, index) => (
          <li
            // biome-ignore lint/suspicious/noArrayIndexKey: an append-only log
            key={index}
            className={cn(
              "truncate",
              index === scan.log.length - 1 && scan.running ? "text-ink" : "text-muted",
            )}
          >
            {line}
          </li>
        ))}
      </ol>
    </div>
  );
}
