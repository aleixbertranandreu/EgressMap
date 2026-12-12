"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, RefreshCw, Search } from "lucide-react";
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
      // Ignore malformed input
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
      <main className="min-h-[calc(100dvh-56px)] bg-canvas">
        <div className="mx-auto max-w-[1040px] px-6 pt-20 pb-24">
          <div className="mb-8">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="size-3.5" />
              Orbit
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
                  "A scan opens the site in a headless browser, records every server it contacts, then resolves where those servers are located and who owns them.")}
            </DataNotice>
          ) : (
            <DataNotice
              kind="offline"
              title="Report unavailable"
              action={
                <button
                  type="button"
                  onClick={query.refetch}
                  className="cursor-pointer rounded-md border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-white/35"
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

  return (
    <main className="min-h-[calc(100dvh-56px)] bg-canvas">
      {/* Full-bleed Grade Header — illuminated upward from the active S->F bar segment */}
      <section
        style={gradeMeta ? { backgroundImage: gradeMeta.sectionWash } : undefined}
        className="border-b border-border bg-surface/50"
      >
        <div className="mx-auto max-w-[1040px] px-6 pt-6 pb-8">
          {/* Utility Bar */}
          <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-4">
              <Link
                href="/"
                className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
              >
                <ArrowLeft className="size-3.5" />
                Orbit
              </Link>

              <span aria-hidden="true" className="h-3.5 w-px bg-border" />

              <form onSubmit={handleJumpSubmit} className="relative">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-3.5 -translate-y-1/2 text-muted/70" />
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
                  className="w-48 rounded-md border border-border bg-canvas/70 py-1 pr-3 pl-8 font-mono text-xs text-ink placeholder:font-sans placeholder:text-muted/70 transition-all focus:w-60 focus:border-border-strong focus:outline-none"
                />
              </form>
            </div>

            <div className="flex items-center gap-3 text-xs">
              {scan.message ? (
                <span className={scan.running ? "text-cobalt-ink" : "text-amber-ink"}>
                  {scan.message}
                </span>
              ) : null}
              <button
                type="button"
                onClick={exportJsonReport}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border px-2.5 py-1.5 font-medium text-body transition-colors hover:border-border-strong hover:text-ink"
              >
                <Download className="size-3.5" />
                Export JSON
              </button>
              <button
                type="button"
                disabled={scan.running}
                onClick={runScan}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-ink px-3 py-1.5 font-medium text-[#05070c] transition-opacity hover:opacity-90 disabled:opacity-45"
              >
                <RefreshCw className={cn("size-3.5", scan.running && "animate-spin")} />
                {scan.running ? "Scanning…" : "Rescan"}
              </button>
            </div>
          </div>

          {/* Domain Identity + Unboxed Grade Letter */}
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div className="min-w-0 space-y-2.5">
              <p className="text-xs text-muted">
                {dossier.sector}
                {dossier.originCountry
                  ? ` · ${[dossier.originCity, dossier.originCountry].filter(Boolean).join(", ")}`
                  : ""}
              </p>
              <h1 className="text-[clamp(2rem,4.4vw,3rem)] leading-[1.06] font-semibold tracking-[-0.035em] text-ink">
                {dossier.domain}
              </h1>
              <p className="max-w-xl text-sm text-body">
                Contacts{" "}
                <span className="font-mono text-ink tabular-nums">
                  {preConsentArcs.length} located endpoints
                </span>{" "}
                before consent.{" "}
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
                <div className="pb-1.5 text-right">
                  <p className={cn("text-lg font-semibold tracking-tight", gradeMeta.textClass)}>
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
              <p className="text-xs text-muted">No server locations resolved — not graded.</p>
            )}
          </div>

          {dossier.grade ? <GradeSpectrumBar grade={dossier.grade} className="mt-8" /> : null}
        </div>
      </section>

      {/* Main Content Sheet */}
      <div className="mx-auto max-w-[1040px] px-6 pt-10 pb-24">
        {/* Observed Destinations Ledger */}
        <section>
          <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-4">
            <div>
              <h2 className="text-lg font-medium tracking-[-0.02em] text-ink">
                Observed destinations
              </h2>
              <p className="mt-0.5 text-xs text-muted">
                Physical server edge (RIPEstat) paired with legal ultimate parent (GLEIF LEI).
              </p>
            </div>

            <div
              role="tablist"
              aria-label="Consent phase"
              className="flex gap-5 border-b border-transparent"
            >
              <button
                role="tab"
                type="button"
                aria-selected={phase === "pre_consent"}
                onClick={() => {
                  setPhase("pre_consent");
                  setSelectedArcId(null);
                }}
                className={cn(
                  "-mb-[17px] cursor-pointer border-b-2 pb-4 text-xs font-medium transition-colors",
                  phase === "pre_consent"
                    ? "border-ink text-ink"
                    : "border-transparent text-muted hover:text-body",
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
                  setSelectedArcId(null);
                }}
                className={cn(
                  "-mb-[17px] cursor-pointer border-b-2 pb-4 text-xs font-medium transition-colors",
                  phase === "post_reject"
                    ? "border-ink text-ink"
                    : "border-transparent text-muted hover:text-body",
                )}
              >
                After reject{" "}
                <span className="ml-1 font-mono text-[11px] text-muted tabular-nums">
                  {postRejectArcs.length}
                </span>
              </button>
            </div>
          </div>

          {/* Column Labels (Desktop) */}
          {visibleArcs.length > 0 ? (
            <div className="hidden grid-cols-[1.45fr_0.95fr_1.15fr_0.8fr_0.45fr] gap-4 border-b border-border py-2.5 text-[11px] font-medium text-muted sm:grid">
              <span>Endpoint</span>
              <span>Physical edge</span>
              <span>Legal parent</span>
              <span>Classification</span>
              <span className="text-right">Cookies</span>
            </div>
          ) : null}

          <motion.div
            key={phase}
            initial={{ opacity: 0, y: 4 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.16, ease: "easeOut" }}
            className="divide-y divide-border"
          >
            {visibleArcs.length === 0 ? (
              <p className="py-10 text-sm text-muted">
                {phase === "post_reject"
                  ? rejectExplanation(dossier.rejectOutcome)
                  : "No located third-party connections for this scan."}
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
                    isSelected && "-mx-3 rounded-md bg-white/[0.03] px-3",
                  )}
                >
                  <button
                    type="button"
                    onClick={() => setSelectedArcId(isSelected ? null : arc.id)}
                    className="grid w-full cursor-pointer grid-cols-1 gap-3 text-left sm:grid-cols-[1.45fr_0.95fr_1.15fr_0.8fr_0.45fr] sm:items-center sm:gap-4"
                  >
                    <div className="min-w-0">
                      <div className="flex items-center gap-2.5">
                        <span
                          aria-hidden="true"
                          className={cn("size-1.5 shrink-0 rounded-full", DOT_COLOR[arc.category])}
                        />
                        <span className="truncate font-mono text-[13px] font-medium text-ink">
                          {arc.targetDomain}
                        </span>
                      </div>
                      <p className="mt-1 pl-4 font-mono text-[11px] text-muted">
                        {arc.ip} · {arc.asn ?? "ASN n/a"}
                        {arc.jsInitiator ? ` · ${arc.jsInitiator}` : ""}
                      </p>
                    </div>

                    <div className="text-xs text-body">
                      {arc.physicalCity ? `${arc.physicalCity}, ` : ""}
                      <span className="font-mono text-ink">{arc.physicalCountry}</span>
                    </div>

                    <div className="min-w-0 text-xs text-body">
                      {arc.legalParent ? (
                        <span className="block truncate">
                          {arc.legalParent}{" "}
                          <span className="font-mono text-muted">({arc.legalJurisdiction})</span>
                        </span>
                      ) : (
                        <span className="text-muted">Unresolved</span>
                      )}
                    </div>

                    <div className={cn("text-xs font-medium", verdict.className)}>
                      {verdict.label}
                    </div>

                    <div className="font-mono text-xs text-body tabular-nums sm:text-right">
                      {arc.cookiesSet}
                    </div>
                  </button>

                  {arc.advice || arc.lei ? (
                    <div className="mt-2 flex flex-wrap items-center justify-between gap-2 pl-4 text-xs text-muted">
                      {arc.advice ? <p className="text-body/85">{arc.advice}</p> : <span />}
                      {arc.lei ? (
                        <span className="font-mono text-[11px] text-muted/75">LEI {arc.lei}</span>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              );
            })}
          </motion.div>
        </section>

        {/* Secondary Row: Compact Route Map + Score Breakdown */}
        <section className="mt-14 grid gap-10 border-t border-border pt-10 md:grid-cols-[1.15fr_0.85fr]">
          <div>
            <div className="mb-3 flex items-baseline justify-between gap-2">
              <h2 className="text-sm font-medium text-ink">Route map</h2>
              <span className="text-xs text-muted">Select any destination above to focus</span>
            </div>
            <div className="h-[280px] overflow-hidden rounded-lg border border-border">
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

          <div>
            <h2 className="text-sm font-medium text-ink">
              {dossier.score === null
                ? "Score calculation"
                : `How ${dossier.grade} (${dossier.score}/100) was calculated`}
            </h2>

            <dl className="mt-4 divide-y divide-border text-xs">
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

            <p className="mt-4 text-xs leading-relaxed text-muted">
              Score equals <span className="font-mono text-body">100 ×</span> weighted share of the{" "}
              <span className="font-mono text-body tabular-nums">
                {dossier.breakdown.locatedEndpoints}
              </span>{" "}
              located endpoints contacted before consent.
              {dossier.breakdown.unlocatedEndpoints > 0
                ? ` ${dossier.breakdown.unlocatedEndpoints} endpoint(s) could not be geolocated and are excluded.`
                : ""}
            </p>
          </div>
        </section>
      </div>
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
      <Link
        href="/login"
        className="rounded-md bg-ink px-4 py-2 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90"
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
      className="inline-flex cursor-pointer items-center gap-1.5 rounded-md bg-ink px-4 py-2 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90 disabled:opacity-50"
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
      After rejecting{cmp ? ` (${cmp})` : ""}, it still contacts{" "}
      <span className={persisting > 0 ? "font-mono text-crimson-ink" : "font-mono text-eu-ink"}>
        {persisting} endpoint{persisting === 1 ? "" : "s"}
      </span>
      .
    </>
  );
}
