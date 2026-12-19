"use client";

import { useState } from "react";
import {
  Chapter,
  countryName,
  Figure,
  Kicker,
  legalName,
  Segmented,
  Swatch,
} from "@/components/atlas/atlas-kit";
import { useConcentration } from "@/lib/api/hooks";
import type { Concentration, ConcentrationEntry } from "@/lib/types";
import { cn } from "@/lib/utils";

type Phase = "pre_consent" | "post_reject";

function tone(entry: Pick<ConcentrationEntry, "eu">) {
  if (entry.eu === true) return { text: "text-eu-ink", bg: "bg-eu-ink", label: "EU" };
  if (entry.eu === false)
    return { text: "text-crimson-ink", bg: "bg-crimson-ink", label: "Non-EU" };
  return { text: "text-muted", bg: "bg-muted/60", label: "Unconfirmed" };
}

export function ChapterConcentration({ initial }: { initial: Concentration | undefined }) {
  const [phase, setPhase] = useState<Phase>("pre_consent");
  const query = useConcentration(phase);
  const data = query.data ?? (phase === "pre_consent" ? initial : undefined);
  const leader = data?.operators[0];

  return (
    <Chapter
      id="concentration"
      number="04"
      kicker="Who gets the traffic"
      title="A handful of companies sit behind most of Europe’s web"
      dek={
        <>
          <p>
            We group every request by the company that legally owns the server it reached. Where
            GLEIF has no record, we fall back to the network operator from RIPEstat and mark it
            unconfirmed.
          </p>
          <p className="mt-3 text-muted">
            Switch to &ldquo;After Reject all&rdquo; to see who still gets traffic once you have
            said no.
          </p>
        </>
      }
      margin={
        data ? (
          <div className="space-y-8">
            <Figure
              value={Math.round(data.top3SharePct)}
              unit="%"
              label="of all located requests land with just three operators"
            />
            {leader ? (
              <p className="border-t border-border pt-4 text-[14px] leading-relaxed text-body">
                <span className="font-medium text-ink">{legalName(leader.label)}</span> alone is
                contacted by{" "}
                <span className="font-mono text-ink tabular-nums">{leader.domains}</span> of the{" "}
                <span className="font-mono tabular-nums">{data.scannedDomains}</span> sites we
                loaded.
              </p>
            ) : null}
          </div>
        ) : null
      }
      source="Probe request counts per (host, IP) × RIPEstat ASN holder × GLEIF ultimate parent and its registered jurisdiction."
    >
      <Segmented
        label="Phase"
        value={phase}
        options={[
          { value: "pre_consent", label: "Before consent" },
          { value: "post_reject", label: "After Reject all" },
        ]}
        onChange={setPhase}
        className="mb-8"
      />

      {!data ? (
        <p className="border-y border-border py-10 text-sm text-muted">
          {query.isLoading ? "Loading operators…" : "No concentration data available yet."}
        </p>
      ) : (
        <div className={cn("transition-opacity duration-200", query.isFetching && "opacity-60")}>
          <JurisdictionStrip data={data} />
          <div className="mt-14 grid gap-x-12 gap-y-12 xl:grid-cols-[minmax(0,1.6fr)_minmax(0,1fr)]">
            <OperatorList data={data} />
            <CountryList data={data} />
          </div>
        </div>
      )}
    </Chapter>
  );
}

function JurisdictionStrip({ data }: { data: Concentration }) {
  const parts = [
    {
      key: "eu",
      label: "EU-owned",
      value: data.euSharePct,
      className: "bg-eu-ink",
      text: "text-eu-ink",
    },
    {
      key: "non",
      label: "Non-EU-owned",
      value: data.nonEuSharePct,
      className: "bg-crimson-ink",
      text: "text-crimson-ink",
    },
    {
      key: "unk",
      label: "Owner unconfirmed",
      value: data.unconfirmedSharePct,
      className:
        "bg-[repeating-linear-gradient(135deg,var(--border-strong)_0_2px,transparent_2px_6px)]",
      text: "text-muted",
    },
  ];
  return (
    <div>
      <Kicker className="mb-3">
        Every located request, by the owner&rsquo;s jurisdiction ·{" "}
        <span className="text-ink tabular-nums">{data.totalRequests.toLocaleString("en")}</span>{" "}
        requests
      </Kicker>
      <div
        role="img"
        aria-label={parts.map((p) => `${p.label} ${p.value}%`).join(", ")}
        className="flex h-11 w-full gap-[2px]"
      >
        {parts
          .filter((p) => p.value > 0)
          .map((p) => (
            <span
              key={p.key}
              className={cn("h-full transition-[flex-grow] duration-500 ease-out", p.className)}
              style={{ flexGrow: p.value, flexBasis: 0 }}
            />
          ))}
      </div>
      <div className="mt-3 flex flex-wrap gap-x-8 gap-y-2">
        {parts.map((p) => (
          <div key={p.key} className="flex items-baseline gap-2">
            <span className={cn("font-serif text-[30px] leading-none tabular-nums", p.text)}>
              {Math.round(p.value)}
              <span className="text-[0.55em] align-top">%</span>
            </span>
            <span className="text-[12.5px] text-muted">{p.label}</span>
          </div>
        ))}
      </div>
    </div>
  );
}

function OperatorList({ data }: { data: Concentration }) {
  const max = Math.max(...data.operators.map((o) => o.sharePct), 1);
  return (
    <div>
      <div className="grid grid-cols-[1.5rem_minmax(0,1fr)_4.5rem] items-end gap-3 border-b border-ink pb-2 sm:grid-cols-[1.5rem_minmax(0,1fr)_5.5rem_4rem]">
        <span />
        <Kicker className="text-ink">Operator</Kicker>
        <Kicker className="hidden text-right text-ink sm:block">Reach</Kicker>
        <Kicker className="text-right text-ink">Share</Kicker>
      </div>
      <ol>
        {data.operators.map((op, index) => {
          const t = tone(op);
          return (
            <li
              key={op.key}
              className="grid grid-cols-[1.5rem_minmax(0,1fr)_4.5rem] items-center gap-3 border-b border-border py-3 sm:grid-cols-[1.5rem_minmax(0,1fr)_5.5rem_4rem]"
            >
              <span className="font-serif text-[20px] leading-none text-ink/30 tabular-nums italic">
                {index + 1}
              </span>
              <div className="min-w-0">
                <div className="flex items-baseline gap-2">
                  <span className="truncate text-[13.5px] font-medium text-ink" title={op.label}>
                    {legalName(op.label)}
                  </span>
                  <span className={cn("shrink-0 font-mono text-[10.5px]", t.text)}>
                    {op.country ?? (op.confirmed ? "" : "ASN")}
                  </span>
                </div>
                <div className="mt-1.5 h-[3px] w-full bg-border/60">
                  <div
                    className={cn("h-full transition-[width] duration-500 ease-out", t.bg)}
                    style={{ width: `${(op.sharePct / max) * 100}%` }}
                  />
                </div>
              </div>
              <span className="hidden text-right font-mono text-[12px] text-body tabular-nums sm:block">
                {op.domains}
                <span className="text-muted"> sites</span>
              </span>
              <span className="text-right font-mono text-[12.5px] text-ink tabular-nums">
                {op.sharePct.toFixed(1)}%
              </span>
            </li>
          );
        })}
      </ol>
      <div className="mt-4 flex flex-wrap gap-x-5 gap-y-1.5 text-[12px] text-muted">
        <span className="inline-flex items-center gap-1.5">
          <Swatch shape="bar" className="text-eu-ink" /> EU parent
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Swatch shape="bar" className="text-crimson-ink" /> Non-EU parent
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Swatch shape="bar" className="text-muted" /> Network operator only (no GLEIF match)
        </span>
      </div>
    </div>
  );
}

function CountryList({ data }: { data: Concentration }) {
  const max = Math.max(...data.countries.map((c) => c.sharePct), 1);
  return (
    <div>
      <Kicker className="border-b border-ink pb-2 text-ink">Owner&rsquo;s jurisdiction</Kicker>
      <ul>
        {data.countries.map((c) => {
          const t = tone(c);
          return (
            <li key={c.key} className="border-b border-border py-2.5">
              <div className="flex items-baseline justify-between gap-3 text-[13px]">
                <span className="min-w-0 truncate">
                  <span className={cn("mr-2 font-mono text-[11px]", t.text)}>{c.key}</span>
                  <span className="text-body">{countryName(c.key)}</span>
                </span>
                <span className="font-mono text-[12px] text-ink tabular-nums">
                  {c.sharePct.toFixed(1)}%
                </span>
              </div>
              <div className="mt-1.5 h-[2px] w-full">
                <div
                  className={cn("h-full transition-[width] duration-500 ease-out", t.bg)}
                  style={{ width: `${(c.sharePct / max) * 100}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}
