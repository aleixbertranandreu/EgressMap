"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { AnycastGapChart } from "@/components/analytics/anycast-gap-chart";
import { TrendsChart } from "@/components/analytics/trends-chart";
import { DataNotice, FreshnessNotice } from "@/components/ui/data-state";
import { GradeBadge } from "@/components/ui/grade-scale";
import {
  useAnalyticsDomains,
  useAnalyticsSummary,
  useAnalyticsTrends,
  useAnycastGap,
} from "@/lib/api/hooks";
import { GRADE_META, GRADES, type SovereigntyGrade, scoreToGrade } from "@/lib/grades";
import { cn } from "@/lib/utils";

type SortKey = "score_desc" | "score_asc" | "third_parties" | "persisting";

export function DashboardWorkbench() {
  const summaryQuery = useAnalyticsSummary();
  const domainsQuery = useAnalyticsDomains(100);
  const gapQuery = useAnycastGap();
  const trendsQuery = useAnalyticsTrends();

  const [search, setSearch] = useState("");
  const [sectorFilter, setSectorFilter] = useState("ALL");
  const [gradeFilter, setGradeFilter] = useState<SovereigntyGrade | "ALL">("ALL");
  const [cloudActOnly, setCloudActOnly] = useState(false);
  const [sortBy, setSortBy] = useState<SortKey>("score_desc");

  const rows = domainsQuery.data ?? [];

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

  const filteredLeaderboard = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = rows.filter((row) => {
      if (sectorFilter !== "ALL" && row.sector !== sectorFilter) return false;
      if (gradeFilter !== "ALL" && row.grade !== gradeFilter) return false;
      if (cloudActOnly && !row.cloudActExposed) return false;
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
  }, [rows, search, sectorFilter, gradeFilter, cloudActOnly, sortBy]);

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
        <DataNotice kind="loading" title="Loading sovereignty leaderboard" />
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
          real browser scan, so the leaderboard fills in as soon as the first scan completes.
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
        {/* TOP 3-COLUMN HAIRLINE OBSERVATORY SUMMARY */}
        <section className="grid divide-y divide-border border-b border-border lg:grid-cols-3 lg:divide-x lg:divide-y-0">
          {/* Col 1: Coverage & Average Grade */}
          <div className="space-y-3 px-6 py-6">
            <div className="flex items-center justify-between gap-2 text-xs text-muted">
              <span>Watchlist Sovereignty Leaderboard</span>
              <FreshnessNotice meta={summary} />
            </div>

            <div className="flex items-baseline justify-between gap-4">
              {avgGrade && avgGradeMeta ? (
                <>
                  <div className="flex items-baseline gap-2 font-mono tabular-nums">
                    <span className="text-4xl leading-none font-semibold tracking-[-0.03em] text-ink">
                      {summary.avgScore}
                    </span>
                    <span className="text-xs text-muted">/ 100 avg</span>
                  </div>
                  <span
                    className={cn(
                      "rounded-[6px] border border-border-strong bg-subtle px-2.5 py-1 font-mono text-xs font-semibold",
                      avgGradeMeta.textClass,
                    )}
                  >
                    GRADE {avgGrade}
                  </span>
                </>
              ) : (
                <span className="text-sm text-muted">Not graded yet</span>
              )}
            </div>

            <p className="text-xs text-muted">
              <span className="font-mono text-ink tabular-nums">{summary.scannedDomains}</span> of{" "}
              <span className="font-mono text-ink tabular-nums">{summary.totalDomains}</span>{" "}
              monitored domains measured via live pre-cookie &amp; post-reject probes.
            </p>
          </div>

          {/* Col 2: Top & Bottom Ranked Extremes */}
          <div className="space-y-3 px-6 py-6">
            <p className="text-xs font-medium text-ink">Leaderboard Extremes</p>
            <div className="divide-y divide-border border-y border-border text-xs">
              {topSite ? (
                <Link
                  href={`/?domain=${encodeURIComponent(topSite.domain)}&mode=sidebar`}
                  className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:bg-subtle/60"
                >
                  <div className="min-w-0">
                    <span className="block text-[10.5px] text-eu-ink">Highest sovereignty</span>
                    <span className="block truncate font-mono font-medium text-ink">
                      {topSite.domain}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                    <span className="text-ink">{topSite.score}/100</span>
                    {topSite.grade ? <GradeBadge grade={topSite.grade} /> : null}
                  </div>
                </Link>
              ) : null}

              {bottomSite && bottomSite.domain !== topSite?.domain ? (
                <Link
                  href={`/?domain=${encodeURIComponent(bottomSite.domain)}&mode=sidebar`}
                  className="flex items-center justify-between gap-3 py-2.5 transition-colors hover:bg-subtle/60"
                >
                  <div className="min-w-0">
                    <span className="block text-[10.5px] text-crimson-ink">Most exposed</span>
                    <span className="block truncate font-mono font-medium text-ink">
                      {bottomSite.domain}
                    </span>
                  </div>
                  <div className="flex shrink-0 items-baseline gap-2 font-mono tabular-nums">
                    <span className="text-ink">{bottomSite.score}/100</span>
                    {bottomSite.grade ? <GradeBadge grade={bottomSite.grade} /> : null}
                  </div>
                </Link>
              ) : null}
            </div>
          </div>

          {/* Col 3: Jurisdiction & Anycast Split */}
          <div className="space-y-3 px-6 py-6">
            <div className="flex items-baseline justify-between gap-2 text-xs">
              <span className="font-medium text-ink">Watchlist Traffic Split</span>
              {summary.anycastIllusionPct !== null ? (
                <span className="font-mono text-amber-ink tabular-nums">
                  {summary.anycastIllusionPct}% Anycast US-parent
                </span>
              ) : null}
            </div>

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
              <div>
                <span className="block text-eu-ink">{summary.euSovereignPct ?? "—"}%</span>
                <span className="font-sans text-[10px] text-muted">EU Sov.</span>
              </div>
              <div>
                <span className="block text-amber-ink">{summary.anycastIllusionPct ?? "—"}%</span>
                <span className="font-sans text-[10px] text-muted">EU Edge</span>
              </div>
              <div>
                <span className="block text-cobalt-ink">
                  {summary.euEdgeUnconfirmedPct ?? "—"}%
                </span>
                <span className="font-sans text-[10px] text-muted">Unconf.</span>
              </div>
              <div>
                <span className="block text-crimson-ink">{summary.nonEuDirectPct ?? "—"}%</span>
                <span className="font-sans text-[10px] text-muted">Non-EU</span>
              </div>
            </div>
          </div>
        </section>

        {/* PRIMARY LEADERBOARD TABLE */}
        <section className="border-b border-border px-6 py-6">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <div className="flex items-baseline gap-2.5">
              <h1 className="text-sm font-semibold text-ink">Preloaded Domain Rankings</h1>
              <span className="font-mono text-xs text-muted tabular-nums">
                {filteredLeaderboard.length}/{rows.length}
              </span>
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
                  Most 3P hosts
                </option>
                <option value="persisting" className="bg-canvas text-ink">
                  Most post-reject leaks
                </option>
              </select>

              <label className="inline-flex cursor-pointer items-center gap-1.5 px-1 text-xs text-body">
                <input
                  type="checkbox"
                  checked={cloudActOnly}
                  onChange={(e) => setCloudActOnly(e.target.checked)}
                  className="accent-ink"
                />
                CLOUD Act
              </label>

              <button
                type="button"
                onClick={exportCsv}
                className="cursor-pointer rounded-[8px] border border-border-strong px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
              >
                Export CSV
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full border-collapse text-left text-xs">
              <thead>
                <tr className="border-b border-border text-[11px] text-muted">
                  <th className="py-2 pr-3 font-medium">Rank</th>
                  <th className="px-3 py-2 font-medium">Domain</th>
                  <th className="px-3 py-2 font-medium">Sector</th>
                  <th className="px-3 py-2 text-right font-medium">Score / Grade</th>
                  <th className="px-3 py-2 text-right font-medium">Pre-3P</th>
                  <th className="px-3 py-2 text-right font-medium">Post-reject</th>
                  <th className="px-3 py-2 text-right font-medium">Phys EU</th>
                  <th className="px-3 py-2 text-right font-medium">Legal EU</th>
                  <th className="px-3 py-2 font-medium">Exposure</th>
                  <th className="py-2 pl-3 text-right font-medium">Inspect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {filteredLeaderboard.length === 0 ? (
                  <tr>
                    <td colSpan={10} className="py-10 text-center text-xs text-muted">
                      No domains match the current filter criteria.
                    </td>
                  </tr>
                ) : (
                  filteredLeaderboard.map((row, idx) => (
                    <tr key={row.domain} className="transition-colors hover:bg-subtle/60">
                      <td className="py-2.5 pr-3 font-mono text-[11px] text-muted tabular-nums">
                        #{String(idx + 1).padStart(2, "0")}
                      </td>
                      <td className="px-3 py-2.5">
                        <Link
                          href={`/?domain=${encodeURIComponent(row.domain)}&mode=sidebar`}
                          className="font-mono font-medium text-ink transition-colors hover:text-cobalt-ink hover:underline"
                        >
                          {row.domain}
                        </Link>
                      </td>
                      <td className="px-3 py-2.5 text-muted">{row.sector}</td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {row.score !== null && row.grade ? (
                          <span className="inline-flex items-baseline gap-2">
                            <span className="text-ink">{row.score}</span>
                            <GradeBadge grade={row.grade} className="w-4 text-right" />
                          </span>
                        ) : (
                          <span className="text-muted">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-body tabular-nums">
                        {row.preConsentThirdParties}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono tabular-nums">
                        {row.postRejectPersisting === null ? (
                          <span className="text-muted">n/a</span>
                        ) : (
                          <span
                            className={
                              row.postRejectPersisting > 0 ? "text-amber-ink" : "text-eu-ink"
                            }
                          >
                            {row.postRejectPersisting}
                          </span>
                        )}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-cobalt-ink tabular-nums">
                        {row.physicalEuPct !== null ? `${row.physicalEuPct}%` : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-mono text-eu-ink tabular-nums">
                        {row.legalEuPct !== null ? `${row.legalEuPct}%` : "—"}
                      </td>
                      <td className="px-3 py-2.5 text-xs">
                        {row.cloudActExposed ? (
                          <span className="font-medium text-amber-ink">CLOUD Act</span>
                        ) : (
                          <span className="text-muted">None confirmed</span>
                        )}
                      </td>
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-3 font-mono text-[11px]">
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
                  ))
                )}
              </tbody>
            </table>
          </div>
        </section>

        {/* LOWER 2-COLUMN ANALYTICAL CHARTS (Module C1 Overlay Comparisons) */}
        <section className="grid divide-y divide-border lg:grid-cols-2 lg:divide-x lg:divide-y-0">
          <article className="px-6 py-7">
            <h2 className="text-sm font-semibold text-ink">
              Physical EU edge vs. legal EU control
            </h2>
            <p className="mt-0.5 mb-5 text-xs text-muted">
              EEA datacenters (RIPEstat / edge PoP) compared with EEA ultimate corporate parents
              (GLEIF).
            </p>
            {gapQuery.data && gapQuery.data.points.length > 0 ? (
              <AnycastGapChart data={gapQuery.data.points} />
            ) : (
              <ChartEmpty loading={gapQuery.isLoading} />
            )}
          </article>

          <article className="px-6 py-7">
            <h2 className="text-sm font-semibold text-ink">
              Sovereignty score &amp; pre-consent third parties
            </h2>
            <p className="mt-0.5 mb-5 text-xs text-muted">Daily averages across scheduled scans.</p>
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
    <p className="flex h-[240px] items-center justify-center border-y border-border px-6 text-center text-xs text-muted">
      {loading ? "Loading chart data…" : (message ?? "Not enough data yet.")}
    </p>
  );
}
