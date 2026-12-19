"use client";

import Link from "next/link";
import { useState } from "react";
import { Chapter, Figure, Segmented, Swatch } from "@/components/atlas/atlas-kit";
import type { AnalyticsSummary, AnycastGap, DomainSummaryRow } from "@/lib/types";
import { cn } from "@/lib/utils";

type Mode = "site" | "sector";

interface Pair {
  key: string;
  label: string;
  note: string;
  physical: number;
  legal: number;
  href?: string;
  /** Sites sharing exactly the same split, drawn as one row. */
  members?: string[];
}

const COLLAPSED = 10;

/** Many sites share an identical split (e.g. 100% physical, 0% legal): fold them into one row. */
function foldIdentical(pairs: Pair[]): Pair[] {
  const groups = new Map<string, Pair[]>();
  for (const pair of pairs) {
    const key = `${pair.physical}:${pair.legal}`;
    groups.set(key, [...(groups.get(key) ?? []), pair]);
  }
  return [...groups.values()].flatMap((group) => {
    if (group.length < 3) return group;
    const first = group[0] as Pair;
    return [
      {
        key: `group:${first.physical}:${first.legal}`,
        label: `${group.length} sites`,
        note: "share the same split",
        physical: first.physical,
        legal: first.legal,
        members: group.map((p) => p.label).sort(),
      },
    ];
  });
}

export function ChapterIllusion({
  rows,
  gap,
  summary,
}: {
  rows: DomainSummaryRow[];
  gap: AnycastGap | undefined;
  summary: AnalyticsSummary | undefined;
}) {
  const [mode, setMode] = useState<Mode>("site");
  const [expanded, setExpanded] = useState(false);

  const sitePairs: Pair[] = rows
    .filter((r) => r.physicalEuPct !== null && r.legalEuPct !== null)
    .map((r) => ({
      key: r.domain,
      label: r.domain,
      note: r.sector,
      physical: r.physicalEuPct ?? 0,
      legal: r.legalEuPct ?? 0,
      href: `/domains/${encodeURIComponent(r.domain)}`,
    }));
  const sectorPairs: Pair[] = (gap?.points ?? []).map((p) => ({
    key: p.sector,
    label: p.sector,
    note: `${p.domains} site${p.domains === 1 ? "" : "s"}`,
    physical: p.physicalEuPct,
    legal: p.legalEuPct,
  }));

  const pairs = (mode === "site" ? foldIdentical(sitePairs) : sectorPairs).sort(
    (a, b) =>
      b.physical - b.legal - (a.physical - a.legal) ||
      (b.members?.length ?? 1) - (a.members?.length ?? 1) ||
      a.label.localeCompare(b.label),
  );
  const shown = mode === "site" && !expanded ? pairs.slice(0, COLLAPSED) : pairs;
  const avg = (key: "physical" | "legal") =>
    sitePairs.length
      ? Math.round(sitePairs.reduce((s, p) => s + p[key], 0) / sitePairs.length)
      : null;
  const avgPhysical = avg("physical");
  const avgLegal = avg("legal");

  return (
    <Chapter
      id="illusion"
      number="02"
      kicker="The Anycast illusion"
      title={
        <>
          The server is in Frankfurt. <em className="text-amber-ink">The owner is not.</em>
        </>
      }
      dek={
        <>
          <p>
            CDNs place copies of a site close to you, so most traffic looks European on a map. We
            compare two sources for every server: where it physically answers from (RIPEstat) and
            which company legally controls it (GLEIF).
          </p>
          <p className="mt-3">
            The amber stretch between the two marks is the illusion: traffic that <em>looks</em>{" "}
            European on a map, but whose legal owner is not a confirmed EU company.
          </p>
        </>
      }
      margin={
        <div className="space-y-8">
          <Figure
            value={summary?.anycastIllusionPct ?? "—"}
            unit="%"
            tone="amber"
            label="of located servers sit inside the EU but belong to a non-EU parent company"
          />
          {avgPhysical !== null && avgLegal !== null ? (
            <div className="grid grid-cols-2 border-t border-border pt-4">
              <MiniStat value={avgPhysical} label="physically in the EU" />
              <MiniStat value={avgLegal} label="legally EU-owned" />
            </div>
          ) : null}
        </div>
      }
      source="RIPEstat maxmind-geo-lite and rDNS (physical location) × GLEIF Level 2 ultimate parent (legal jurisdiction). Share of located endpoints per site; sectors are site averages."
    >
      <div className="mb-7 flex flex-wrap items-end justify-between gap-x-8 gap-y-4">
        <Segmented
          label="Compare by"
          value={mode}
          options={[
            { value: "site", label: "By site" },
            { value: "sector", label: "By sector" },
          ]}
          onChange={(next) => {
            setMode(next);
            setExpanded(false);
          }}
        />
        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-muted">
          <span className="inline-flex items-center gap-1.5">
            <Swatch shape="ring" className="text-ink" /> Physically in EU · RIPEstat
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Swatch className="text-ink" /> Legally EU · GLEIF
          </span>
          <span className="inline-flex items-center gap-1.5">
            <Swatch shape="bar" className="text-amber-ink" /> The illusion
          </span>
        </div>
      </div>

      {pairs.length === 0 ? (
        <p className="border-y border-border py-10 text-sm text-muted">
          No site has both a located server and a resolved legal owner yet.
        </p>
      ) : (
        <div className="text-[13px]">
          <div className="grid grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)_3.5rem] items-end gap-4 border-b border-ink pb-2 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_4rem]">
            <span className="font-mono text-[10.5px] font-medium tracking-[0.14em] text-ink uppercase">
              {mode === "site" ? "Site" : "Sector"}
            </span>
            <div className="relative h-4 font-mono text-[10px] text-muted">
              <span className="absolute left-0">0%</span>
              <span className="absolute left-1/2 -translate-x-1/2">50%</span>
              <span className="absolute right-0">100% EU</span>
            </div>
            <span className="text-right font-mono text-[10.5px] font-medium tracking-[0.14em] text-ink uppercase">
              Gap
            </span>
          </div>

          {shown.map((pair) => (
            <DumbbellRow key={pair.key} pair={pair} />
          ))}

          {mode === "site" && pairs.length > COLLAPSED ? (
            <button
              type="button"
              onClick={() => setExpanded((v) => !v)}
              className="mt-4 cursor-pointer text-[12.5px] font-medium text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              {expanded ? "Show the widest gaps only" : `Show every site (${sitePairs.length})`}
            </button>
          ) : null}
        </div>
      )}
    </Chapter>
  );
}

function MiniStat({ value, label }: { value: number; label: string }) {
  return (
    <div className="pr-3 even:border-l even:border-border even:pl-4">
      <div className="font-serif text-[32px] leading-none text-ink tabular-nums">
        {value}
        <span className="text-[0.55em] align-top">%</span>
      </div>
      <div className="mt-1.5 text-[12px] text-muted">{label}</div>
    </div>
  );
}

function DumbbellRow({ pair }: { pair: Pair }) {
  const lo = Math.min(pair.physical, pair.legal);
  const hi = Math.max(pair.physical, pair.legal);
  const delta = pair.physical - pair.legal;
  const illusion = delta > 0;

  const label = (
    <>
      <span
        className={cn(
          "block truncate text-ink",
          pair.members ? "font-serif text-[19px] leading-tight" : "font-medium",
        )}
      >
        {pair.label}
      </span>
      <span className="block truncate text-[11.5px] text-muted">{pair.note}</span>
    </>
  );

  return (
    <div className="group grid grid-cols-[minmax(0,10.5rem)_minmax(0,1fr)_3.5rem] items-center gap-4 border-b border-border py-2.5 sm:grid-cols-[minmax(0,13rem)_minmax(0,1fr)_4rem]">
      <div className="min-w-0">
        {pair.href ? (
          <Link
            href={pair.href}
            className="block decoration-1 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {label}
          </Link>
        ) : (
          label
        )}
      </div>

      <div
        role="img"
        aria-label={`${pair.physical}% physically in the EU, ${pair.legal}% legally EU`}
        className="relative h-5"
      >
        <span aria-hidden="true" className="absolute inset-x-0 top-1/2 h-px bg-border" />
        <span
          aria-hidden="true"
          className="absolute top-1/2 left-1/2 h-2 w-px -translate-y-1/2 bg-border-strong"
        />
        <span
          aria-hidden="true"
          className={cn(
            "absolute top-1/2 h-[5px] -translate-y-1/2 transition-[left,width] duration-300 ease-out",
            illusion ? "bg-amber-ink/85" : "bg-eu-ink/70",
          )}
          style={{ left: `${lo}%`, width: `${hi - lo}%` }}
        />
        <span
          aria-hidden="true"
          className="absolute top-1/2 size-[15px] -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-ink bg-canvas transition-[left] duration-300 ease-out"
          style={{ left: `${pair.physical}%` }}
        />
        <span
          aria-hidden="true"
          className="absolute top-1/2 size-[7px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-ink transition-[left] duration-300 ease-out"
          style={{ left: `${pair.legal}%` }}
        />
      </div>

      <div
        className={cn(
          "text-right font-mono text-[12.5px] tabular-nums",
          delta > 0 ? "text-amber-ink" : delta < 0 ? "text-eu-ink" : "text-muted",
        )}
      >
        {delta > 0 ? "+" : ""}
        {delta}
        <span className="text-[0.85em]">pt</span>
      </div>

      {pair.members ? (
        <p className="col-span-full -mt-1 text-[12px] leading-relaxed text-muted sm:col-start-2 sm:col-end-4">
          {pair.members.map((domain, index) => (
            <span key={domain}>
              <Link
                href={`/domains/${encodeURIComponent(domain)}`}
                className="text-body decoration-border-strong underline-offset-4 hover:text-ink hover:underline focus-visible:outline-2 focus-visible:outline-ink"
              >
                {domain}
              </Link>
              {index < (pair.members?.length ?? 0) - 1 ? ", " : null}
            </span>
          ))}
        </p>
      ) : null}
    </div>
  );
}
