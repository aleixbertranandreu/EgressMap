import type { Metadata } from "next";
import { OrbitWorkspace } from "@/components/orbit/orbit-workspace";

interface DomainPageProps {
  params: Promise<{ domain: string }>;
}

export async function generateMetadata({ params }: DomainPageProps): Promise<Metadata> {
  const { domain } = await params;
  const decoded = decodeURIComponent(domain);
  return {
    title: `${decoded} — Sovereignty Dossier`,
    description: `Pre-consent vs. post-reject third-party egress audit for ${decoded}.`,
  };
}

export default async function DomainDossierPage({ params }: DomainPageProps) {
  const { domain } = await params;
  const decoded = decodeURIComponent(domain);
  return <OrbitWorkspace initialDomain={decoded} initialViewMode="sidebar" syncUrlQuery={false} />;
}
