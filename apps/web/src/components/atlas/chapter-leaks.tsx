"use client";

import Link from "next/link";
import { useState } from "react";
import { Chapter, Figure, Kicker, Swatch } from "@/components/atlas/atlas-kit";
import type { DomainSummaryRow, RejectOutcome } from "@/lib/types";
import { cn } from "@/lib/utils";

const COLLAPSED = 12;

const OUTCOME: Record<RejectOutcome, { label: string; className: string }> = {
  clicked: { label: "Rejected", className: "text-body" },
  no_banner: { label: "No banner", className: "text-muted" },
  failed: { label: "Reject failed", className: "text-amber-ink" },
  not_attempted: { label: "Not tested", className: "text-muted" },
};

export function ChapterLeaks({ rows }: { rows: DomainSummaryRow[] }) {
  const [expanded, setExpanded] = useState(false);
  const scored = rows.filter((r) => r.score !== null);
  const leaking = scored
    .filter((r) => r.preConsentThirdParties > 0)
    .sort(
      (a, b) =>
        b.preConsentThirdParties - a.preConsentThirdParties ||
        (b.postRejectPersisting ?? 0) - (a.postRejectPersisting ?? 0) ||
        a.domain.localeCompare(b.domain),
    );
  const clean = scored
    .filter((r) => r.preConsentThirdParties === 0)
    .sort((a, b) => a.domain.localeCompare(b.domain));
  const tested = scored.filter((r) => r.postRejectPersisting !== null);
  const persisting = tested.filter((r) => (r.postRejectPersisting ?? 0) > 0);
  const totalCalls = leaking.reduce((s, r) => s + r.preConsentThirdParties, 0);
  const shown = expanded ? leaking : leaking.slice(0, COLLAPSED);

  const cmps = new Map<string, number>();
  for (const row of scored) {
    if (row.cmpName) cmps.set(row.cmpName, (cmps.get(row.cmpName) ?? 0) + 1);
  }
  const cmpList = [...cmps.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));

  return (
    <Chapter
      id="leaks"
      number="03"
      kicker="Before you click"
      title={
        <>
          The banner asks for permission.{" "}
          <em className="text-crimson-ink">The page already sent the data.</em>
        </>
      }
      dek={
        <>
          <p>
            Each square is one third-party company the page contacted{" "}
            <span className="text-ink">before</span> anyone touched the cookie banner. Then our
            browser pressed &ldquo;Reject all&rdquo; and reloaded.
          </p>
          <p className="mt-3">
            The crimson squares are the companies the page{" "}
            <span className="text-ink">kept calling</span> after the refusal.
          </p>
        </>
      }
      margin={
        <div className="space-y-8">
          <Figure
            value={leaking.length}
            unit={`/${scored.length}`}
            tone="amber"
            label={`sites call third parties before consent, ${totalCalls} companies in total`}
          />
          <Figure
            value={persisting.length}
            unit={`/${tested.length}`}
            tone="crimson"
            label="sites keep calling some of them after you click “Reject all”"
          />
          {cmpList.length > 0 ? (
            <div>
              <Kicker className="border-b border-border pb-2">Consent banners seen</Kicker>
              <ul className="mt-1">
                {cmpList.slice(0, 6).map(([name, count]) => (
                  <li
                    key={name}
                    className="flex items-baseline justify-between border-b border-border/70 py-1.5 text-[13px]"
                  >
                    <span className="capitalize text-body">{name}</span>
                    <span className="font-mono text-[12px] text-ink tabular-nums">{count}</span>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </div>
      }
      source="Playwright probe with @duckduckgo/autoconsent: third-party hosts seen in the pre_consent phase, and those seen again in the post_reject phase."
    >
      <div className="mb-6 flex flex-wrap items-center gap-x-5 gap-y-1.5 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Swatch shape="square" className="text-amber-ink" /> Called before consent
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Swatch shape="square" className="text-crimson-ink" /> Still called after &ldquo;Reject
          all&rdquo;
        </span>
      </div>

      {leaking.length === 0 ? (
        <p className="border-y border-border py-10 text-sm text-muted">
          No measured site contacted a third party before consent.
        </p>
      ) : (
        <ol className="border-t border-ink">
          {shown.map((row) => (
            <TallyRow key={row.domain} row={row} />
          ))}
        </ol>
      )}

      {leaking.length > COLLAPSED ? (
        <button
          type="button"
          onClick={() => setExpanded((v) => !v)}
          className="mt-4 cursor-pointer text-[12.5px] font-medium text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {expanded ? "Show the worst offenders only" : `Show all ${leaking.length} sites`}
        </button>
      ) : null}

      {clean.length > 0 ? (
        <div className="mt-12 border-l-2 border-eu-ink pl-5">
          <Kicker className="text-eu-ink">Clean before consent · {clean.length}</Kicker>
          <p className="mt-2 text-[14px] leading-relaxed text-body">
            {clean.map((row, index) => (
              <span key={row.domain}>
                <Link
                  href={`/domains/${encodeURIComponent(row.domain)}`}
                  className="text-ink decoration-eu-ink/50 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-ink"
                >
                  {row.domain}
                </Link>
                {index < clean.length - 1 ? <span className="text-muted">, </span> : null}
              </span>
            ))}
            <span className="text-muted">
              {" "}
              — no third party was contacted until the visitor decided.
            </span>
          </p>
        </div>
      ) : null}
    </Chapter>
  );
}

function TallyRow({ row }: { row: DomainSummaryRow }) {
  const total = row.preConsentThirdParties;
  const kept = Math.min(row.postRejectPersisting ?? 0, total);
  const outcome = OUTCOME[row.rejectOutcome];

  return (
    <li className="grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] gap-x-5 gap-y-2 border-b border-border py-3 sm:grid-cols-[minmax(0,12rem)_minmax(0,1fr)_6.5rem]">
      <div className="min-w-0">
        <Link
          href={`/domains/${encodeURIComponent(row.domain)}`}
          className="block truncate text-[13.5px] font-medium text-ink decoration-1 underline-offset-4 hover:underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {row.domain}
        </Link>
        <span className="block font-mono text-[11px] text-muted tabular-nums">
          {total} before
          {row.postRejectPersisting !== null ? (
            <>
              {" · "}
              <span className={kept > 0 ? "text-crimson-ink" : undefined}>{kept} after</span>
            </>
          ) : null}
        </span>
      </div>

      <div
        role="img"
        aria-label={`${total} third parties before consent, ${kept} still contacted after reject`}
        className="flex flex-wrap content-center gap-[3px] self-center"
      >
        {Array.from({ length: total }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: squares are identical tally marks
            key={i}
            className={cn(
              "size-[9px] rounded-[1px]",
              i < kept ? "bg-crimson-ink" : "bg-amber-ink/75",
            )}
          />
        ))}
      </div>

      <div className="col-start-2 text-[12px] sm:col-start-auto sm:self-center sm:text-right">
        <span className={outcome.className}>{outcome.label}</span>
        {row.cmpName ? (
          <span className="block font-mono text-[10.5px] text-muted capitalize">{row.cmpName}</span>
        ) : null}
      </div>
    </li>
  );
}
