"use client";

import Link from "next/link";
import { useDeferredValue, useState } from "react";
import { DataNotice, FreshnessNotice } from "@/components/ui/data-state";
import { GradeBadge } from "@/components/ui/grade-scale";
import { useAnalyticsDomains, useAnalyticsSummary } from "@/lib/api/hooks";
import { GRADE_META, GRADES, type SovereigntyGrade, scoreToGrade } from "@/lib/grades";
import type { DomainSummaryRow, RejectOutcome } from "@/lib/types";
import { cn } from "@/lib/utils";

type SortKey = "score" | "domain" | "gap" | "before" | "after";
type SortDir = "asc" | "desc";

interface Ranked extends DomainSummaryRow {
  rank: number;
}

const COLUMNS =
  "md:grid-cols-[2.25rem_minmax(0,1.15fr)_minmax(0,0.75fr)_minmax(0,1.1fr)_7.5rem_7.5rem]";

const NO_REJECT: Record<RejectOutcome, string> = {
  clicked: "",
  no_banner: "No banner",
  failed: "Not tested",
  not_attempted: "Not tested",
};

function compare(a: Ranked, b: Ranked, key: SortKey): number {
  switch (key) {
    case "domain":
      return a.domain.localeCompare(b.domain);
    case "gap":
      return (
        (a.physicalEuPct ?? 0) -
        (a.legalEuPct ?? 0) -
        ((b.physicalEuPct ?? 0) - (b.legalEuPct ?? 0))
      );
    case "before":
      return a.preConsentThirdParties - b.preConsentThirdParties;
    case "after":
      return (a.postRejectPersisting ?? -1) - (b.postRejectPersisting ?? -1);
    default:
      return (a.score ?? 0) - (b.score ?? 0);
  }
}

function mean(values: (number | null)[]): number | null {
  const present = values.filter((v): v is number => v !== null);
  return present.length ? Math.round(present.reduce((s, v) => s + v, 0) / present.length) : null;
}

function ageLabel(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined) return null;
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86_400)} days ago`;
}

export function RankingView() {
  const domains = useAnalyticsDomains(100);
  const summary = useAnalyticsSummary();

  const [query, setQuery] = useState("");
  const [sector, setSector] = useState("all");
  const [grade, setGrade] = useState<SovereigntyGrade | null>(null);
  const [sort, setSort] = useState<{ key: SortKey; dir: SortDir }>({ key: "score", dir: "desc" });
  const search = useDeferredValue(query.trim().toLowerCase());

  const ranked: Ranked[] = (domains.data ?? [])
    .filter((row) => row.score !== null)
    .sort((a, b) => (b.score ?? 0) - (a.score ?? 0) || a.domain.localeCompare(b.domain))
    .map((row, index) => ({ ...row, rank: index + 1 }));

  const sectors = Array.from(new Set(ranked.map((r) => r.sector))).sort();
  const gradeOf = (row: Ranked) => row.grade ?? scoreToGrade(row.score ?? 0);
  const visible = ranked
    .filter(
      (row) =>
        (sector === "all" || row.sector === sector) &&
        (grade === null || gradeOf(row) === grade) &&
        (!search || row.domain.includes(search)),
    )
    .sort((a, b) => {
      const order = compare(a, b, sort.key) * (sort.dir === "asc" ? 1 : -1);
      return order || a.rank - b.rank;
    });

  const filtered = sector !== "all" || grade !== null || search.length > 0;

  function toggleSort(key: SortKey) {
    setSort((prev) =>
      prev.key === key
        ? { key, dir: prev.dir === "desc" ? "asc" : "desc" }
        : { key, dir: key === "domain" ? "asc" : "desc" },
    );
  }

  if (domains.isLoading) {
    return (
      <Shell>
        <RankingSkeleton />
      </Shell>
    );
  }

  if (domains.error) {
    return (
      <Shell>
        <DataNotice
          kind={domains.error === "offline" ? "offline" : "error"}
          title="The ranking could not reach the EgressMap API"
          action={
            <button
              type="button"
              onClick={domains.refetch}
              className="cursor-pointer rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas hover:opacity-90"
            >
              Try again
            </button>
          }
        >
          Every score is computed live from stored scans, so nothing is shown until the API answers.
        </DataNotice>
      </Shell>
    );
  }

  if (ranked.length === 0) {
    return (
      <Shell>
        <DataNotice kind="empty" title="No site has been scored yet">
          Run the watchlist scan and the GLEIF lookup from{" "}
          <Link href="/admin" className="text-ink underline underline-offset-4">
            Admin
          </Link>{" "}
          and the ranking fills itself.
        </DataNotice>
      </Shell>
    );
  }

  const updated = ageLabel(summary.data?.dataAgeSeconds);

  return (
    <Shell>
      <header className="flex flex-wrap items-end justify-between gap-x-8 gap-y-3 pb-6">
        <div>
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">Ranking</h1>
          <p className="mt-1 text-[13px] text-muted">
            <span className="font-mono text-ink tabular-nums">{ranked.length}</span> European sites,
            scored by where their visitors&rsquo; data goes. Select a site to trace it on Orbit.
          </p>
        </div>
        <div className="flex flex-col gap-1 text-[11.5px] text-muted sm:items-end">
          {updated ? <span>Updated {updated}</span> : null}
          {summary.data ? <FreshnessNotice meta={summary.data} /> : null}
        </div>
      </header>

      <SummaryStrip rows={ranked} avgScore={summary.data?.avgScore ?? null} />

      <GradeDistribution
        rows={ranked}
        active={grade}
        onPick={(next) => setGrade((prev) => (prev === next ? null : next))}
      />

      <div className="mt-8 flex flex-wrap items-center gap-2">
        <input
          type="search"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Search a site"
          aria-label="Search a site"
          spellCheck={false}
          className="w-full rounded-[8px] border border-border bg-subtle px-3 py-2 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted focus:border-border-strong focus:outline-none sm:w-64"
        />
        <select
          value={sector}
          onChange={(e) => setSector(e.target.value)}
          aria-label="Filter by sector"
          className="cursor-pointer rounded-[8px] border border-border bg-subtle py-2 pr-8 pl-3 text-xs text-ink focus:border-border-strong focus:outline-none"
        >
          <option value="all">All sectors</option>
          {sectors.map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
        {filtered ? (
          <button
            type="button"
            onClick={() => {
              setQuery("");
              setSector("all");
              setGrade(null);
            }}
            className="cursor-pointer rounded-[6px] px-2.5 py-1 text-[12px] font-medium text-muted hover:text-ink"
          >
            Clear filters
          </button>
        ) : null}
        <span className="ml-auto font-mono text-[11px] text-muted tabular-nums">
          {visible.length} of {ranked.length}
        </span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-1 text-[11px] text-muted">
        <span className="font-medium text-body">EU share of located servers:</span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-[6px] w-3 rounded-[1px] bg-cobalt-ink/35" />
          where they are (RIPEstat)
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className="h-[6px] w-3 rounded-[1px] bg-eu-ink" />
          who owns them (GLEIF)
        </span>
      </div>

      <div className="mt-3 border-y border-border">
        <div
          className={cn(
            "hidden items-end gap-4 border-b border-border px-4 py-2.5 text-[11px] font-medium text-muted md:grid",
            COLUMNS,
          )}
        >
          <span>#</span>
          <SortHeader label="Site" k="domain" sort={sort} onSort={toggleSort} />
          <SortHeader label="Score" k="score" sort={sort} onSort={toggleSort} />
          <SortHeader label="EU location vs ownership" k="gap" sort={sort} onSort={toggleSort} />
          <SortHeader
            label="Before consent"
            k="before"
            sort={sort}
            onSort={toggleSort}
            align="right"
          />
          <SortHeader
            label="After Reject all"
            k="after"
            sort={sort}
            onSort={toggleSort}
            align="right"
          />
        </div>

        {visible.length === 0 ? (
          <p className="px-4 py-12 text-center text-xs text-muted">
            No site matches these filters.
          </p>
        ) : (
          <ol className="divide-y divide-border">
            {visible.map((row) => (
              <RankRow key={row.domain} row={row} />
            ))}
          </ol>
        )}
      </div>

      <p className="mt-5 max-w-3xl text-[11.5px] leading-relaxed text-muted">
        Score out of 100: 35% the site&rsquo;s own infrastructure, 40% the third-party companies it
        calls, 25% how it handles consent. Server location comes from RIPEstat and legal ownership
        from GLEIF. &ldquo;Before consent&rdquo; counts third-party companies contacted before the
        cookie banner is answered; &ldquo;After Reject all&rdquo; counts those still contacted once
        it is refused.
      </p>
    </Shell>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <main className="min-h-dvh bg-canvas text-body">
      <div className="mx-auto max-w-[1200px] px-5 pt-20 pb-20 sm:px-8">{children}</div>
    </main>
  );
}

function SortHeader({
  label,
  k,
  sort,
  onSort,
  align = "left",
}: {
  label: string;
  k: SortKey;
  sort: { key: SortKey; dir: SortDir };
  onSort: (key: SortKey) => void;
  align?: "left" | "right";
}) {
  const active = sort.key === k;
  return (
    <button
      type="button"
      onClick={() => onSort(k)}
      aria-label={`Sort by ${label}`}
      aria-pressed={active}
      className={cn(
        "inline-flex cursor-pointer items-center gap-1 transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-ink",
        active && "text-ink",
        align === "right" && "justify-self-end",
      )}
    >
      {label}
      <svg
        aria-hidden="true"
        viewBox="0 0 8 10"
        className={cn("h-2.5 w-2 transition-opacity", active ? "opacity-100" : "opacity-30")}
      >
        <path
          d="M4 0 7.5 4h-7z"
          fill={active && sort.dir === "asc" ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="0.8"
        />
        <path
          d="M4 10 .5 6h7z"
          fill={active && sort.dir === "desc" ? "currentColor" : "none"}
          stroke="currentColor"
          strokeWidth="0.8"
        />
      </svg>
    </button>
  );
}

function RankRow({ row }: { row: Ranked }) {
  const grade = row.grade ?? scoreToGrade(row.score ?? 0);
  const score = row.score ?? 0;
  const physical = row.physicalEuPct;
  const legal = row.legalEuPct;
  const after = row.postRejectPersisting;

  return (
    <li>
      <Link
        href={`/domains/${encodeURIComponent(row.domain)}`}
        className={cn(
          "grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-center gap-x-4 gap-y-2 px-4 py-3 transition-colors hover:bg-subtle/80 focus-visible:bg-subtle focus-visible:outline-none md:gap-y-0",
          COLUMNS,
        )}
      >
        <span className="font-mono text-[11px] text-muted tabular-nums">
          {String(row.rank).padStart(2, "0")}
        </span>

        <span className="min-w-0">
          <span className="block truncate font-mono text-[13px] font-medium text-ink">
            {row.domain}
          </span>
          <span className="block truncate text-[11px] text-muted">{row.sector}</span>
        </span>

        <span className="flex items-center gap-3 justify-self-end md:justify-self-stretch">
          <span className="w-7 text-right font-mono text-[13px] text-ink tabular-nums md:order-2 md:text-left">
            {row.score}
          </span>
          <GradeBadge grade={grade} className="w-3 md:order-3" />
          <span className="hidden h-[3px] flex-1 overflow-hidden rounded-[2px] bg-subtle md:order-1 md:block">
            <span
              className={cn("block h-full", GRADE_META[grade].barClass)}
              style={{ width: `${score}%` }}
            />
          </span>
        </span>

        <span className="col-span-2 col-start-2 flex items-center gap-3 md:col-span-1 md:col-start-auto">
          {physical !== null && legal !== null ? (
            <>
              <span
                role="img"
                aria-label={`${physical}% of servers in the EU, ${legal}% owned by EU companies`}
                className="relative h-[6px] flex-1 overflow-hidden rounded-[2px] bg-subtle"
              >
                <span
                  className="absolute inset-y-0 left-0 bg-cobalt-ink/35"
                  style={{ width: `${physical}%` }}
                />
                <span
                  className="absolute inset-y-0 left-0 bg-eu-ink"
                  style={{ width: `${legal}%` }}
                />
              </span>
              <span className="w-[4.25rem] text-right font-mono text-[11px] text-muted tabular-nums">
                <span className="text-body">{physical}</span> / {legal}
              </span>
            </>
          ) : (
            <span className="text-[11px] text-muted">Not enough located servers</span>
          )}
        </span>

        <span className="col-start-2 text-[11px] text-muted md:col-start-auto md:text-right">
          <span
            className={cn(
              "font-mono text-[12px] tabular-nums",
              row.preConsentThirdParties > 0 ? "text-ink" : "text-eu-ink",
            )}
          >
            {row.preConsentThirdParties}
          </span>
          <span className="md:hidden"> before consent</span>
        </span>

        <span className="text-right text-[11px] text-muted">
          {after === null ? (
            <span>{NO_REJECT[row.rejectOutcome] || "Not tested"}</span>
          ) : (
            <>
              <span
                className={cn(
                  "font-mono text-[12px] tabular-nums",
                  after > 0 ? "text-amber-ink" : "text-eu-ink",
                )}
              >
                {after}
              </span>
              <span className="md:hidden"> after reject</span>
            </>
          )}
        </span>
      </Link>
    </li>
  );
}

function SummaryStrip({ rows, avgScore }: { rows: Ranked[]; avgScore: number | null }) {
  const physical = mean(rows.map((r) => r.physicalEuPct));
  const legal = mean(rows.map((r) => r.legalEuPct));
  const leaking = rows.filter((r) => r.preConsentThirdParties > 0).length;
  const tested = rows.filter((r) => r.postRejectPersisting !== null);
  const persisting = tested.filter((r) => (r.postRejectPersisting ?? 0) > 0).length;
  const avgGrade = avgScore !== null ? scoreToGrade(avgScore) : null;

  const cells = [
    {
      label: "Average score",
      value: (
        <>
          {avgScore ?? "-"}
          {avgGrade ? <GradeBadge grade={avgGrade} className="ml-2 text-[15px]" /> : null}
        </>
      ),
    },
    {
      label: "Servers in the EU / owned in the EU",
      value: (
        <>
          {physical ?? "-"}
          <span className="text-muted">%</span>
          <span className="mx-1.5 text-muted">/</span>
          <span
            className={
              legal !== null && physical !== null && legal < physical ? "text-amber-ink" : undefined
            }
          >
            {legal ?? "-"}
          </span>
          <span className="text-muted">%</span>
        </>
      ),
    },
    {
      label: "Contact third parties before consent",
      value: (
        <>
          {leaking}
          <span className="mx-1.5 text-muted">/</span>
          <span className="text-muted">{rows.length}</span>
        </>
      ),
    },
    {
      label: "Keep contacting them after Reject all",
      value: (
        <>
          <span className={persisting > 0 ? "text-amber-ink" : undefined}>{persisting}</span>
          <span className="mx-1.5 text-muted">/</span>
          <span className="text-muted">{tested.length}</span>
        </>
      ),
    },
  ];

  return (
    <dl className="grid grid-cols-2 border-y border-border lg:grid-cols-4">
      {cells.map((cell, index) => (
        <div
          key={cell.label}
          className={cn(
            "px-4 py-4",
            index % 2 === 1 && "border-l border-border",
            index >= 2 && "border-t border-border lg:border-t-0",
            index === 2 && "lg:border-l",
          )}
        >
          <dt className="text-[11.5px] text-muted">{cell.label}</dt>
          <dd className="mt-1 flex items-baseline font-mono text-[20px] font-medium text-ink tabular-nums">
            {cell.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

function GradeDistribution({
  rows,
  active,
  onPick,
}: {
  rows: Ranked[];
  active: SovereigntyGrade | null;
  onPick: (grade: SovereigntyGrade) => void;
}) {
  const counts = GRADES.map((g) => ({
    grade: g,
    count: rows.filter((r) => (r.grade ?? scoreToGrade(r.score ?? 0)) === g).length,
  }));

  return (
    <div className="mt-6">
      <div className="mb-2 flex items-baseline justify-between text-[11.5px] text-muted">
        <span>Grade distribution</span>
        <span>{active ? `Showing grade ${active} only` : "Select a grade to filter"}</span>
      </div>
      <div className="flex gap-[3px]">
        {counts.map(({ grade, count }) => (
          <button
            key={grade}
            type="button"
            disabled={count === 0}
            aria-pressed={active === grade}
            aria-label={`Grade ${grade}, ${GRADE_META[grade].label}: ${count} sites`}
            onClick={() => onPick(grade)}
            style={{ flexGrow: Math.max(count, 0.6), flexBasis: 0 }}
            className={cn(
              "group min-w-[44px] cursor-pointer text-left transition-opacity disabled:cursor-default",
              active && active !== grade ? "opacity-35 hover:opacity-70" : "opacity-100",
              "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
            )}
          >
            <span
              className={cn(
                "block h-[6px] rounded-[2px]",
                count === 0 ? "bg-subtle" : GRADE_META[grade].barClass,
              )}
            />
            <span className="mt-1.5 flex items-baseline gap-1.5">
              <GradeBadge grade={grade} className="text-[12px]" />
              <span className="font-mono text-[11px] text-muted tabular-nums">{count}</span>
            </span>
          </button>
        ))}
      </div>
    </div>
  );
}

function RankingSkeleton() {
  return (
    <div role="status" aria-label="Loading the ranking" className="animate-pulse space-y-6">
      <div className="h-6 w-40 rounded-[4px] bg-subtle" />
      <div className="h-[74px] rounded-[4px] bg-subtle" />
      <div className="space-y-px">
        {Array.from({ length: 10 }, (_, i) => (
          // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder rows
          <div key={i} className="h-[52px] bg-subtle/70" />
        ))}
      </div>
    </div>
  );
}
