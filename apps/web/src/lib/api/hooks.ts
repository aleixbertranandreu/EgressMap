"use client";

import { keepPreviousData, type UseQueryResult, useQuery } from "@tanstack/react-query";
import { ApiRequestError, fetchApiJson } from "@/lib/api/client";
import { useAuthSession } from "@/lib/api/use-auth";
import type {
  AnalyticsSummary,
  AnycastGap,
  Concentration,
  DomainDossier,
  DomainSummaryRow,
  EtlRunRecord,
  HealthResponse,
  ScanQuota,
  Trends,
  UserRecord,
  ViewerLocation,
} from "@/lib/types";

/** What a screen needs to render an honest state: data, or why there is none. */
export interface ApiState<T> {
  data: T | undefined;
  isLoading: boolean;
  isFetching: boolean;
  /** `not_found` for 404s (e.g. a domain never scanned); `offline` when the API is unreachable. */
  error: "not_found" | "offline" | "error" | null;
  refetch: () => void;
}

function toState<T>(query: UseQueryResult<T, Error>): ApiState<T> {
  let error: ApiState<T>["error"] = null;
  if (query.error) {
    if (query.error instanceof ApiRequestError) {
      error = query.error.status === 404 ? "not_found" : "error";
    } else {
      error = "offline";
    }
  }
  return {
    data: query.data,
    isLoading: query.isLoading,
    isFetching: query.isFetching,
    error,
    refetch: () => void query.refetch(),
  };
}

interface UseApiOptions {
  enabled?: boolean;
  keepPrevious?: boolean;
  staleTime?: number;
}

function useApi<T>(
  queryKey: readonly unknown[],
  path: string,
  options: UseApiOptions = {},
): ApiState<T> {
  const { enabled = true, keepPrevious = false, staleTime = 60_000 } = options;
  return toState(
    useQuery<T, Error>({
      queryKey,
      queryFn: () => fetchApiJson<T>(path),
      staleTime,
      gcTime: 10 * 60_000,
      refetchOnWindowFocus: false,
      placeholderData: keepPrevious ? keepPreviousData : undefined,
      retry: (count, err) => !(err instanceof ApiRequestError) && count < 1,
      enabled,
    }),
  );
}

export const useAnalyticsSummary = () =>
  useApi<AnalyticsSummary>(["analytics", "summary"], "/analytics/summary");

export const useAnalyticsDomains = (limit = 100) =>
  useApi<DomainSummaryRow[]>(
    ["analytics", "domains", limit],
    `/analytics/domains?page=1&limit=${limit}`,
  );

export const useDomainDossier = (domain: string | null, options?: { keepPrevious?: boolean }) =>
  useApi<DomainDossier>(
    ["analytics", "domain-map", domain],
    `/analytics/domains/${encodeURIComponent(domain ?? "")}/map`,
    {
      enabled: domain !== null,
      keepPrevious: options?.keepPrevious ?? false,
    },
  );

export const useAnycastGap = () =>
  useApi<AnycastGap>(["analytics", "anycast-gap"], "/analytics/correlation/anycast-gap");

export const useConcentration = (phase: "pre_consent" | "post_reject" = "pre_consent") =>
  useApi<Concentration>(
    ["analytics", "concentration", phase],
    `/analytics/concentration?phase=${phase}&limit=12`,
    { keepPrevious: true },
  );

export const useAnalyticsTrends = () =>
  useApi<Trends>(["analytics", "trends"], "/analytics/trends");

export const useSystemHealth = () =>
  useApi<HealthResponse>(["system", "health"], "/health", { staleTime: 15_000 });

export const useEtlHistory = (source: "ripestat" | "gleif") =>
  useApi<EtlRunRecord[]>(["etl", "history", source], `/etl/${source}/history`, {
    staleTime: 15_000,
  });

export const useUsersList = () =>
  useApi<UserRecord[]>(["admin", "users"], "/users?page=1&limit=25", { staleTime: 30_000 });

/**
 * How many scans the caller may still run. Keyed by the signed-in user so it refetches on
 * login/logout. `undefined` while loading or if the API is unreachable: the server still decides.
 */
export function useScanQuota(): ApiState<ScanQuota> {
  const session = useAuthSession();
  return useApi<ScanQuota>(["scan-quota", session?.userId ?? "guest"], "/analytics/scan/quota", {
    staleTime: 15_000,
  });
}

export const useViewerLocation = () =>
  useApi<ViewerLocation>(["analytics", "viewer"], "/analytics/viewer", {
    staleTime: 10 * 60_000,
  });
