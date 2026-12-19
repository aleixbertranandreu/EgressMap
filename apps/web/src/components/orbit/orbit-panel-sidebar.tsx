"use client";

import { ChevronLeft, ChevronRight, Shuffle } from "lucide-react";
import Link from "next/link";
import { type FormEvent, useMemo, useState } from "react";
import { GradeBadge, GradeSpectrumBar } from "@/components/ui/grade-scale";
import {
  type ConsentFilter,
  type JurisdictionSplit,
  normalizeDomain,
  type RegionFilter,
  type ScanAccess,
} from "@/hooks/use-orbit-workspace";
import { GRADE_META } from "@/lib/grades";
import type { DomainDossier, DomainSummaryRow, EgressArc } from "@/lib/types";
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

type DiscoveryPreset = "all" | "top_eu" | "leaks";

interface OrbitPanelSidebarProps {
  activeDomain: string | null;
  watchlist: DomainSummaryRow[];
  watchlistLoading: boolean;
  activeWatchlistIndex: number;
  scannedWatchlistCount: number;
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
  scan: { running: boolean; message: string | null };
  scanAccess: ScanAccess;
  onSelectDomain: (domain: string) => void;
  onStepDomain: (delta: -1 | 1) => void;
  onRandomDomain: () => void;
  onPrefetchDomain: (domain: string) => void;
  onBackToWatchlist: () => void;
  onConsentChange: (next: ConsentFilter) => void;
  onRegionChange: (next: RegionFilter) => void;
  onSelectArc: (arcId: string | null) => void;
  onToggleAllOwnerLegs: () => void;
  onRunScan: () => void;
  onRetry: () => void;
}

export function OrbitPanelSidebar({
  activeDomain,
  watchlist,
  watchlistLoading,
  activeWatchlistIndex,
  scannedWatchlistCount,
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
  onSelectDomain,
  onStepDomain,
  onRandomDomain,
  onPrefetchDomain,
  onBackToWatchlist,
  onConsentChange,
  onRegionChange,
  onSelectArc,
  onToggleAllOwnerLegs,
  onRunScan,
  onRetry,
}: OrbitPanelSidebarProps) {
  const [watchlistQuery, setWatchlistQuery] = useState("");
  const [preset, setPreset] = useState<DiscoveryPreset>("all");
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filteredWatchlist = useMemo(() => {
    const q = watchlistQuery.trim().toLowerCase();
    return watchlist.filter((row) => {
      if (preset === "top_eu" && (row.score === null || row.score < 70)) return false;
      if (
        preset === "leaks" &&
        (row.postRejectPersisting === null || row.postRejectPersisting <= 0)
      ) {
        return false;
      }
      if (!q) return true;
      return row.domain.toLowerCase().includes(q) || row.sector.toLowerCase().includes(q);
    });
  }, [watchlist, watchlistQuery, preset]);

  const parsedCustomQuery = useMemo(() => normalizeDomain(watchlistQuery), [watchlistQuery]);
  const hasExactMatch = useMemo(
    () =>
      parsedCustomQuery !== null &&
      watchlist.some((row) => row.domain.toLowerCase() === parsedCustomQuery),
    [parsedCustomQuery, watchlist],
  );

  function handleWatchlistSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (parsedCustomQuery) {
      setWatchlistQuery("");
      onSelectDomain(parsedCustomQuery);
    } else if (filteredWatchlist.length === 1 && filteredWatchlist[0]) {
      setWatchlistQuery("");
      onSelectDomain(filteredWatchlist[0].domain);
    }
  }

  function copyValue(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1400);
  }

  // ---- MODE A: PRELOADED SEARCH SUGGESTIONS (initial sidebar before tracing a URL) ----
  if (!activeDomain) {
    const scannedCount = watchlist.filter((r) => r.score !== null).length;
    return (
      <div className="flex h-full flex-col bg-canvas text-body">
        <header className="shrink-0 space-y-3.5 border-b border-border px-5 py-4">
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <h2 className="text-sm font-semibold tracking-[-0.02em] text-ink">Suggested Sites</h2>
              <p className="mt-0.5 text-[11.5px] text-muted">
                <span className="font-mono text-ink tabular-nums">{scannedCount}</span> preloaded
                European domains ready on Orbit
              </p>
            </div>
            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                onClick={onRandomDomain}
                disabled={scannedCount === 0}
                title="Jump to a random preloaded domain"
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-border-strong px-2.5 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-40"
              >
                <Shuffle className="size-3" />
                Random
              </button>
              <Link
                href="/ranking"
                className="rounded-[6px] border border-border px-2.5 py-1 text-[11px] font-medium text-muted transition-colors hover:border-border-strong hover:text-ink"
              >
                Ranking
              </Link>
            </div>
          </div>

          <form onSubmit={handleWatchlistSubmit} className="flex items-center gap-2">
            <input
              type="search"
              value={watchlistQuery}
              onChange={(e) => setWatchlistQuery(e.target.value)}
              placeholder="Search suggestions or trace any URL…"
              aria-label="Search suggestions or trace a domain"
              className="w-full rounded-[8px] border border-border bg-subtle px-3 py-2 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted focus:border-border-strong focus:outline-none"
            />
            {parsedCustomQuery && !hasExactMatch ? (
              <button
                type="submit"
                className="shrink-0 cursor-pointer rounded-[8px] bg-ink px-3 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-90"
              >
                Trace
              </button>
            ) : null}
          </form>

          <div className="flex items-center gap-2">
            {(
              [
                ["all", "All sites"],
                ["top_eu", "Top EU (A/B)"],
                ["leaks", "Reject leaks"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setPreset(id)}
                className={cn(
                  "cursor-pointer rounded-[6px] border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  preset === id
                    ? "border-border-strong bg-subtle text-ink"
                    : "border-transparent text-muted hover:border-border hover:text-ink",
                )}
              >
                {label}
              </button>
            ))}
          </div>
        </header>

        <div className="flex-1 divide-y divide-border overflow-y-auto">
          {watchlistLoading ? (
            <p className="px-5 py-10 text-xs text-muted">Loading suggested sites…</p>
          ) : filteredWatchlist.length === 0 ? (
            <div className="space-y-3 px-5 py-10 text-xs text-muted">
              <p>No preloaded suggestions match &ldquo;{watchlistQuery}&rdquo;.</p>
              {parsedCustomQuery ? (
                <button
                  type="button"
                  onClick={() => {
                    setWatchlistQuery("");
                    onSelectDomain(parsedCustomQuery);
                  }}
                  className="cursor-pointer rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-90"
                >
                  Trace {parsedCustomQuery} live
                </button>
              ) : null}
            </div>
          ) : (
            filteredWatchlist.map((row, index) => {
              const scorePct = row.score ?? 0;
              const barColor =
                scorePct >= 70 ? "bg-eu-ink" : scorePct >= 55 ? "bg-amber-ink" : "bg-crimson-ink";

              return (
                <button
                  key={row.domain}
                  type="button"
                  onMouseEnter={() => onPrefetchDomain(row.domain)}
                  onClick={() => onSelectDomain(row.domain)}
                  className="block w-full cursor-pointer space-y-2 px-5 py-3.5 text-left transition-colors hover:bg-subtle/80"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <span className="w-5 shrink-0 font-mono text-[11px] text-muted tabular-nums">
                        {String(index + 1).padStart(2, "0")}
                      </span>
                      <span className="truncate font-mono text-[13px] font-medium text-ink">
                        {row.domain}
                      </span>
                    </div>

                    <div className="flex shrink-0 items-baseline gap-2 font-mono text-xs tabular-nums">
                      <span className="text-muted">{row.score ?? "—"}</span>
                      {row.grade ? (
                        <GradeBadge grade={row.grade} className="w-4 text-right" />
                      ) : null}
                    </div>
                  </div>

                  {/* Mini proportional sovereignty bar */}
                  <div className="pl-7">
                    <div className="h-[3px] w-full overflow-hidden rounded-[2px] bg-subtle">
                      <div
                        style={{ width: `${scorePct}%` }}
                        className={cn("h-full transition-[width] duration-300", barColor)}
                      />
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted">
                      <span>
                        {row.sector} ·{" "}
                        <span className="font-mono text-body tabular-nums">
                          {row.preConsentThirdParties}
                        </span>{" "}
                        pre-3P
                      </span>
                      <span className="font-mono text-[10.5px] tabular-nums">
                        {row.postRejectPersisting !== null ? (
                          <span
                            className={
                              row.postRejectPersisting > 0 ? "text-amber-ink" : "text-eu-ink"
                            }
                          >
                            {row.postRejectPersisting > 0
                              ? `${row.postRejectPersisting} persist after Reject`
                              : "0 after Reject"}
                          </span>
                        ) : (
                          <span>No banner</span>
                        )}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // ---- MODE B: LOADING / UNSCANNED / OFFLINE ----
  if (!dossier) {
    return (
      <div className="flex h-full flex-col bg-canvas text-body">
        <header className="shrink-0 space-y-2.5 border-b border-border px-5 py-4">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <button
              type="button"
              onClick={onBackToWatchlist}
              className="cursor-pointer text-muted transition-colors hover:text-ink"
            >
              Back to suggestions
            </button>
            <span className="font-mono text-muted">
              {isLoading ? "Loading" : error === "not_found" ? "Not scanned" : "Offline"}
            </span>
          </div>
          <h2 className="truncate font-mono text-base font-semibold text-ink">{activeDomain}</h2>
        </header>

        <div className="space-y-4 px-5 py-6 text-xs">
          {isLoading ? (
            <p className="animate-pulse text-muted">Querying EgressMap telemetry…</p>
          ) : error === "not_found" ? (
            <>
              <p className="leading-relaxed text-body">
                {scan.running
                  ? (scan.message ?? "Running isolated Playwright probe…")
                  : (scan.message ??
                    "This domain has not been measured yet. Launch a live browser scan to capture pre-cookie and post-reject network egress.")}
              </p>
              {scanAccess === "trial_used" ? (
                <div className="space-y-2 pt-1">
                  <Link
                    href="/login"
                    className="inline-flex rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-90"
                  >
                    Sign in to scan this site
                  </Link>
                  <p className="text-[11px] text-muted">Your anonymous free try has been used.</p>
                </div>
              ) : (
                <div className="space-y-2 pt-1">
                  <button
                    type="button"
                    disabled={scan.running}
                    onClick={onRunScan}
                    className="cursor-pointer rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-90 disabled:opacity-45"
                  >
                    {scan.running
                      ? "Scanning…"
                      : scanAccess === "free_trial"
                        ? "Run free live scan"
                        : "Run live scan"}
                  </button>
                  {scanAccess === "free_trial" && !scan.running ? (
                    <p className="text-[11px] text-muted">No account needed · 1 free try</p>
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

  // ---- MODE C: ACTIVE DOMAIN LIVE SIDEBAR ----
  const gradeMeta = dossier.grade ? GRADE_META[dossier.grade] : null;
  const placeLine = [dossier.originCity, dossier.originCountry].filter(Boolean).join(", ");
  const statusLabel = isFetching ? "Updating" : dossier.stale ? "Stale" : "Live";

  return (
    <div className="flex h-full flex-col bg-canvas text-body">
      {/* Pinned Compact Header with Prev/Next Domain Stepper */}
      <header className="shrink-0 space-y-2.5 border-b border-border px-5 py-4">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={onBackToWatchlist}
            className="cursor-pointer text-muted transition-colors hover:text-ink"
          >
            Back to suggestions
          </button>

          <div className="flex items-center gap-1.5">
            {scannedWatchlistCount > 1 ? (
              <div className="mr-1 inline-flex items-center rounded-[6px] border border-border bg-subtle">
                <button
                  type="button"
                  onClick={() => onStepDomain(-1)}
                  aria-label="Previous domain"
                  title="Previous preloaded domain"
                  className="grid size-6 cursor-pointer place-items-center text-muted transition-colors hover:text-ink"
                >
                  <ChevronLeft className="size-3.5" />
                </button>
                <span className="px-1 font-mono text-[10px] text-muted tabular-nums">
                  {activeWatchlistIndex >= 0
                    ? `${activeWatchlistIndex + 1}/${scannedWatchlistCount}`
                    : `–/${scannedWatchlistCount}`}
                </span>
                <button
                  type="button"
                  onClick={() => onStepDomain(1)}
                  aria-label="Next domain"
                  title="Next preloaded domain"
                  className="grid size-6 cursor-pointer place-items-center text-muted transition-colors hover:text-ink"
                >
                  <ChevronRight className="size-3.5" />
                </button>
              </div>
            ) : null}

            <span
              className={cn(
                "rounded-[6px] border px-2 py-0.5 font-mono text-[10px] font-medium",
                dossier.stale
                  ? "border-amber-border bg-amber-bg text-amber-ink"
                  : "border-eu-border bg-eu-bg text-eu-ink",
              )}
            >
              {statusLabel}
            </span>
            {scanAccess !== "trial_used" ? (
              <button
                type="button"
                disabled={scan.running}
                onClick={onRunScan}
                className="cursor-pointer rounded-[6px] border border-border-strong px-2 py-0.5 text-[10.5px] font-medium text-ink transition-colors hover:bg-subtle disabled:opacity-40"
              >
                {scan.running ? "Scanning…" : "Rescan"}
              </button>
            ) : null}
          </div>
        </div>

        <div className="min-w-0">
          <h2 className="truncate font-mono text-base font-semibold tracking-[-0.02em] text-ink">
            {dossier.domain}
          </h2>
          <p className="mt-0.5 truncate text-[11.5px] text-muted">
            {dossier.sector}
            {placeLine ? ` · ${placeLine}` : ""}
            {dossier.cmpName ? ` · CMP: ${dossier.cmpName}` : ""}
          </p>
        </div>

        {scan.message ? (
          <p className="font-mono text-[11px] text-cobalt-ink">{scan.message}</p>
        ) : null}
      </header>

      {/* Single smooth vertical scroll region so nothing is ever cramped on laptop screens */}
      <div className="flex-1 overflow-y-auto">
        {/* 2. Score + Grade Pill + Clean S..F Bar + 3 Calibrated Pillars */}
        <section className="space-y-4 border-b border-border px-5 py-4">
          <div className="flex items-baseline justify-between gap-3">
            {dossier.score !== null && dossier.grade && gradeMeta ? (
              <>
                <div className="flex items-baseline gap-1.5 font-mono tabular-nums">
                  <span className="text-3xl leading-none font-semibold tracking-[-0.03em] text-ink">
                    {dossier.score}
                  </span>
                  <span className="text-xs text-muted">/ 100</span>
                </div>
                <span
                  className={cn(
                    "rounded-[6px] border border-border-strong bg-subtle px-2.5 py-1 font-mono text-[11px] font-semibold tracking-[0.03em]",
                    gradeMeta.textClass,
                  )}
                >
                  GRADE {dossier.grade} · {gradeMeta.label}
                </span>
              </>
            ) : (
              <span className="text-xs text-muted">Not graded (no city-resolved servers)</span>
            )}
          </div>

          {dossier.grade ? <GradeSpectrumBar grade={dossier.grade} /> : null}

          {dossier.breakdown.infrastructureScore != null ||
          dossier.breakdown.thirdPartyScore != null ||
          dossier.breakdown.consentScore != null ? (
            <div className="grid grid-cols-3 gap-3 pt-1 font-mono text-xs tabular-nums">
              <div className="border-t border-border pt-2">
                <span className="block font-sans text-[10.5px] text-muted">Infra 35%</span>
                <span className="mt-0.5 block text-ink">
                  {dossier.breakdown.infrastructureScore ?? "—"}
                </span>
              </div>
              <div className="border-t border-border pt-2">
                <span className="block font-sans text-[10.5px] text-muted">3P 40%</span>
                <span className="mt-0.5 block text-ink">
                  {dossier.breakdown.thirdPartyScore ?? "—"}
                </span>
              </div>
              <div className="border-t border-border pt-2">
                <span className="block font-sans text-[10.5px] text-muted">Consent 25%</span>
                <span className="mt-0.5 block text-ink">
                  {dossier.breakdown.consentScore ?? "—"}
                </span>
              </div>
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
              {showAllOwnerLegs ? "Hide HQ lines" : "Show HQ lines"}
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
            <span className="text-eu-ink">EU {jurisdictionSplit.euPct}%</span>
            <span className="text-amber-ink">US {jurisdictionSplit.usPct}%</span>
            <span className="text-slate-ink">Other {jurisdictionSplit.otherPct}%</span>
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
              const providerLabel = arc.legalParent ?? arc.targetDomain;
              const cityLabel = arc.physicalCity
                ? `${arc.physicalCity}${arc.edgePop ? ` (${arc.edgePop})` : ""}`
                : "Country approx.";

              return (
                <div key={arc.id}>
                  <button
                    type="button"
                    aria-expanded={isSelected}
                    onClick={() => onSelectArc(isSelected ? null : arc.id)}
                    className={cn(
                      "grid w-full cursor-pointer grid-cols-[36px_minmax(0,1fr)_auto] items-center gap-3 px-5 py-3 text-left transition-colors hover:bg-subtle/75",
                      isSelected && "bg-subtle",
                    )}
                  >
                    <span className="rounded-[4px] border border-border bg-subtle py-0.5 text-center font-mono text-[10.5px] font-semibold text-ink">
                      {arc.physicalCountry}
                    </span>

                    <div className="min-w-0">
                      <div className="truncate text-xs font-medium text-ink">{providerLabel}</div>
                      <div className="mt-0.5 truncate font-mono text-[10.5px] text-muted">
                        {arc.targetDomain} · {cityLabel}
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
                          <span className="block font-sans text-[10px] text-muted">HQ / Role</span>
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
