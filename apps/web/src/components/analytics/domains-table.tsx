"use client";

import {
  createColumnHelper,
  createSortedRowModel,
  rowSortingFeature,
  type SortingState,
  sortFns,
  tableFeatures,
  useTable,
} from "@tanstack/react-table";
import { ArrowUpDown, Download, Search } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { GradeBadge } from "@/components/ui/grade-scale";
import { SovereigntyBadge } from "@/components/ui/sovereignty-badge";
import type { DomainSummaryRow } from "@/lib/types";
import { cn } from "@/lib/utils";

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
});

const columnHelper = createColumnHelper<typeof features, DomainSummaryRow>();

const NUMERIC_COLUMNS = new Set([
  "score",
  "preConsentThirdParties",
  "postRejectPersisting",
  "physicalEuPct",
  "legalEuPct",
]);

const columns = columnHelper.columns([
  columnHelper.accessor("domain", {
    header: "Domain",
    cell: (info) => (
      <Link
        href={`/domains/${encodeURIComponent(info.getValue())}`}
        className="font-mono font-medium text-ink transition-colors hover:text-cobalt-ink hover:underline"
      >
        {info.getValue()}
      </Link>
    ),
  }),
  columnHelper.accessor("sector", {
    header: "Sector",
    cell: (info) => <span className="text-muted">{info.getValue()}</span>,
  }),
  columnHelper.accessor("score", {
    header: "Grade",
    cell: (info) => {
      const { grade } = info.row.original;
      const score = info.getValue();
      if (grade === null || score === null) return <span className="font-mono text-muted">—</span>;
      return (
        <span className="inline-flex items-baseline justify-end gap-2 font-mono text-ink tabular-nums">
          <GradeBadge grade={grade} />
          <span>{score}</span>
        </span>
      );
    },
  }),
  columnHelper.accessor("preConsentThirdParties", {
    header: "Before consent",
    cell: (info) => <span className="font-mono text-body tabular-nums">{info.getValue()}</span>,
  }),
  columnHelper.accessor("postRejectPersisting", {
    header: "After reject",
    cell: (info) => {
      const value = info.getValue();
      // null = the reject flow was not evaluated (no banner / click failed): never shown as 0.
      if (value === null) {
        return (
          <span
            title="No recognised cookie banner: reject flow not evaluated"
            className="font-mono text-muted"
          >
            n/a
          </span>
        );
      }
      return (
        <span
          className={cn("font-mono tabular-nums", value > 0 ? "text-crimson-ink" : "text-eu-ink")}
        >
          {value}
        </span>
      );
    },
  }),
  columnHelper.accessor("physicalEuPct", {
    header: "Physical EU",
    cell: (info) => {
      const value = info.getValue();
      return value === null ? (
        <span className="font-mono text-muted">—</span>
      ) : (
        <span className="font-mono text-cobalt-ink tabular-nums">{value}%</span>
      );
    },
  }),
  columnHelper.accessor("legalEuPct", {
    header: "Legal EU",
    cell: (info) => {
      const value = info.getValue();
      return value === null ? (
        <span className="font-mono text-muted">—</span>
      ) : (
        <span className="font-mono text-eu-ink tabular-nums">{value}%</span>
      );
    },
  }),
  columnHelper.accessor("cloudActExposed", {
    header: "Exposure",
    cell: (info) => {
      const exposed = info.getValue();
      return (
        <SovereigntyBadge
          category={exposed ? "EU_EDGE_US_PARENT" : "EU_SOVEREIGN"}
          label={exposed ? "US CLOUD Act" : "EU Sovereign"}
        />
      );
    },
  }),
]);

interface DomainsTableProps {
  rows: DomainSummaryRow[];
}

export function DomainsTable({ rows }: DomainsTableProps) {
  const [searchFilter, setSearchFilter] = useState("");
  const [sectorFilter, setSectorFilter] = useState("ALL");
  const [cloudActOnly, setCloudActOnly] = useState(false);
  const [sorting, setSorting] = useState<SortingState>([{ id: "score", desc: false }]);

  const sectors = useMemo(() => {
    const unique = new Set(rows.map((row) => row.sector));
    return ["ALL", ...Array.from(unique)];
  }, [rows]);

  const filteredData = useMemo(() => {
    return rows.filter((row) => {
      if (sectorFilter !== "ALL" && row.sector !== sectorFilter) return false;
      if (cloudActOnly && !row.cloudActExposed) return false;
      if (searchFilter.trim() && !row.domain.toLowerCase().includes(searchFilter.toLowerCase())) {
        return false;
      }
      return true;
    });
  }, [rows, sectorFilter, cloudActOnly, searchFilter]);

  const table = useTable({
    features,
    data: filteredData,
    columns,
    state: { sorting },
    onSortingChange: setSorting,
  });

  function exportCsv() {
    const header = [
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
      ...filteredData.map((r) =>
        [
          r.domain,
          r.sector,
          r.score,
          r.grade,
          r.preConsentThirdParties,
          r.postRejectPersisting,
          r.physicalEuPct,
          r.legalEuPct,
          r.cloudActExposed,
        ].join(","),
      ),
    ];
    const blob = new Blob([lines.join("\n")], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "egressmap-watchlist.csv";
    link.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="border-t border-white/10 pt-10">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="text-lg font-medium tracking-[-0.02em] text-ink">
            Domain sovereignty rankings
          </h2>
          <p className="mt-0.5 text-xs text-muted">
            Showing <span className="font-mono text-body tabular-nums">{filteredData.length}</span>{" "}
            of <span className="font-mono text-body tabular-nums">{rows.length}</span> monitored
            sites.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter domain..."
              aria-label="Filter domain"
              className="rounded-md border border-white/12 bg-surface-solid py-1.5 pr-3 pl-8 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted/70 focus:border-white/35 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by sector"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="rounded-md border border-white/12 bg-surface-solid px-3 py-1.5 text-xs text-ink focus:border-white/35 focus:outline-none"
          >
            {sectors.map((sector) => (
              <option key={sector} value={sector}>
                {sector === "ALL" ? "All sectors" : sector}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-md border border-white/12 bg-surface-solid px-3 py-1.5 text-xs text-body">
            <input
              type="checkbox"
              checked={cloudActOnly}
              onChange={(e) => setCloudActOnly(e.target.checked)}
              className="accent-amber-ink"
            />
            CLOUD Act only
          </label>

          <button
            type="button"
            onClick={exportCsv}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-ink transition-colors hover:border-white/25 hover:bg-white/[0.08] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            <Download className="size-3.5" />
            Export CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-b border-white/12 text-xs text-muted">
                {headerGroup.headers.map((header) => {
                  const isNumeric = NUMERIC_COLUMNS.has(header.column.id);
                  return (
                    <th
                      key={header.id}
                      className={cn(
                        "px-3 py-2.5 font-medium first:pl-0 last:pr-0",
                        isNumeric && "text-right",
                      )}
                    >
                      <button
                        type="button"
                        onClick={header.column.getToggleSortingHandler()}
                        className={cn(
                          "inline-flex cursor-pointer items-center gap-1 transition-colors hover:text-ink",
                          isNumeric && "flex-row-reverse",
                        )}
                      >
                        <table.FlexRender header={header} />
                        <ArrowUpDown className="size-3 opacity-55" />
                      </button>
                    </th>
                  );
                })}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-white/8">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-10 text-center text-xs text-muted">
                  No domains match the current filter criteria.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-white/[0.03]">
                  {row.getAllCells().map((cell) => {
                    const isNumeric = NUMERIC_COLUMNS.has(cell.column.id);
                    return (
                      <td
                        key={cell.id}
                        className={cn("px-3 py-3 first:pl-0 last:pr-0", isNumeric && "text-right")}
                      >
                        <table.FlexRender cell={cell} />
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
