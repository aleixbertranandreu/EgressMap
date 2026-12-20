import type { ReactNode } from "react";
import type { DataMeta } from "@/lib/types";
import { cn } from "@/lib/utils";

type NoticeKind = "loading" | "empty" | "offline" | "error";

interface DataNoticeProps {
  kind: NoticeKind;
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Open, unboxed editorial notice separated only by horizontal hairlines. */
export function DataNotice({ kind, title, children, action, className }: DataNoticeProps) {
  return (
    <div
      role={kind === "error" || kind === "offline" ? "alert" : "status"}
      className={cn("border-y border-border py-14", className)}
    >
      <div className="max-w-lg space-y-2.5">
        <div className="text-base font-medium text-ink">
          <span className={kind === "loading" ? "animate-pulse" : undefined}>{title}</span>
        </div>
        {children ? <div className="text-sm leading-relaxed text-muted">{children}</div> : null}
        {action ? <div className="pt-2">{action}</div> : null}
      </div>
    </div>
  );
}

/** Inline provenance notice shown when upstream sources are stale or incomplete. */
export function FreshnessNotice({ meta, className }: { meta: DataMeta; className?: string }) {
  const stale = meta.stale && meta.dataAgeSeconds != null;
  // Across dozens of sites a few locations are always approximate or an owner unresolved: say what
  // that means in plain words, quietly. Only stale data is a warning.
  const gaps: string[] = [];
  if (meta.incompleteSources.includes("ripestat"))
    gaps.push("some server locations are approximate");
  if (meta.incompleteSources.includes("gleif")) gaps.push("some network owners are not in GLEIF");
  if (!stale && gaps.length === 0) return null;

  return (
    <span className={cn("text-xs", className)}>
      {stale ? (
        <span className="text-amber-ink">Updated {formatAge(meta.dataAgeSeconds ?? 0)} ago</span>
      ) : null}
      {stale && gaps.length > 0 ? <span className="text-muted"> · </span> : null}
      {gaps.length > 0 ? (
        <span className="text-muted">
          {gaps.join(" and ").replace(/^./, (c) => c.toUpperCase())}.
        </span>
      ) : null}
    </span>
  );
}

function formatAge(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h`;
  return `${Math.round(seconds / 86400)}d`;
}
