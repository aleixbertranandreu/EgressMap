import { AlertTriangle, Loader2 } from "lucide-react";
import type { ReactNode } from "react";
import type { DataMeta } from "@/lib/types";
import { cn, formatAge } from "@/lib/utils";

interface DataNoticeProps {
  kind: "loading" | "empty" | "offline" | "error";
  title: string;
  children?: ReactNode;
  action?: ReactNode;
  className?: string;
}

/** Sober, unboxed state block for loading, empty, offline, and error states. */
export function DataNotice({ kind, title, children, action, className }: DataNoticeProps) {
  return (
    <div
      role={kind === "error" || kind === "offline" ? "alert" : "status"}
      className={cn("border-y border-border py-12 text-center", className)}
    >
      <p className="inline-flex items-center gap-2 text-sm font-medium text-ink">
        {kind === "loading" ? <Loader2 className="size-4 animate-spin text-muted" /> : null}
        {kind === "offline" || kind === "error" ? (
          <AlertTriangle className="size-4 text-amber-ink" />
        ) : null}
        {title}
      </p>
      {children ? <p className="mx-auto mt-2 max-w-md text-sm text-muted">{children}</p> : null}
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

const SOURCE_LABEL: Record<string, string> = {
  ripestat: "RIPEstat",
  gleif: "GLEIF",
  probe: "browser probe",
};

/** Displayed only when a response is cached/stale or an upstream source is incomplete. */
export function FreshnessNotice({ meta, className }: { meta: DataMeta; className?: string }) {
  const incomplete = meta.incompleteSources.map((s) => SOURCE_LABEL[s] ?? s);
  if (!meta.stale && incomplete.length === 0) return null;
  return (
    <p className={cn("inline-flex items-center gap-1.5 text-xs text-amber-ink", className)}>
      <AlertTriangle className="size-3.5 shrink-0" />
      <span>
        {meta.stale ? `Snapshot from ${formatAge(meta.dataAgeSeconds)}` : null}
        {meta.stale && incomplete.length ? " · " : null}
        {incomplete.length ? `partly unresolved: ${incomplete.join(", ")}` : null}
      </span>
    </p>
  );
}
