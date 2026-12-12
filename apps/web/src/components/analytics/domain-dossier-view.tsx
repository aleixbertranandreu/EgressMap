"use client";

import { useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft,
  Check,
  ChevronDown,
  Copy,
  Download,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  ShieldOff,
} from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { DataNotice, FreshnessNotice } from "@/components/ui/data-state";
import { GradeSpectrumBar } from "@/components/ui/grade-scale";
import { DOT_COLOR } from "@/components/ui/sovereignty-category";
import { ApiRequestError, getStoredAccessToken } from "@/lib/api/client";
import { useDomainDossier } from "@/lib/api/hooks";
import { followRun, startDomainScan } from "@/lib/api/stream";
import { GRADE_META } from "@/lib/grades";
import type { EgressArc, RejectOutcome, ScanPhase, SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

type CategoryFilter = "ALL" | SovereigntyCategory;

const CATEGORY_META: Record<
  SovereigntyCategory,
  { label: string; shortLabel: string; textClass: string }
> = {
  NON_EU_DIRECT: {
    label: "Non-EU direct",
    shortLabel: "Non-EU",
    textClass: "text-crimson-ink",
  },
  EU_EDGE_US_PARENT: {
    label: "CLOUD Act edge",
    shortLabel: "CLOUD Act",
    textClass: "text-amber-ink",
  },
  EU_SOVEREIGN: {
    label: "EU sovereign",
    shortLabel: "EU Sovereign",
    textClass: "text-eu-ink",
  },
};

const CATEGORY_ORDER: readonly SovereigntyCategory[] = [
  "NON_EU_DIRECT",
  "EU_EDGE_US_PARENT",
  "EU_SOVEREIGN",
];

interface DomainDossierViewProps {
  domain: string;
}

export function DomainDossierView({ domain }: DomainDossierViewProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useDomainDossier(domain);
  const dossier = query.data;

  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [categoryFilter, setCategoryFilter] = useState<CategoryFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [scan, setScan] = useState<{ running: boolean; message: string | null }>({
    running: false,
    message: null,
  });
  const [jumpQuery, setJumpQuery] = useState("");

  function handleJumpSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const trimmed = jumpQuery.trim();
    if (!trimmed) return;
    try {
      const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
      const parsed = new URL(withProto);
      if (!parsed.hostname?.includes(".")) return;
      setJumpQuery("");
      router.push(`/domains/${encodeURIComponent(parsed.hostname.toLowerCase())}`);
    } catch {
      // Ignore malformed input
    }
  }

  function copyValue(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1500);
  }

  const arcs = dossier?.arcs;
  const preConsentArcs = useMemo(
    () => arcs?.filter((a) => a.phase === "pre_consent") ?? [],
    [arcs],
  );
  const postRejectArcs = useMemo(
    () => arcs?.filter((a) => a.phase === "post_reject") ?? [],
    [arcs],
  );
  const phaseArcs = phase === "pre_consent" ? preConsentArcs : postRejectArcs;

  const categoryCounts = useMemo(() => {
    const counts: Record<SovereigntyCategory, number> = {
      NON_EU_DIRECT: 0,
      EU_EDGE_US_PARENT: 0,
      EU_SOVEREIGN: 0,
    };
    for (const arc of phaseArcs) {
      counts[arc.category] += 1;
    }
    return counts;
  }, [phaseArcs]);

  const filteredArcs = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return phaseArcs
      .filter((arc) => {
        if (categoryFilter !== "ALL" && arc.category !== categoryFilter) return false;
        if (!q) return true;
        return (
          arc.targetDomain.toLowerCase().includes(q) ||
          arc.ip.toLowerCase().includes(q) ||
          (arc.legalParent?.toLowerCase().includes(q) ?? false) ||
          (arc.physicalCity?.toLowerCase().includes(q) ?? false) ||
          arc.physicalCountry.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const orderDiff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
        if (orderDiff !== 0) return orderDiff;
        return b.requests - a.requests;
      });
  }, [phaseArcs, categoryFilter, searchQuery]);

  const selectedArc = useMemo(
    () => phaseArcs.find((arc) => arc.id === selectedArcId) ?? null,
    [phaseArcs, selectedArcId],
  );

  async function runScan() {
    setScan({ running: true, message: "Queuing scan…" });
    try {
      const { runId } = await startDomainScan(`https://${domain}`);
      await followRun(runId, (event) => setScan({ running: true, message: event.message }));
      await queryClient.invalidateQueries({ queryKey: ["analytics"] });
      setScan({ running: false, message: null });
    } catch (err) {
      const needsLogin = err instanceof ApiRequestError && err.status === 401;
      setScan({
        running: false,
        message: needsLogin
          ? "Sign in to run a scan."
          : err instanceof ApiRequestError
            ? err.message
            : "Could not reach the scan service.",
      });
    }
  }

  function exportJsonReport() {
    if (!dossier) return;
    const payload = { exportedAt: new Date().toISOString(), dossier };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `egressmap-${dossier.domain}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!dossier) {
    return (
      <main className="min-h-[calc(100dvh-48px)] bg-canvas">
        <div className="mx-auto max-w-[1120px] px-5 pt-14 pb-24">
          <div className="mb-6">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="size-3.5" />
              Back to analytics
            </Link>
          </div>
          {query.isLoading ? (
            <DataNotice kind="loading" title={`Loading ${domain}`} />
          ) : query.error === "not_found" ? (
            <DataNotice
              kind="empty"
              title={`${domain} has not been scanned yet`}
              action={
                <ScanButton
                  running={scan.running}
                  signedIn={getStoredAccessToken() !== null}
                  onScan={runScan}
                />
              }
            >
              {scan.running
                ? (scan.message ?? "Scanning…")
                : (scan.message ??
                  "A live scan opens this domain in Chromium, captures every third-party connection before and after rejecting cookies, and resolves server location (RIPEstat) and corporate owner (GLEIF).")}
            </DataNotice>
          ) : (
            <DataNotice
              kind="offline"
              title="Report unavailable"
              action={
                <button
                  type="button"
                  onClick={query.refetch}
                  className="cursor-pointer rounded-md border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                >
                  Try again
                </button>
              }
            >
              The EgressMap API did not respond.
            </DataNotice>
          )}
        </div>
      </main>
    );
  }

  const gradeMeta = dossier.grade ? GRADE_META[dossier.grade] : null;
  const persisting = postRejectCountOf(dossier.rejectOutcome, postRejectArcs.length);
  const locatedTotal = Math.max(dossier.breakdown.locatedEndpoints, 1);

  return (
    <main className="min-h-[calc(100dvh-48px)] bg-canvas">
      {/* Sub-header Utility Strip */}
      <div className="border-b border-border bg-canvas">
        <div className="mx-auto flex max-w-[1120px] flex-wrap items-center justify-between gap-3 px-5 py-2.5">
          <div className="flex flex-wrap items-center gap-3">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="size-3.5" />
              Rankings
            </Link>
            <span aria-hidden="true" className="text-border-strong">
              /
            </span>
            <span className="font-mono text-xs text-ink">{dossier.domain}</span>

            <form onSubmit={handleJumpSubmit} className="relative ml-2">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" />
              <label htmlFor="dossier-quick-jump" className="sr-only">
                Inspect another domain
              </label>
              <input
                id="dossier-quick-jump"
                type="text"
                value={jumpQuery}
                onChange={(e) => setJumpQuery(e.target.value)}
                placeholder="Inspect another domain…"
                spellCheck={false}
                className="w-48 rounded-md border border-border bg-surface-solid py-1 pr-3 pl-8 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted/75 transition-all focus:w-60 focus:border-border-strong focus:outline-none"
              />
            </form>
          </div>

          <div className="flex items-center gap-2 text-xs">
            {scan.message ? (
              <span className={cn("mr-1", scan.running ? "text-cobalt-ink" : "text-amber-ink")}>
                {scan.message}
              </span>
            ) : null}
            <button
              type="button"
              onClick={exportJsonReport}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border bg-surface-solid px-2.5 py-1.5 font-medium text-body transition-colors hover:border-border-strong hover:text-ink"
            >
              <Download className="size-3.5" />
              JSON
            </button>
            <button
              type="button"
              disabled={scan.running}
              onClick={runScan}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 font-medium text-[#09090b] transition-opacity hover:opacity-90 disabled:opacity-45"
            >
              <RefreshCw className={cn("size-3.5", scan.running && "animate-spin")} />
              {scan.running ? "Scanning…" : "Rescan"}
            </button>
          </div>
        </div>
      </div>

      {/* Inverted Pyramid Verdict Band */}
      <section
        style={gradeMeta ? { backgroundImage: gradeMeta.sectionWash } : undefined}
        className="border-b border-border bg-[#0d0d10]"
      >
        <div className="mx-auto max-w-[1120px] px-5 pt-7 pb-6">
          <div className="flex flex-wrap items-end justify-between gap-6">
            <div className="min-w-0 space-y-2">
              <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted">
                <span>{dossier.sector}</span>
                {dossier.originCountry ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      {[dossier.originCity, dossier.originCountry].filter(Boolean).join(", ")}
                    </span>
                  </>
                ) : null}
                {dossier.cmpName ? (
                  <>
                    <span aria-hidden="true">·</span>
                    <span>
                      CMP <span className="text-body">{dossier.cmpName}</span>
                    </span>
                  </>
                ) : null}
                <FreshnessNotice meta={dossier} />
              </div>

              <h1 className="text-[clamp(1.85rem,3.6vw,2.6rem)] leading-[1.08] font-semibold tracking-[-0.035em] text-ink">
                {dossier.domain}
              </h1>

              <p className="max-w-2xl text-[13.5px] leading-relaxed text-body">
                Contacts{" "}
                <span className="font-mono font-medium text-ink tabular-nums">
                  {preConsentArcs.length}
                </span>{" "}
                located third-party endpoints before consent.{" "}
                <RejectSentence
                  outcome={dossier.rejectOutcome}
                  persisting={persisting}
                  cmp={dossier.cmpName}
                />
              </p>
            </div>

            {dossier.grade && gradeMeta ? (
              <div className="flex items-end gap-4">
                <div className="pb-1 text-right">
                  <p className={cn("text-sm font-semibold", gradeMeta.textClass)}>
                    {gradeMeta.label}
                  </p>
                  <p className="mt-0.5 font-mono text-xs text-muted tabular-nums">
                    <span className="text-sm font-semibold text-ink">{dossier.score}</span> / 100
                  </p>
                </div>
                <span
                  className={cn(
                    "select-none font-grade text-[5.25rem] leading-[0.8] font-extrabold tracking-[-0.04em]",
                    gradeMeta.textClass,
                  )}
                >
                  {dossier.grade}
                </span>
              </div>
            ) : (
              <p className="text-xs text-muted">Not graded — no server locations resolved.</p>
            )}
          </div>

          {dossier.grade ? <GradeSpectrumBar grade={dossier.grade} className="mt-6" /> : null}
        </div>
      </section>

      {/* Main Forensic Workspace */}
      <div className="mx-auto max-w-[1120px] space-y-8 px-5 pt-6 pb-20">
        {/* Clickable Severity Triage Strip (URLScan / VirusTotal / Linear pattern) */}
        <section aria-label="Severity triage" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          <TriageTile
            label="All endpoints"
            count={phaseArcs.length}
            active={categoryFilter === "ALL"}
            accentClass="text-ink"
            onClick={() => setCategoryFilter("ALL")}
          />
          <TriageTile
            label="Non-EU direct"
            count={categoryCounts.NON_EU_DIRECT}
            active={categoryFilter === "NON_EU_DIRECT"}
            accentClass="text-crimson-ink"
            icon={<ShieldOff className="size-3.5 text-crimson-ink" />}
            onClick={() =>
              setCategoryFilter(categoryFilter === "NON_EU_DIRECT" ? "ALL" : "NON_EU_DIRECT")
            }
          />
          <TriageTile
            label="CLOUD Act edge"
            count={categoryCounts.EU_EDGE_US_PARENT}
            active={categoryFilter === "EU_EDGE_US_PARENT"}
            accentClass="text-amber-ink"
            icon={<ShieldAlert className="size-3.5 text-amber-ink" />}
            onClick={() =>
              setCategoryFilter(
                categoryFilter === "EU_EDGE_US_PARENT" ? "ALL" : "EU_EDGE_US_PARENT",
              )
            }
          />
          <TriageTile
            label="EU sovereign"
            count={categoryCounts.EU_SOVEREIGN}
            active={categoryFilter === "EU_SOVEREIGN"}
            accentClass="text-eu-ink"
            icon={<ShieldCheck className="size-3.5 text-eu-ink" />}
            onClick={() =>
              setCategoryFilter(categoryFilter === "EU_SOVEREIGN" ? "ALL" : "EU_SOVEREIGN")
            }
          />
        </section>

        {/* Master-Detail Audit Table (Progressive Disclosure) */}
        <section className="overflow-hidden rounded-md border border-border bg-surface-solid">
          {/* Table Control Bar */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border bg-[#141418] px-4 py-2.5">
            <div role="tablist" aria-label="Consent phase" className="flex items-center gap-1">
              <button
                role="tab"
                type="button"
                aria-selected={phase === "pre_consent"}
                onClick={() => {
                  setPhase("pre_consent");
                  setCategoryFilter("ALL");
                  setSelectedArcId(null);
                }}
                className={cn(
                  "cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  phase === "pre_consent"
                    ? "bg-white/[0.09] text-ink"
                    : "text-muted hover:text-body",
                )}
              >
                Before consent{" "}
                <span className="ml-1 font-mono text-[11px] text-muted tabular-nums">
                  {preConsentArcs.length}
                </span>
              </button>
              <button
                role="tab"
                type="button"
                aria-selected={phase === "post_reject"}
                onClick={() => {
                  setPhase("post_reject");
                  setCategoryFilter("ALL");
                  setSelectedArcId(null);
                }}
                className={cn(
                  "cursor-pointer rounded-md px-2.5 py-1 text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  phase === "post_reject"
                    ? "bg-white/[0.09] text-ink"
                    : "text-muted hover:text-body",
                )}
              >
                After reject{" "}
                <span className="ml-1 font-mono text-[11px] text-muted tabular-nums">
                  {postRejectArcs.length}
                </span>
              </button>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter host, IP, or parent…"
                aria-label="Filter endpoints"
                className="w-56 rounded-md border border-border bg-canvas py-1 pr-3 pl-8 text-xs text-ink placeholder:text-muted/75 focus:border-border-strong focus:outline-none"
              />
            </div>
          </div>

          {/* Column Header */}
          {filteredArcs.length > 0 ? (
            <div className="hidden grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,1.25fr)_110px_56px_64px_24px] items-center gap-3 border-b border-border bg-[#0e0e11] px-4 py-2 text-[11px] font-medium text-muted md:grid">
              <span>Destination</span>
              <span>Physical edge</span>
              <span>Ultimate parent</span>
              <span>Verdict</span>
              <span className="text-right">Req</span>
              <span className="text-right">Cookies</span>
              <span className="sr-only">Inspect</span>
            </div>
          ) : null}

          <motion.div
            key={`${phase}-${categoryFilter}`}
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            transition={{ duration: 0.14 }}
            className="divide-y divide-border"
          >
            {filteredArcs.length === 0 ? (
              <p className="px-4 py-10 text-center text-xs text-muted">
                {phaseArcs.length === 0
                  ? phase === "post_reject"
                    ? rejectExplanation(dossier.rejectOutcome)
                    : "No located third-party connections recorded for this scan."
                  : "No destinations match the active filter."}
              </p>
            ) : (
              filteredArcs.map((arc) => {
                const isExpanded = selectedArcId === arc.id;
                const verdict = CATEGORY_META[arc.category];

                return (
                  <div key={arc.id} className={cn(isExpanded && "bg-[#15151a]")}>
                    <button
                      type="button"
                      aria-expanded={isExpanded}
                      onClick={() => setSelectedArcId(isExpanded ? null : arc.id)}
                      className="grid w-full cursor-pointer grid-cols-1 items-center gap-2 px-4 py-2.5 text-left transition-colors hover:bg-subtle md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.9fr)_minmax(0,1.25fr)_110px_56px_64px_24px] md:gap-3"
                    >
                      <div className="flex min-w-0 items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={cn("size-1.5 shrink-0 rounded-full", DOT_COLOR[arc.category])}
                        />
                        <span className="truncate font-mono text-xs font-medium text-ink">
                          {arc.targetDomain}
                        </span>
                      </div>

                      <div className="truncate text-xs text-body">
                        {arc.physicalCity ? `${arc.physicalCity}, ` : ""}
                        <span className="font-mono text-ink">{arc.physicalCountry}</span>
                      </div>

                      <div className="min-w-0 truncate text-xs text-body">
                        {arc.legalParent ? (
                          <>
                            {arc.legalParent}{" "}
                            <span className="font-mono text-muted">({arc.legalJurisdiction})</span>
                          </>
                        ) : (
                          <span className="text-muted">Unresolved</span>
                        )}
                      </div>

                      <div className={cn("text-xs font-medium", verdict.textClass)}>
                        {verdict.shortLabel}
                      </div>

                      <div className="font-mono text-xs text-body tabular-nums md:text-right">
                        {arc.requests}
                      </div>

                      <div
                        className={cn(
                          "font-mono text-xs tabular-nums md:text-right",
                          arc.cookiesSet > 0 ? "text-amber-ink" : "text-muted",
                        )}
                      >
                        {arc.cookiesSet}
                      </div>

                      <div className="hidden justify-end text-muted md:flex">
                        <ChevronDown
                          className={cn(
                            "size-3.5 transition-transform duration-150",
                            isExpanded && "rotate-180 text-ink",
                          )}
                        />
                      </div>
                    </button>

                    {/* Progressive Disclosure Forensic Drawer */}
                    {isExpanded ? (
                      <ForensicDrawer arc={arc} copiedKey={copiedKey} onCopy={copyValue} />
                    ) : null}
                  </div>
                );
              })
            )}
          </motion.div>
        </section>

        {/* Secondary Structured Row: Route Map + Score & Consent Audit */}
        <section className="grid gap-5 lg:grid-cols-[1.3fr_0.7fr]">
          {/* Framed Route Map */}
          <div className="flex flex-col overflow-hidden rounded-md border border-border bg-surface-solid">
            <div className="flex h-9 items-center justify-between gap-3 border-b border-border bg-[#141418] px-3.5 text-xs">
              <span className="font-medium text-ink">Route map</span>
              <span className="truncate font-mono text-[11px] text-muted">
                {selectedArc
                  ? `${selectedArc.targetDomain} → ${selectedArc.physicalCity ?? selectedArc.physicalCountry}`
                  : `${phaseArcs.length} routes · click a row above to focus`}
              </span>
            </div>
            <div className="h-[310px]">
              <OrbitalGlobeDynamic
                arcs={phaseArcs}
                initialCenter={[-18, 41]}
                initialZoom={1.45}
                focusCenter={selectedArc ? selectedArc.targetCoords : null}
                autoRotate={false}
                showControls
                selectedArcId={selectedArcId}
                onSelectArc={(arc) => setSelectedArcId(arc.id)}
                className="size-full"
              />
            </div>
          </div>

          {/* Score Audit & Consent Behavior */}
          <div className="flex flex-col justify-between rounded-md border border-border bg-surface-solid p-4">
            <div className="space-y-4">
              <div>
                <h2 className="text-xs font-medium text-ink">
                  {dossier.score === null
                    ? "Score methodology"
                    : `Score audit · ${dossier.grade} (${dossier.score}/100)`}
                </h2>
                <p className="mt-1 text-xs text-muted">
                  Weighted share of{" "}
                  <span className="font-mono text-body tabular-nums">
                    {dossier.breakdown.locatedEndpoints}
                  </span>{" "}
                  located pre-consent endpoints.
                </p>
              </div>

              {/* Proportional Weighted Bar */}
              <div className="flex h-1.5 w-full overflow-hidden rounded-[1px] bg-white/[0.08]">
                <div
                  style={{ width: `${(dossier.breakdown.euSovereign / locatedTotal) * 100}%` }}
                  className="h-full bg-eu-ink"
                />
                <div
                  style={{ width: `${(dossier.breakdown.euEdgeUsParent / locatedTotal) * 100}%` }}
                  className="h-full bg-amber-ink"
                />
                <div
                  style={{ width: `${(dossier.breakdown.nonEuDirect / locatedTotal) * 100}%` }}
                  className="h-full bg-crimson-ink"
                />
              </div>

              <dl className="divide-y divide-border text-xs">
                <ScoreRow
                  label="EU edge, EU parent"
                  weight="×1.0"
                  count={dossier.breakdown.euSovereign}
                  className="text-eu-ink"
                />
                <ScoreRow
                  label="EU edge, non-EU or unknown parent"
                  weight="×0.5"
                  count={dossier.breakdown.euEdgeUsParent}
                  className="text-amber-ink"
                />
                <ScoreRow
                  label="Outside EEA"
                  weight="×0"
                  count={dossier.breakdown.nonEuDirect}
                  className="text-crimson-ink"
                />
              </dl>
            </div>

            <div className="mt-4 space-y-2 border-t border-border pt-3.5 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-muted">Consent manager</span>
                <span className="font-mono text-body">{dossier.cmpName ?? "None detected"}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-muted">Reject flow</span>
                <span className="font-mono text-body">{dossier.rejectOutcome}</span>
              </div>
              {dossier.breakdown.unlocatedEndpoints > 0 ? (
                <div className="flex items-center justify-between">
                  <span className="text-muted">Excluded (unlocated)</span>
                  <span className="font-mono text-muted tabular-nums">
                    {dossier.breakdown.unlocatedEndpoints}
                  </span>
                </div>
              ) : null}
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function TriageTile({
  label,
  count,
  active,
  accentClass,
  icon,
  onClick,
}: {
  label: string;
  count: number;
  active: boolean;
  accentClass: string;
  icon?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex cursor-pointer items-center justify-between rounded-md border px-3.5 py-2.5 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
        active
          ? "border-border-strong bg-subtle"
          : "border-border bg-surface-solid hover:border-border-strong/60 hover:bg-subtle/60",
      )}
    >
      <div className="flex items-center gap-2 text-xs font-medium text-body">
        {icon}
        <span>{label}</span>
      </div>
      <span className={cn("font-mono text-sm font-semibold tabular-nums", accentClass)}>
        {count}
      </span>
    </button>
  );
}

function ForensicDrawer({
  arc,
  copiedKey,
  onCopy,
}: {
  arc: EgressArc;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}) {
  const ipKey = `ip-${arc.id}`;
  const leiKey = `lei-${arc.id}`;

  return (
    <div className="border-t border-border bg-[#0c0c0f] px-4 py-3.5 text-xs">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <p className="text-[11px] text-muted">IP address</p>
          <div className="flex items-center gap-2">
            <span className="font-mono text-ink">{arc.ip}</span>
            <button
              type="button"
              onClick={() => onCopy(ipKey, arc.ip)}
              className="inline-flex cursor-pointer items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted transition-colors hover:border-border-strong hover:text-ink"
            >
              {copiedKey === ipKey ? (
                <>
                  <Check className="size-2.5 text-eu-ink" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-2.5" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-[11px] text-muted">Network (ASN)</p>
          <p className="font-mono text-ink">{arc.asn ?? "Not resolved"}</p>
        </div>

        <div className="space-y-1">
          <p className="text-[11px] text-muted">GLEIF LEI</p>
          {arc.lei ? (
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-ink">{arc.lei}</span>
              <button
                type="button"
                onClick={() => onCopy(leiKey, arc.lei ?? "")}
                className="inline-flex shrink-0 cursor-pointer items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[10px] text-muted transition-colors hover:border-border-strong hover:text-ink"
              >
                {copiedKey === leiKey ? (
                  <Check className="size-2.5 text-eu-ink" />
                ) : (
                  <Copy className="size-2.5" />
                )}
              </button>
            </div>
          ) : (
            <p className="text-muted">Unresolved</p>
          )}
        </div>

        <div className="space-y-1">
          <p className="text-[11px] text-muted">JS initiator</p>
          <p className="truncate font-mono text-body" title={arc.jsInitiator ?? undefined}>
            {arc.jsInitiator ?? "Document / direct"}
          </p>
        </div>
      </div>

      {arc.advice ? (
        <div className="mt-3 border-t border-border pt-3">
          <p className="text-[11px] font-medium text-muted">Recommended action</p>
          <p className="mt-1 leading-relaxed text-body">{arc.advice}</p>
        </div>
      ) : null}
    </div>
  );
}

function ScanButton({
  running,
  signedIn,
  onScan,
}: {
  running: boolean;
  signedIn: boolean;
  onScan: () => void;
}) {
  if (!signedIn) {
    return (
      <Link
        href="/login"
        className="rounded-md bg-ink px-4 py-2 text-xs font-medium text-[#09090b] transition-opacity hover:opacity-90"
      >
        Sign in to scan this site
      </Link>
    );
  }
  return (
    <button
      type="button"
      disabled={running}
      onClick={onScan}
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-ink px-4 py-2 text-xs font-medium text-[#09090b] transition-opacity hover:opacity-90 disabled:opacity-50"
    >
      <RefreshCw className={cn("size-3.5", running && "animate-spin")} />
      {running ? "Scanning…" : "Scan now"}
    </button>
  );
}

function ScoreRow({
  label,
  weight,
  count,
  className,
}: {
  label: string;
  weight: string;
  count: number;
  className: string;
}) {
  return (
    <div className="flex items-center justify-between py-2.5">
      <dt className="text-body">
        {label} <span className="ml-1 font-mono text-[11px] text-muted">{weight}</span>
      </dt>
      <dd className={cn("font-mono font-medium tabular-nums", className)}>{count}</dd>
    </div>
  );
}

function postRejectCountOf(outcome: RejectOutcome, postRejectArcs: number): number | null {
  return outcome === "clicked" ? postRejectArcs : null;
}

function rejectExplanation(outcome: RejectOutcome): string {
  switch (outcome) {
    case "no_banner":
      return "No cookie banner was recognised, so the reject flow was not evaluated.";
    case "failed":
      return "A cookie banner was detected, but clicking reject did not succeed.";
    case "not_attempted":
      return "The reject flow was not evaluated for this scan.";
    default:
      return "No located third-party connections remained after rejecting cookies.";
  }
}

function RejectSentence({
  outcome,
  persisting,
  cmp,
}: {
  outcome: RejectOutcome;
  persisting: number | null;
  cmp: string | null;
}) {
  if (outcome !== "clicked" || persisting === null) return <>{rejectExplanation(outcome)}</>;
  return (
    <>
      After rejecting{cmp ? ` (${cmp})` : ""},{" "}
      <span className={persisting > 0 ? "font-mono text-crimson-ink" : "font-mono text-eu-ink"}>
        {persisting} endpoint{persisting === 1 ? "" : "s"}
      </span>{" "}
      still persist.
    </>
  );
}
