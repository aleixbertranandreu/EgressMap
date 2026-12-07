import type { SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

type BadgeVariant = SovereigntyCategory | "QUANTUM";

const VARIANT_MAP: Record<BadgeVariant, { label: string; className: string; dot: string }> = {
  EU_SOVEREIGN: {
    label: "EU Sovereign",
    className: "bg-eu-bg text-eu-ink border-eu-ink/25",
    dot: "bg-eu-ink",
  },
  EU_EDGE_US_PARENT: {
    label: "EU Edge · US Parent",
    className: "bg-amber-bg text-amber-ink border-amber-ink/25",
    dot: "bg-amber-ink",
  },
  NON_EU_DIRECT: {
    label: "Non-EU Direct",
    className: "bg-crimson-bg text-crimson-ink border-crimson-ink/25",
    dot: "bg-crimson-ink",
  },
  QUANTUM: {
    label: "Quantum QAOA",
    className: "bg-cobalt-bg text-cobalt-ink border-cobalt-ink/25",
    dot: "bg-cobalt-ink",
  },
};

interface SovereigntyBadgeProps {
  category: BadgeVariant;
  label?: string;
  className?: string;
}

export function SovereigntyBadge({ category, label, className }: SovereigntyBadgeProps) {
  const meta = VARIANT_MAP[category];

  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10.5px] font-medium tracking-[0.04em] uppercase",
        meta.className,
        className,
      )}
    >
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", meta.dot)} />
      {label ?? meta.label}
    </span>
  );
}
