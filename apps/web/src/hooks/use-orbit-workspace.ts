"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ApiRequestError, fetchApiJson } from "@/lib/api/client";
import { useAnalyticsDomains, useDomainDossier, useScanQuota } from "@/lib/api/hooks";
import { followRun, startDomainScan } from "@/lib/api/stream";
import { useAuthSession } from "@/lib/api/use-auth";
import type {
  DomainDossier,
  DomainSummaryRow,
  EgressArc,
  ScanPhase,
  SovereigntyCategory,
} from "@/lib/types";

export type ViewMode = "collapsed" | "sidebar" | "expanded";
export type ConsentFilter = "all" | ScanPhase;
export type RegionFilter = "all" | "pre" | "post" | "non_eu";
export type ScanAccess = "member" | "free_trial" | "trial_used";

export interface ScanState {
  running: boolean;
  message: string | null;
  /** The latest stage messages of a live scan, oldest first. */
  log: string[];
}

export interface JurisdictionSplit {
  euPct: number;
  usPct: number;
  otherPct: number;
  euCount: number;
  usCount: number;
  otherCount: number;
  total: number;
}

export interface TrafficCategoryStat {
  key: "analytics" | "cdn" | "hosting" | "other";
  label: string;
  requests: number;
  endpoints: number;
  sharePct: number;
  barClass: string;
}

const EEA_COUNTRIES = new Set([
  "AT",
  "BE",
  "BG",
  "HR",
  "CY",
  "CZ",
  "DK",
  "EE",
  "FI",
  "FR",
  "DE",
  "GR",
  "HU",
  "IE",
  "IS",
  "IT",
  "LI",
  "LT",
  "LU",
  "LV",
  "MT",
  "NL",
  "NO",
  "PL",
  "PT",
  "RO",
  "SE",
  "SI",
  "SK",
  "ES",
]);

const CATEGORY_ORDER: readonly (SovereigntyCategory | null)[] = [
  "NON_EU_DIRECT",
  "EU_EDGE_US_PARENT",
  "EU_EDGE_UNCONFIRMED",
  "EU_SOVEREIGN",
  null,
];

export function isEeaCountry(code: string | null | undefined): boolean {
  return Boolean(code && EEA_COUNTRIES.has(code.toUpperCase()));
}

/** What the user typed, as a site key and as the URL to scan. The key drops a leading `www.`
 * exactly like the ingestion service does when it stores a scan, so a site traced as
 * `www.example.com` finds the dossier stored under `example.com`. */
export function parseSiteInput(raw: string): { domain: string; url: string } | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    const host = parsed.hostname?.toLowerCase();
    if (!host?.includes(".")) return null;
    const domain = host.startsWith("www.") ? host.slice(4) : host;
    if (!domain.includes(".")) return null;
    return {
      domain,
      url: `${parsed.protocol}//${host}${parsed.pathname === "/" ? "" : parsed.pathname}`,
    };
  } catch {
    return null;
  }
}

export function normalizeDomain(raw: string): string | null {
  return parseSiteInput(raw)?.domain ?? null;
}

export interface UseOrbitWorkspaceOptions {
  initialDomain?: string | null;
  initialViewMode?: ViewMode;
  syncUrlQuery?: boolean;
}

export function useOrbitWorkspace({
  initialDomain = null,
  initialViewMode = "collapsed",
  syncUrlQuery = true,
}: UseOrbitWorkspaceOptions = {}) {
  const queryClient = useQueryClient();
  const signedIn = useAuthSession() !== null;
  const quota = useScanQuota();
  const domainsQuery = useAnalyticsDomains(100);

  const [viewMode, setViewMode] = useState<ViewMode>(initialViewMode);
  const [activeDomain, setActiveDomain] = useState<string | null>(initialDomain);
  // Default to "all" so globe arrows display both pre-cookie and post-reject behavior immediately
  const [consentFilter, setConsentFilter] = useState<ConsentFilter>("all");
  const [regionFilter, setRegionFilter] = useState<RegionFilter>("all");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
  const [showAllOwnerLegs, setShowAllOwnerLegs] = useState(false);
  const [scan, setScan] = useState<ScanState>({ running: false, message: null, log: [] });

  // Hydrate `?domain=...&mode=...` on initial client mount when landing on `/`
  useEffect(() => {
    if (!syncUrlQuery || typeof window === "undefined") return;
    const params = new URLSearchParams(window.location.search);
    const paramDomain = params.get("domain");
    const paramMode = params.get("mode");
    if (paramDomain) {
      const normalized = normalizeDomain(paramDomain);
      if (normalized) {
        setActiveDomain(normalized);
        if (paramMode === "expanded" || paramMode === "collapsed" || paramMode === "sidebar") {
          setViewMode(paramMode);
        } else {
          setViewMode("sidebar");
        }
      }
    } else if (paramMode === "sidebar") {
      setViewMode("sidebar");
    }
  }, [syncUrlQuery]);

  // Keep URL query synchronized cleanly via replaceState (0 Next.js route remounts)
  useEffect(() => {
    if (!syncUrlQuery || typeof window === "undefined") return;
    if (window.location.pathname !== "/") return;
    const params = new URLSearchParams(window.location.search);
    if (activeDomain) {
      params.set("domain", activeDomain);
    } else {
      params.delete("domain");
    }
    if (viewMode !== "collapsed") {
      params.set("mode", viewMode);
    } else {
      params.delete("mode");
    }
    const nextSearch = params.toString();
    const nextUrl = nextSearch ? `/?${nextSearch}` : "/";
    if (`${window.location.pathname}${window.location.search}` !== nextUrl) {
      window.history.replaceState(null, "", nextUrl);
    }
  }, [activeDomain, viewMode, syncUrlQuery]);

  // Reset per-domain UI state when switching domain
  // biome-ignore lint/correctness/useExhaustiveDependencies: reset local selection cleanly on domain switch
  useEffect(() => {
    setConsentFilter("all");
    setRegionFilter("all");
    setSelectedArcId(null);
    setScan({ running: false, message: null, log: [] });
  }, [activeDomain]);

  const dossierQuery = useDomainDossier(activeDomain, { keepPrevious: true });
  const dossier = dossierQuery.error === "not_found" ? undefined : dossierQuery.data;

  const scanAccess: ScanAccess = signedIn
    ? "member"
    : quota.data && (quota.data.remaining ?? 0) <= 0
      ? "trial_used"
      : "free_trial";

  const watchlist = useMemo<DomainSummaryRow[]>(() => {
    const rows = domainsQuery.data ?? [];
    return [...rows].sort((a, b) => {
      if (a.score === null && b.score === null) return a.domain.localeCompare(b.domain);
      if (a.score === null) return 1;
      if (b.score === null) return -1;
      return b.score - a.score || a.domain.localeCompare(b.domain);
    });
  }, [domainsQuery.data]);

  const scannedWatchlist = useMemo(
    () => watchlist.filter((row) => row.score !== null),
    [watchlist],
  );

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

  // Gently prefetch the top 3 scanned suggestions once idle so first click feels instant
  useEffect(() => {
    if (scannedWatchlist.length === 0 || typeof window === "undefined") return;
    const topTargets = scannedWatchlist.slice(0, 3).map((r) => r.domain);
    const timer = window.setTimeout(() => {
      for (const domain of topTargets) {
        prefetchDomain(domain);
      }
    }, 1200);
    return () => window.clearTimeout(timer);
  }, [scannedWatchlist, prefetchDomain]);

  const activeWatchlistRow = useMemo(
    () => (activeDomain ? (watchlist.find((r) => r.domain === activeDomain) ?? null) : null),
    [watchlist, activeDomain],
  );

  const allArcs = dossier?.arcs ?? [];
  const preArcs = useMemo(() => allArcs.filter((arc) => arc.phase === "pre_consent"), [allArcs]);
  const postArcs = useMemo(() => allArcs.filter((arc) => arc.phase === "post_reject"), [allArcs]);

  // Combined deduplicated arcs for "all" mode: keeps post_reject entries prominent without stacking duplicate lines
  const combinedArcs = useMemo(() => {
    if (postArcs.length === 0) return preArcs;
    const postByKey = new Map<string, EgressArc>();
    for (const arc of postArcs) {
      postByKey.set(`${arc.targetDomain}:${arc.ip}`, arc);
    }
    const merged: EgressArc[] = [];
    const seen = new Set<string>();
    for (const arc of preArcs) {
      const key = `${arc.targetDomain}:${arc.ip}`;
      seen.add(key);
      // Prefer the post_reject arc when the same host+IP persists after clicking Reject All
      merged.push(postByKey.get(key) ?? arc);
    }
    for (const arc of postArcs) {
      const key = `${arc.targetDomain}:${arc.ip}`;
      if (!seen.has(key)) merged.push(arc);
    }
    return merged;
  }, [preArcs, postArcs]);

  const visibleGlobeArcs = useMemo(() => {
    if (consentFilter === "pre_consent") return preArcs;
    if (consentFilter === "post_reject") return postArcs;
    return combinedArcs;
  }, [consentFilter, preArcs, postArcs, combinedArcs]);

  const filteredRows = useMemo(() => {
    let base: EgressArc[];
    if (regionFilter === "pre") {
      base = preArcs;
    } else if (regionFilter === "post") {
      base = postArcs;
    } else if (regionFilter === "non_eu") {
      base = visibleGlobeArcs.filter((arc) => !isEeaCountry(arc.physicalCountry));
    } else {
      base = visibleGlobeArcs;
    }
    return [...base].sort((a, b) => {
      // Surface post-reject leaks first when viewing All
      if (a.phase !== b.phase) {
        return a.phase === "post_reject" ? -1 : 1;
      }
      const diff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
      return diff !== 0 ? diff : b.requests - a.requests;
    });
  }, [regionFilter, preArcs, postArcs, visibleGlobeArcs]);

  const selectedArc = useMemo(
    () =>
      visibleGlobeArcs.find((arc) => arc.id === selectedArcId) ??
      allArcs.find((arc) => arc.id === selectedArcId) ??
      null,
    [visibleGlobeArcs, allArcs, selectedArcId],
  );

  const persistingHosts = useMemo(
    () => new Set(dossier?.summary.persistingHosts ?? []),
    [dossier?.summary.persistingHosts],
  );

  const jurisdictionSplit = useMemo<JurisdictionSplit>(() => {
    const source = visibleGlobeArcs;
    if (source.length === 0) {
      return {
        euPct: 0,
        usPct: 0,
        otherPct: 0,
        euCount: 0,
        usCount: 0,
        otherCount: 0,
        total: 0,
      };
    }
    let euCount = 0;
    let usCount = 0;
    let otherCount = 0;
    for (const arc of source) {
      const cc = arc.physicalCountry.toUpperCase();
      if (EEA_COUNTRIES.has(cc)) {
        euCount += 1;
      } else if (cc === "US") {
        usCount += 1;
      } else {
        otherCount += 1;
      }
    }
    const total = source.length;
    const euPct = Math.round((100 * euCount) / total);
    const usPct = Math.round((100 * usCount) / total);
    const otherPct = Math.max(0, 100 - euPct - usPct);
    return { euPct, usPct, otherPct, euCount, usCount, otherCount, total };
  }, [visibleGlobeArcs]);

  const trafficSummary = useMemo<TrafficCategoryStat[]>(() => {
    const buckets = {
      analytics: { requests: 0, endpoints: 0 },
      cdn: { requests: 0, endpoints: 0 },
      hosting: { requests: 0, endpoints: 0 },
      other: { requests: 0, endpoints: 0 },
    };
    for (const arc of visibleGlobeArcs) {
      const role = arc.serviceRole;
      // The site's own hosts named for tracking collect data like a tracker, wherever they live.
      if (role === "analytics_tracker" || arc.firstPartyTracking) {
        buckets.analytics.requests += arc.requests;
        buckets.analytics.endpoints += 1;
      } else if (role === "cdn_infra") {
        buckets.cdn.requests += arc.requests;
        buckets.cdn.endpoints += 1;
      } else if (role === "first_party" || role === "public_academic") {
        buckets.hosting.requests += arc.requests;
        buckets.hosting.endpoints += 1;
      } else {
        buckets.other.requests += arc.requests;
        buckets.other.endpoints += 1;
      }
    }
    const totalReqs = Math.max(
      1,
      buckets.analytics.requests +
        buckets.cdn.requests +
        buckets.hosting.requests +
        buckets.other.requests,
    );
    return [
      {
        key: "analytics",
        label: "Analytics and tracking",
        requests: buckets.analytics.requests,
        endpoints: buckets.analytics.endpoints,
        sharePct: Math.round((100 * buckets.analytics.requests) / totalReqs),
        barClass: "bg-amber-ink",
      },
      {
        key: "cdn",
        label: "CDN and static files",
        requests: buckets.cdn.requests,
        endpoints: buckets.cdn.endpoints,
        sharePct: Math.round((100 * buckets.cdn.requests) / totalReqs),
        barClass: "bg-cobalt-ink",
      },
      {
        key: "hosting",
        label: "Own hosting",
        requests: buckets.hosting.requests,
        endpoints: buckets.hosting.endpoints,
        sharePct: Math.round((100 * buckets.hosting.requests) / totalReqs),
        barClass: "bg-eu-ink",
      },
      {
        key: "other",
        label: "Other services",
        requests: buckets.other.requests,
        endpoints: buckets.other.endpoints,
        sharePct: Math.round((100 * buckets.other.requests) / totalReqs),
        barClass: "bg-slate-ink",
      },
    ];
  }, [visibleGlobeArcs]);

  const handleConsentChange = useCallback((next: ConsentFilter) => {
    setConsentFilter(next);
    setSelectedArcId(null);
    setRegionFilter((prev) => (prev === "pre" || prev === "post" ? "all" : prev));
  }, []);

  const handleRegionChange = useCallback((next: RegionFilter) => {
    setRegionFilter(next);
    setSelectedArcId(null);
    if (next === "pre") setConsentFilter("pre_consent");
    else if (next === "post") setConsentFilter("post_reject");
    else if (next === "all") setConsentFilter("all");
  }, []);

  const selectDomain = useCallback((domain: string, mode: ViewMode = "sidebar") => {
    setActiveDomain(domain);
    setViewMode(mode);
    setSelectedArcId(null);
  }, []);

  const clearDomain = useCallback(() => {
    setActiveDomain(null);
    setViewMode("collapsed");
    setSelectedArcId(null);
  }, []);

  const runScan = useCallback(
    async (domainOverride?: string, urlOverride?: string) => {
      const target = domainOverride ?? activeDomain;
      if (!target) return;
      const note = (message: string) =>
        setScan((prev) => ({ running: true, message, log: [...prev.log, message].slice(-6) }));
      const attempt = async (url: string) => {
        const { runId } = await startDomainScan(url);
        await followRun(runId, (event) => {
          note(event.message);
          if (
            event.stage.startsWith("stored:") ||
            event.stage.startsWith("gleif:") ||
            event.finished
          ) {
            void queryClient.invalidateQueries({ queryKey: ["analytics"] });
          }
        });
      };
      const stored = () =>
        fetchApiJson<DomainDossier>(`/analytics/domains/${encodeURIComponent(target)}/map`).then(
          () => true,
          () => false,
        );

      setScan({ running: true, message: "Queuing a live browser scan", log: [] });
      try {
        const first = urlOverride ?? `https://${target}`;
        await attempt(first);
        // Some sites only answer on www: retry there once before giving up.
        if (!(await stored()) && !new URL(first).hostname.startsWith("www.")) {
          note(`Nothing stored for ${target}, retrying on www.${target}`);
          await attempt(`https://www.${target}`);
        }
        await queryClient.invalidateQueries({ queryKey: ["analytics"] });
        if (await stored()) {
          setScan({ running: false, message: null, log: [] });
        } else {
          setScan((prev) => ({
            ...prev,
            running: false,
            message:
              "The scan finished but nothing could be measured. The site may block automated browsers or be unreachable.",
          }));
        }
      } catch (err) {
        setScan((prev) => ({
          ...prev,
          running: false,
          message:
            err instanceof ApiRequestError
              ? err.status === 401
                ? "Sign in to run a scan."
                : err.message
              : "Could not reach the scan service.",
        }));
      } finally {
        void queryClient.invalidateQueries({ queryKey: ["scan-quota"] });
      }
    },
    [activeDomain, queryClient],
  );

  // A site typed into search that has never been measured is scanned straight away, so the
  // globe can draw it as soon as the pipeline stores it.
  const pendingScanRef = useRef<{ domain: string; url: string } | null>(null);
  const traceSite = useCallback(
    (site: { domain: string; url: string }, mode: ViewMode = "sidebar") => {
      pendingScanRef.current = site;
      setActiveDomain(site.domain);
      setViewMode(mode);
      setSelectedArcId(null);
    },
    [],
  );
  useEffect(() => {
    const pending = pendingScanRef.current;
    if (!pending || pending.domain !== activeDomain || dossierQuery.isLoading) return;
    if (dossierQuery.error !== "not_found") {
      if (dossierQuery.data?.domain === pending.domain || dossierQuery.error) {
        pendingScanRef.current = null;
      }
      return;
    }
    pendingScanRef.current = null;
    if (scanAccess !== "trial_used" && !scan.running) void runScan(pending.domain, pending.url);
  }, [
    activeDomain,
    dossierQuery.isLoading,
    dossierQuery.error,
    dossierQuery.data,
    scanAccess,
    scan.running,
    runScan,
  ]);

  const exportJsonReport = useCallback(() => {
    if (!dossier) return;
    const payload = { exportedAt: new Date().toISOString(), dossier };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `egressmap-${dossier.domain}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }, [dossier]);

  return {
    viewMode,
    setViewMode,
    activeDomain,
    selectDomain,
    traceSite,
    clearDomain,
    consentFilter,
    setConsentFilter: handleConsentChange,
    regionFilter,
    setRegionFilter: handleRegionChange,
    selectedArcId,
    setSelectedArcId,
    selectedArc,
    showAllOwnerLegs,
    setShowAllOwnerLegs,
    watchlist,
    scannedWatchlist,
    watchlistLoading: domainsQuery.isLoading,
    activeWatchlistRow,
    dossier,
    dossierQuery,
    allCount: combinedArcs.length,
    preCount: preArcs.length,
    postCount: postArcs.length,
    visibleGlobeArcs,
    filteredRows,
    persistingHosts,
    jurisdictionSplit,
    trafficSummary,
    scan,
    scanAccess,
    runScan,
    exportJsonReport,
    prefetchDomain,
  };
}
