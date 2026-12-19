"use client";

import { ChevronLeft, ChevronRight, Maximize2 } from "lucide-react";
import dynamic from "next/dynamic";
import { type FormEvent, useCallback, useRef, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { OrbitPanelSidebar } from "@/components/orbit/orbit-panel-sidebar";
import { useTheme } from "@/components/providers/theme-provider";
import { GradeBadge } from "@/components/ui/grade-scale";
import { normalizeDomain, useOrbitWorkspace, type ViewMode } from "@/hooks/use-orbit-workspace";
import type { EgressArc } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useDeviceLocation } from "@/lib/viewer-location";

const OrbitPanelExpanded = dynamic(
  () => import("@/components/orbit/orbit-panel-expanded").then((mod) => mod.OrbitPanelExpanded),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-dvh w-full items-center justify-center bg-canvas font-mono text-xs text-muted">
        Loading full egress trail…
      </div>
    ),
  },
);

const LANDING_CENTER: [number, number] = [8, 34];

function formatCoord(value: number, pos: string, neg: string): string {
  const dir = value >= 0 ? pos : neg;
  return `${Math.abs(value).toFixed(1)}° ${dir}`;
}

interface OrbitWorkspaceProps {
  initialDomain?: string | null;
  initialViewMode?: ViewMode;
  syncUrlQuery?: boolean;
}

export function OrbitWorkspace({
  initialDomain = null,
  initialViewMode = "collapsed",
  syncUrlQuery = true,
}: OrbitWorkspaceProps) {
  const { theme } = useTheme();
  const isDay = theme === "light";
  const { viewer } = useDeviceLocation();

  const ws = useOrbitWorkspace({
    initialDomain,
    initialViewMode,
    syncUrlQuery,
  });

  const [query, setQuery] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [orbiting, setOrbiting] = useState(true);
  const coordsElRef = useRef<HTMLDivElement | null>(null);

  // Direct DOM coordinate readout so globe rotation triggers 0 React re-renders
  const handleCenterChange = useCallback((next: [number, number]) => {
    if (coordsElRef.current) {
      coordsElRef.current.textContent = `${formatCoord(next[1], "N", "S")} · ${formatCoord(next[0], "E", "W")}`;
    }
  }, []);

  const handleSelectArcFromGlobe = useCallback(
    (arc: EgressArc) => {
      ws.setSelectedArcId(arc.id);
      if (ws.viewMode === "collapsed") {
        ws.setViewMode("sidebar");
      }
    },
    [ws],
  );

  function handleTraceSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const parsed = normalizeDomain(query);
    if (!parsed) {
      setInputError("Enter a domain like udl.cat or https://elperiodico.com");
      return;
    }
    setInputError(null);
    setQuery("");
    ws.selectDomain(parsed, "sidebar");
  }

  const quickSamples = ws.scannedWatchlist.slice(0, 4);
  const activeGrade = ws.dossier?.grade ?? ws.activeWatchlistRow?.grade ?? null;
  const placeLine = [ws.dossier?.originCity, ws.dossier?.originCountry].filter(Boolean).join(", ");

  // Auto-rotate only while resting in collapsed mode with no active selected arc
  const shouldRotate = orbiting && ws.viewMode === "collapsed" && ws.selectedArc === null;

  const phaseLabel =
    ws.consentFilter === "all"
      ? "All phases"
      : ws.consentFilter === "pre_consent"
        ? "Pre-cookie"
        : "After Reject";

  return (
    <main
      className={cn(
        "relative h-dvh w-full overflow-hidden",
        isDay ? "bg-[#c8d4e0] text-[#1f2328]" : "bg-[#0d1117] text-[#f0f6fc]",
      )}
    >
      {/* PERSISTENT 3D GLOBE — permanently mounted in the background across all 3 viewModes */}
      <div className="fixed inset-0 z-0">
        <OrbitalGlobeDynamic
          arcs={ws.visibleGlobeArcs}
          viewer={ws.activeDomain && viewer ? { coords: viewer.coords, label: viewer.label } : null}
          originCoords={ws.dossier?.originCoords ?? null}
          originLabel={
            ws.dossier
              ? placeLine
                ? `${ws.dossier.domain} (${placeLine})`
                : ws.dossier.domain
              : undefined
          }
          initialCenter={LANDING_CENTER}
          initialZoom={2.25}
          focusCenter={ws.selectedArc ? ws.selectedArc.targetCoords : null}
          viewportPaddingBottom={ws.viewMode === "collapsed" ? 225 : 24}
          viewportPaddingRight={ws.viewMode === "sidebar" ? 420 : 0}
          autoRotate={shouldRotate}
          orbitSpeedDegPerSec={0.8}
          showCelestialBody={ws.viewMode !== "expanded"}
          interactiveCelestial={ws.viewMode !== "expanded"}
          showAttribution={false}
          selectedArcId={ws.selectedArcId}
          showAllOwnerLegs={ws.showAllOwnerLegs}
          persistingHosts={ws.persistingHosts}
          rejectOutcome={ws.dossier?.rejectOutcome}
          paused={ws.viewMode === "expanded"}
          onSelectArc={handleSelectArcFromGlobe}
          onCenterChange={handleCenterChange}
          className="size-full"
        />
      </div>

      {/* Subtle bottom horizon readability scrim in collapsed mode */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none fixed inset-x-0 bottom-0 z-10 h-[38vh] transition-opacity duration-400",
          isDay
            ? "bg-gradient-to-t from-[#e4e6e3]/94 via-[#d8dfe6]/55 to-transparent"
            : "bg-gradient-to-t from-[#0d1117]/95 via-[#0d1117]/52 to-transparent",
          ws.viewMode === "collapsed" ? "opacity-100" : "opacity-0",
        )}
      />

      {/* Empty post-reject floating pill on the globe when user filters to After Reject and 0 arcs exist */}
      {ws.viewMode === "sidebar" &&
      ws.dossier &&
      ws.consentFilter === "post_reject" &&
      ws.postCount === 0 ? (
        <div
          style={{ right: "440px" }}
          className="pointer-events-none fixed bottom-16 left-6 z-20 hidden max-w-md sm:block"
        >
          <div className="inline-flex items-center gap-2.5 rounded-[8px] border border-border-strong bg-canvas/92 px-3.5 py-2 text-xs text-body">
            <span
              className={cn(
                "size-2 shrink-0 rounded-full",
                ws.dossier.rejectOutcome === "clicked" ? "bg-eu-ink" : "bg-cobalt-ink",
              )}
            />
            <span>{ws.dossier.summary.afterReject}</span>
          </div>
        </div>
      ) : null}

      {/* Quiet bottom-left orbit controls + compact arc color legend when inspecting a domain */}
      <div
        className={cn(
          "fixed bottom-4 left-6 z-20 hidden items-center gap-4 transition-opacity duration-300 sm:flex",
          ws.viewMode === "expanded" ? "pointer-events-none opacity-0" : "opacity-100",
        )}
      >
        <button
          type="button"
          onClick={() => setOrbiting((prev) => !prev)}
          className={cn(
            "cursor-pointer font-mono text-[11px] transition-colors",
            isDay ? "text-[#4a4e57] hover:text-[#141413]" : "text-white/60 hover:text-white",
          )}
        >
          {orbiting ? "Orbiting" : "Paused"}
        </button>

        {ws.activeDomain ? (
          <div className="flex items-center gap-3 font-mono text-[11px]">
            <span className={isDay ? "text-[#383c44]" : "text-white/75"}>
              {ws.activeDomain} ·{" "}
              <span
                className={
                  ws.consentFilter === "post_reject"
                    ? "text-amber-ink"
                    : ws.consentFilter === "pre_consent"
                      ? "text-cobalt-ink"
                      : "text-eu-ink"
                }
              >
                {phaseLabel}
              </span>
            </span>

            {ws.viewMode === "sidebar" ? (
              <div
                className={cn(
                  "hidden items-center gap-3 border-l pl-3 text-[10.5px] lg:flex",
                  isDay ? "border-[#141413]/20 text-[#4a4e57]" : "border-white/15 text-white/60",
                )}
              >
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-[#10b981]" />
                  EU
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-[#f59e0b]" />
                  US / Persists
                </span>
                <span className="inline-flex items-center gap-1.5">
                  <span className="size-1.5 rounded-full bg-[#ef4444]" />
                  Non-EU
                </span>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {/* Bottom-right live coordinates (visible only in collapsed mode) */}
      <div
        ref={coordsElRef}
        aria-hidden="true"
        className={cn(
          "pointer-events-none fixed right-6 bottom-4 z-20 hidden font-mono text-[11px] tabular-nums transition-opacity duration-300 sm:block",
          isDay ? "text-[#4f545e]" : "text-white/55",
          ws.viewMode === "collapsed" ? "opacity-100" : "opacity-0",
        )}
      >
        {formatCoord(LANDING_CENTER[1], "N", "S")} · {formatCoord(LANDING_CENTER[0], "E", "W")}
      </div>

      {/* STATE 1 (COLLAPSED): Bottom Search Bar + Quick-Access Domains */}
      <section
        aria-label="Domain trace search"
        className={cn(
          "pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-[660px] flex-col items-center px-6 pb-12 text-center transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] sm:pb-14",
          ws.viewMode === "collapsed" ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0",
        )}
      >
        <p className={cn("text-xs font-medium", isDay ? "text-[#4c515c]" : "text-white/60")}>
          European web data observatory
        </p>

        <h1
          className={cn(
            "mt-2 font-sans text-[clamp(1.85rem,3.8vw,2.75rem)] leading-[1.08] font-medium tracking-[-0.035em]",
            isDay ? "text-[#141413]" : "text-white",
          )}
        >
          See where Europe&rsquo;s web data travels.
        </h1>

        <p
          className={cn(
            "mt-2.5 max-w-[490px] text-[13px] leading-relaxed",
            isDay ? "text-[#383c44]" : "text-white/70",
          )}
        >
          Physical server location via RIPEstat &amp; edge PoP headers. Corporate parent via GLEIF.
          Measured before consent and after Reject All.
        </p>

        <form
          onSubmit={handleTraceSubmit}
          className={cn(
            "mt-5 w-full max-w-[510px]",
            ws.viewMode === "collapsed" ? "pointer-events-auto" : "pointer-events-none",
          )}
          noValidate
        >
          <div
            className={cn(
              "flex items-center gap-2 rounded-[8px] border p-1.5 pl-4 transition-colors",
              isDay
                ? "border-[#141413]/20 bg-[#ffffff]/92 focus-within:border-[#141413]/50"
                : "border-[#21262D] bg-[#0D1117]/94 focus-within:border-[#30363D]",
            )}
          >
            <label htmlFor="orbit-domain-input" className="sr-only">
              Trace a domain
            </label>
            <input
              id="orbit-domain-input"
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                if (inputError) setInputError(null);
              }}
              placeholder="Trace a domain (e.g. udl.cat)"
              autoComplete="url"
              spellCheck={false}
              className={cn(
                "w-full bg-transparent font-mono text-[13px] focus:outline-none",
                isDay
                  ? "text-[#1f2328] placeholder:text-[#656d76]"
                  : "text-[#f0f6fc] placeholder:text-[#8b949e]",
              )}
            />
            <button
              type="submit"
              className={cn(
                "shrink-0 cursor-pointer rounded-[6px] px-4 py-1.5 text-xs font-medium transition-opacity hover:opacity-90",
                isDay ? "bg-[#1f2328] text-white" : "bg-[#f0f6fc] text-[#0d1117]",
              )}
            >
              Trace
            </button>
          </div>

          {inputError ? (
            <p role="alert" className="mt-2.5 font-mono text-[11px] text-crimson-ink">
              {inputError}
            </p>
          ) : (
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
              {quickSamples.map((sample) =>
                sample.grade ? (
                  <button
                    key={sample.domain}
                    type="button"
                    onMouseEnter={() => ws.prefetchDomain(sample.domain)}
                    onClick={() => ws.selectDomain(sample.domain, "sidebar")}
                    className={cn(
                      "inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11.5px] transition-colors",
                      isDay
                        ? "text-[#42464f] hover:text-[#141413]"
                        : "text-white/65 hover:text-white",
                    )}
                  >
                    <GradeBadge grade={sample.grade} className="text-[11px]" />
                    <span>{sample.domain}</span>
                  </button>
                ) : null,
              )}
            </div>
          )}
        </form>
      </section>

      {/* COLLAPSED RIGHT-EDGE HANDLE: Minimal tab to slide open the sidebar at any time */}
      <div
        className={cn(
          "fixed top-1/2 right-0 z-30 -translate-y-1/2 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
          ws.viewMode === "collapsed"
            ? "translate-x-0 opacity-100"
            : "pointer-events-none translate-x-full opacity-0",
        )}
      >
        <button
          type="button"
          onClick={() => ws.setViewMode("sidebar")}
          aria-label="Open analysis sidebar"
          className="flex cursor-pointer items-center gap-2 rounded-l-[8px] border border-r-0 border-border bg-canvas/95 px-3 py-3 text-xs text-ink transition-colors hover:border-border-strong hover:bg-subtle"
        >
          <ChevronLeft className="size-4 text-muted" />
          <div className="flex items-center gap-1.5 pr-0.5 font-mono text-[11px]">
            {ws.activeDomain ? (
              <>
                <span className="max-w-[110px] truncate text-ink">{ws.activeDomain}</span>
                {activeGrade ? (
                  <>
                    <span className="text-muted">·</span>
                    <GradeBadge grade={activeGrade} className="text-[11px]" />
                  </>
                ) : null}
              </>
            ) : (
              <span className="text-body">Explore</span>
            )}
          </div>
        </button>
      </div>

      {/* UNIFIED RIGHT DATA PANEL: Smoothly transitions between collapsed, sidebar (420px), and expanded (100vw) */}
      <aside
        aria-label="Domain analysis panel"
        className={cn(
          "fixed right-0 transition-[width,top,height,transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          ws.viewMode === "expanded"
            ? "top-0 z-50 h-dvh w-screen translate-x-0 border-l-0 opacity-100"
            : ws.viewMode === "sidebar"
              ? "top-12 z-30 h-[calc(100dvh-48px)] w-full translate-x-0 border-l border-border opacity-100 sm:w-[420px]"
              : "pointer-events-none top-12 z-30 h-[calc(100dvh-48px)] w-[420px] translate-x-full border-l border-border opacity-0",
        )}
      >
        {/* Two edge controls mounted on the left border separator with the globe (sidebar mode) */}
        {ws.viewMode === "sidebar" ? (
          <div className="absolute top-1/2 -left-8 z-40 hidden -translate-y-1/2 flex-col overflow-hidden rounded-l-[8px] border border-r-0 border-border bg-canvas sm:flex">
            <button
              type="button"
              onClick={() => ws.setViewMode("collapsed")}
              aria-label="Collapse sidebar to Orbit"
              title="Collapse to Orbit (>)"
              className="grid size-8 cursor-pointer place-items-center border-b border-border text-muted transition-colors hover:bg-subtle hover:text-ink"
            >
              <ChevronRight className="size-4" />
            </button>
            <button
              type="button"
              onClick={() => ws.setViewMode("expanded")}
              aria-label="Expand to full screen"
              title="Expand to full screen"
              className="grid size-8 cursor-pointer place-items-center text-muted transition-colors hover:bg-subtle hover:text-ink"
            >
              <Maximize2 className="size-3.5" />
            </button>
          </div>
        ) : null}

        {/* Mobile top quick controls in sidebar mode */}
        {ws.viewMode === "sidebar" ? (
          <div className="flex items-center justify-between border-b border-border bg-subtle px-5 py-2.5 text-xs sm:hidden">
            <button
              type="button"
              onClick={() => ws.setViewMode("collapsed")}
              className="cursor-pointer text-muted hover:text-ink"
            >
              Close →
            </button>
            <button
              type="button"
              onClick={() => ws.setViewMode("expanded")}
              className="cursor-pointer font-medium text-ink"
            >
              Expand full screen
            </button>
          </div>
        ) : null}

        {ws.viewMode === "expanded" ? (
          <OrbitPanelExpanded
            activeDomain={ws.activeDomain}
            dossier={ws.dossier}
            consentFilter={ws.consentFilter}
            regionFilter={ws.regionFilter}
            allCount={ws.allCount}
            preCount={ws.preCount}
            postCount={ws.postCount}
            rows={ws.filteredRows}
            persistingHosts={ws.persistingHosts}
            jurisdictionSplit={ws.jurisdictionSplit}
            trafficSummary={ws.trafficSummary}
            scan={ws.scan}
            scanAccess={ws.scanAccess}
            onBackToOrbit={() => ws.setViewMode("sidebar")}
            onCollapseToGlobe={() => ws.setViewMode("collapsed")}
            onSelectDomain={(domain) => ws.selectDomain(domain, "expanded")}
            onConsentChange={ws.setConsentFilter}
            onRegionChange={ws.setRegionFilter}
            onRunScan={() => void ws.runScan()}
            onExportJson={ws.exportJsonReport}
          />
        ) : (
          <OrbitPanelSidebar
            activeDomain={ws.activeDomain}
            watchlist={ws.watchlist}
            watchlistLoading={ws.watchlistLoading}
            activeWatchlistIndex={ws.activeWatchlistIndex}
            scannedWatchlistCount={ws.scannedWatchlistCount}
            dossier={ws.dossier}
            isLoading={ws.dossierQuery.isLoading}
            isFetching={ws.dossierQuery.isFetching}
            error={ws.dossierQuery.error}
            consentFilter={ws.consentFilter}
            regionFilter={ws.regionFilter}
            allCount={ws.allCount}
            preCount={ws.preCount}
            postCount={ws.postCount}
            rows={ws.filteredRows}
            persistingHosts={ws.persistingHosts}
            selectedArcId={ws.selectedArcId}
            showAllOwnerLegs={ws.showAllOwnerLegs}
            jurisdictionSplit={ws.jurisdictionSplit}
            scan={ws.scan}
            scanAccess={ws.scanAccess}
            onSelectDomain={(domain) => ws.selectDomain(domain, "sidebar")}
            onStepDomain={ws.stepDomain}
            onRandomDomain={ws.selectRandomDomain}
            onPrefetchDomain={ws.prefetchDomain}
            onBackToWatchlist={ws.clearDomain}
            onConsentChange={ws.setConsentFilter}
            onRegionChange={ws.setRegionFilter}
            onSelectArc={ws.setSelectedArcId}
            onToggleAllOwnerLegs={() => ws.setShowAllOwnerLegs((v) => !v)}
            onRunScan={() => void ws.runScan()}
            onRetry={ws.dossierQuery.refetch}
          />
        )}
      </aside>
    </main>
  );
}
