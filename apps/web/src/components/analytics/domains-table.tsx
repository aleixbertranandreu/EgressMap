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

const features = tableFeatures({
  rowSortingFeature,
  sortedRowModel: createSortedRowModel(),
  sortFns,
});

const columnHelper = createColumnHelper<typeof features, DomainSummaryRow>();

const columns = columnHelper.columns([
  columnHelper.accessor("domain", {
    header: "Domain",
    cell: (info) => (
      <Link
        href={`/domains/${encodeURIComponent(info.getValue())}`}
        className="font-semibold text-ink hover:underline"
      >
        {info.getValue()}
      </Link>
    ),
  }),
  columnHelper.accessor("sector", {
    header: "Sector",
    cell: (info) => <span className="font-sans text-muted">{info.getValue()}</span>,
  }),
  columnHelper.accessor("score", {
    header: "Grade",
    cell: (info) => {
      const { grade } = info.row.original;
      const score = info.getValue();
      if (grade === null || score === null) return <span className="text-muted">—</span>;
      return (
        <span className="inline-flex items-center gap-2 text-ink tabular-nums">
          <GradeBadge grade={grade} />
          <span>{score}</span>
        </span>
      );
    },
  }),
  columnHelper.accessor("preConsentThirdParties", {
    header: "Pre-Consent 3P",
    cell: (info) => <span className="tabular-nums">{info.getValue()}</span>,
  }),
  columnHelper.accessor("postRejectPersisting", {
    header: "Post-Reject",
    cell: (info) => {
      const value = info.getValue();
      // null = the reject flow was not evaluated (no banner / click failed): never shown as 0.
      if (value === null) {
        return (
          <span
            title="No recognised cookie banner: reject flow not evaluated"
            className="text-muted"
          >
            n/a
          </span>
        );
      }
      return (
        <span className={value > 0 ? "text-crimson-ink tabular-nums" : "text-eu-ink tabular-nums"}>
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
        <span className="text-muted">—</span>
      ) : (
        <span className="text-cobalt-ink tabular-nums">{value}%</span>
      );
    },
  }),
  columnHelper.accessor("legalEuPct", {
    header: "Legal EU",
    cell: (info) => {
      const value = info.getValue();
      return value === null ? (
        <span className="text-muted">—</span>
      ) : (
        <span className="text-eu-ink tabular-nums">{value}%</span>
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
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="font-mono text-[10.5px] tracking-[0.12em] text-muted uppercase">
            Scanned sites
          </p>
          <h2 className="mt-0.5 font-serif text-2xl font-normal text-ink">
            Domain Sovereignty Rankings
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative">
            <Search className="pointer-events-none absolute top-1/2 left-3 size-3.5 -translate-y-1/2 text-muted" />
            <input
              type="search"
              value={searchFilter}
              onChange={(e) => setSearchFilter(e.target.value)}
              placeholder="Filter domain..."
              aria-label="Filter domain"
              className="rounded-lg border border-border-strong bg-canvas/70 py-1.5 pr-3 pl-8 font-mono text-xs text-ink placeholder:text-muted/70 focus:border-white/40 focus:outline-none"
            />
          </div>

          <select
            aria-label="Filter by sector"
            value={sectorFilter}
            onChange={(e) => setSectorFilter(e.target.value)}
            className="rounded-lg border border-border-strong bg-surface-solid px-3 py-1.5 font-mono text-xs text-ink focus:border-white/40 focus:outline-none"
          >
            {sectors.map((sector) => (
              <option key={sector} value={sector}>
                {sector === "ALL" ? "All sectors" : sector}
              </option>
            ))}
          </select>

          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-border-strong bg-canvas/70 px-3 py-1.5 font-mono text-xs text-body">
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
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-border-strong bg-white/6 px-3 py-1.5 font-mono text-xs text-ink transition-colors hover:bg-white/12"
          >
            <Download className="size-3.5" />
            CSV
          </button>
        </div>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full border-collapse text-left text-xs">
          <thead>
            {table.getHeaderGroups().map((headerGroup) => (
              <tr
                key={headerGroup.id}
                className="border-b border-border font-mono text-[10.5px] tracking-[0.06em] text-muted uppercase"
              >
                {headerGroup.headers.map((header) => (
                  <th key={header.id} className="px-3 py-2.5 first:pl-0 last:pr-0">
                    <button
                      type="button"
                      onClick={header.column.getToggleSortingHandler()}
                      className="inline-flex cursor-pointer items-center gap-1 hover:text-ink"
                    >
                      <table.FlexRender header={header} />
                      <ArrowUpDown className="size-3 opacity-60" />
                    </button>
                  </th>
                ))}
              </tr>
            ))}
          </thead>
          <tbody className="divide-y divide-border font-mono">
            {table.getRowModel().rows.length === 0 ? (
              <tr>
                <td colSpan={columns.length} className="py-8 text-center text-muted">
                  No domains match the current filter criteria.
                </td>
              </tr>
            ) : (
              table.getRowModel().rows.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-white/4">
                  {row.getAllCells().map((cell) => (
                    <td key={cell.id} className="px-3 py-3 first:pl-0 last:pr-0">
                      <table.FlexRender cell={cell} />
                    </td>
                  ))}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}
