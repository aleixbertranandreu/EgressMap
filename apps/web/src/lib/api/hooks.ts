"use client";

import { useQuery } from "@tanstack/react-query";
import { fetchApiJson } from "@/lib/api/client";
import {
  getPreviewDossier,
  PREVIEW_ANYCAST_GAP,
  PREVIEW_DOMAINS,
  PREVIEW_ETL_HISTORY,
  PREVIEW_HEALTH,
  PREVIEW_SUMMARY,
  PREVIEW_TRENDS,
  PREVIEW_USERS,
} from "@/lib/api/preview-data";
import type {
  AnalyticsSummary,
  AnycastGapPoint,
  DomainDossier,
  DomainSummaryRow,
  EtlRunRecord,
  HealthResponse,
  TrendPoint,
  UserRecord,
} from "@/lib/types";

interface ApiQueryResult<T> {
  data: T;
  isPreview: boolean;
  isLoading: boolean;
}

function useApiWithPreview<T>(
  queryKey: readonly unknown[],
  path: string,
  fallback: T,
): ApiQueryResult<T> {
  const query = useQuery({
    queryKey,
    queryFn: async (): Promise<{ data: T; isPreview: boolean }> => {
      try {
        const live = await fetchApiJson<T>(path);
        return { data: live, isPreview: false };
      } catch {
        return { data: fallback, isPreview: true };
      }
    },
    staleTime: 30_000,
    retry: false,
  });

  return {
    data: query.data?.data ?? fallback,
    isPreview: query.data?.isPreview ?? true,
    isLoading: query.isLoading,
  };
}

export function useAnalyticsSummary() {
  return useApiWithPreview<AnalyticsSummary>(
    ["analytics", "summary"],
    "/analytics/summary",
    PREVIEW_SUMMARY,
  );
}

export function useAnalyticsDomains() {
  return useApiWithPreview<DomainSummaryRow[]>(
    ["analytics", "domains"],
    "/analytics/domains?page=1&limit=25",
    PREVIEW_DOMAINS,
  );
}

export function useDomainDossier(domain: string) {
  return useApiWithPreview<DomainDossier>(
    ["analytics", "domain-map", domain],
    `/analytics/domains/${encodeURIComponent(domain)}/map`,
    getPreviewDossier(domain),
  );
}

export function useAnycastGap() {
  return useApiWithPreview<AnycastGapPoint[]>(
    ["analytics", "anycast-gap"],
    "/analytics/correlation/anycast-gap",
    PREVIEW_ANYCAST_GAP,
  );
}

export function useAnalyticsTrends() {
  return useApiWithPreview<TrendPoint[]>(
    ["analytics", "trends"],
    "/analytics/trends",
    PREVIEW_TRENDS,
  );
}

export function useSystemHealth() {
  return useApiWithPreview<HealthResponse>(["system", "health"], "/health", PREVIEW_HEALTH);
}

export function useEtlHistory(source: "ripestat" | "gleif") {
  return useApiWithPreview<EtlRunRecord[]>(
    ["etl", "history", source],
    `/etl/${source}/history`,
    PREVIEW_ETL_HISTORY.filter((r) => r.source === source),
  );
}

export function useUsersList() {
  return useApiWithPreview<UserRecord[]>(
    ["admin", "users"],
    "/users?page=1&limit=25",
    PREVIEW_USERS,
  );
}
