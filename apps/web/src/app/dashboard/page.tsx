import type { Metadata } from "next";
import { DashboardWorkbench } from "@/components/analytics/dashboard-workbench";

export const metadata: Metadata = {
  title: "Analytics Workbench (C1)",
  description:
    "Interactive orbital sovereignty map, Anycast Illusion comparison charts, historical trends, and European domain watchlist.",
};

export default function DashboardPage() {
  return <DashboardWorkbench />;
}
