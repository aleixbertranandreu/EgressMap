"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, RefreshCw, Search } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { Starfield } from "@/components/globe/starfield";
import { DataNotice, FreshnessNotice } from "@/components/ui/data-state";
import { GradeSpectrumBar } from "@/components/ui/grade-scale";
import { DOT_COLOR } from "@/components/ui/sovereignty-category";
import { ApiRequestError, getStoredAccessToken } from "@/lib/api/client";
import { useDomainDossier } from "@/lib/api/hooks";
import { followRun, startDomainScan } from "@/lib/api/stream";
import { GRADE_META } from "@/lib/grades";
import type { RejectOutcome, ScanPhase, SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

const CATEGORY_TEXT: Record<SovereigntyCategory, { label: string; className: string }> = {
  EU_SOVEREIGN: { label: "EU Sovereign", className: "text-eu-ink" },
  EU_EDGE_US_PARENT: { label: "CLOUD Act Edge", className: "text-amber-ink" },
  NON_EU_DIRECT: { label: "Non-EU Direct", className: "text-crimson-ink" },
};

interface DomainDossierViewProps {
  domain: string;
}

export function DomainDossierView({ domain }: DomainDossierViewProps) {
  const router = useRouter();
  const queryClient = useQueryClient();
  const query = useDomainDossier(domain);
  const dossier = query.data;

  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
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
      // Ignore malformed jump input
    }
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
  const visibleArcs = phase === "pre_consent" ? preConsentArcs : postRejectArcs;
  const selectedArc = useMemo(
    () => visibleArcs.find((arc) => arc.id === selectedArcId) ?? null,
    [visibleArcs, selectedArcId],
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
      <DossierShell>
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
                "A scan opens the site in a real browser, records every server it contacts, then resolves where those servers are and who owns them. It takes about half a minute.")}
          </DataNotice>
        ) : (
          <DataNotice
            kind="offline"
            title="Report unavailable"
            action={
              <button
                type="button"
                onClick={query.refetch}
                className="cursor-pointer font-mono text-xs text-cobalt-ink hover:underline"
              >
                Try again
              </button>
            }
          >
            The EgressMap API did not answer.
          </DataNotice>
        )}
      </DossierShell>
    );
  }

  const gradeMeta = dossier.grade ? GRADE_META[dossier.grade] : null;
  const persisting = postRejectCountOf(dossier.rejectOutcome, postRejectArcs.length);

  return (
    <main className="relative min-h-[calc(100dvh-68px)] overflow-hidden bg-canvas">
      <Starfield density={120} className="opacity-55" />

      <div className="relative z-10 mx-auto max-w-[1000px] px-6 pt-8 pb-24">
        {/* Top Navigation Row + Quick Domain Jump */}
        <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-4">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 font-mono text-xs text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="size-3.5" />
              Back to orbit
            </Link>

            <form onSubmit={handleJumpSubmit} className="relative">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3 -translate-y-1/2 text-muted/70" />
              <label htmlFor="dossier-quick-jump" className="sr-only">
                Inspect another domain
              </label>
              <input
                id="dossier-quick-jump"
                type="text"
                value={jumpQuery}
                onChange={(e) => setJumpQuery(e.target.value)}
                placeholder="Jump to domain…"
                spellCheck={false}
                className="w-44 rounded-full border border-white/10 bg-black/30 py-1 pr-3 pl-7 font-mono text-[11px] text-ink placeholder:text-muted/65 transition-all focus:w-56 focus:border-white/30 focus:outline-none"
              />
            </form>
          </div>

          <div className="flex items-center gap-4 font-mono text-xs">
            {scan.message ? (
              <span className={scan.running ? "text-cobalt-ink" : "text-amber-ink"}>
                {scan.message}
              </span>
            ) : null}
            <button
              type="button"
              onClick={exportJsonReport}
              className="inline-flex cursor-pointer items-center gap-1.5 text-muted transition-colors hover:text-ink"
            >
              <Download className="size-3.5" />
              JSON
            </button>
            <button
              type="button"
              disabled={scan.running}
              onClick={runScan}
              className="inline-flex cursor-pointer items-center gap-1.5 text-ink transition-opacity hover:opacity-80 disabled:opacity-40"
            >
              <RefreshCw className={cn("size-3.5", scan.running && "animate-spin")} />
              {scan.running ? "Scanning…" : "Rescan"}
            </button>
          </div>
        </div>

        {/* Hero Grade Section — illuminated upward from the active S->F bar segment */}
        <section
          style={gradeMeta ? { backgroundImage: gradeMeta.sectionWash } : undefined}
          className="rounded-2xl border border-white/10 bg-[#060b16]/75 px-7 pt-8 pb-7 backdrop-blur-md"
        >
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div className="min-w-0 space-y-2.5">
              <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                {dossier.sector}
                {dossier.originCountry
                  ? ` · ${[dossier.originCity, dossier.originCountry].filter(Boolean).join(", ")}`
                  : ""}
              </p>
              <h1 className="font-sans text-[clamp(2rem,4.4vw,3rem)] leading-[1.06] font-semibold tracking-[-0.03em] text-ink">
                {dossier.domain}
              </h1>
              <p className="max-w-lg text-sm text-body">
                Contacts{" "}
                <span className="font-mono text-ink">
                  {preConsentArcs.length} located endpoints
                </span>{" "}
                before any consent.{" "}
                <RejectSentence
                  outcome={dossier.rejectOutcome}
                  persisting={persisting}
                  cmp={dossier.cmpName}
                />
              </p>
              <FreshnessNotice meta={dossier} />
            </div>

            {dossier.grade && gradeMeta ? (
              <div className="flex items-end gap-5">
                <div className="text-right pb-1">
                  <p className={cn("text-xl font-semibold tracking-tight", gradeMeta.textClass)}>
                    {gradeMeta.label}
                  </p>
                  <p className="mt-0.5 font-mono text-sm text-muted tabular-nums">
                    <span className="font-semibold text-ink">{dossier.score}</span> / 100
                  </p>
                </div>
                <span
                  className={cn(
                    "select-none font-grade text-[6rem] leading-[0.82] font-extrabold tracking-[-0.04em]",
                    gradeMeta.textClass,
                  )}
                >
                  {dossier.grade}
                </span>
              </div>
            ) : (
              <p className="font-mono text-xs text-muted">
                No server locations resolved: not graded.
              </p>
            )}
          </div>

          {dossier.grade ? <GradeSpectrumBar grade={dossier.grade} className="mt-8" /> : null}
        </section>

        {/* Primary Information: Observed Destinations */}
        <section className="mt-10">
          <div className="flex flex-wrap items-center justify-between gap-4 border-b border-white/10 pb-4">
            <div>
              <h2 className="font-serif text-2xl font-normal text-ink">Where your data goes</h2>
              <p className="mt-0.5 font-mono text-xs text-muted">
                Physical server edge (RIPEstat) vs. legal parent jurisdiction (GLEIF LEI)
              </p>
            </div>

            <fieldset
              aria-label="Consent phase"
              className="inline-flex rounded-full border border-white/12 bg-[#060b16]/80 p-1"
            >
              <button
                type="button"
                onClick={() => {
                  setPhase("pre_consent");
                  setSelectedArcId(null);
                }}
                className={cn(
                  "cursor-pointer rounded-full px-4 py-1.5 font-mono text-xs transition-colors",
                  phase === "pre_consent"
                    ? "bg-white/14 font-medium text-ink"
                    : "text-muted hover:text-ink",
                )}
              >
                Before consent ({preConsentArcs.length})
              </button>
              <button
                type="button"
                onClick={() => {
                  setPhase("post_reject");
                  setSelectedArcId(null);
                }}
                className={cn(
                  "cursor-pointer rounded-full px-4 py-1.5 font-mono text-xs transition-colors",
                  phase === "post_reject"
                    ? "bg-white/14 font-medium text-ink"
                    : "text-muted hover:text-ink",
                )}
              >
                After reject ({postRejectArcs.length})
              </button>
            </fieldset>
          </div>

          <motion.div
            key={phase}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.18, ease: "easeOut" }}
            className="divide-y divide-white/8"
          >
            {visibleArcs.length === 0 ? (
              <p className="py-8 font-mono text-xs text-muted">
                {phase === "post_reject"
                  ? rejectExplanation(dossier.rejectOutcome)
                  : "No located connections for this site."}
              </p>
            ) : null}
            {visibleArcs.map((arc) => {
              const isSelected = selectedArcId === arc.id;
              const verdict = CATEGORY_TEXT[arc.category];

              return (
                <div
                  key={arc.id}
                  className={cn(
                    "py-4 transition-colors",
                    isSelected && "bg-white/[0.03] -mx-4 px-4 rounded-xl",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedArcId(isSelected ? null : arc.id)}
                    className="grid w-full cursor-pointer grid-cols-1 gap-3 text-left sm:grid-cols-[1.35fr_1fr_1.15fr_auto] sm:items-center"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={cn("size-2 shrink-0 rounded-full", DOT_COLOR[arc.category])}
                        />
                        <span className="truncate font-mono text-sm font-medium text-ink">
                          {arc.targetDomain}
                        </span>
                      </div>
                      <p className="mt-1 pl-4.5 font-mono text-[11px] text-muted">
                        {arc.ip} · {arc.asn ?? "ASN n/a"}
                        {arc.jsInitiator ? ` · ${arc.jsInitiator}` : ""}
                      </p>
                    </div>

                    <div className="font-mono text-xs">
                      <p className="text-[10px] text-muted/80 uppercase">Physical Edge</p>
                      <p className="mt-0.5 text-body">
                        {arc.physicalCity ? `${arc.physicalCity}, ` : ""}
                        {arc.physicalCountry}
                      </p>
                    </div>

                    <div className="font-mono text-xs">
                      <p className="text-[10px] text-muted/80 uppercase">Legal Parent</p>
                      <p className="mt-0.5 text-body">
                        {arc.legalParent
                          ? `${arc.legalParent} (${arc.legalJurisdiction})`
                          : "not resolved"}
                      </p>
                    </div>

                    <div className="text-left font-mono text-xs sm:text-right">
                      <p className={cn("font-medium", verdict.className)}>{verdict.label}</p>
                      <p className="mt-0.5 text-[11px] text-muted tabular-nums">
                        {arc.cookiesSet} cookie{arc.cookiesSet === 1 ? "" : "s"}
                      </p>
                    </div>
                  </button>

                  <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2 pl-4.5 text-xs text-muted">
                    <p className="text-body/90">{arc.advice}</p>
                    {arc.lei ? (
                      <span className="font-mono text-[11px] text-muted/75">LEI {arc.lei}</span>
                    ) : null}
                  </div>
                </div>
              );
            })}
          </motion.div>
        </section>

        {/* Secondary Row: Compact Route Map + Transparent Score Math */}
        <section className="mt-12 grid gap-8 border-t border-white/10 pt-8 md:grid-cols-[1.15fr_0.85fr]">
          <div>
            <p className="mb-3 font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
              Route Map · Click any destination above to focus
            </p>
            <div className="h-[270px] overflow-hidden rounded-xl border border-white/10">
              <OrbitalGlobeDynamic
                arcs={visibleArcs}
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

          <div className="flex flex-col justify-between">
            <div>
              <p className="font-mono text-[11px] tracking-[0.1em] text-muted uppercase">
                {dossier.score === null
                  ? "Score unavailable"
                  : `How ${dossier.grade} (${dossier.score}/100) was calculated`}
              </p>

              <dl className="mt-4 divide-y divide-white/8 font-mono text-xs">
                <ScoreRow
                  label="EU servers, EU parent"
                  weight="× 1.0"
                  count={dossier.breakdown.euSovereign}
                  className="text-eu-ink"
                />
                <ScoreRow
                  label="EU servers, non-EU or unknown parent"
                  weight="× 0.5"
                  count={dossier.breakdown.euEdgeUsParent}
                  className="text-amber-ink"
                />
                <ScoreRow
                  label="Servers outside the EEA"
                  weight="× 0"
                  count={dossier.breakdown.nonEuDirect}
                  className="text-crimson-ink"
                />
              </dl>
              <p className="mt-3 text-[11px] leading-relaxed text-muted">
                Score = 100 × weighted share of the {dossier.breakdown.locatedEndpoints} located
                endpoints contacted before consent.
                {dossier.breakdown.unlocatedEndpoints > 0
                  ? ` ${dossier.breakdown.unlocatedEndpoints} endpoint(s) could not be located and are excluded rather than guessed.`
                  : ""}
              </p>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}

function DossierShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="relative min-h-[calc(100dvh-68px)] overflow-hidden bg-canvas">
      <Starfield density={120} className="opacity-55" />
      <div className="relative z-10 mx-auto max-w-[1000px] px-6 pt-24 pb-24">{children}</div>
    </main>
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
      <Link href="/login" className="font-mono text-xs text-cobalt-ink hover:underline">
        Sign in to scan this site
      </Link>
    );
  }
  return (
    <button
      type="button"
      disabled={running}
      onClick={onScan}
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[12.5px] font-medium text-[#03060c] transition-opacity hover:opacity-90 disabled:opacity-50"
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
    <div className="flex items-center justify-between py-3">
      <dt className="text-muted">
        {label} <span className="text-muted/70">{weight}</span>
      </dt>
      <dd className={cn("tabular-nums", className)}>{count}</dd>
    </div>
  );
}

function postRejectCountOf(outcome: RejectOutcome, postRejectArcs: number): number | null {
  return outcome === "clicked" ? postRejectArcs : null;
}

function rejectExplanation(outcome: RejectOutcome): string {
  switch (outcome) {
    case "no_banner":
      return "No cookie banner was recognised, so the reject flow was not evaluated. The site may use a custom banner or a pay-or-consent wall.";
    case "failed":
      return "A cookie banner was found but rejecting it did not succeed.";
    case "not_attempted":
      return "The reject flow was not evaluated for this scan.";
    default:
      return "After rejecting, no located connections remained.";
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
      After rejecting{cmp ? ` (${cmp})` : ""} it still contacts{" "}
      <span className={persisting > 0 ? "font-mono text-crimson-ink" : "font-mono text-eu-ink"}>
        {persisting} endpoint{persisting === 1 ? "" : "s"}
      </span>
      .
    </>
  );
}
