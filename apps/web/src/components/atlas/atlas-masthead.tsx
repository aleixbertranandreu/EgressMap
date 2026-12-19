"use client";

import Link from "next/link";
import { useState } from "react";
import { Figure, Kicker } from "@/components/atlas/atlas-kit";
import { GRADE_META, type SovereigntyGrade } from "@/lib/grades";
import type { AnalyticsSummary, Concentration, DomainSummaryRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const ISSUE_DATE = new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric" });

interface MastheadProps {
  rows: DomainSummaryRow[];
  summary: AnalyticsSummary | undefined;
  concentration: Concentration | undefined;
  updatedLabel: string | null;
}

export function AtlasMasthead({ rows, summary, concentration, updatedLabel }: MastheadProps) {
  const scored = rows.filter((row) => row.score !== null);
  const usOwned = scored.filter((row) => row.cloudActExposed).length;
  const leaking = scored.filter((row) => row.preConsentThirdParties > 0).length;
  const total = scored.length;

  return (
    <header className="relative">
      <div className="mx-auto max-w-[1280px] px-5 pt-24 sm:px-8 lg:pt-28">
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-ink pb-3">
          <Kicker className="text-ink">
            EgressMap Atlas <span className="mx-1.5 text-muted">/</span> Nº 01{" "}
            <span className="mx-1.5 text-muted">/</span> {ISSUE_DATE.format(new Date())}
          </Kicker>
          <Kicker>
            {summary && summary.scannedDomains > total
              ? `${summary.scannedDomains} sites loaded · ${total} scored`
              : `${total} sites measured`}
            {updatedLabel ? (
              <>
                <span className="mx-1.5">·</span>updated {updatedLabel}
              </>
            ) : null}
          </Kicker>
        </div>

        <div className="grid gap-x-14 gap-y-8 pt-10 pb-12 lg:grid-cols-[minmax(0,1fr)_340px] lg:pt-14">
          <h1 className="font-serif text-[46px] leading-[0.98] tracking-[-0.02em] text-balance text-ink sm:text-[64px] lg:text-[80px]">
            <span className="tabular-nums">{usOwned}</span> of{" "}
            <span className="tabular-nums">{total}</span> European websites talk to a{" "}
            <em className="text-crimson-ink">US-owned</em> company before you click anything.
          </h1>
          <div className="self-end border-l border-border pl-6 text-[15px] leading-[1.65] text-body lg:pb-2">
            <p>
              We opened every site in a clean browser and logged each request before the cookie
              banner and after <span className="text-ink">&ldquo;Reject all&rdquo;</span>. Then we
              traced every server twice: where it physically sits, according to{" "}
              <span className="text-ink">RIPEstat</span>, and who legally owns it, according to{" "}
              <span className="text-ink">GLEIF</span>.
            </p>
            <p className="mt-4 text-muted">
              This issue reads those {total} traces as four stories.
            </p>
          </div>
        </div>
      </div>

      <GradeBarcode rows={scored} />

      <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
        <dl className="grid grid-cols-2 border-b border-border lg:grid-cols-4">
          <MastFigure
            href="#ranking"
            chapter="01"
            value={summary?.avgScore ?? "—"}
            label="Average sovereignty score out of 100"
          />
          <MastFigure
            href="#illusion"
            chapter="02"
            value={summary?.anycastIllusionPct ?? "—"}
            unit="%"
            tone="amber"
            label="Of located servers sit in the EU but answer to a non-EU parent"
          />
          <MastFigure
            href="#leaks"
            chapter="03"
            value={leaking}
            unit={`/${total}`}
            tone="crimson"
            label="Sites call third parties before you consent"
          />
          <MastFigure
            href="#concentration"
            chapter="04"
            value={concentration ? Math.round(concentration.top3SharePct) : "—"}
            unit="%"
            label="Of all requests land with just three operators"
          />
        </dl>
      </div>
    </header>
  );
}

function MastFigure({
  href,
  chapter,
  value,
  unit,
  label,
  tone,
}: {
  href: string;
  chapter: string;
  value: number | string;
  unit?: string;
  label: string;
  tone?: "ink" | "eu" | "amber" | "crimson";
}) {
  return (
    <a
      href={href}
      className="group relative block border-border px-0 py-7 odd:pr-5 even:border-l even:pl-5 focus-visible:outline-2 focus-visible:outline-offset-[-2px] focus-visible:outline-ink lg:border-l lg:px-6 lg:first:border-l-0 lg:first:pl-0"
    >
      <dt className="sr-only">{label}</dt>
      <dd>
        <Figure value={value} unit={unit} label={label} tone={tone} />
        <span className="mt-4 inline-flex items-center gap-1.5 font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase transition-colors group-hover:text-ink">
          Chapter {chapter}
          <span aria-hidden="true" className="transition-transform group-hover:translate-y-0.5">
            ↓
          </span>
        </span>
      </dd>
    </a>
  );
}

/** One hairline per site, ordered S → F: the whole issue compressed into a single strip. */
function GradeBarcode({ rows }: { rows: DomainSummaryRow[] }) {
  const [active, setActive] = useState<DomainSummaryRow | null>(null);
  const ordered = [...rows].sort(
    (a, b) => (b.score ?? 0) - (a.score ?? 0) || a.domain.localeCompare(b.domain),
  );
  if (ordered.length === 0) return null;

  return (
    <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
      <div className="flex items-baseline justify-between gap-4 pb-2">
        <Kicker>Every site by score, most to least sovereign</Kicker>
        <p
          aria-live="polite"
          className="hidden min-h-[1lh] truncate font-mono text-[11px] text-ink sm:block"
        >
          {active ? (
            <>
              {active.domain}
              <span className="text-muted">
                {" "}
                · {active.sector} · {active.score}
              </span>
              {active.grade ? (
                <span className={cn("ml-1.5 font-semibold", GRADE_META[active.grade].textClass)}>
                  {active.grade}
                </span>
              ) : null}
            </>
          ) : (
            <span className="text-muted">Hover or tab through a line</span>
          )}
        </p>
      </div>
      <ul
        className="flex h-[88px] items-end gap-[3px] sm:gap-1"
        onMouseLeave={() => setActive(null)}
      >
        {ordered.map((row, index) => {
          const grade = (row.grade ?? "F") as SovereigntyGrade;
          const startsGroup = index === 0 || ordered[index - 1]?.grade !== row.grade;
          return (
            <li key={row.domain} className="relative flex h-full min-w-0 flex-1 items-end">
              {startsGroup ? (
                <span
                  aria-hidden="true"
                  className={cn(
                    "absolute -bottom-6 left-0 font-grade text-[11px] font-bold",
                    GRADE_META[grade].textClass,
                  )}
                >
                  {grade}
                </span>
              ) : null}
              <Link
                href={`/domains/${encodeURIComponent(row.domain)}`}
                aria-label={`${row.domain}, score ${row.score}, grade ${grade}. Open in Orbit`}
                onMouseEnter={() => setActive(row)}
                onFocus={() => setActive(row)}
                onBlur={() => setActive(null)}
                className={cn(
                  "block w-full rounded-t-[1px] transition-opacity duration-200 ease-out",
                  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  GRADE_META[grade].barClass,
                  active && active.domain !== row.domain ? "opacity-30" : "opacity-100",
                )}
                style={{ height: `${Math.max(row.score ?? 0, 6)}%` }}
              />
            </li>
          );
        })}
      </ul>
      <div className="h-10" />
    </div>
  );
}
