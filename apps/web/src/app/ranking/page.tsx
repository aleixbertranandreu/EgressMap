import type { Metadata } from "next";
import { RankingView } from "@/components/ranking/ranking-view";

export const metadata: Metadata = {
  title: "Ranking",
  description:
    "European websites ranked by data sovereignty: where their servers sit (RIPEstat), who legally owns them (GLEIF), and what they send before and after cookie consent.",
};

export default function RankingPage() {
  return <RankingView />;
}
