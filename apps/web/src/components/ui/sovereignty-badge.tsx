import type { SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

type BadgeVariant = SovereigntyCategory | "QUANTUM";

const VARIANT_MAP: Record<BadgeVariant, { label: string; textClass: string }> = {
  EU_SOVEREIGN: {
    label: "EU Sovereign",
    textClass: "text-eu-ink",
  },
  EU_EDGE_US_PARENT: {
    label: "EU Edge · US Parent",
    textClass: "text-amber-ink",
  },
  EU_EDGE_UNCONFIRMED: {
    label: "EU Edge · Owner unconfirmed",
    textClass: "text-cobalt-ink",
  },
  NON_EU_DIRECT: {
    label: "Non-EU Direct",
    textClass: "text-crimson-ink",
  },
  QUANTUM: {
    label: "Quantum QAOA",
    textClass: "text-cobalt-ink",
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
    <span className={cn("text-xs font-medium", meta.textClass, className)}>
      {label ?? meta.label}
    </span>
  );
}
