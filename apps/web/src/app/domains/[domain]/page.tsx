import type { Metadata } from "next";
import { DomainDossierView } from "@/components/analytics/domain-dossier-view";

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
  return <DomainDossierView key={decoded} domain={decoded} />;
}
