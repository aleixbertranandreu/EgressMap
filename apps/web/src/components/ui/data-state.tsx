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

/** One honest, quiet block for every "no data to show" situation. */
export function DataNotice({ kind, title, children, action, className }: DataNoticeProps) {
  return (
    <div
      role={kind === "error" || kind === "offline" ? "alert" : "status"}
      className={cn("border-y border-white/10 py-8 text-center", className)}
    >
      <p className="inline-flex items-center gap-2 font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
        {kind === "loading" ? <Loader2 className="size-3.5 animate-spin" /> : null}
        {kind === "offline" || kind === "error" ? (
          <AlertTriangle className="size-3.5 text-amber-ink" />
        ) : null}
        {title}
      </p>
      {children ? <p className="mx-auto mt-2 max-w-md text-sm text-body">{children}</p> : null}
      {action ? <div className="mt-4 flex justify-center">{action}</div> : null}
    </div>
  );
}

const SOURCE_LABEL: Record<string, string> = {
  ripestat: "RIPEstat",
  gleif: "GLEIF",
  probe: "browser probe",
};

/** Shown only when the data is old or something it depends on is missing. */
export function FreshnessNotice({ meta, className }: { meta: DataMeta; className?: string }) {
  const incomplete = meta.incompleteSources.map((s) => SOURCE_LABEL[s] ?? s);
  if (!meta.stale && incomplete.length === 0) return null;
  return (
    <p className={cn("inline-flex items-center gap-1.5 text-xs text-amber-ink", className)}>
      <AlertTriangle className="size-3.5 shrink-0" />
      {meta.stale ? `Snapshot from ${formatAge(meta.dataAgeSeconds)}` : null}
      {meta.stale && incomplete.length ? " · " : null}
      {incomplete.length ? `partly unresolved: ${incomplete.join(", ")}` : null}
    </p>
  );
}
