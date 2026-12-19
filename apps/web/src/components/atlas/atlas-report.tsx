"use client";

import { motion, useScroll, useSpring } from "motion/react";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Kicker } from "@/components/atlas/atlas-kit";
import { AtlasMasthead } from "@/components/atlas/atlas-masthead";
import { ChapterConcentration } from "@/components/atlas/chapter-concentration";
import { ChapterIllusion } from "@/components/atlas/chapter-illusion";
import { ChapterLeaks } from "@/components/atlas/chapter-leaks";
import { ChapterRanking } from "@/components/atlas/chapter-ranking";
import { DataNotice, FreshnessNotice } from "@/components/ui/data-state";
import {
  useAnalyticsDomains,
  useAnalyticsSummary,
  useAnycastGap,
  useConcentration,
} from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

const CHAPTERS = [
  { id: "ranking", number: "01", title: "The ranking" },
  { id: "illusion", number: "02", title: "The Anycast illusion" },
  { id: "leaks", number: "03", title: "Before you click" },
  { id: "concentration", number: "04", title: "Who gets the traffic" },
] as const;

function ageLabel(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined) return null;
  if (seconds < 3600) return `${Math.max(1, Math.round(seconds / 60))} min ago`;
  if (seconds < 86_400) return `${Math.round(seconds / 3600)} h ago`;
  return `${Math.round(seconds / 86_400)} d ago`;
}

export function AtlasReport() {
  const domains = useAnalyticsDomains(100);
  const summary = useAnalyticsSummary();
  const gap = useAnycastGap();
  const concentration = useConcentration("pre_consent");

  const rows = domains.data ?? [];
  const scored = rows.filter((row) => row.score !== null);

  if (domains.isLoading) {
    return (
      <AtlasShell>
        <AtlasSkeleton />
      </AtlasShell>
    );
  }

  if (domains.error) {
    return (
      <AtlasShell>
        <div className="mx-auto max-w-[1280px] px-5 pt-28 sm:px-8">
          <DataNotice
            kind={domains.error === "offline" ? "offline" : "error"}
            title="The Atlas could not reach the EgressMap API"
            action={
              <button
                type="button"
                onClick={domains.refetch}
                className="cursor-pointer border border-ink px-3 py-1.5 text-[13px] font-medium text-ink hover:bg-ink hover:text-canvas"
              >
                Try again
              </button>
            }
          >
            Every figure in this issue is computed live from stored scans, so nothing is shown until
            the API answers.
          </DataNotice>
        </div>
      </AtlasShell>
    );
  }

  if (scored.length === 0) {
    return (
      <AtlasShell>
        <div className="mx-auto max-w-[1280px] px-5 pt-28 sm:px-8">
          <DataNotice kind="empty" title="No site has been measured yet">
            Run the RIPEstat and GLEIF ETLs from the{" "}
            <Link href="/admin" className="text-ink underline underline-offset-4">
              admin control plane
            </Link>{" "}
            and this issue will write itself.
          </DataNotice>
        </div>
      </AtlasShell>
    );
  }

  return (
    <AtlasShell>
      <AtlasMasthead
        rows={rows}
        summary={summary.data}
        concentration={concentration.data}
        updatedLabel={ageLabel(summary.data?.dataAgeSeconds)}
      />
      <ChapterRail />
      {summary.data ? (
        <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
          <FreshnessNotice meta={summary.data} className="block pt-3" />
        </div>
      ) : null}
      <ChapterRanking rows={rows} />
      <ChapterIllusion rows={scored} gap={gap.data} summary={summary.data} />
      <ChapterLeaks rows={rows} />
      <ChapterConcentration initial={concentration.data} />
      <Colophon />
    </AtlasShell>
  );
}

function AtlasShell({ children }: { children: React.ReactNode }) {
  return <main className="min-h-dvh bg-canvas pb-10 text-body">{children}</main>;
}

/** Sticky contents bar with a reading-progress hairline. */
function ChapterRail() {
  const { scrollYProgress } = useScroll();
  const progress = useSpring(scrollYProgress, { stiffness: 220, damping: 40, mass: 0.3 });
  const [active, setActive] = useState<string | null>(null);

  useEffect(() => {
    const sections = CHAPTERS.map((c) => document.getElementById(c.id)).filter(
      (el): el is HTMLElement => el !== null,
    );
    const observer = new IntersectionObserver(
      (entries) => {
        const visible = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top);
        if (visible[0]) setActive(visible[0].target.id);
      },
      { rootMargin: "-45% 0px -50% 0px" },
    );
    for (const section of sections) observer.observe(section);
    return () => observer.disconnect();
  }, []);

  return (
    <nav
      aria-label="Atlas chapters"
      className="sticky top-12 z-30 border-b border-border bg-canvas/92 backdrop-blur-sm"
    >
      <div className="mx-auto flex h-10 max-w-[1280px] items-center gap-6 overflow-x-auto px-5 sm:px-8 [scrollbar-width:none]">
        <span className="shrink-0 font-serif text-[17px] text-ink italic">Atlas</span>
        <ol className="flex items-center gap-5">
          {CHAPTERS.map((chapter) => (
            <li key={chapter.id} className="shrink-0">
              <a
                href={`#${chapter.id}`}
                aria-current={active === chapter.id ? "location" : undefined}
                className={cn(
                  "inline-flex items-baseline gap-1.5 py-1 text-[12.5px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  active === chapter.id ? "text-ink" : "text-muted hover:text-ink",
                )}
              >
                <span className="font-mono text-[10.5px] tabular-nums">{chapter.number}</span>
                {chapter.title}
              </a>
            </li>
          ))}
        </ol>
      </div>
      <motion.div
        aria-hidden="true"
        className="absolute inset-x-0 -bottom-px h-px origin-left bg-ink"
        style={{ scaleX: progress }}
      />
    </nav>
  );
}

function Colophon() {
  const steps = [
    {
      name: "Probe",
      tool: "Playwright + autoconsent",
      text: "A clean Chromium loads each site, records every request before the cookie banner, then clicks “Reject all” and records again.",
    },
    {
      name: "Location",
      tool: "RIPEstat",
      text: "Each IP is resolved to its network (ASN) and physical city. A country-only fix is shown but never scored, because it is where the block is registered.",
    },
    {
      name: "Ownership",
      tool: "GLEIF",
      text: "Each network operator is matched to its Legal Entity Identifier and ultimate parent, which gives the jurisdiction that can compel it.",
    },
  ];
  return (
    <footer className="border-t border-border-strong">
      <div className="mx-auto max-w-[1280px] px-5 py-16 sm:px-8 lg:py-20">
        <div className="grid gap-x-14 gap-y-10 lg:grid-cols-[minmax(0,330px)_minmax(0,1fr)]">
          <div>
            <Kicker>Colophon</Kicker>
            <h2 className="mt-4 font-serif text-[34px] leading-[1.05] text-ink">
              How this Atlas was made
            </h2>
            <p className="mt-4 text-[14px] leading-relaxed text-muted">
              Nothing here is estimated or typed in by hand. Every number is recomputed from the
              latest stored scan of each site whenever the ETL lands new data.
            </p>
          </div>
          <ol className="grid gap-px bg-border sm:grid-cols-3">
            {steps.map((step, index) => (
              <li key={step.name} className="bg-canvas p-0 sm:px-6 sm:first:pl-0">
                <span className="font-mono text-[10.5px] text-muted">0{index + 1}</span>
                <h3 className="mt-2 text-[15px] font-semibold text-ink">{step.name}</h3>
                <p className="font-mono text-[11px] text-muted">{step.tool}</p>
                <p className="mt-3 text-[13.5px] leading-relaxed text-body">{step.text}</p>
              </li>
            ))}
          </ol>
        </div>
        <div className="mt-16 flex flex-wrap items-baseline justify-between gap-4 border-t border-ink pt-4">
          <span className="font-serif text-[20px] text-ink italic">EgressMap Atlas</span>
          <Link
            href="/"
            className="text-[13px] text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
          >
            Trace any site on the globe →
          </Link>
        </div>
      </div>
    </footer>
  );
}

function AtlasSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading the Atlas"
      className="mx-auto max-w-[1280px] animate-pulse px-5 pt-28 sm:px-8"
    >
      <div className="h-3 w-full border-b border-ink pb-3" />
      <div className="mt-12 space-y-4">
        <div className="h-16 w-4/5 bg-subtle" />
        <div className="h-16 w-3/5 bg-subtle" />
      </div>
      <div className="mt-12 flex h-[88px] items-end gap-1">
        {Array.from({ length: 48 }, (_, i) => (
          <span
            // biome-ignore lint/suspicious/noArrayIndexKey: static placeholder bars
            key={i}
            className="flex-1 bg-subtle"
            style={{ height: `${90 - i * 1.6}%` }}
          />
        ))}
      </div>
    </div>
  );
}
