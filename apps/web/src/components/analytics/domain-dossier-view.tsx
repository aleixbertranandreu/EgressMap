"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronDown, Copy, Download, RefreshCw, Search } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useEffect, useMemo, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { DataNotice, FreshnessNotice } from "@/components/ui/data-state";
import { GradeBadge } from "@/components/ui/grade-scale";
import { DOT_COLOR } from "@/components/ui/sovereignty-category";
import { ApiRequestError, fetchApiJson } from "@/lib/api/client";
import { useAnalyticsDomains, useDomainDossier, useScanQuota } from "@/lib/api/hooks";
import { followRun, startDomainScan } from "@/lib/api/stream";
import { useAuthSession } from "@/lib/api/use-auth";
import { GRADE_META } from "@/lib/grades";
import type {
  DomainDossier,
  EgressArc,
  RejectOutcome,
  ScanPhase,
  SovereigntyCategory,
} from "@/lib/types";
import { cn } from "@/lib/utils";

const DOSSIER_GLOBE_CENTER: [number, number] = [-18, 41];

type CategoryFilter = "ALL" | SovereigntyCategory;
type ViewMode = "grouped" | "flat";

const CATEGORY_META: Record<SovereigntyCategory, { label: string; textClass: string }> = {
  NON_EU_DIRECT: { label: "Non-EU", textClass: "text-crimson-ink" },
  EU_EDGE_US_PARENT: { label: "CLOUD Act", textClass: "text-amber-ink" },
  EU_EDGE_UNCONFIRMED: { label: "Owner unconfirmed", textClass: "text-cobalt-ink" },
  EU_SOVEREIGN: { label: "EU Sovereign", textClass: "text-eu-ink" },
};

const CATEGORY_ORDER: readonly SovereigntyCategory[] = [
  "NON_EU_DIRECT",
  "EU_EDGE_US_PARENT",
  "EU_EDGE_UNCONFIRMED",
  "EU_SOVEREIGN",
];

interface OwnerGroup {
  key: string;
  owner: string;
  jurisdiction: string | null;
  worstCategory: SovereigntyCategory;
  totalRequests: number;
  totalCookies: number;
  arcs: EgressArc[];
}

interface DomainDossierViewProps {
  domain: string;
}

export function DomainDossierView({ domain }: DomainDossierViewProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useDomainDossier(domain, { keepPrevious: true });
  const signedIn = useAuthSession() !== null;
  const quota = useScanQuota();
  // Unknown quota (loading/offline) lets the click through: the server is the one that decides.
  const scanAccess: ScanAccess = signedIn
    ? "member"
    : quota.data && (quota.data.remaining ?? 0) <= 0
      ? "trial_used"
      : "free_trial";
  const domainsListQuery = useAnalyticsDomains(25);
  // If an unscanned domain returns 404, don't show the previous domain's dossier behind it
  const dossier = query.error === "not_found" ? undefined : query.data;
  const scannedSites = useMemo(
    () => (domainsListQuery.data ?? []).filter((row) => row.grade !== null),
    [domainsListQuery.data],
  );

  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [viewMode, setViewMode] = useState<ViewMode>("grouped");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [scan, setScan] = useState<{ running: boolean; message: string | null }>({
    running: false,
    message: null,
  });
  const [jumpQuery, setJumpQuery] = useState("");

  // Reset lightweight inspection filters when switching domains without unmounting the WebGL globe
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset local filter state when active domain changes
  useEffect(() => {
    setCategoryFilter("ALL");
    setSearchQuery("");
    setSelectedArcId(null);
    setScan({ running: false, message: null });
  }, [domain]);

  const handleSelectArc = useCallback((arc: EgressArc) => {
    setSelectedArcId(arc.id);
  }, []);

  const prefetchDomain = useCallback(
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

  function handleJumpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = jumpQuery.trim();
    if (!trimmed) return;
    try {
      const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const parsed = new URL(withProto);
      if (!parsed.hostname?.includes(".")) return;
      setJumpQuery("");
      router.push(`/domains/${encodeURIComponent(parsed.hostname.toLowerCase())}`);
    } catch {
      // Ignore malformed input
    }
  }

  function copyValue(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1500);
  }

  const arcs = dossier?.arcs;
  const preConsentArcs = useMemo(
    () => arcs?.filter((a) => a.phase === "pre_consent") ?? [],
    [arcs],
  );
  const postRejectArcs = useMemo(
    () => arcs?.filter((a) => a.phase === "post_reject") ?? [],
    [arcs],
  );
  const phaseArcs = phase === "pre_consent" ? preConsentArcs : postRejectArcs;

  const categoryCounts = useMemo(() => {
    const counts: Record<SovereigntyCategory, number> = {
      NON_EU_DIRECT: 0,
      EU_EDGE_US_PARENT: 0,
      EU_EDGE_UNCONFIRMED: 0,
      EU_SOVEREIGN: 0,
    };
    for (const arc of phaseArcs) {
      counts[arc.category] += 1;
    }
    return counts;
  }, [phaseArcs]);

  const filteredArcs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return phaseArcs
      .filter((arc) => {
        if (categoryFilter !== "ALL" && arc.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          arc.targetDomain.toLowerCase().includes(q) ||
          arc.ip.toLowerCase().includes(q) ||
          (arc.legalParent?.toLowerCase().includes(q) ?? false) ||
          (arc.physicalCity?.toLowerCase().includes(q) ?? false) ||
          arc.physicalCountry.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const orderDiff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
        if (orderDiff !== 0) return orderDiff;
        return b.requests - a.requests;
      });
  }, [phaseArcs, categoryFilter, searchQuery]);

  const ownerGroups = useMemo<OwnerGroup[]>(() => {
    const byOwner = new Map<string, OwnerGroup>();
    for (const arc of filteredArcs) {
      const owner = arc.legalParent ?? "Unresolved legal operator";
      const key = `${owner}::${arc.legalJurisdiction ?? ""}`;
      const existing = byOwner.get(key);
      if (existing) {
        existing.arcs.push(arc);
        existing.totalRequests += arc.requests;
        existing.totalCookies += arc.cookiesSet;
        if (CATEGORY_ORDER.indexOf(arc.category) < CATEGORY_ORDER.indexOf(existing.worstCategory)) {
          existing.worstCategory = arc.category;
        }
      } else {
        byOwner.set(key, {
          key,
          owner,
          jurisdiction: arc.legalJurisdiction,
          worstCategory: arc.category,
          totalRequests: arc.requests,
          totalCookies: arc.cookiesSet,
          arcs: [arc],
        });
      }
    }
    return Array.from(byOwner.values()).sort((a, b) => {
      const orderDiff =
        CATEGORY_ORDER.indexOf(a.worstCategory) - CATEGORY_ORDER.indexOf(b.worstCategory);
      if (orderDiff !== 0) return orderDiff;
      return b.arcs.length - a.arcs.length;
    });
  }, [filteredArcs]);

  const selectedArc = useMemo(
    () => phaseArcs.find((arc) => arc.id === selectedArcId) ?? null,
    [phaseArcs, selectedArcId],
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
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="size-3.5" />
              Back to analytics
            </Link>
          </div>
          {query.isLoading ? (
            <DataNotice kind="loading" title={`Loading ${domain}`} />
          ) : query.error === "not_found" ? (
            <DataNotice
              kind="empty"
              title={`${domain} has not been scanned yet`}
              action={<ScanButton running={scan.running} access={scanAccess} onScan={runScan} />}
            >
              {scan.running
                ? (scan.message ?? "Scanning…")
                : (scan.message ??
                  "A live scan opens this domain in Chromium, records every third-party connection before and after rejecting cookies, and resolves server location and corporate ownership.")}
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

  const gradeMeta = dossier.grade ? GRADE_META[dossier.grade] : null;
  const persisting = postRejectCountOf(dossier.rejectOutcome, postRejectArcs.length);
  const locatedTotal = Math.max(dossier.breakdown.locatedEndpoints, 1);

  return (
    <main className="min-h-[calc(100dvh-48px)] bg-canvas">
      <div className="mx-auto flex max-w-[1440px] flex-col lg:flex-row">
        {/* LEFT STICKY VERDICT SPINE */}
        <aside className="flex flex-col justify-between border-b border-border px-5 py-6 lg:sticky lg:top-12 lg:h-[calc(100dvh-48px)] lg:w-[340px] lg:shrink-0 lg:overflow-y-auto lg:border-r lg:border-b-0">
          <div className="space-y-6">
            {/* Back + Jump to Domain */}
            <div className="flex items-center justify-between gap-3 border-b border-border pb-3.5">
              <Link
                href="/dashboard"
                className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
              >
                <ArrowLeft className="size-3.5" />
                Rankings
              </Link>

              <form onSubmit={handleJumpSubmit} className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-0 size-3 -translate-y-1/2 text-muted" />
                <label htmlFor="dossier-quick-jump" className="sr-only">
                  Inspect another domain
                </label>
                <input
                  id="dossier-quick-jump"
                  type="text"
                  value={jumpQuery}
                  onChange={(e) => setJumpQuery(e.target.value)}
                  placeholder="Jump to domain…"
                  spellCheck={false}
                  className="w-36 border-b border-transparent bg-transparent py-0.5 pl-4 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted/80 focus:border-ink focus:outline-none"
                />
              </form>
            </div>

            {/* Domain Title + Grade Readout */}
            <div className="space-y-4">
              <div className="flex items-start justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <h1 className="truncate text-2xl leading-tight font-semibold tracking-[-0.03em] text-ink">
                    {dossier.domain}
                  </h1>
                  <p className="text-xs text-muted">
                    {dossier.sector}
                    {dossier.originCountry
                      ? ` · ${[dossier.originCity, dossier.originCountry].filter(Boolean).join(", ")}`
                      : ""}
                  </p>
                  <FreshnessNotice meta={dossier} />
                </div>

                {dossier.grade && gradeMeta ? (
                  <div className="shrink-0 text-right">
                    <span
                      className={cn(
                        "block select-none font-grade text-[3.75rem] leading-[0.82] font-extrabold tracking-[-0.04em]",
                        gradeMeta.textClass,
                      )}
                    >
                      {dossier.grade}
                    </span>
                    <span className="mt-1.5 block font-mono text-xs text-muted tabular-nums">
                      <strong className="text-ink">{dossier.score}</strong>/100
                    </span>
                  </div>
                ) : (
                  <span className="shrink-0 pt-1 text-right font-mono text-[11px] text-muted">
                    Not graded
                  </span>
                )}
              </div>

              <p className="text-xs leading-relaxed text-body">
                Contacts{" "}
                <span className="font-mono font-medium text-ink tabular-nums">
                  {preConsentArcs.length}
                </span>{" "}
                located endpoints before consent.{" "}
                {dossier.breakdown.approximateEndpoints > 0 ? (
                  <>
                    {dossier.breakdown.approximateEndpoints} more could only be placed by country
                    (where the owner is registered, not where the server is), so they are not
                    scored.{" "}
                  </>
                ) : null}
                <RejectSentence
                  outcome={dossier.rejectOutcome}
                  persisting={persisting}
                  cmp={dossier.cmpName}
                />
              </p>
            </div>

            {/* Embedded Live Route Globe — Always Visible While Inspecting */}
            <div className="space-y-2 border-t border-border pt-5">
              <div className="flex items-baseline justify-between gap-2 text-[11px]">
                <span className="font-medium text-ink">Route globe</span>
                <span className="truncate font-mono text-muted">
                  {selectedArc
                    ? `${selectedArc.physicalCity ?? selectedArc.physicalCountry}`
                    : `${phaseArcs.length} routes`}
                </span>
              </div>
              <div className="h-[190px] overflow-hidden border border-border">
                <OrbitalGlobeDynamic
                  arcs={phaseArcs}
                  initialCenter={DOSSIER_GLOBE_CENTER}
                  initialZoom={1.15}
                  focusCenter={selectedArc ? selectedArc.targetCoords : null}
                  autoRotate={false}
                  showControls
                  showAttribution={false}
                  selectedArcId={selectedArcId}
                  onSelectArc={handleSelectArc}
                  className="size-full"
                />
              </div>
            </div>

            {/* Score: only what was measured, one line per outcome that occurred */}
            {dossier.breakdown.locatedEndpoints > 0 ? (
              <div className="space-y-3 border-t border-border pt-5">
                <div className="flex h-[3px] w-full overflow-hidden bg-border">
                  <div
                    style={{ width: `${(dossier.breakdown.euSovereign / locatedTotal) * 100}%` }}
                    className="h-full bg-eu-ink"
                  />
                  <div
                    style={{ width: `${(dossier.breakdown.euEdgeUsParent / locatedTotal) * 100}%` }}
                    className="h-full bg-amber-ink"
                  />
                  <div
                    style={{
                      width: `${(dossier.breakdown.euEdgeUnconfirmed / locatedTotal) * 100}%`,
                    }}
                    className="h-full bg-cobalt-ink"
                  />
                  <div
                    style={{ width: `${(dossier.breakdown.nonEuDirect / locatedTotal) * 100}%` }}
                    className="h-full bg-crimson-ink"
                  />
                </div>
                <dl className="space-y-1.5 text-xs">
                  {[
                    ["EU servers, EU owner", dossier.breakdown.euSovereign, "text-eu-ink"],
                    [
                      "EU servers, non-EU owner",
                      dossier.breakdown.euEdgeUsParent,
                      "text-amber-ink",
                    ],
                    [
                      "EU servers, owner unconfirmed",
                      dossier.breakdown.euEdgeUnconfirmed,
                      "text-cobalt-ink",
                    ],
                    ["Servers outside the EEA", dossier.breakdown.nonEuDirect, "text-crimson-ink"],
                  ]
                    .filter(([, count]) => (count as number) > 0)
                    .map(([label, count, tone]) => (
                      <div key={label as string} className="flex items-center justify-between">
                        <dt className="text-muted">{label}</dt>
                        <dd className={cn("font-mono font-semibold tabular-nums", tone as string)}>
                          {count}
                        </dd>
                      </div>
                    ))}
                </dl>
                <details className="group text-[11px] text-muted">
                  <summary className="cursor-pointer select-none hover:text-ink">
                    How is this scored?
                  </summary>
                  <p className="mt-1.5 leading-relaxed">
                    Share of located servers, weighted 1 (EU servers, EU owner), 0.5 (EU servers
                    with a non-EU or unconfirmed owner) and 0 (outside the EEA). Servers placed only
                    by country are left out.
                  </p>
                </details>
              </div>
            ) : null}

            {/* Live Switcher for Previously Scanned Sites */}
            {scannedSites.length > 1 ? (
              <div className="space-y-2 border-t border-border pt-5">
                <div className="flex items-center justify-between text-[11px]">
                  <span className="font-medium text-ink">Scanned domains</span>
                  {query.isFetching ? (
                    <span className="font-mono text-cobalt-ink">Updating…</span>
                  ) : (
                    <span className="font-mono text-muted tabular-nums">{scannedSites.length}</span>
                  )}
                </div>
                <div className="max-h-40 space-y-0.5 overflow-y-auto">
                  {scannedSites.map((site) => {
                    const isCurrent = site.domain === dossier.domain;
                    return (
                      <button
                        key={site.domain}
                        type="button"
                        onMouseEnter={() => prefetchDomain(site.domain)}
                        onFocus={() => prefetchDomain(site.domain)}
                        onClick={() => {
                          if (isCurrent) {
                            query.refetch();
                            return;
                          }
                          router.push(`/domains/${encodeURIComponent(site.domain)}`);
                        }}
                        className={cn(
                          "flex w-full cursor-pointer items-center justify-between rounded-[4px] px-2 py-1.5 text-left text-xs transition-colors",
                          isCurrent
                            ? "bg-subtle font-medium text-ink"
                            : "text-muted hover:bg-subtle/60 hover:text-ink",
                        )}
                      >
                        <span className="flex min-w-0 items-center gap-2">
                          {site.grade ? (
                            <GradeBadge grade={site.grade} className="text-xs" />
                          ) : null}
                          <span className="truncate font-mono">{site.domain}</span>
                        </span>
                        <span className="font-mono text-[11px] tabular-nums">
                          {site.score ?? "—"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            ) : null}
          </div>

          {/* Pinned Actions at Bottom of Spine */}
          <div className="mt-6 space-y-2 border-t border-border pt-4">
            {scan.message ? (
              <p className={cn("text-xs", scan.running ? "text-cobalt-ink" : "text-amber-ink")}>
                {scan.message}
              </p>
            ) : null}
            <div className="flex items-center gap-2">
              {scanAccess === "trial_used" ? (
                <Link
                  href="/login"
                  className="inline-flex flex-1 items-center justify-center rounded-[4px] bg-ink px-3 py-1.5 text-xs font-medium text-canvas transition-opacity hover:opacity-85"
                >
                  Sign in to rescan
                </Link>
              ) : (
                <button
                  type="button"
                  disabled={scan.running}
                  onClick={runScan}
                  className="inline-flex flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-[4px] bg-ink px-3 py-1.5 text-xs font-medium text-canvas transition-opacity hover:opacity-85 disabled:opacity-45"
                >
                  <RefreshCw className={cn("size-3.5", scan.running && "animate-spin")} />
                  {scan.running
                    ? "Scanning…"
                    : scanAccess === "free_trial"
                      ? "Rescan (free try)"
                      : "Rescan"}
                </button>
              )}
              <button
                type="button"
                onClick={exportJsonReport}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[4px] border border-border-strong px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink"
              >
                <Download className="size-3.5" />
                JSON
              </button>
            </div>
          </div>
        </aside>

        {/* RIGHT FLUID INSPECTION WORKSPACE */}
        <section className="min-w-0 flex-1">
          {/* Sticky Workspace Toolbar */}
          <div className="sticky top-12 z-20 flex flex-wrap items-center justify-between gap-4 border-b border-border bg-canvas/95 px-6 py-3 backdrop-blur-sm">
            <div className="flex flex-wrap items-center gap-5">
              <div role="tablist" aria-label="Consent phase" className="flex items-center gap-4">
                <button
                  role="tab"
                  type="button"
                  aria-selected={phase === "pre_consent"}
                  onClick={() => {
                    setPhase("pre_consent");
                    setCategoryFilter("ALL");
                    setSelectedArcId(null);
                  }}
                  className={cn(
                    "cursor-pointer text-xs transition-colors",
                    phase === "pre_consent"
                      ? "font-semibold text-ink underline underline-offset-4"
                      : "text-muted hover:text-ink",
                  )}
                >
                  Before consent{" "}
                  <span className="font-mono text-[11px] tabular-nums">
                    {preConsentArcs.length}
                  </span>
                </button>
                <button
                  role="tab"
                  type="button"
                  aria-selected={phase === "post_reject"}
                  onClick={() => {
                    setPhase("post_reject");
                    setCategoryFilter("ALL");
                    setSelectedArcId(null);
                  }}
                  className={cn(
                    "cursor-pointer text-xs transition-colors",
                    phase === "post_reject"
                      ? "font-semibold text-ink underline underline-offset-4"
                      : "text-muted hover:text-ink",
                  )}
                >
                  After reject{" "}
                  <span className="font-mono text-[11px] tabular-nums">
                    {postRejectArcs.length}
                  </span>
                </button>
              </div>

              <span aria-hidden="true" className="h-3.5 w-px bg-border" />

              <div className="flex flex-wrap items-center gap-3 text-xs">
                <InlineFilterButton
                  label="All"
                  count={phaseArcs.length}
                  active={categoryFilter === "ALL"}
                  onClick={() => setCategoryFilter("ALL")}
                />
                <InlineFilterButton
                  label="Non-EU"
                  count={categoryCounts.NON_EU_DIRECT}
                  active={categoryFilter === "NON_EU_DIRECT"}
                  toneClass="text-crimson-ink"
                  onClick={() =>
                    setCategoryFilter(categoryFilter === "NON_EU_DIRECT" ? "ALL" : "NON_EU_DIRECT")
                  }
                />
                <InlineFilterButton
                  label="CLOUD Act"
                  count={categoryCounts.EU_EDGE_US_PARENT}
                  active={categoryFilter === "EU_EDGE_US_PARENT"}
                  toneClass="text-amber-ink"
                  onClick={() =>
                    setCategoryFilter(
                      categoryFilter === "EU_EDGE_US_PARENT" ? "ALL" : "EU_EDGE_US_PARENT",
                    )
                  }
                />
                <InlineFilterButton
                  label="Unconfirmed"
                  count={categoryCounts.EU_EDGE_UNCONFIRMED}
                  active={categoryFilter === "EU_EDGE_UNCONFIRMED"}
                  toneClass="text-cobalt-ink"
                  onClick={() =>
                    setCategoryFilter(
                      categoryFilter === "EU_EDGE_UNCONFIRMED" ? "ALL" : "EU_EDGE_UNCONFIRMED",
                    )
                  }
                />
                <InlineFilterButton
                  label="EU Sovereign"
                  count={categoryCounts.EU_SOVEREIGN}
                  active={categoryFilter === "EU_SOVEREIGN"}
                  toneClass="text-eu-ink"
                  onClick={() =>
                    setCategoryFilter(categoryFilter === "EU_SOVEREIGN" ? "ALL" : "EU_SOVEREIGN")
                  }
                />
              </div>
            </div>

            <div className="flex items-center gap-4 text-xs">
              <div className="flex items-center gap-2 border-r border-border pr-4">
                <button
                  type="button"
                  onClick={() => setViewMode("grouped")}
                  className={cn(
                    "cursor-pointer transition-colors",
                    viewMode === "grouped" ? "font-semibold text-ink" : "text-muted hover:text-ink",
                  )}
                >
                  By parent
                </button>
                <span aria-hidden="true" className="text-border-strong">
                  /
                </span>
                <button
                  type="button"
                  onClick={() => setViewMode("flat")}
                  className={cn(
                    "cursor-pointer transition-colors",
                    viewMode === "flat" ? "font-semibold text-ink" : "text-muted hover:text-ink",
                  )}
                >
                  All endpoints
                </button>
              </div>

              <div className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-0 size-3.5 -translate-y-1/2 text-muted" />
                <input
                  type="search"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  placeholder="Filter host, IP, parent…"
                  aria-label="Filter endpoints"
                  className="w-40 border-b border-border bg-transparent py-0.5 pl-5 text-xs text-ink placeholder:text-muted/80 focus:border-ink focus:outline-none"
                />
              </div>
            </div>
          </div>

          {/* Main Forensic Content */}
          <div className="px-6 py-6">
            {filteredArcs.length === 0 ? (
              <p className="py-12 text-sm text-muted">
                {phaseArcs.length === 0
                  ? phase === "post_reject"
                    ? rejectExplanation(dossier.rejectOutcome)
                    : "No located third-party connections recorded for this scan."
                  : "No destinations match the active filter."}
              </p>
            ) : viewMode === "grouped" ? (
              <div className="space-y-8">
                {ownerGroups.map((group) => (
                  <div key={group.key} className="space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
                      <div className="flex items-baseline gap-2.5">
                        <h2 className="text-sm font-semibold text-ink">{group.owner}</h2>
                        {group.jurisdiction ? (
                          <span className="font-mono text-xs text-muted">{group.jurisdiction}</span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-4 text-xs">
                        <span
                          className={cn(
                            "font-medium",
                            CATEGORY_META[group.worstCategory].textClass,
                          )}
                        >
                          {CATEGORY_META[group.worstCategory].label}
                        </span>
                        <span className="font-mono text-muted tabular-nums">
                          {group.arcs.length} host{group.arcs.length === 1 ? "" : "s"} ·{" "}
                          {group.totalRequests} req · {group.totalCookies} cookies
                        </span>
                      </div>
                    </div>

                    <div className="divide-y divide-border">
                      {group.arcs.map((arc) => (
                        <EndpointRow
                          key={arc.id}
                          arc={arc}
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
                ))}
              </div>
            ) : (
              <div>
                <div className="hidden grid-cols-[minmax(0,1.65fr)_minmax(0,0.9fr)_minmax(0,1.25fr)_95px_52px_60px_20px] items-center gap-3 border-b border-border pb-2.5 text-[11px] font-medium text-muted md:grid">
                  <span>Destination</span>
                  <span>Physical edge</span>
                  <span>Ultimate parent</span>
                  <span>Verdict</span>
                  <span className="text-right">Req</span>
                  <span className="text-right">Cookies</span>
                  <span className="sr-only">Inspect</span>
                </div>
                <div className="divide-y divide-border">
                  {filteredArcs.map((arc) => (
                    <EndpointRow
                      key={arc.id}
                      arc={arc}
                      showParentColumn
                      expanded={selectedArcId === arc.id}
                      copiedKey={copiedKey}
                      onToggle={() => setSelectedArcId(selectedArcId === arc.id ? null : arc.id)}
                      onCopy={copyValue}
                    />
                  ))}
                </div>
              </div>
            )}
          </div>
        </section>
      </div>
    </main>
  );
}

function EndpointRow({
  arc,
  showParentColumn = false,
  expanded,
  copiedKey,
  onToggle,
  onCopy,
}: {
  arc: EgressArc;
  showParentColumn?: boolean;
  expanded: boolean;
  copiedKey: string | null;
  onToggle: () => void;
  onCopy: (key: string, value: string) => void;
}) {
  const verdict = CATEGORY_META[arc.category];

  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className={cn(
          "grid w-full cursor-pointer grid-cols-1 items-center gap-2 py-2.5 text-left transition-colors hover:bg-subtle/70 md:gap-3",
          showParentColumn
            ? "md:grid-cols-[minmax(0,1.65fr)_minmax(0,0.9fr)_minmax(0,1.25fr)_95px_52px_60px_20px]"
            : "md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_95px_52px_60px_20px]",
        )}
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={cn("size-1.5 shrink-0 rounded-full", DOT_COLOR[arc.category])}
          />
          <span className="truncate font-mono text-[12.5px] font-medium text-ink">
            {arc.targetDomain}
          </span>
        </div>

        <div className="truncate text-xs text-body">
          {arc.physicalCity ? `${arc.physicalCity}, ` : ""}
          <span className="font-mono text-ink">{arc.physicalCountry}</span>
        </div>

        {showParentColumn ? (
          <div className="min-w-0 truncate text-xs text-body">
            {arc.legalParent ? (
              <>
                {arc.legalParent}{" "}
                <span className="font-mono text-muted">({arc.legalJurisdiction})</span>
              </>
            ) : (
              <span className="text-muted">Unresolved</span>
            )}
          </div>
        ) : null}

        <div className={cn("text-xs font-medium", verdict.textClass)}>{verdict.label}</div>

        <div className="font-mono text-xs text-body tabular-nums md:text-right">{arc.requests}</div>

        <div
          className={cn(
            "font-mono text-xs tabular-nums md:text-right",
            arc.cookiesSet > 0 ? "text-amber-ink" : "text-muted",
          )}
        >
          {arc.cookiesSet}
        </div>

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

function InlineFilterButton({
  label,
  count,
  active,
  toneClass,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  toneClass?: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex cursor-pointer items-baseline gap-1 transition-colors",
        active
          ? "font-semibold text-ink underline underline-offset-4"
          : "text-muted hover:text-ink",
      )}
    >
      <span className={active && toneClass ? toneClass : undefined}>{label}</span>
      <span className="font-mono text-[11px] tabular-nums">{count}</span>
    </button>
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
          <div className="flex items-center gap-2">
            <span className="font-mono text-ink">{arc.ip}</span>
            <button
              type="button"
              onClick={() => onCopy(ipKey, arc.ip)}
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted transition-colors hover:text-ink"
            >
              {copiedKey === ipKey ? (
                <>
                  <Check className="size-3 text-eu-ink" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-3" />
                  Copy
                </>
              )}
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
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-ink">{arc.lei}</span>
              <button
                type="button"
                onClick={() => onCopy(leiKey, arc.lei ?? "")}
                className="inline-flex shrink-0 cursor-pointer items-center text-muted transition-colors hover:text-ink"
              >
                {copiedKey === leiKey ? (
                  <Check className="size-3 text-eu-ink" />
                ) : (
                  <Copy className="size-3" />
                )}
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
      <div className="flex flex-col items-center gap-1.5">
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
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        disabled={running}
        onClick={onScan}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85 disabled:opacity-50"
      >
        <RefreshCw className={cn("size-3.5", running && "animate-spin")} />
        {running ? "Scanning…" : access === "free_trial" ? "Run your free scan" : "Scan now"}
      </button>
      {access === "free_trial" && !running ? (
        <span className="text-[11px] text-muted">No account needed · 1 free scan per visitor</span>
      ) : null}
    </div>
  );
}

function postRejectCountOf(outcome: RejectOutcome, postRejectArcs: number): number | null {
  return outcome === "clicked" ? postRejectArcs : null;
}

function rejectExplanation(outcome: RejectOutcome): string {
  switch (outcome) {
    case "no_banner":
      return "No cookie banner was recognised, so the reject flow was not evaluated.";
    case "failed":
      return "A cookie banner was detected, but clicking reject did not succeed.";
    case "not_attempted":
      return "The reject flow was not evaluated for this scan.";
    default:
      return "No located third-party connections remained after rejecting cookies.";
  }
}

function RejectSentence({
  outcome,
  persisting,
  cmp,
}: {
  outcome: RejectOutcome;
  persisting: number | null;
  cmp: string | null;
}) {
  if (outcome !== "clicked" || persisting === null) return <>{rejectExplanation(outcome)}</>;
  return (
    <>
      After rejecting{cmp ? ` (${cmp})` : ""},{" "}
      <span
        className={
          persisting > 0
            ? "font-mono font-medium text-crimson-ink"
            : "font-mono font-medium text-eu-ink"
        }
      >
        {persisting} endpoint{persisting === 1 ? "" : "s"}
      </span>{" "}
      persist.
    </>
  );
}
