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
        onClick={(e) => e.stopPropagation()}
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
    header: "Pre-3P",
    cell: (info) => <span className="font-mono text-body tabular-nums">{info.getValue()}</span>,
  }),
  columnHelper.accessor("postRejectPersisting", {
    header: "Post-rej",
    cell: (info) => {
      const value = info.getValue();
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
    header: "Phys EU",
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
      // No US owner confirmed is not the same as sovereign: GLEIF may simply not know the owner.
      return exposed ? (
        <SovereigntyBadge category="EU_EDGE_US_PARENT" label="CLOUD Act" />
      ) : (
        <span className="text-xs text-muted">None confirmed</span>
      );
    },
  }),
]);

interface DomainsTableProps {
  rows: DomainSummaryRow[];
  activeDomain?: string | null;
  onSelectDomain?: (domain: string) => void;
  onHoverDomain?: (domain: string) => void;
}

export function DomainsTable({
  rows,
  activeDomain,
  onSelectDomain,
  onHoverDomain,
}: DomainsTableProps) {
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
    <section>
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-baseline gap-2">
          <h2 className="text-sm font-semibold text-ink">Domain sovereignty rankings</h2>
          <span className="font-mono text-xs text-muted tabular-nums">
            {filteredData.length}/{rows.length}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-0 size-3.5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter domain…"
              aria-label="Filter domain"
              className="w-36 border-b border-border bg-transparent py-0.5 pl-5 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted/80 focus:border-ink focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by sector"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="border-b border-border bg-transparent py-0.5 text-xs text-ink focus:border-ink focus:outline-none"
          >
            {sectors.map((sector) => (
              <option key={sector} value={sector} className="bg-surface-solid text-ink">
                {sector === "ALL" ? "All sectors" : sector}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-body">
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
            className="inline-flex cursor-pointer items-center gap-1 rounded-[4px] border border-border-strong px-2 py-0.5 text-xs font-medium text-ink transition-colors hover:border-ink"
          >
            <Download className="size-3" />
            CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr key={headerGroup.id} className="border-b border-border text-[11px] text-muted">
                {headerGroup.headers.map((header) => {
                  const isNumeric = NUMERIC_COLUMNS.has(header.column.id);
                  return (
                    <th
                      key={header.id}
                      className={cn(
                        "px-2.5 py-2 font-medium first:pl-0 last:pr-0",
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
          <tbody className="divide-y divide-border">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-10 text-center text-xs text-muted">
                  No domains match the current filter criteria.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => {
                const isSelected = activeDomain === row.original.domain;
                return (
                  <tr
                    key={row.id}
                    onMouseEnter={() => onHoverDomain?.(row.original.domain)}
                    onClick={() => onSelectDomain?.(row.original.domain)}
                    className={cn(
                      "transition-colors",
                      onSelectDomain && "cursor-pointer",
                      isSelected ? "bg-subtle" : "hover:bg-subtle/60",
                    )}
                  >
                    {row.getAllCells().map((cell) => {
                      const isNumeric = NUMERIC_COLUMNS.has(cell.column.id);
                      return (
                        <td
                          key={cell.id}
                          className={cn(
                            "px-2.5 py-2.5 first:pl-1.5 last:pr-1.5",
                            isNumeric && "text-right",
                          )}
                        >
                          <table.FlexRender cell={cell} />
                        </td>
                      );
                    })}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
