"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useDeferredValue, useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { fetchApiPage } from "@/lib/api/client";
import type { RawObservation } from "@/lib/types";
import { cn } from "@/lib/utils";

const PAGE_SIZE = 50;
type PhaseFilter = "all" | "pre_consent" | "post_reject";

export function AdminRawData() {
  const [domain, setDomain] = useState("");
  const [phase, setPhase] = useState<PhaseFilter>("all");
  const [page, setPage] = useState(1);
  const deferredDomain = useDeferredValue(domain.trim().toLowerCase());

  const params = new URLSearchParams({ page: String(page), limit: String(PAGE_SIZE) });
  if (deferredDomain) params.set("domain", deferredDomain);
  if (phase !== "all") params.set("phase", phase);

  const query = useQuery({
    queryKey: ["admin", "raw", deferredDomain, phase, page],
    queryFn: () => fetchApiPage<RawObservation>(`/admin/raw/observations?${params}`),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const rows = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <section>
      <div className="grid gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)] lg:items-end">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">
            Raw retrieved data
          </h2>
          <p className="mt-2 text-[14px] leading-relaxed text-body">
            Every server contact exactly as the ETL stored it, joined with its RIPEstat network and
            its GLEIF legal parent. Nothing on this tab is aggregated.
          </p>
        </div>
        <div className="flex flex-wrap items-end gap-x-8 gap-y-4">
          <label className="block min-w-[220px] flex-1">
            <span className="text-[12px] text-muted">Site</span>
            <input
              type="search"
              value={domain}
              onChange={(e) => {
                setDomain(e.target.value);
                setPage(1);
              }}
              placeholder="e.g. elpais.com"
              spellCheck={false}
              className="mt-1.5 block w-full rounded-[8px] border border-border bg-subtle px-3 py-2 font-mono text-xs placeholder:font-sans text-ink placeholder:text-muted focus:border-border-strong focus:outline-none"
            />
          </label>
          <Segmented
            label="Phase"
            value={phase}
            options={[
              { value: "all", label: "Both phases" },
              { value: "pre_consent", label: "Pre-consent" },
              { value: "post_reject", label: "Post-reject" },
            ]}
            onChange={(next) => {
              setPhase(next);
              setPage(1);
            }}
          />
        </div>
      </div>

      <div className="mt-8 flex flex-wrap items-baseline justify-between gap-3 border-b border-border pb-2.5">
        <h3 className="text-sm font-semibold text-ink">scan_observations</h3>
        <span className="font-mono text-[11px] text-muted tabular-nums">
          {total.toLocaleString("en")} rows
        </span>
      </div>

      <div className={cn("overflow-x-auto transition-opacity", query.isFetching && "opacity-60")}>
        <table className="w-full min-w-[980px] border-collapse text-left font-mono text-[11.5px]">
          <thead>
            <tr className="border-b border-border font-sans text-[11.5px] text-muted">
              <th className="py-2.5 pr-3 font-normal">Site</th>
              <th className="px-3 py-2.5 font-normal">Phase</th>
              <th className="px-3 py-2.5 font-normal">Host · IP</th>
              <th className="px-3 py-2.5 font-normal">ASN holder (RIPEstat)</th>
              <th className="px-3 py-2.5 font-normal">Server</th>
              <th className="px-3 py-2.5 font-normal">Legal parent (GLEIF)</th>
              <th className="px-3 py-2.5 text-right font-normal">Req</th>
              <th className="py-2.5 pl-3 text-right font-normal">Cookies</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((o) => (
              <tr
                key={`${o.domain}:${o.scanDate}:${o.phase}:${o.host}:${o.ip}`}
                className="border-b border-border/70 align-top hover:bg-subtle/60"
              >
                <td className="py-2 pr-3 text-ink">
                  {o.domain}
                  <span className="block text-[10.5px] text-muted">{o.scanDate}</span>
                </td>
                <td
                  className={cn(
                    "px-3 py-2",
                    o.phase === "pre_consent" ? "text-amber-ink" : "text-crimson-ink",
                  )}
                >
                  {o.phase === "pre_consent" ? "pre" : "post"}
                </td>
                <td className="max-w-[240px] px-3 py-2">
                  <span className="block truncate text-body" title={o.host}>
                    {o.host}
                  </span>
                  <span className="block text-[10.5px] text-muted">{o.ip}</span>
                </td>
                <td className="max-w-[220px] px-3 py-2">
                  <span className="block truncate text-body" title={o.asnHolder ?? undefined}>
                    {o.asnHolder ?? "—"}
                  </span>
                  <span className="block text-[10.5px] text-muted">
                    {o.asn ? `AS${o.asn}` : "no ASN"}
                  </span>
                </td>
                <td className="px-3 py-2 text-body">
                  {o.physicalCountry ?? "—"}
                  {o.physicalCity ? <span className="text-muted"> · {o.physicalCity}</span> : null}
                  {o.rttMs != null ? (
                    <span className="block text-[10.5px] text-muted">{o.rttMs.toFixed(0)} ms</span>
                  ) : null}
                </td>
                <td className="max-w-[240px] px-3 py-2">
                  <span className="block truncate text-body" title={o.legalParent ?? undefined}>
                    {o.legalParent ?? <span className="text-muted">—</span>}
                  </span>
                  <span className="block text-[10.5px] text-muted">
                    {o.parentCountry ?? ""} {o.gleifMatch ? `· ${o.gleifMatch}` : ""}
                  </span>
                </td>
                <td className="px-3 py-2 text-right text-ink tabular-nums">{o.requests}</td>
                <td className="py-2 pl-3 text-right text-body tabular-nums">{o.cookiesSet}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {rows.length === 0 && !query.isLoading ? (
          <p className="py-10 font-sans text-[13px] text-muted">
            {query.error ? "Could not load observations." : "No observation matches this filter."}
          </p>
        ) : null}
      </div>

      <nav aria-label="Pages" className="mt-5 flex items-center justify-between text-[13px]">
        <button
          type="button"
          disabled={page <= 1}
          onClick={() => setPage((p) => p - 1)}
          className="cursor-pointer text-ink disabled:cursor-default disabled:text-muted/50"
        >
          Newer
        </button>
        <span className="font-mono text-[11.5px] text-muted tabular-nums">
          page {page} of {pages}
        </span>
        <button
          type="button"
          disabled={page >= pages}
          onClick={() => setPage((p) => p + 1)}
          className="cursor-pointer text-ink disabled:cursor-default disabled:text-muted/50"
        >
          Older
        </button>
      </nav>
    </section>
  );
}
