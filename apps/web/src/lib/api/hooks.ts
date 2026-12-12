"use client";

import { type UseQueryResult, useQuery } from "@tanstack/react-query";
import { ApiRequestError, fetchApiJson } from "@/lib/api/client";
import type {
  AnalyticsSummary,
  AnycastGap,
  DomainDossier,
  DomainSummaryRow,
  EtlRunRecord,
  HealthResponse,
  Trends,
  UserRecord,
} from "@/lib/types";

/** What a screen needs to render an honest state: data, or why there is none. */
export interface ApiState<T> {
  data: T | undefined;
  isLoading: boolean;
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
    error,
    refetch: () => void query.refetch(),
  };
}

function useApi<T>(queryKey: readonly unknown[], path: string, enabled = true): ApiState<T> {
  return toState(
    useQuery<T, Error>({
      queryKey,
      queryFn: () => fetchApiJson<T>(path),
      staleTime: 30_000,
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

export const useDomainDossier = (domain: string | null) =>
  useApi<DomainDossier>(
    ["analytics", "domain-map", domain],
    `/analytics/domains/${encodeURIComponent(domain ?? "")}/map`,
    domain !== null,
  );

export const useAnycastGap = () =>
  useApi<AnycastGap>(["analytics", "anycast-gap"], "/analytics/correlation/anycast-gap");

export const useAnalyticsTrends = () =>
  useApi<Trends>(["analytics", "trends"], "/analytics/trends");

export const useSystemHealth = () => useApi<HealthResponse>(["system", "health"], "/health");

export const useEtlHistory = (source: "ripestat" | "gleif") =>
  useApi<EtlRunRecord[]>(["etl", "history", source], `/etl/${source}/history`);

export const useUsersList = () =>
  useApi<UserRecord[]>(["admin", "users"], "/users?page=1&limit=25");
