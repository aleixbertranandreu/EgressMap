"use client";

import { AlertTriangle, ArrowLeft, Download, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { SovereigntyBadge } from "@/components/ui/sovereignty-badge";
import { fetchApiJson } from "@/lib/api/client";
import { useDomainDossier } from "@/lib/api/hooks";
import type { ScanPhase } from "@/lib/types";
import { cn, formatAge } from "@/lib/utils";

interface DomainDossierViewProps {
  domain: string;
}

export function DomainDossierView({ domain }: DomainDossierViewProps) {
  const { data: dossier, isPreview } = useDomainDossier(domain);
  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
  const [scanStatus, setScanStatus] = useState<string | null>(null);
  const [scanning, setScanning] = useState(false);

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

  // Scoring breakdown aligned with CONTEXT.md Section 6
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
      setScanStatus(`Scan queued via gRPC (run_id: ${res.run_id ?? "accepted"})`);
    } catch {
      setScanStatus(
        "API offline — start services/api + services/ingestion to run live Playwright probes.",
      );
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
    <main className="mx-auto max-w-[1220px] space-y-6 px-6 pt-8 pb-20">
      <div className="flex flex-wrap items-end justify-between gap-4 border-b border-border pb-6">
        <div className="space-y-2">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 font-mono text-xs text-muted hover:text-ink"
          >
            <ArrowLeft className="size-3.5" />
            Back to orbit
          </Link>
          <p className="font-mono text-[11px] tracking-[0.14em] text-muted uppercase">
            Domain Sovereignty Dossier · {dossier.sector}
          </p>
          <h1 className="font-serif text-[clamp(2.2rem,4vw,3.1rem)] leading-tight font-normal tracking-[-0.02em] text-ink">
            {dossier.domain}
          </h1>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="rounded-xl border border-border bg-surface px-4 py-2 text-right font-mono">
            <p className="text-[10px] text-muted uppercase">Sovereignty Grade</p>
            <p className="text-xl font-semibold text-ink tabular-nums">
              {dossier.score}/100 <span className="text-eu-ink">({dossier.grade})</span>
            </p>
          </div>

          <button
            type="button"
            onClick={exportJsonReport}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border-strong bg-white/6 px-4 py-2.5 text-xs font-medium text-ink transition-colors hover:bg-white/12"
          >
            <Download className="size-3.5" />
            JSON
          </button>

          <button
            type="button"
            disabled={scanning}
            onClick={triggerLiveScan}
            className="inline-flex cursor-pointer items-center gap-2 rounded-full bg-ink px-4 py-2.5 text-xs font-medium text-[#03060c] transition-opacity hover:opacity-90 disabled:opacity-50"
          >
            <RefreshCw className={cn("size-3.5", scanning && "animate-spin")} />
            {scanning ? "Scanning…" : "Trigger live scan"}
          </button>
        </div>
      </div>

      {scanStatus ? (
        <div className="rounded-xl border border-cobalt-ink/30 bg-cobalt-bg px-4 py-2.5 font-mono text-xs text-cobalt-ink">
          {scanStatus}
        </div>
      ) : null}

      {isPreview ? (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-ink/30 bg-amber-bg px-4 py-2.5 text-xs text-amber-ink"
        >
          <span className="flex items-center gap-2">
            <AlertTriangle className="size-4 shrink-0" />
            Interactive preview mode — waiting for live FastAPI endpoint{" "}
            <code className="font-mono">GET /analytics/domains/{domain}/map</code>.
          </span>
          <span className="font-mono text-[11px]">Age: {formatAge(dossier.dataAgeSeconds)}</span>
        </div>
      ) : null}

      {/* Pre-Consent vs Post-Reject Phase Delta Summary */}
      <section aria-label="Consent phase comparison" className="grid gap-3 sm:grid-cols-4">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
            Pre-Consent Flows
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
            {preConsentArcs.length}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Observed at 0 clicks</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
            Post-Reject Flows
          </p>
          <p className="mt-1 font-mono text-2xl font-semibold text-ink tabular-nums">
            {postRejectArcs.length}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">After autoconsent Reject All</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
            Persisting Trackers
          </p>
          <p
            className={cn(
              "mt-1 font-mono text-2xl font-semibold tabular-nums",
              breakdown.persistingNonEu > 0 ? "text-crimson-ink" : "text-eu-ink",
            )}
          >
            {breakdown.persistingNonEu}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Non-EU flows ignoring reject</p>
        </div>

        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="font-mono text-[10px] tracking-[0.1em] text-muted uppercase">
            Pre-Consent Cookies
          </p>
          <p
            className={cn(
              "mt-1 font-mono text-2xl font-semibold tabular-nums",
              breakdown.preConsentCookies > 0 ? "text-amber-ink" : "text-eu-ink",
            )}
          >
            {breakdown.preConsentCookies}
          </p>
          <p className="mt-0.5 text-[11px] text-muted">Dropped before consent</p>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
        <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
          <p className="font-mono text-xs text-muted">
            Origin:{" "}
            <span className="text-ink">
              {dossier.originCity}, {dossier.originCountry}
            </span>
          </p>

          <fieldset
            aria-label="Consent phase toggle"
            className="inline-flex rounded-full border border-border-strong bg-canvas/80 p-1"
          >
            <button
              type="button"
              onClick={() => {
                setPhase("pre_consent");
                setSelectedArcId(null);
              }}
              className={cn(
                "cursor-pointer rounded-full px-3.5 py-1 font-mono text-[11px] transition-colors",
                phase === "pre_consent"
                  ? "bg-white/15 font-semibold text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              Pre-Consent ({preConsentArcs.length})
            </button>
            <button
              type="button"
              onClick={() => {
                setPhase("post_reject");
                setSelectedArcId(null);
              }}
              className={cn(
                "cursor-pointer rounded-full px-3.5 py-1 font-mono text-[11px] transition-colors",
                phase === "post_reject"
                  ? "bg-white/15 font-semibold text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              Post-Reject ({postRejectArcs.length})
            </button>
          </fieldset>
        </div>

        <div className="grid gap-5 lg:grid-cols-[1.45fr_0.95fr]">
          <div className="h-[460px] overflow-hidden rounded-xl border border-border">
            <OrbitalGlobeDynamic
              arcs={visibleArcs}
              initialCenter={[-14, 41]}
              initialZoom={1.85}
              focusCenter={selectedArc ? selectedArc.targetCoords : null}
              autoRotate={false}
              showControls
              selectedArcId={selectedArcId}
              onSelectArc={(arc) => setSelectedArcId(arc.id)}
              className="size-full"
            />
          </div>

          <div className="flex h-[460px] flex-col gap-2.5 overflow-y-auto pr-1">
            {visibleArcs.map((arc) => {
              const selected = selectedArcId === arc.id;
              return (
                <button
                  key={arc.id}
                  type="button"
                  onClick={() => setSelectedArcId(selected ? null : arc.id)}
                  className={cn(
                    "w-full cursor-pointer rounded-xl border p-3.5 text-left transition-colors",
                    selected
                      ? "border-ink/60 bg-white/10"
                      : "border-border bg-subtle hover:border-border-strong",
                  )}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono text-xs font-semibold text-ink">
                      {arc.targetDomain}
                    </span>
                    <SovereigntyBadge category={arc.category} />
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-1 font-mono text-[11px] text-muted">
                    <span>
                      IP: <span className="text-body">{arc.ip}</span>
                    </span>
                    <span>
                      ASN: <span className="text-body">{arc.asn}</span>
                    </span>
                    <span>
                      Edge:{" "}
                      <span className="text-body">
                        {arc.physicalCity}, {arc.physicalCountry}
                      </span>
                    </span>
                    <span>
                      Parent:{" "}
                      <span className="text-body">
                        {arc.legalParent} ({arc.legalJurisdiction})
                      </span>
                    </span>
                    <span>
                      LEI: <span className="text-body">{arc.lei ?? "Unresolved"}</span>
                    </span>
                    <span>
                      Cookies: <span className="text-body">{arc.cookiesSet}</span>
                    </span>
                  </div>
                  <p className="mt-2 rounded-lg border border-border bg-canvas/70 px-2.5 py-1.5 text-[11.5px] text-body">
                    <span className="font-mono text-[10.5px] text-muted">
                      JS {arc.jsInitiator} ·{" "}
                    </span>
                    {arc.quickFix}
                  </p>
                </button>
              );
            })}
          </div>
        </div>
      </section>

      {/* Transparent Sovereignty Score Breakdown (CONTEXT.md Section 6) */}
      <section className="rounded-2xl border border-border bg-surface p-5 backdrop-blur-md">
        <p className="font-mono text-[10.5px] tracking-[0.1em] text-muted uppercase">
          Scoring Formula Breakdown · Base 100 pts
        </p>
        <h2 className="mt-0.5 font-serif text-2xl font-normal text-ink">
          Why {dossier.domain} scored {dossier.score} ({dossier.grade})
        </h2>

        <div className="mt-4 grid gap-3 font-mono text-xs sm:grid-cols-2 lg:grid-cols-4">
          <div className="rounded-xl border border-border bg-subtle p-3.5">
            <p className="text-[10.5px] text-muted">EU Edge · US Parent (-6 ea)</p>
            <p className="mt-1 text-lg font-semibold text-amber-ink tabular-nums">
              {breakdown.anycastGapPenalty} pts
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {breakdown.anycastGapCount} Anycast CLOUD Act endpoints
            </p>
          </div>

          <div className="rounded-xl border border-border bg-subtle p-3.5">
            <p className="text-[10.5px] text-muted">Non-EU Direct (-12 ea)</p>
            <p className="mt-1 text-lg font-semibold text-crimson-ink tabular-nums">
              {breakdown.nonEuDirectPenalty} pts
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {breakdown.nonEuDirectCount} direct non-EU hops
            </p>
          </div>

          <div className="rounded-xl border border-border bg-subtle p-3.5">
            <p className="text-[10.5px] text-muted">Pre-Consent Cookies (-8)</p>
            <p className="mt-1 text-lg font-semibold text-amber-ink tabular-nums">
              {breakdown.cookiePenalty} pts
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {breakdown.preConsentCookies} non-essential cookies detected
            </p>
          </div>

          <div className="rounded-xl border border-border bg-subtle p-3.5">
            <p className="text-[10.5px] text-muted">Post-Reject Persistence (-15 ea)</p>
            <p className="mt-1 text-lg font-semibold text-crimson-ink tabular-nums">
              {breakdown.postRejectPenalty} pts
            </p>
            <p className="mt-0.5 text-[11px] text-muted">
              {breakdown.persistingNonEu} trackers persisting after Reject All
            </p>
          </div>
        </div>
      </section>
    </main>
  );
}
