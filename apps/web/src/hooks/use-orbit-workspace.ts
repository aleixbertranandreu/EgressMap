"use client";

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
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
export type ConsentFilter = ScanPhase;
export type RegionFilter = "all" | "pre" | "post" | "non_eu";
export type ScanAccess = "member" | "free_trial" | "trial_used";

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

export function normalizeDomain(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    if (!parsed.hostname?.includes(".")) return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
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
  const [consentFilter, setConsentFilter] = useState<ConsentFilter>("pre_consent");
  const [regionFilter, setRegionFilter] = useState<RegionFilter>("all");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
  const [showAllOwnerLegs, setShowAllOwnerLegs] = useState(false);
  const [scan, setScan] = useState<{ running: boolean; message: string | null }>({
    running: false,
    message: null,
  });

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

  // Listen for TopNav `Analytics` trigger on `/` to slide open the sidebar selector without reloading
  useEffect(() => {
    if (typeof window === "undefined") return;
    const onOpenWatchlist = () => {
      setActiveDomain(null);
      setSelectedArcId(null);
      setViewMode("sidebar");
    };
    const onSelectEvent = (event: Event) => {
      const custom = event as CustomEvent<{ domain: string; mode?: ViewMode }>;
      if (custom.detail?.domain) {
        setActiveDomain(custom.detail.domain);
        setSelectedArcId(null);
        setViewMode(custom.detail.mode ?? "sidebar");
      }
    };
    window.addEventListener("egressmap:open-watchlist", onOpenWatchlist);
    window.addEventListener("egressmap:select-domain", onSelectEvent);
    return () => {
      window.removeEventListener("egressmap:open-watchlist", onOpenWatchlist);
      window.removeEventListener("egressmap:select-domain", onSelectEvent);
    };
  }, []);

  // Keep URL query synchronized cleanly via replaceState (0 Next.js route remounts!)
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
    setConsentFilter("pre_consent");
    setRegionFilter("all");
    setSelectedArcId(null);
    setScan({ running: false, message: null });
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

  const activeWatchlistRow = useMemo(
    () => (activeDomain ? (watchlist.find((r) => r.domain === activeDomain) ?? null) : null),
    [watchlist, activeDomain],
  );

  const allArcs = dossier?.arcs ?? [];
  const preArcs = useMemo(() => allArcs.filter((arc) => arc.phase === "pre_consent"), [allArcs]);
  const postArcs = useMemo(() => allArcs.filter((arc) => arc.phase === "post_reject"), [allArcs]);

  const visibleGlobeArcs = useMemo(
    () => (consentFilter === "pre_consent" ? preArcs : postArcs),
    [consentFilter, preArcs, postArcs],
  );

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
      if (role === "analytics_tracker") {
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
        label: "Analytics & Trackers",
        requests: buckets.analytics.requests,
        endpoints: buckets.analytics.endpoints,
        sharePct: Math.round((100 * buckets.analytics.requests) / totalReqs),
        barClass: "bg-amber-ink",
      },
      {
        key: "cdn",
        label: "CDN & Static Edge",
        requests: buckets.cdn.requests,
        endpoints: buckets.cdn.endpoints,
        sharePct: Math.round((100 * buckets.cdn.requests) / totalReqs),
        barClass: "bg-cobalt-ink",
      },
      {
        key: "hosting",
        label: "Hosting & First-Party",
        requests: buckets.hosting.requests,
        endpoints: buckets.hosting.endpoints,
        sharePct: Math.round((100 * buckets.hosting.requests) / totalReqs),
        barClass: "bg-eu-ink",
      },
      {
        key: "other",
        label: "Other Services",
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
    if (next === "post") setConsentFilter("post_reject");
  }, []);

  const selectDomain = useCallback((domain: string, mode: ViewMode = "sidebar") => {
    setActiveDomain(domain);
    setViewMode(mode);
    setSelectedArcId(null);
  }, []);

  const clearDomain = useCallback(() => {
    setActiveDomain(null);
    setSelectedArcId(null);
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

  const runScan = useCallback(
    async (domainOverride?: string) => {
      const target = domainOverride ?? activeDomain;
      if (!target) return;
      setScan({ running: true, message: "Queuing live browser scan…" });
      try {
        const { runId } = await startDomainScan(`https://${target}`);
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
        void queryClient.invalidateQueries({ queryKey: ["scan-quota"] });
      }
    },
    [activeDomain, queryClient],
  );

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
    watchlistLoading: domainsQuery.isLoading,
    activeWatchlistRow,
    dossier,
    dossierQuery,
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
