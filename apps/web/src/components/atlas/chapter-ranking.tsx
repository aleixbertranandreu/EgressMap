"use client";

import { Collapsible } from "@base-ui/react/collapsible";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Chapter, Figure, Kicker, Segmented, useElementWidth } from "@/components/atlas/atlas-kit";
import { GRADE_META, GRADES, type SovereigntyGrade, scoreToGrade } from "@/lib/grades";
import type { DomainSummaryRow } from "@/lib/types";
import { cn } from "@/lib/utils";

/** Each grade band on the 0–100 axis (mirrors lib/grades scoreToGrade). */
const BANDS: Record<SovereigntyGrade, readonly [number, number]> = {
  S: [95, 100],
  A: [85, 95],
  B: [70, 85],
  C: [55, 70],
  D: [35, 55],
  F: [0, 35],
};

interface Placed {
  row: DomainSummaryRow;
  x: number;
  y: number;
}

/** Deterministic beeswarm: each dot slides off the axis, alternating up/down, until it fits. */
function swarm(rows: DomainSummaryRow[], scale: (v: number) => number, radius: number): Placed[] {
  const placed: Placed[] = [];
  const gap = radius * 2 + 1.5;
  const ordered = [...rows].sort((a, b) => (a.score ?? 0) - (b.score ?? 0));
  for (const row of ordered) {
    const x = scale(row.score ?? 0);
    for (let step = 0; step < 40; step += 1) {
      const offset = Math.ceil(step / 2) * gap * 0.86 * (step % 2 === 0 ? 1 : -1);
      const collides = placed.some((p) => (p.x - x) ** 2 + (p.y - offset) ** 2 < gap ** 2);
      if (!collides) {
        placed.push({ row, x, y: offset });
        break;
      }
    }
  }
  return placed;
}

export function ChapterRanking({ rows }: { rows: DomainSummaryRow[] }) {
  const router = useRouter();
  const [ref, width] = useElementWidth<HTMLDivElement>();
  const [sector, setSector] = useState("All");
  const [hover, setHover] = useState<Placed | null>(null);

  const scored = rows.filter((row) => row.score !== null);
  const sectors = ["All", ...Array.from(new Set(scored.map((r) => r.sector))).sort()];
  const ranked = [...scored].sort(
    (a, b) => (b.score ?? 0) - (a.score ?? 0) || a.domain.localeCompare(b.domain),
  );
  const inSector = (row: DomainSummaryRow) => sector === "All" || row.sector === sector;
  const visible = ranked.filter(inSector);
  const mean = visible.length
    ? Math.round(visible.reduce((sum, r) => sum + (r.score ?? 0), 0) / visible.length)
    : null;

  const radius = width < 520 ? 5.5 : 7.5;
  const padX = 8;
  const scale = (v: number) => padX + (v / 100) * (width - padX * 2);
  const placed = swarm(scored, scale, radius);
  const spread = Math.max(radius * 3, ...placed.map((p) => Math.abs(p.y) + radius + 4));
  const bandTop = 34;
  const axisY = bandTop + spread;
  const height = axisY + spread + 34;

  return (
    <Chapter
      id="ranking"
      number="01"
      kicker="The ranking"
      title="Where each site lands on the sovereignty scale"
      dek={
        <>
          <p>
            Every dot is one website, placed by its score: 35% for where its own servers sit, 40%
            for which companies it calls, 25% for how it treats consent. The bands are the S to F
            grades.
          </p>
          <p className="mt-3 text-muted">Pick a sector to see how it compares to the rest.</p>
        </>
      }
      margin={
        <Figure
          value={mean ?? "—"}
          label={
            sector === "All"
              ? `Mean score across ${visible.length} sites`
              : `Mean score in ${sector} (${visible.length} sites)`
          }
        />
      }
      source="Playwright probe (pre-consent and post-reject) × RIPEstat geolocation × GLEIF legal parents. Click a dot to open the site in Orbit."
    >
      <Segmented
        label="Filter by sector"
        value={sector}
        options={sectors.map((s) => ({ value: s, label: s }))}
        onChange={setSector}
        className="mb-8"
      />

      <div ref={ref} className="relative">
        <svg
          width={width}
          height={height}
          viewBox={`0 0 ${width} ${height}`}
          aria-labelledby="ranking-swarm-title"
          className="block overflow-visible"
        >
          <title id="ranking-swarm-title">Beeswarm of sovereignty scores from 0 to 100</title>
          {GRADES.map((grade) => {
            const [floor, ceil] = BANDS[grade];
            const x0 = scale(floor);
            const x1 = scale(ceil);
            return (
              <g key={grade}>
                <rect
                  x={x0}
                  y={bandTop}
                  width={x1 - x0}
                  height={spread * 2}
                  className={cn(GRADE_META[grade].textClass)}
                  fill="currentColor"
                  opacity={0.05}
                />
                <line
                  x1={x0}
                  x2={x0}
                  y1={bandTop - 26}
                  y2={bandTop + spread * 2}
                  stroke="var(--border-strong)"
                  strokeDasharray={floor === 0 ? undefined : "2 3"}
                />
                {x1 - x0 > 26 ? (
                  <text
                    x={x0 + 6}
                    y={bandTop - 12}
                    className={cn("font-grade text-[12px] font-bold", GRADE_META[grade].textClass)}
                    fill="currentColor"
                  >
                    {grade}
                    {x1 - x0 > 96 ? (
                      <tspan className="fill-[var(--muted)] font-sans text-[11px] font-normal">
                        {"  "}
                        {GRADE_META[grade].label}
                      </tspan>
                    ) : null}
                  </text>
                ) : null}
              </g>
            );
          })}

          <line x1={scale(0)} x2={scale(100)} y1={axisY} y2={axisY} stroke="var(--border-strong)" />

          {mean !== null ? (
            <g>
              <line
                x1={scale(mean)}
                x2={scale(mean)}
                y1={bandTop}
                y2={bandTop + spread * 2 + 8}
                stroke="var(--ink)"
                strokeWidth={1}
              />
              <text
                x={scale(mean)}
                y={bandTop + spread * 2 + 22}
                textAnchor="middle"
                className="font-mono text-[10.5px]"
                fill="var(--ink)"
              >
                mean {mean}
              </text>
            </g>
          ) : null}

          {[0, 25, 50, 75, 100].map((tick) => (
            <text
              key={tick}
              x={scale(tick)}
              y={height - 2}
              textAnchor={tick === 0 ? "start" : tick === 100 ? "end" : "middle"}
              className="font-mono text-[10px]"
              fill="var(--muted)"
            >
              {tick}
            </text>
          ))}

          {placed.map((p) => {
            const grade = (p.row.grade ?? scoreToGrade(p.row.score ?? 0)) as SovereigntyGrade;
            const on = inSector(p.row);
            const isHover = hover?.row.domain === p.row.domain;
            const href = `/domains/${encodeURIComponent(p.row.domain)}`;
            return (
              <a
                key={p.row.domain}
                href={href}
                aria-label={`${p.row.domain}, ${p.row.sector}, score ${p.row.score}`}
                onClick={(event) => {
                  event.preventDefault();
                  router.push(href);
                }}
                onMouseEnter={() => setHover(p)}
                onMouseLeave={() => setHover(null)}
                onFocus={() => setHover(p)}
                onBlur={() => setHover(null)}
                className="cursor-pointer outline-none"
              >
                <circle
                  cx={p.x}
                  cy={axisY + p.y}
                  r={isHover ? radius + 2 : radius}
                  className={cn(GRADE_META[grade].textClass, "transition-[r,opacity] duration-150")}
                  fill="currentColor"
                  opacity={on ? 1 : 0.12}
                  stroke={isHover ? "var(--ink)" : "var(--bg)"}
                  strokeWidth={isHover ? 2 : 1.25}
                />
              </a>
            );
          })}
        </svg>

        {hover ? (
          <div
            aria-hidden="true"
            className="pointer-events-none absolute z-10 -translate-x-1/2 -translate-y-full border border-border-strong bg-surface-solid px-2.5 py-1.5 whitespace-nowrap shadow-[0_1px_0_var(--border)]"
            style={{ left: hover.x, top: axisY + hover.y - radius - 8 }}
          >
            <div className="text-[12.5px] font-medium text-ink">{hover.row.domain}</div>
            <div className="font-mono text-[10.5px] text-muted">
              {hover.row.sector} · <span className="text-ink">{hover.row.score}</span> /100
            </div>
          </div>
        ) : null}
      </div>

      <Extremes ranked={visible} />
      <FullIndex ranked={ranked} />
    </Chapter>
  );
}

function Extremes({ ranked }: { ranked: DomainSummaryRow[] }) {
  if (ranked.length < 2) return null;
  const n = Math.min(5, Math.floor(ranked.length / 2));
  const top = ranked.slice(0, n);
  const bottom = ranked.slice(-n).reverse();
  return (
    <div className="mt-14 grid gap-10 sm:grid-cols-2">
      <RankList title="Most sovereign" rows={top} startRank={1} />
      <RankList title="Least sovereign" rows={bottom} startRank={ranked.length} descending />
    </div>
  );
}

function RankList({
  title,
  rows,
  startRank,
  descending = false,
}: {
  title: string;
  rows: DomainSummaryRow[];
  startRank: number;
  descending?: boolean;
}) {
  return (
    <div>
      <Kicker className="border-b border-ink pb-2 text-ink">{title}</Kicker>
      <ol>
        {rows.map((row, index) => {
          const grade = (row.grade ?? "F") as SovereigntyGrade;
          return (
            <li key={row.domain} className="border-b border-border">
              <Link
                href={`/domains/${encodeURIComponent(row.domain)}`}
                className="group grid grid-cols-[2.25rem_minmax(0,1fr)_auto] items-baseline gap-3 py-3 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <span className="font-serif text-[26px] leading-none text-ink/30 tabular-nums italic">
                  {descending ? startRank - index : startRank + index}
                </span>
                <span className="min-w-0">
                  <span className="block truncate text-[14.5px] font-medium text-ink decoration-1 underline-offset-4 group-hover:underline">
                    {row.domain}
                  </span>
                  <span className="block text-[12px] text-muted">{row.sector}</span>
                </span>
                <span className="flex items-baseline gap-2.5">
                  <span className="font-mono text-[13px] text-ink tabular-nums">{row.score}</span>
                  <span
                    className={cn(
                      "w-3 font-grade text-[13px] font-bold",
                      GRADE_META[grade].textClass,
                    )}
                  >
                    {grade}
                  </span>
                </span>
              </Link>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function FullIndex({ ranked }: { ranked: DomainSummaryRow[] }) {
  return (
    <Collapsible.Root className="mt-10">
      <Collapsible.Trigger className="group flex w-full cursor-pointer items-center justify-between border-y border-border py-3 text-left focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink">
        <span className="text-[13px] font-medium text-ink">
          Full index <span className="font-normal text-muted">· all {ranked.length} sites</span>
        </span>
        <span
          aria-hidden="true"
          className="font-mono text-[12px] text-muted transition-transform duration-200 group-data-[panel-open]:rotate-45"
        >
          +
        </span>
      </Collapsible.Trigger>
      <Collapsible.Panel className="overflow-hidden">
        <ol className="columns-1 gap-10 pt-4 sm:columns-2 xl:columns-3">
          {ranked.map((row, index) => {
            const grade = (row.grade ?? "F") as SovereigntyGrade;
            return (
              <li key={row.domain} className="break-inside-avoid">
                <Link
                  href={`/domains/${encodeURIComponent(row.domain)}`}
                  className="grid grid-cols-[1.75rem_minmax(0,1fr)_auto_0.9rem] items-baseline gap-2 border-b border-border/70 py-1.5 text-[13px] hover:text-ink focus-visible:outline-2 focus-visible:outline-ink"
                >
                  <span className="font-mono text-[10.5px] text-muted tabular-nums">
                    {String(index + 1).padStart(2, "0")}
                  </span>
                  <span className="truncate text-body">{row.domain}</span>
                  <span className="font-mono text-[12px] text-ink tabular-nums">{row.score}</span>
                  <span
                    className={cn("font-grade text-[11px] font-bold", GRADE_META[grade].textClass)}
                  >
                    {grade}
                  </span>
                </Link>
              </li>
            );
          })}
        </ol>
      </Collapsible.Panel>
    </Collapsible.Root>
  );
}
