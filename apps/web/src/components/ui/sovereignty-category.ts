import type { SovereigntyCategory } from "@/lib/types";

export const DOT_COLOR: Record<SovereigntyCategory, string> = {
  EU_SOVEREIGN: "bg-eu-ink",
  EU_EDGE_US_PARENT: "bg-amber-ink",
  EU_EDGE_UNCONFIRMED: "bg-cobalt-ink",
  NON_EU_DIRECT: "bg-crimson-ink",
};
