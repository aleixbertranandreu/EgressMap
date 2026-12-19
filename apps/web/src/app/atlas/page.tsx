import type { Metadata } from "next";
import { AtlasReport } from "@/components/atlas/atlas-report";

export const metadata: Metadata = {
  title: "Atlas",
  description:
    "EgressMap Atlas: how sovereign Europe's websites really are. Rankings, the Anycast illusion (physical vs legal EU), pre-consent leaks and operator concentration, computed live from RIPEstat and GLEIF.",
};

export default function AtlasPage() {
  return <AtlasReport />;
}
