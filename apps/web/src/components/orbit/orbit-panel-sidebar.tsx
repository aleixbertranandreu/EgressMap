"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { GradeBadge, GradeSpectrumBar } from "@/components/ui/grade-scale";
import type {
  ConsentFilter,
  JurisdictionSplit,
  RegionFilter,
  ScanAccess,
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

interface OrbitPanelSidebarProps {
  activeDomain: string | null;
  watchlist: DomainSummaryRow[];
  watchlistLoading: boolean;
  dossier: DomainDossier | undefined;
  isLoading: boolean;
  isFetching: boolean;
  error: "not_found" | "offline" | "error" | null;
  consentFilter: ConsentFilter;
  regionFilter: RegionFilter;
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
  dossier,
  isLoading,
  isFetching,
  error,
  consentFilter,
  regionFilter,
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
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const filteredWatchlist = useMemo(() => {
    const q = watchlistQuery.trim().toLowerCase();
    if (!q) return watchlist;
    return watchlist.filter(
      (row) => row.domain.toLowerCase().includes(q) || row.sector.toLowerCase().includes(q),
    );
  }, [watchlist, watchlistQuery]);

  function copyValue(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1400);
  }

  // ---- MODE A: PRELOADED WATCHLIST SELECTOR (opened before searching any URL) ----
  if (!activeDomain) {
    const scannedCount = watchlist.filter((r) => r.score !== null).length;
    return (
      <div className="flex h-full flex-col bg-canvas text-body">
        <header className="space-y-3 border-b border-border px-5 py-4">
          <div className="flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-semibold tracking-[-0.02em] text-ink">
                Preloaded Watchlist
              </h2>
              <p className="text-[11px] text-muted">
                <span className="font-mono text-ink tabular-nums">{scannedCount}</span> scanned
                sites ready to inspect on Orbit
              </p>
            </div>
            <Link
              href="/dashboard"
              className="rounded-[6px] border border-border-strong px-2.5 py-1 text-[11px] font-medium text-ink transition-colors hover:bg-subtle"
            >
              Rankings
            </Link>
          </div>

          <input
            type="search"
            value={watchlistQuery}
            onChange={(e) => setWatchlistQuery(e.target.value)}
            placeholder="Filter domain or sector…"
            aria-label="Filter preloaded domains"
            className="w-full rounded-[8px] border border-border bg-subtle px-3 py-1.5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted focus:border-border-strong focus:outline-none"
          />
        </header>

        <div className="flex-1 overflow-y-auto divide-y divide-border">
          {watchlistLoading ? (
            <p className="px-5 py-8 text-xs text-muted">Loading watchlist…</p>
          ) : filteredWatchlist.length === 0 ? (
            <p className="px-5 py-8 text-xs text-muted">No matching domains found.</p>
          ) : (
            filteredWatchlist.map((row, index) => (
              <button
                key={row.domain}
                type="button"
                onMouseEnter={() => onPrefetchDomain(row.domain)}
                onClick={() => onSelectDomain(row.domain)}
                className="flex w-full cursor-pointer items-center justify-between gap-3 px-5 py-2.5 text-left transition-colors hover:bg-subtle/80"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="w-5 shrink-0 font-mono text-[10.5px] text-muted tabular-nums">
                      {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="truncate font-mono text-xs font-medium text-ink">
                      {row.domain}
                    </span>
                  </div>
                  <p className="mt-0.5 pl-7 text-[11px] text-muted">
                    {row.sector} ·{" "}
                    <span className="font-mono tabular-nums">{row.preConsentThirdParties}</span> 3P
                    {row.postRejectPersisting !== null ? (
                      <>
                        {" "}
                        ·{" "}
                        <span
                          className={cn(
                            "font-mono tabular-nums",
                            row.postRejectPersisting > 0 ? "text-amber-ink" : "text-eu-ink",
                          )}
                        >
                          {row.postRejectPersisting} post
                        </span>
                      </>
                    ) : null}
                  </p>
                </div>

                <div className="flex shrink-0 items-baseline gap-2 font-mono text-xs tabular-nums">
                  {row.score !== null ? (
                    <span className="text-muted">{row.score}</span>
                  ) : (
                    <span className="text-muted">—</span>
                  )}
                  {row.grade ? <GradeBadge grade={row.grade} className="w-4 text-right" /> : null}
                </div>
              </button>
            ))
          )}
        </div>
      </div>
    );
  }

  // ---- MODE B: LOADING / UNSCANNED / OFFLINE ----
  if (!dossier) {
    return (
      <div className="flex h-full flex-col bg-canvas text-body">
        <header className="space-y-2 border-b border-border px-5 py-4">
          <div className="flex items-center justify-between gap-2 text-[11px]">
            <button
              type="button"
              onClick={onBackToWatchlist}
              className="cursor-pointer text-muted transition-colors hover:text-ink"
            >
              ← Watchlist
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
                    "This domain has not been measured yet. Launch a real browser scan to capture pre-cookie and post-reject network egress.")}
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
  const statusLabel = isFetching ? "Updating" : dossier.stale ? "Stale snapshot" : "Live analysis";

  return (
    <div className="flex h-full flex-col bg-canvas text-body">
      {/* 1. Header */}
      <header className="space-y-2 border-b border-border px-5 py-4">
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <button
            type="button"
            onClick={onBackToWatchlist}
            className="cursor-pointer text-muted transition-colors hover:text-ink"
          >
            ← Watchlist
          </button>

          <div className="flex items-center gap-2">
            <span
              className={cn(
                "rounded-[6px] border px-2 py-0.5 font-mono text-[10.5px] font-medium",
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

      {/* 2. Score + Grade Pill + 3 Calibrated Pillars */}
      <section className="space-y-3 border-b border-border px-5 py-4">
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
                  "rounded-[6px] border border-border-strong bg-subtle px-2.5 py-1 font-mono text-[11px] font-semibold tracking-[0.04em]",
                  gradeMeta.textClass,
                )}
              >
                GRADE {dossier.grade}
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
          <div className="grid grid-cols-3 gap-2 pt-1 font-mono text-[11px] tabular-nums">
            <div className="border-t border-border pt-1.5">
              <span className="block font-sans text-[10px] text-muted">Infra 35%</span>
              <span className="text-ink">{dossier.breakdown.infrastructureScore ?? "—"}</span>
            </div>
            <div className="border-t border-border pt-1.5">
              <span className="block font-sans text-[10px] text-muted">3P 40%</span>
              <span className="text-ink">{dossier.breakdown.thirdPartyScore ?? "—"}</span>
            </div>
            <div className="border-t border-border pt-1.5">
              <span className="block font-sans text-[10px] text-muted">Consent 25%</span>
              <span className="text-ink">{dossier.breakdown.consentScore ?? "—"}</span>
            </div>
          </div>
        ) : null}
      </section>

      {/* 3. Segmented Toggle: Pre-cookies vs Post-cookies */}
      <section className="border-b border-border px-5 py-3">
        <div
          role="tablist"
          aria-label="Consent traffic phase"
          className="grid grid-cols-2 gap-1 rounded-[8px] border border-border bg-subtle p-0.5 text-xs"
        >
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
            Pre-cookies <span className="font-mono text-[11px] tabular-nums">({preCount})</span>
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
            Post-cookies <span className="font-mono text-[11px] tabular-nums">({postCount})</span>
          </button>
        </div>
      </section>

      {/* 4. Horizontal Stacked Jurisdiction Bar */}
      <section className="space-y-2 border-b border-border px-5 py-3.5">
        <div className="flex items-center justify-between text-[11px]">
          <span className="font-medium text-ink">Jurisdiction split</span>
          <button
            type="button"
            onClick={onToggleAllOwnerLegs}
            className="cursor-pointer text-[11px] text-muted underline underline-offset-4 transition-colors hover:text-ink"
          >
            {showAllOwnerLegs ? "Hide HQ lines" : "Show HQ lines"}
          </button>
        </div>

        <div className="flex h-1.5 w-full overflow-hidden rounded-[2px] bg-subtle">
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

      {/* 5. Line-tab Filters + Scrollable Destinations List */}
      <div className="flex items-center gap-4 border-b border-border px-5 text-xs">
        {(
          [
            ["all", "All"],
            ["pre", "Pre"],
            ["post", "Post"],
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

      <div className="flex-1 divide-y divide-border overflow-y-auto">
        {rows.length === 0 ? (
          <p className="px-5 py-8 text-xs leading-relaxed text-muted">
            {consentFilter === "post_reject" || regionFilter === "post"
              ? dossier.summary.afterReject
              : "No matching egress destinations in this filter."}
          </p>
        ) : (
          rows.map((arc) => {
            const isSelected = selectedArcId === arc.id;
            const persists = arc.phase === "pre_consent" && persistingHosts.has(arc.targetDomain);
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
                    "grid w-full cursor-pointer grid-cols-[34px_minmax(0,1fr)_auto] items-center gap-2.5 px-5 py-2.5 text-left transition-colors hover:bg-subtle/75",
                    isSelected && "bg-subtle",
                  )}
                >
                  <span className="rounded-[4px] border border-border bg-subtle py-0.5 text-center font-mono text-[10.5px] font-semibold text-ink">
                    {arc.physicalCountry}
                  </span>

                  <div className="min-w-0">
                    <div className="truncate text-xs font-medium text-ink">{providerLabel}</div>
                    <div className="truncate font-mono text-[10.5px] text-muted">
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
                        arc.phase === "post_reject" || persists
                          ? "text-amber-ink"
                          : "text-cobalt-ink",
                      )}
                    >
                      {arc.phase === "post_reject" ? "Post" : persists ? "Persists" : "Pre"}
                    </span>
                  </div>
                </button>

                {isSelected ? (
                  <div className="space-y-2 border-t border-border bg-subtle/60 px-5 py-3 text-[11px]">
                    <div className="grid grid-cols-2 gap-2 font-mono">
                      <div>
                        <span className="block font-sans text-[10px] text-muted">IP / ASN</span>
                        <button
                          type="button"
                          onClick={() => copyValue(`ip-${arc.id}`, arc.ip)}
                          className="cursor-pointer text-left text-ink hover:underline"
                          title="Copy IP"
                        >
                          {copiedKey === `ip-${arc.id}` ? "Copied IP" : arc.ip}
                        </button>
                        {arc.asn ? <span className="ml-1.5 text-muted">{arc.asn}</span> : null}
                      </div>
                      <div>
                        <span className="block font-sans text-[10px] text-muted">HQ / Role</span>
                        <span className="text-ink">
                          {arc.ownerCity
                            ? `${arc.ownerCity}, ${arc.ownerCountry}`
                            : (arc.ownerCountry ?? "Unconfirmed")}
                        </span>
                        {arc.serviceRole ? (
                          <span className="ml-1.5 font-sans text-muted">
                            · {ROLE_SHORT[arc.serviceRole] ?? arc.serviceRole}
                          </span>
                        ) : null}
                      </div>
                    </div>

                    {arc.geoSource ? (
                      <p className="font-mono text-[10.5px] text-muted">
                        Geo: {GEO_SOURCE_SHORT[arc.geoSource] ?? arc.geoSource}
                        {arc.rttMs != null ? ` · ${Math.round(arc.rttMs)}ms RTT` : ""}
                        {arc.cookiesSet > 0 ? ` · ${arc.cookiesSet} cookies` : ""}
                      </p>
                    ) : null}

                    {arc.advice ? <p className="leading-relaxed text-body">{arc.advice}</p> : null}
                  </div>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
