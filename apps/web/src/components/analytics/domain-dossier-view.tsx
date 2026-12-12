"use client";

import { ArrowLeft, Download, RefreshCw, Search } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { Starfield } from "@/components/globe/starfield";
import { GradeSpectrumBar } from "@/components/ui/grade-scale";
import { fetchApiJson } from "@/lib/api/client";
import { useDomainDossier } from "@/lib/api/hooks";
import { GRADE_META } from "@/lib/grades";
import type { ScanPhase, SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

const DOT_COLOR: Record<SovereigntyCategory, string> = {
  EU_SOVEREIGN: "bg-eu-ink",
  EU_EDGE_US_PARENT: "bg-amber-ink",
  NON_EU_DIRECT: "bg-crimson-ink",
};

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
  const { data: dossier, isPreview } = useDomainDossier(domain);
  const gradeMeta = GRADE_META[dossier.grade];

  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);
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

  const preConsentArcs = useMemo(
    () => dossier.arcs.filter((arc) => arc.phase === "pre_consent"),
    [dossier.arcs],
  );
  const postRejectArcs = useMemo(
    () => dossier.arcs.filter((arc) => arc.phase === "post_reject"),
    [dossier.arcs],
  );

  const visibleArcs = phase === "pre_consent" ? preConsentArcs : postRejectArcs;
  const selectedArc = useMemo(
    () => visibleArcs.find((arc) => arc.id === selectedArcId) ?? null,
    [visibleArcs, selectedArcId],
  );

  const breakdown = useMemo(() => {
    const anycastGapCount = preConsentArcs.filter((a) => a.category === "EU_EDGE_US_PARENT").length;
    const nonEuDirectCount = preConsentArcs.filter((a) => a.category === "NON_EU_DIRECT").length;
    const preConsentCookies = preConsentArcs.reduce((sum, a) => sum + a.cookiesSet, 0);
    const persistingNonEu = postRejectArcs.filter((a) => a.category !== "EU_SOVEREIGN").length;

    return {
      anycastGapCount,
      anycastGapPenalty: anycastGapCount * -6,
      nonEuDirectCount,
      nonEuDirectPenalty: nonEuDirectCount * -12,
      preConsentCookies,
      cookiePenalty: preConsentCookies > 0 ? -8 : 0,
      persistingNonEu,
      postRejectPenalty: persistingNonEu * -15,
    };
  }, [preConsentArcs, postRejectArcs]);

  async function triggerLiveScan() {
    setScanning(true);
    setScanStatus(null);
    try {
      const res = await fetchApiJson<{ run_id?: string }>("/analytics/scan", {
        method: "POST",
        body: JSON.stringify({ url: `https://${domain}` }),
      });
      setScanStatus(`Scan queued (${res.run_id ?? "ok"})`);
    } catch {
      setScanStatus("API offline");
    } finally {
      setScanning(false);
    }
  }

  function exportJsonReport() {
    const payload = {
      exportedAt: new Date().toISOString(),
      dossier,
      scoringBreakdown: breakdown,
    };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `egressmap-${dossier.domain}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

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
            {isPreview ? <span className="text-muted/80">Preview data</span> : null}
            {scanStatus ? <span className="text-cobalt-ink">{scanStatus}</span> : null}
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
              disabled={scanning}
              onClick={triggerLiveScan}
              className="inline-flex cursor-pointer items-center gap-1.5 text-ink transition-opacity hover:opacity-80 disabled:opacity-40"
            >
              <RefreshCw className={cn("size-3.5", scanning && "animate-spin")} />
              {scanning ? "Scanning…" : "Rescan"}
            </button>
          </div>
        </div>

        {/* Hero Grade Section — illuminated upward from the active S->F bar segment */}
        <section
          style={{ backgroundImage: gradeMeta.sectionWash }}
          className="rounded-2xl border border-white/10 bg-[#060b16]/75 px-7 pt-8 pb-7 backdrop-blur-md"
        >
          <div className="flex flex-wrap items-end justify-between gap-8">
            <div className="min-w-0 space-y-2.5">
              <p className="font-mono text-[11px] tracking-[0.12em] text-muted uppercase">
                {dossier.sector} · {dossier.originCity}, {dossier.originCountry}
              </p>
              <h1 className="font-sans text-[clamp(2rem,4.4vw,3rem)] leading-[1.06] font-semibold tracking-[-0.03em] text-ink">
                {dossier.domain}
              </h1>
              <p className="max-w-lg text-sm text-body">
                Sends data to{" "}
                <span className="font-mono text-ink">{preConsentArcs.length} endpoints</span> before
                consent
                {breakdown.persistingNonEu > 0 ? (
                  <>
                    , with{" "}
                    <span className="font-mono text-crimson-ink">
                      {breakdown.persistingNonEu} non-EU tracker
                      {breakdown.persistingNonEu > 1 ? "s" : ""} persisting
                    </span>{" "}
                    after clicking Reject All.
                  </>
                ) : (
                  <> and stops third-party tracking cleanly after clicking Reject All.</>
                )}
              </p>
            </div>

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
          </div>

          <GradeSpectrumBar grade={dossier.grade} className="mt-8" />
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
                        {arc.ip} · {arc.asn} · {arc.jsInitiator}
                      </p>
                    </div>

                    <div className="font-mono text-xs">
                      <p className="text-[10px] text-muted/80 uppercase">Physical Edge</p>
                      <p className="mt-0.5 text-body">
                        {arc.physicalCity}, {arc.physicalCountry}
                      </p>
                    </div>

                    <div className="font-mono text-xs">
                      <p className="text-[10px] text-muted/80 uppercase">Legal Parent</p>
                      <p className="mt-0.5 text-body">
                        {arc.legalParent} ({arc.legalJurisdiction})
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
                    <p className="text-body/90">{arc.quickFix}</p>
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
                How {dossier.grade} ({dossier.score}/100) was calculated
              </p>

              <dl className="mt-4 divide-y divide-white/8 font-mono text-xs">
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted">Base sovereignty score</dt>
                  <dd className="text-ink tabular-nums">100 pts</dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted">
                    EU edge under US parent ({breakdown.anycastGapCount} × -6)
                  </dt>
                  <dd className="text-amber-ink tabular-nums">{breakdown.anycastGapPenalty} pts</dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted">
                    Direct non-EU transfers ({breakdown.nonEuDirectCount} × -12)
                  </dt>
                  <dd className="text-crimson-ink tabular-nums">
                    {breakdown.nonEuDirectPenalty} pts
                  </dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted">
                    Pre-consent cookies ({breakdown.preConsentCookies} set)
                  </dt>
                  <dd className="text-amber-ink tabular-nums">{breakdown.cookiePenalty} pts</dd>
                </div>
                <div className="flex items-center justify-between py-3">
                  <dt className="text-muted">
                    Persisting after Reject All ({breakdown.persistingNonEu} × -15)
                  </dt>
                  <dd className="text-crimson-ink tabular-nums">
                    {breakdown.postRejectPenalty} pts
                  </dd>
                </div>
              </dl>
            </div>
          </div>
        </section>
      </div>
    </main>
  );
}
