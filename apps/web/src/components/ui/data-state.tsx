import { AlertTriangle, Clock, Inbox, Loader2, WifiOff } from "lucide-react";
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

const ICON = {
  loading: Loader2,
  empty: Inbox,
  offline: WifiOff,
  error: AlertTriangle,
} as const;

/** Honest, neutral-charcoal empty / loading / error state block. */
export function DataNotice({ kind, title, children, action, className }: DataNoticeProps) {
  const Icon = ICON[kind];
  const color =
    kind === "offline" || kind === "error"
      ? "text-amber-ink"
      : kind === "loading"
        ? "text-cobalt-ink"
        : "text-muted";

  return (
    <div
      role={kind === "error" || kind === "offline" ? "alert" : "status"}
      className={cn(
        "flex flex-col items-center justify-center rounded-md border border-border bg-surface-solid px-6 py-14 text-center",
        className,
      )}
    >
      <div className={cn("inline-flex items-center gap-2 text-sm font-medium text-ink")}>
        <Icon className={cn("size-4 shrink-0", color, kind === "loading" && "animate-spin")} />
        <span>{title}</span>
      </div>
      {children ? (
        <div className="mt-2 max-w-md text-xs leading-relaxed text-muted">{children}</div>
      ) : null}
      {action ? <div className="mt-5">{action}</div> : null}
    </div>
  );
}

/** Inline provenance notice shown when upstream sources are stale or incomplete. */
export function FreshnessNotice({ meta, className }: { meta: DataMeta; className?: string }) {
  if (!meta.stale && meta.incompleteSources.length === 0) return null;
  const parts: string[] = [];
  if (meta.stale && meta.dataAgeSeconds != null) {
    parts.push(`Last updated ${formatAge(meta.dataAgeSeconds)} ago`);
  }
  if (meta.incompleteSources.length > 0) {
    parts.push(`Partial enrichment (${meta.incompleteSources.join(", ")})`);
  }
  if (parts.length === 0) return null;

  return (
    <p className={cn("inline-flex items-center gap-1.5 text-xs text-amber-ink/90", className)}>
      <Clock className="size-3 shrink-0" />
      <span>{parts.join(" · ")}</span>
    </p>
  );
}

function formatAge(seconds: number): string {
  if (seconds < 60) return `${seconds}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)}m`;
  if (seconds < 86400) return `${Math.round(seconds / 3600)}h`;
  return `${Math.round(seconds / 86400)}d`;
}
