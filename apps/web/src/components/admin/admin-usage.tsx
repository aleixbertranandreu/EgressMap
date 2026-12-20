"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Segmented } from "@/components/ui/segmented";
import { fetchApiJson } from "@/lib/api/client";
import { useUsersList } from "@/lib/api/hooks";
import type { EndpointUsageStat } from "@/lib/types";
import { cn } from "@/lib/utils";

type Window = "24" | "168";

export function AdminUsage() {
  const [hours, setHours] = useState<Window>("24");
  const usage = useQuery({
    queryKey: ["admin", "usage", hours],
    queryFn: () => fetchApiJson<EndpointUsageStat[]>(`/admin/usage?hours=${hours}&limit=15`),
    placeholderData: keepPreviousData,
    staleTime: 30_000,
  });
  const users = useUsersList();

  const rows = usage.data ?? [];
  const total = rows.reduce((s, r) => s + r.requests, 0);
  const maxRequests = Math.max(1, ...rows.map((r) => r.requests));
  const maxP95 = Math.max(1, ...rows.map((r) => r.p95Ms));
  const errors = rows.reduce((s, r) => s + (r.requests * r.errorRatePct) / 100, 0);
  const people = [...(users.data ?? [])]
    .filter((u) => u.requestsLast24h > 0)
    .sort((a, b) => b.requestsLast24h - a.requestsLast24h)
    .slice(0, 8);
  const maxPerson = Math.max(1, ...people.map((p) => p.requestsLast24h));

  return (
    <div className="space-y-16">
      <section className="grid gap-x-14 gap-y-8 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div>
          <h2 className="text-[17px] font-semibold tracking-[-0.02em] text-ink">Platform usage</h2>
          <p className="mt-2 text-[14px] leading-relaxed text-body">
            Measured by the API itself on every request: volume per endpoint, the share that failed
            with a server error, and the 95th-percentile latency.
          </p>
          <dl className="mt-8 grid grid-cols-2 border-t border-border">
            <div className="py-4 pr-4">
              <dt className="text-[12px] text-muted">Requests</dt>
              <dd className="mt-1 font-mono text-[22px] font-medium leading-none text-ink tabular-nums">
                {total.toLocaleString("en")}
              </dd>
            </div>
            <div className="border-l border-border py-4 pl-4">
              <dt className="text-[12px] text-muted">Server errors</dt>
              <dd
                className={cn(
                  "mt-1 font-mono text-[22px] font-medium leading-none tabular-nums",
                  errors >= 1 ? "text-crimson-ink" : "text-eu-ink",
                )}
              >
                {Math.round(errors)}
              </dd>
            </div>
          </dl>
        </div>

        <div className="min-w-0">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
            <Segmented
              label="Time window"
              value={hours}
              options={[
                { value: "24", label: "Last 24 hours" },
                { value: "168", label: "Last 7 days" },
              ]}
              onChange={setHours}
            />
            <div className="flex items-center gap-4 text-[12px] text-muted">
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-[3px] w-3 rounded-[1px] bg-ink" /> requests
              </span>
              <span className="inline-flex items-center gap-1.5">
                <span aria-hidden="true" className="h-[2px] w-3 rounded-[1px] bg-cobalt-ink" /> p95
                latency
              </span>
            </div>
          </div>

          <div className="grid grid-cols-[minmax(0,1fr)_4.5rem_4rem_4.5rem] gap-3 border-b border-border pb-2.5 text-[11px] font-medium text-muted">
            <span>Endpoint</span>
            <span className="text-right">Req</span>
            <span className="text-right">5xx</span>
            <span className="text-right">p95</span>
          </div>
          {rows.length === 0 ? (
            <p className="py-8 text-[13px] text-muted">
              {usage.isLoading
                ? "Loading usage…"
                : usage.error
                  ? "Usage is unavailable."
                  : "No requests recorded in this window."}
            </p>
          ) : (
            <ol className={cn("transition-opacity", usage.isFetching && "opacity-60")}>
              {rows.map((row) => {
                const [method, ...rest] = row.endpoint.split(" ");
                return (
                  <li
                    key={row.endpoint}
                    className="grid grid-cols-[minmax(0,1fr)_4.5rem_4rem_4.5rem] items-center gap-3 border-b border-border py-2.5"
                  >
                    <div className="min-w-0">
                      <span className="block truncate font-mono text-[12px] text-ink">
                        <span className="mr-2 text-muted">{method}</span>
                        {rest.join(" ")}
                      </span>
                      <span className="mt-1.5 block h-[3px] bg-border/60">
                        <span
                          className="block h-full bg-ink transition-[width] duration-500 ease-out"
                          style={{ width: `${(row.requests / maxRequests) * 100}%` }}
                        />
                      </span>
                      <span className="mt-[3px] block h-[2px]">
                        <span
                          className="block h-full bg-cobalt-ink/80 transition-[width] duration-500 ease-out"
                          style={{ width: `${(row.p95Ms / maxP95) * 100}%` }}
                        />
                      </span>
                    </div>
                    <span className="text-right font-mono text-[12px] text-ink tabular-nums">
                      {row.requests.toLocaleString("en")}
                    </span>
                    <span
                      className={cn(
                        "text-right font-mono text-[12px] tabular-nums",
                        row.errorRatePct > 0 ? "text-crimson-ink" : "text-muted",
                      )}
                    >
                      {row.errorRatePct.toFixed(1)}%
                    </span>
                    <span className="text-right font-mono text-[12px] text-cobalt-ink tabular-nums">
                      {row.p95Ms.toFixed(0)}ms
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
        </div>
      </section>

      <section className="grid gap-x-14 gap-y-6 lg:grid-cols-[minmax(0,380px)_minmax(0,1fr)]">
        <div>
          <h3 className="text-[15px] font-semibold tracking-[-0.01em] text-ink">Per user</h3>
          <p className="mt-2 text-[14px] leading-relaxed text-body">
            Signed-in requests in the last 24 hours. Anonymous visitors are counted per endpoint
            above, never per person.
          </p>
        </div>
        <div className="min-w-0">
          <h3 className="border-b border-border pb-2.5 text-sm font-semibold text-ink">
            Most active accounts
          </h3>
          {people.length === 0 ? (
            <p className="py-8 text-[13px] text-muted">
              No signed-in requests in the last 24 hours.
            </p>
          ) : (
            <ol>
              {people.map((person) => (
                <li
                  key={person.id}
                  className="grid grid-cols-[minmax(0,14rem)_minmax(0,1fr)_4rem] items-center gap-4 border-b border-border py-2.5"
                >
                  <span className="truncate font-mono text-[12px] text-ink">{person.email}</span>
                  <span className="block h-[3px] bg-border/60">
                    <span
                      className={cn(
                        "block h-full",
                        person.role === "admin" ? "bg-cobalt-ink" : "bg-ink",
                      )}
                      style={{ width: `${(person.requestsLast24h / maxPerson) * 100}%` }}
                    />
                  </span>
                  <span className="text-right font-mono text-[12px] text-ink tabular-nums">
                    {person.requestsLast24h}
                  </span>
                </li>
              ))}
            </ol>
          )}
        </div>
      </section>
    </div>
  );
}
