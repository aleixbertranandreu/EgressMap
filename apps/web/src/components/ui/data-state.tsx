import { Loader2 } from "lucide-react";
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
        <div className="flex items-center gap-2 text-base font-medium text-ink">
          {kind === "loading" ? <Loader2 className="size-4 animate-spin text-muted" /> : null}
          <span>{title}</span>
        </div>
        {children ? <div className="text-sm leading-relaxed text-muted">{children}</div> : null}
        {action ? <div className="pt-2">{action}</div> : null}
      </div>
    </div>
  );
}

/** Inline provenance notice shown when upstream sources are stale or incomplete. */
export function FreshnessNotice({ meta, className }: { meta: DataMeta; className?: string }) {
  if (!meta.stale && meta.incompleteSources.length === 0) return null;
  const parts: string[] = [];
  if (meta.stale && meta.dataAgeSeconds != null) {
    parts.push(`Updated ${formatAge(meta.dataAgeSeconds)} ago`);
  }
  if (meta.incompleteSources.length > 0) {
    parts.push(`Partial sources: ${meta.incompleteSources.join(", ")}`);
  }
  if (parts.length === 0) return null;

  return <span className={cn("text-xs text-amber-ink", className)}>{parts.join(" · ")}</span>;
}

function formatAge(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h`;
  return `${Math.round(seconds / 86400)}d`;
}
