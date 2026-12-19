"use client";

import { useQueryClient } from "@tanstack/react-query";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { DataNotice, FreshnessNotice } from "@/components/ui/data-state";
import { GradeBadge } from "@/components/ui/grade-scale";
import { fetchApiJson } from "@/lib/api/client";
import {
  useAnalyticsDomains,
  useAnalyticsSummary,
  useAnalyticsTrends,
  useAnycastGap,
} from "@/lib/api/hooks";
import { GRADE_META, GRADES, type SovereigntyGrade, scoreToGrade } from "@/lib/grades";
import type { DomainDossier, DomainSummaryRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const AnycastGapChart = dynamic(
  () => import("@/components/analytics/anycast-gap-chart").then((mod) => mod.AnycastGapChart),
  { ssr: false, loading: () => <ChartEmpty loading /> },
);

const TrendsChart = dynamic(
  () => import("@/components/analytics/trends-chart").then((mod) => mod.TrendsChart),
  { ssr: false, loading: () => <ChartEmpty loading /> },
);

type SortKey = "score_desc" | "score_asc" | "third_parties" | "persisting";
type QuickPreset = "all" | "top_eu" | "leaks" | "cloud_act";

export function DashboardWorkbench() {
  const queryClient = useQueryClient();
  const summaryQuery = useAnalyticsSummary();
  const domainsQuery = useAnalyticsDomains(100);
  const gapQuery = useAnycastGap();
  const trendsQuery = useAnalyticsTrends();

  const [preset, setPreset] = useState<QuickPreset>("all");
  const [search, setSearch] = useState("");
  const [sectorFilter, setSectorFilter] = useState("ALL");
  const [gradeFilter, setGradeFilter] = useState<SovereigntyGrade | "ALL">("ALL");
  const [sortBy, setSortBy] = useState<SortKey>("score_desc");
  const [compareDomains, setCompareDomains] = useState<string[]>([]);

  const rows = domainsQuery.data ?? [];

  const prefetchDomain = useCallback(
    (domain: string) => {
      void queryClient.prefetchQuery({
        queryKey: ["analytics", "domain-map", domain],
        queryFn: () =>
          fetchApiJson<DomainDossier>(`/analytics/domains/${encodeURIComponent(domain)}/map`),
        staleTime: 60_000,
      });
    },
    [queryClient],
  );

  const sectors = useMemo(() => {
    const unique = new Set(rows.map((row) => row.sector));
    return ["ALL", ...Array.from(unique).sort()];
  }, [rows]);

  const rankedByScore = useMemo(
    () =>
      [...rows]
        .filter((row) => row.score !== null)
        .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.domain.localeCompare(b.domain)),
    [rows],
  );

  const globalRankMap = useMemo(() => {
    const map = new Map<string, number>();
    rankedByScore.forEach((row, index) => {
      map.set(row.domain, index + 1);
    });
    return map;
  }, [rankedByScore]);

  const presetCounts = useMemo(() => {
    let topEu = 0;
    let leaks = 0;
    let cloudAct = 0;
    for (const row of rows) {
      if (row.score !== null && row.score >= 70) topEu += 1;
      if (row.postRejectPersisting !== null && row.postRejectPersisting > 0) leaks += 1;
      if (row.cloudActExposed) cloudAct += 1;
    }
    return { all: rows.length, top_eu: topEu, leaks, cloud_act: cloudAct };
  }, [rows]);

  const filteredLeaderboard = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((row) => {
      if (preset === "top_eu" && (row.score === null || row.score < 70)) return false;
      if (
        preset === "leaks" &&
        (row.postRejectPersisting === null || row.postRejectPersisting <= 0)
      ) {
        return false;
      }
      if (preset === "cloud_act" && !row.cloudActExposed) return false;
      if (sectorFilter !== "ALL" && row.sector !== sectorFilter) return false;
      if (gradeFilter !== "ALL" && row.grade !== gradeFilter) return false;
      if (q && !row.domain.toLowerCase().includes(q) && !row.sector.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });

    return [...list].sort((a, b) => {
      if (sortBy === "score_desc") {
        return (b.score ?? -1) - (a.score ?? -1) || a.domain.localeCompare(b.domain);
      }
      if (sortBy === "score_asc") {
        return (a.score ?? 999) - (b.score ?? 999) || a.domain.localeCompare(b.domain);
      }
      if (sortBy === "third_parties") {
        return b.preConsentThirdParties - a.preConsentThirdParties;
      }
      return (b.postRejectPersisting ?? -1) - (a.postRejectPersisting ?? -1);
    });
  }, [rows, preset, search, sectorFilter, gradeFilter, sortBy]);

  const comparedRows = useMemo(
    () =>
      compareDomains
        .map((domain) => rows.find((r) => r.domain === domain))
        .filter((row): row is DomainSummaryRow => Boolean(row)),
    [compareDomains, rows],
  );

  function toggleCompare(domain: string) {
    setCompareDomains((prev) => {
      if (prev.includes(domain)) return prev.filter((d) => d !== domain);
      if (prev.length >= 2) return [prev[1] as string, domain];
      return [...prev, domain];
    });
  }

  function exportCsv() {
    const header = [
      "rank",
      "domain",
      "sector",
      "score",
      "grade",
      "pre_consent_3p",
      "post_reject_persisting",
      "physical_eu_pct",
      "legal_eu_pct",
      "cloud_act_exposed",
    ];
    const lines = [
      header.join(","),
      ...filteredLeaderboard.map((r, idx) =>
        [
          idx + 1,
          r.domain,
          r.sector,
          r.score ?? "",
          r.grade ?? "",
          r.preConsentThirdParties,
          r.postRejectPersisting ?? "",
          r.physicalEuPct ?? "",
          r.legalEuPct ?? "",
          r.cloudActExposed,
        ].join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "egressmap-leaderboard.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  const summary = summaryQuery.data;
  if (summaryQuery.isLoading) {
    return (
      <DashboardShell>
        <DataNotice kind="loading" title="Loading sovereignty rankings" />
      </DashboardShell>
    );
  }
  if (summaryQuery.error || !summary) {
    return (
      <DashboardShell>
        <DataNotice
          kind="offline"
          title="Analytics unavailable"
          action={<RetryButton onClick={summaryQuery.refetch} />}
        >
          The EgressMap API did not answer. Nothing is shown rather than stale or invented figures.
        </DataNotice>
      </DashboardShell>
    );
  }
  if (summary.scannedDomains === 0) {
    return (
      <DashboardShell>
        <DataNotice
          kind="empty"
          title="No sites scanned yet"
          action={
            <Link
              href="/admin"
              className="inline-flex rounded-[8px] bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas transition-opacity hover:opacity-85"
            >
              Open admin console
            </Link>
          }
        >
          {summary.totalDomains} sites are on the watchlist. Every figure here is measured from a
          real browser scan, so the rankings fill in as soon as the first scan completes.
        </DataNotice>
      </DashboardShell>
    );
  }

  const avgGrade = summary.avgScore === null ? null : scoreToGrade(summary.avgScore);
  const avgGradeMeta = avgGrade ? GRADE_META[avgGrade] : null;
  const topSite = rankedByScore[0] ?? null;
  const bottomSite = rankedByScore.at(-1) ?? null;

  return (
    <main className="min-h-[calc(100dvh-48px)] bg-canvas text-body">
      <div className="mx-auto max-w-[1440px]">
        {/* TOP 3-COLUMN SPOTLIGHT: #1 Leader | Watchlist Pulse | Most Exposed */}
        <section className="grid divide-y divide-border border-b border-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {/* Col 1: #1 Most Sovereign */}
          <div className="flex flex-col justify-between gap-4 px-6 py-7 lg:px-8">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[11px] font-medium text-eu-ink">
                  #01 MOST SOVEREIGN
                </span>
                {topSite?.sector ? (
                  <span className="text-[11px] text-muted">{topSite.sector}</span>
                ) : null}
              </div>

              {topSite ? (
                <>
                  <div className="flex items-baseline justify-between gap-3">
                    <Link
                      href={`/?domain=${encodeURIComponent(topSite.domain)}&mode=sidebar`}
                      onMouseEnter={() => prefetchDomain(topSite.domain)}
                      className="truncate font-mono text-xl font-semibold tracking-[-0.02em] text-ink hover:text-cobalt-ink hover:underline"
                    >
                      {topSite.domain}
                    </Link>
                    <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-2xl font-semibold text-ink">{topSite.score}</span>
                      <span className="text-xs text-muted">/100</span>
                      {topSite.grade ? (
                        <GradeBadge grade={topSite.grade} className="text-base" />
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted tabular-nums">
                    <span>
                      Phys EU{" "}
                      <strong className="text-cobalt-ink">{topSite.physicalEuPct ?? "—"}%</strong>
                    </span>
                    <span>
                      Legal EU <strong className="text-eu-ink">{topSite.legalEuPct ?? "—"}%</strong>
                    </span>
                    <span>{topSite.preConsentThirdParties} pre-3P</span>
                  </div>
                </>
              ) : null}
            </div>

            {topSite ? (
              <div className="flex items-center gap-4 border-t border-border pt-3.5 text-xs">
                <Link
                  href={`/?domain=${encodeURIComponent(topSite.domain)}&mode=sidebar`}
                  onMouseEnter={() => prefetchDomain(topSite.domain)}
                  className="font-medium text-cobalt-ink hover:underline"
                >
                  Launch on Orbit →
                </Link>
                <Link
                  href={`/?domain=${encodeURIComponent(topSite.domain)}&mode=expanded`}
                  onMouseEnter={() => prefetchDomain(topSite.domain)}
                  className="text-muted hover:text-ink hover:underline"
                >
                  Full trail
                </Link>
              </div>
            ) : null}
          </div>

          {/* Col 2: Watchlist Sovereignty Pulse */}
          <div className="flex flex-col justify-between gap-4 px-6 py-7 lg:px-8">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs text-muted">
                <span>Watchlist Average</span>
                <FreshnessNotice meta={summary} />
              </div>

              <div className="flex items-baseline justify-between gap-4">
                {avgGrade && avgGradeMeta ? (
                  <>
                    <div className="flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-3xl leading-none font-semibold tracking-[-0.03em] text-ink">
                        {summary.avgScore}
                      </span>
                      <span className="text-xs text-muted">/ 100 avg</span>
                    </div>
                    <span
                      className={cn(
                        "rounded-[6px] border border-border-strong bg-subtle px-2.5 py-1 font-mono text-[11px] font-semibold",
                        avgGradeMeta.textClass,
                      )}
                    >
                      GRADE {avgGrade} · {avgGradeMeta.label}
                    </span>
                  </>
                ) : (
                  <span className="text-sm text-muted">Not graded yet</span>
                )}
              </div>

              <div className="space-y-2 pt-1">
                <div className="flex h-2 w-full overflow-hidden rounded-[2px] bg-subtle">
                  <div
                    style={{ width: `${summary.euSovereignPct ?? 0}%` }}
                    className="h-full bg-eu-ink"
                  />
                  <div
                    style={{ width: `${summary.anycastIllusionPct ?? 0}%` }}
                    className="h-full bg-amber-ink"
                  />
                  <div
                    style={{ width: `${summary.euEdgeUnconfirmedPct ?? 0}%` }}
                    className="h-full bg-cobalt-ink"
                  />
                  <div
                    style={{ width: `${summary.nonEuDirectPct ?? 0}%` }}
                    className="h-full bg-crimson-ink"
                  />
                </div>
                <div className="grid grid-cols-4 gap-2 font-mono text-[11px] tabular-nums">
                  <span>
                    <strong className="text-eu-ink">{summary.euSovereignPct ?? "—"}%</strong>{" "}
                    <span className="font-sans text-[10px] text-muted">EU</span>
                  </span>
                  <span>
                    <strong className="text-amber-ink">{summary.anycastIllusionPct ?? "—"}%</strong>{" "}
                    <span className="font-sans text-[10px] text-muted">Edge</span>
                  </span>
                  <span>
                    <strong className="text-cobalt-ink">
                      {summary.euEdgeUnconfirmedPct ?? "—"}%
                    </strong>{" "}
                    <span className="font-sans text-[10px] text-muted">Unconf</span>
                  </span>
                  <span>
                    <strong className="text-crimson-ink">{summary.nonEuDirectPct ?? "—"}%</strong>{" "}
                    <span className="font-sans text-[10px] text-muted">Non-EU</span>
                  </span>
                </div>
              </div>
            </div>

            <p className="border-t border-border pt-3.5 text-xs text-muted">
              <span className="font-mono text-ink tabular-nums">{summary.scannedDomains}</span> of{" "}
              <span className="font-mono text-ink tabular-nums">{summary.totalDomains}</span>{" "}
              monitored domains measured via live Playwright probes.
            </p>
          </div>

          {/* Col 3: Most Exposed */}
          <div className="flex flex-col justify-between gap-4 px-6 py-7 lg:px-8">
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 text-xs">
                <span className="font-mono text-[11px] font-medium text-crimson-ink">
                  MOST EXPOSED
                </span>
                {bottomSite?.sector ? (
                  <span className="text-[11px] text-muted">{bottomSite.sector}</span>
                ) : null}
              </div>

              {bottomSite && bottomSite.domain !== topSite?.domain ? (
                <>
                  <div className="flex items-baseline justify-between gap-3">
                    <Link
                      href={`/?domain=${encodeURIComponent(bottomSite.domain)}&mode=sidebar`}
                      onMouseEnter={() => prefetchDomain(bottomSite.domain)}
                      className="truncate font-mono text-xl font-semibold tracking-[-0.02em] text-ink hover:text-cobalt-ink hover:underline"
                    >
                      {bottomSite.domain}
                    </Link>
                    <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-2xl font-semibold text-ink">{bottomSite.score}</span>
                      <span className="text-xs text-muted">/100</span>
                      {bottomSite.grade ? (
                        <GradeBadge grade={bottomSite.grade} className="text-base" />
                      ) : null}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1 font-mono text-[11px] text-muted tabular-nums">
                    <span>{bottomSite.preConsentThirdParties} pre-3P</span>
                    {bottomSite.postRejectPersisting !== null ? (
                      <span className="text-amber-ink">
                        {bottomSite.postRejectPersisting} persist after Reject
                      </span>
                    ) : null}
                    <span>
                      Legal EU{" "}
                      <strong className="text-crimson-ink">{bottomSite.legalEuPct ?? "—"}%</strong>
                    </span>
                  </div>
                </>
              ) : (
                <p className="text-xs text-muted">Scan more domains to compare extremes.</p>
              )}
            </div>

            {bottomSite && bottomSite.domain !== topSite?.domain ? (
              <div className="flex items-center gap-4 border-t border-border pt-3.5 text-xs">
                <Link
                  href={`/?domain=${encodeURIComponent(bottomSite.domain)}&mode=sidebar`}
                  onMouseEnter={() => prefetchDomain(bottomSite.domain)}
                  className="font-medium text-amber-ink hover:underline"
                >
                  Inspect on Orbit →
                </Link>
                {topSite ? (
                  <button
                    type="button"
                    onClick={() => setCompareDomains([topSite.domain, bottomSite.domain])}
                    className="cursor-pointer text-muted hover:text-ink hover:underline"
                  >
                    Compare #1 vs last
                  </button>
                ) : null}
              </div>
            ) : null}
          </div>
        </section>

        {/* INTERACTIVE HEAD-TO-HEAD COMPARATOR (shown when 1-2 domains are selected for comparison) */}
        {comparedRows.length > 0 ? (
          <section className="border-b border-border bg-subtle/45 px-6 py-5 lg:px-8">
            <div className="mb-3 flex items-center justify-between gap-4">
              <p className="font-mono text-xs font-semibold text-ink">
                HEAD-TO-HEAD COMPARISON
                {comparedRows.length === 1 ? (
                  <span className="ml-2 font-sans font-normal text-muted">
                    — select one more site below to compare side by side
                  </span>
                ) : null}
              </p>
              <button
                type="button"
                onClick={() => setCompareDomains([])}
                className="cursor-pointer text-xs text-muted hover:text-ink"
              >
                Clear
              </button>
            </div>

            <div className="grid gap-4 md:grid-cols-2">
              {comparedRows.map((site) => (
                <div
                  key={site.domain}
                  className="flex flex-col gap-3 rounded-[8px] border border-border-strong bg-canvas p-4"
                >
                  <div className="flex items-baseline justify-between gap-3">
                    <div className="min-w-0">
                      <span className="block truncate font-mono text-sm font-semibold text-ink">
                        {site.domain}
                      </span>
                      <span className="text-[11px] text-muted">{site.sector}</span>
                    </div>
                    <div className="flex items-baseline gap-2 font-mono tabular-nums">
                      <span className="text-xl font-semibold text-ink">{site.score ?? "—"}</span>
                      {site.grade ? <GradeBadge grade={site.grade} /> : null}
                    </div>
                  </div>

                  <div className="grid grid-cols-4 gap-3 border-t border-border pt-3 font-mono text-xs tabular-nums">
                    <div>
                      <span className="block font-sans text-[10.5px] text-muted">Pre-3P</span>
                      <span className="text-ink">{site.preConsentThirdParties}</span>
                    </div>
                    <div>
                      <span className="block font-sans text-[10.5px] text-muted">After Reject</span>
                      <span
                        className={
                          site.postRejectPersisting && site.postRejectPersisting > 0
                            ? "text-amber-ink"
                            : "text-eu-ink"
                        }
                      >
                        {site.postRejectPersisting ?? "n/a"}
                      </span>
                    </div>
                    <div>
                      <span className="block font-sans text-[10.5px] text-muted">Phys EU</span>
                      <span className="text-cobalt-ink">{site.physicalEuPct ?? "—"}%</span>
                    </div>
                    <div>
                      <span className="block font-sans text-[10.5px] text-muted">Legal EU</span>
                      <span className="text-eu-ink">{site.legalEuPct ?? "—"}%</span>
                    </div>
                  </div>

                  <div className="flex items-center justify-end gap-4 border-t border-border pt-2.5 text-xs">
                    <Link
                      href={`/?domain=${encodeURIComponent(site.domain)}&mode=sidebar`}
                      className="text-cobalt-ink hover:underline"
                    >
                      Open on Orbit →
                    </Link>
                    <Link
                      href={`/?domain=${encodeURIComponent(site.domain)}&mode=expanded`}
                      className="text-muted hover:text-ink hover:underline"
                    >
                      Full trail
                    </Link>
                  </div>
                </div>
              ))}
            </div>
          </section>
        ) : null}

        {/* PRIMARY INTERACTIVE RANKINGS TABLE */}
        <section className="border-b border-border px-6 py-7 lg:px-8">
          <div className="space-y-4 pb-5">
            <div className="flex flex-wrap items-center justify-between gap-4">
              <div>
                <div className="flex items-baseline gap-2.5">
                  <h1 className="text-base font-semibold tracking-[-0.02em] text-ink">
                    Preloaded Domain Rankings
                  </h1>
                  <span className="font-mono text-xs text-muted tabular-nums">
                    {filteredLeaderboard.length} of {rows.length}
                  </span>
                </div>
                <p className="mt-1 text-xs text-muted">
                  Click any domain to launch its live egress arcs on the 3D globe, or pick two sites
                  to compare head-to-head.
                </p>
              </div>

              <button
                type="button"
                onClick={exportCsv}
                className="cursor-pointer rounded-[8px] border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
              >
                Export CSV
              </button>
            </div>

            {/* Clean two-row filter toolbar so nothing crowds or wraps awkwardly */}
            <div className="flex flex-wrap items-center justify-between gap-4 border-y border-border py-3">
              <div className="flex flex-wrap items-center gap-2">
                {(
                  [
                    ["all", "All sites", presetCounts.all],
                    ["top_eu", "Top EU (A/B)", presetCounts.top_eu],
                    ["leaks", "Reject leaks", presetCounts.leaks],
                    ["cloud_act", "CLOUD Act", presetCounts.cloud_act],
                  ] as const
                ).map(([id, label, count]) => (
                  <button
                    key={id}
                    type="button"
                    onClick={() => setPreset(id)}
                    className={cn(
                      "cursor-pointer rounded-[6px] border px-2.5 py-1 text-xs font-medium transition-colors",
                      preset === id
                        ? "border-border-strong bg-subtle text-ink"
                        : "border-transparent text-muted hover:border-border hover:text-ink",
                    )}
                  >
                    {label}{" "}
                    <span className="ml-1 font-mono text-[11px] text-muted tabular-nums">
                      {count}
                    </span>
                  </button>
                ))}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 text-xs">
                <input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter domain or sector…"
                  aria-label="Filter ranked domains"
                  className="w-48 rounded-[8px] border border-border bg-subtle px-3 py-1.5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted focus:border-border-strong focus:outline-none"
                />

                <select
                  aria-label="Filter by sector"
                  value={sectorFilter}
                  onChange={(e) => setSectorFilter(e.target.value)}
                  className="rounded-[8px] border border-border bg-subtle px-2.5 py-1.5 text-xs text-ink focus:border-border-strong focus:outline-none"
                >
                  {sectors.map((sector) => (
                    <option key={sector} value={sector} className="bg-canvas text-ink">
                      {sector === "ALL" ? "All sectors" : sector}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Filter by grade"
                  value={gradeFilter}
                  onChange={(e) => setGradeFilter(e.target.value as SovereigntyGrade | "ALL")}
                  className="rounded-[8px] border border-border bg-subtle px-2.5 py-1.5 font-mono text-xs text-ink focus:border-border-strong focus:outline-none"
                >
                  <option value="ALL" className="bg-canvas text-ink">
                    All grades
                  </option>
                  {GRADES.map((g) => (
                    <option key={g} value={g} className="bg-canvas text-ink">
                      Grade {g}
                    </option>
                  ))}
                </select>

                <select
                  aria-label="Sort leaderboard"
                  value={sortBy}
                  onChange={(e) => setSortBy(e.target.value as SortKey)}
                  className="rounded-[8px] border border-border bg-subtle px-2.5 py-1.5 text-xs text-ink focus:border-border-strong focus:outline-none"
                >
                  <option value="score_desc" className="bg-canvas text-ink">
                    Highest score first
                  </option>
                  <option value="score_asc" className="bg-canvas text-ink">
                    Lowest score first
                  </option>
                  <option value="third_parties" className="bg-canvas text-ink">
                    Most 3P trackers
                  </option>
                  <option value="persisting" className="bg-canvas text-ink">
                    Most post-reject leaks
                  </option>
                </select>
              </div>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] text-muted">
                  <th className="py-2.5 pr-3 font-medium">Rank</th>
                  <th className="px-3 py-2.5 font-medium">Domain</th>
                  <th className="px-3 py-2.5 font-medium">Sovereignty Score</th>
                  <th className="px-3 py-2.5 text-right font-medium">Pre-3P</th>
                  <th className="px-3 py-2.5 text-right font-medium">After Reject</th>
                  <th className="px-3 py-2.5 text-right font-medium">Physical vs Legal EU</th>
                  <th className="px-3 py-2.5 font-medium">Exposure</th>
                  <th className="py-2.5 pl-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredLeaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-xs text-muted">
                      No domains match the active filters.
                    </td>
                  </tr>
                ) : (
                  filteredLeaderboard.map((row) => {
                    const rank = globalRankMap.get(row.domain);
                    const scoreVal = row.score ?? 0;
                    const barClass =
                      scoreVal >= 70
                        ? "bg-eu-ink"
                        : scoreVal >= 55
                          ? "bg-amber-ink"
                          : "bg-crimson-ink";
                    const isCompared = compareDomains.includes(row.domain);

                    return (
                      <tr
                        key={row.domain}
                        onMouseEnter={() => prefetchDomain(row.domain)}
                        className={cn(
                          "transition-colors hover:bg-subtle/60",
                          isCompared && "bg-subtle/50",
                        )}
                      >
                        <td className="py-3.5 pr-3 font-mono text-[11px] tabular-nums">
                          <span
                            className={cn(
                              rank === 1
                                ? "font-semibold text-eu-ink"
                                : rank === 2 || rank === 3
                                  ? "font-semibold text-cobalt-ink"
                                  : "text-muted",
                            )}
                          >
                            {rank ? `#${String(rank).padStart(2, "0")}` : "—"}
                          </span>
                        </td>

                        <td className="px-3 py-3.5">
                          <Link
                            href={`/?domain=${encodeURIComponent(row.domain)}&mode=sidebar`}
                            className="block font-mono text-[13px] font-medium text-ink transition-colors hover:text-cobalt-ink hover:underline"
                          >
                            {row.domain}
                          </Link>
                          <span className="mt-0.5 block text-[11px] text-muted">
                            {row.sector}
                            {row.cmpName ? ` · ${row.cmpName}` : ""}
                          </span>
                        </td>

                        <td className="min-w-[170px] px-3 py-3.5">
                          {row.score !== null && row.grade ? (
                            <div className="flex items-center gap-3">
                              <div className="h-1.5 w-24 overflow-hidden rounded-[2px] bg-subtle">
                                <div
                                  style={{ width: `${row.score}%` }}
                                  className={cn("h-full", barClass)}
                                />
                              </div>
                              <span className="w-7 text-right font-mono text-ink tabular-nums">
                                {row.score}
                              </span>
                              <GradeBadge grade={row.grade} className="w-4 text-right" />
                            </div>
                          ) : (
                            <span className="font-mono text-muted">—</span>
                          )}
                        </td>

                        <td className="px-3 py-3.5 text-right font-mono text-body tabular-nums">
                          {row.preConsentThirdParties}
                        </td>

                        <td className="px-3 py-3.5 text-right font-mono text-[11px] whitespace-nowrap tabular-nums">
                          {row.postRejectPersisting === null ? (
                            <span className="text-muted">No banner</span>
                          ) : row.postRejectPersisting > 0 ? (
                            <span className="rounded-[4px] border border-amber-border bg-amber-bg px-2 py-0.5 text-amber-ink">
                              {row.postRejectPersisting} persist
                            </span>
                          ) : (
                            <span className="rounded-[4px] border border-eu-border bg-eu-bg px-2 py-0.5 text-eu-ink">
                              0 leaks
                            </span>
                          )}
                        </td>

                        <td className="px-3 py-3.5 text-right font-mono text-[11.5px] whitespace-nowrap tabular-nums">
                          <span className="text-cobalt-ink">
                            {row.physicalEuPct !== null ? `${row.physicalEuPct}%` : "—"}
                          </span>
                          <span className="mx-1.5 text-muted">/</span>
                          <span className="text-eu-ink">
                            {row.legalEuPct !== null ? `${row.legalEuPct}%` : "—"}
                          </span>
                        </td>

                        <td className="px-3 py-3.5 text-xs whitespace-nowrap">
                          {row.cloudActExposed ? (
                            <span className="font-medium text-amber-ink">CLOUD Act</span>
                          ) : (
                            <span className="text-muted">None confirmed</span>
                          )}
                        </td>

                        <td className="py-3.5 pl-3 text-right whitespace-nowrap">
                          <div className="inline-flex items-center gap-3 font-mono text-[11px]">
                            <button
                              type="button"
                              onClick={() => toggleCompare(row.domain)}
                              className={cn(
                                "cursor-pointer rounded-[4px] border px-2 py-0.5 transition-colors",
                                isCompared
                                  ? "border-cobalt-border bg-cobalt-bg text-cobalt-ink"
                                  : "border-border text-muted hover:border-border-strong hover:text-ink",
                              )}
                            >
                              {isCompared ? "Comparing" : "Compare"}
                            </button>
                            <Link
                              href={`/?domain=${encodeURIComponent(row.domain)}&mode=sidebar`}
                              className="text-cobalt-ink hover:underline"
                            >
                              Orbit
                            </Link>
                            <Link
                              href={`/?domain=${encodeURIComponent(row.domain)}&mode=expanded`}
                              className="text-muted hover:text-ink hover:underline"
                            >
                              Trail
                            </Link>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* LOWER 2-COLUMN ANALYTICAL CHARTS (Lazy-loaded via next/dynamic) */}
        <section className="grid divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <article className="px-6 py-8 lg:px-8">
            <h2 className="text-sm font-semibold text-ink">
              Physical EU edge vs. legal EU control
            </h2>
            <p className="mt-1 mb-6 text-xs text-muted">
              EEA datacenters (RIPEstat / edge PoP) compared with EEA ultimate corporate parents
              (GLEIF).
            </p>
            {gapQuery.data && gapQuery.data.points.length > 0 ? (
              <AnycastGapChart data={gapQuery.data.points} />
            ) : (
              <ChartEmpty loading={gapQuery.isLoading} />
            )}
          </article>

          <article className="px-6 py-8 lg:px-8">
            <h2 className="text-sm font-semibold text-ink">
              Sovereignty score &amp; pre-consent third parties
            </h2>
            <p className="mt-1 mb-6 text-xs text-muted">
              Daily averages across scheduled observatory scans.
            </p>
            {trendsQuery.data && trendsQuery.data.points.length > 1 ? (
              <TrendsChart data={trendsQuery.data.points} />
            ) : (
              <ChartEmpty
                loading={trendsQuery.isLoading}
                message="A trend needs at least two scan days. It builds up as scheduled scans run."
              />
            )}
          </article>
        </section>
      </div>
    </main>
  );
}

function DashboardShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-[calc(100dvh-48px)] bg-canvas">
      <div className="mx-auto max-w-[1080px] px-6 pt-16 pb-24">{children}</div>
    </main>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      className="cursor-pointer rounded-[8px] border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
    >
      Try again
    </button>
  );
}

function ChartEmpty({ loading, message }: { loading: boolean; message?: string }) {
  return (
    <p className="flex h-[280px] items-center justify-center border-y border-border px-6 text-center text-xs text-muted">
      {loading ? "Loading chart data…" : (message ?? "Not enough data yet.")}
    </p>
  );
}
