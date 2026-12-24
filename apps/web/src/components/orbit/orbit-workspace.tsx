"use client";

import { ChevronLeft, ChevronRight, Maximize2, RotateCcw, X } from "lucide-react";
import dynamic from "next/dynamic";
import {
  type FormEvent,
  type KeyboardEvent,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { OrbitPanelSidebar } from "@/components/orbit/orbit-panel-sidebar";
import { useTheme } from "@/components/providers/theme-provider";
import { GradeBadge } from "@/components/ui/grade-scale";
import { parseSiteInput, useOrbitWorkspace, type ViewMode } from "@/hooks/use-orbit-workspace";
import { receiverOf } from "@/lib/receiver";
import type { EgressArc } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useDeviceLocation } from "@/lib/viewer-location";

const OrbitPanelExpanded = dynamic(
  () => import("@/components/orbit/orbit-panel-expanded").then((mod) => mod.OrbitPanelExpanded),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-dvh w-full items-center justify-center bg-canvas font-mono text-xs text-muted">
        Loading the full trail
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
  const { viewer, askOnce: askLocationOnce } = useDeviceLocation();

  const ws = useOrbitWorkspace({
    initialDomain,
    initialViewMode,
    syncUrlQuery,
  });

  const [query, setQuery] = useState("");
  const [inputError, setInputError] = useState<string | null>(null);
  const [searchOpen, setSearchOpen] = useState(false);
  const [activeOption, setActiveOption] = useState(-1);
  const [orbiting, setOrbiting] = useState(true);
  const [hoveredArcId, setHoveredArcId] = useState<string | null>(null);
  const [replayToken, setReplayToken] = useState(0);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const selectedArcIdRef = useRef(ws.selectedArcId);
  selectedArcIdRef.current = ws.selectedArcId;
  const clearSelectionRef = useRef(() => ws.setSelectedArcId(null));
  clearSelectionRef.current = () => ws.setSelectedArcId(null);

  // "/" jumps to search from anywhere on the page; Escape lets go of a selected connection.
  useEffect(() => {
    function onKey(event: globalThis.KeyboardEvent) {
      const target = event.target as HTMLElement | null;
      const typing =
        target?.tagName === "INPUT" || target?.tagName === "TEXTAREA" || target?.isContentEditable;
      if (event.key === "/" && !typing && !event.metaKey && !event.ctrlKey) {
        event.preventDefault();
        searchInputRef.current?.focus();
      } else if (event.key === "Escape" && !typing && selectedArcIdRef.current) {
        clearSelectionRef.current();
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);
  const coordsElRef = useRef<HTMLDivElement | null>(null);
  const traceReadoutRef = useRef<HTMLSpanElement | null>(null);

  // The panel exists only for a traced site.
  const panelMode: ViewMode = ws.activeDomain ? ws.viewMode : "collapsed";

  const suggestions = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return [];
    return ws.watchlist
      .filter((row) => row.domain.includes(q) || row.sector.toLowerCase().includes(q))
      .slice(0, 6);
  }, [query, ws.watchlist]);
  const showSuggestions = searchOpen && suggestions.length > 0;

  // Written straight to the DOM: the globe reports every arc it finishes drawing.
  const activeDomainRef = useRef(ws.activeDomain);
  activeDomainRef.current = ws.activeDomain;
  const handleTraceProgress = useCallback((drawn: number, total: number, local: number) => {
    const el = traceReadoutRef.current;
    const domain = activeDomainRef.current;
    if (!el || !domain) return;
    const count = `${total} connection${total === 1 ? "" : "s"}`;
    el.textContent =
      total === 0
        ? domain
        : drawn < total
          ? `Tracing ${domain}, ${drawn} of ${count}`
          : local === total
            ? `${domain}, all ${count} end where the site is hosted`
            : local > 0
              ? `${domain}, ${count}, ${local} where the site is hosted`
              : `${domain}, ${count}`;
  }, []);

  // Direct DOM coordinate readout so globe rotation triggers 0 React re-renders
  const handleCenterChange = useCallback((next: [number, number]) => {
    if (coordsElRef.current) {
      coordsElRef.current.textContent = `${formatCoord(next[1], "N", "S")} ${formatCoord(next[0], "E", "W")}`;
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

  function handleClearSearch() {
    setQuery("");
    setInputError(null);
    setSearchOpen(false);
    setActiveOption(-1);
    setHoveredArcId(null);
    ws.clearDomain();
  }

  function trace(domain: string) {
    setInputError(null);
    setQuery("");
    setSearchOpen(false);
    setActiveOption(-1);
    askLocationOnce();
    ws.selectDomain(domain, "sidebar");
  }

  function handleTraceSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const picked = suggestions[activeOption];
    if (showSuggestions && picked) {
      trace(picked.domain);
      return;
    }
    const parsed = parseSiteInput(query);
    if (parsed) {
      setInputError(null);
      setQuery("");
      setSearchOpen(false);
      setActiveOption(-1);
      askLocationOnce();
      ws.traceSite(parsed);
    } else if (suggestions[0]) {
      trace(suggestions[0].domain);
    } else {
      setInputError("Enter a domain like udl.cat or https://elperiodico.com");
    }
  }

  function handleSearchKeys(event: KeyboardEvent<HTMLInputElement>) {
    if (!showSuggestions) return;
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const step = event.key === "ArrowDown" ? 1 : -1;
      setActiveOption((i) => {
        const next = i + step;
        if (next >= suggestions.length) return -1;
        if (next < -1) return suggestions.length - 1;
        return next;
      });
    } else if (event.key === "Escape") {
      setSearchOpen(false);
    }
  }

  const quickSamples = ws.scannedWatchlist.slice(0, 4);
  const activeGrade = ws.dossier?.grade ?? ws.activeWatchlistRow?.grade ?? null;
  const placeLine = [ws.dossier?.originCity, ws.dossier?.originCountry].filter(Boolean).join(", ");

  const persistingCount = ws.dossier?.summary.persistingCount ?? 0;
  const rejectNote =
    ws.consentFilter === "all" &&
    ws.dossier?.domain === ws.activeDomain &&
    ws.dossier?.rejectOutcome === "clicked" &&
    persistingCount > 0
      ? `After Reject all, ${persistingCount} still receive data`
      : null;

  // Rotate only on the landing view: a traced site keeps the camera where the trace put it.
  // While a new site is being scanned the globe keeps turning until there is something to draw.
  const awaitingTrace =
    Boolean(ws.activeDomain) &&
    !ws.visibleGlobeArcs.some((a) => a.sourceDomain === ws.activeDomain);
  const shouldRotate =
    orbiting && (ws.activeDomain ? awaitingTrace && ws.scan.running : panelMode !== "expanded");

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
      {/* On phones the panel is a bottom sheet, so the globe moves up to stay in view. */}
      <div
        className={cn(
          "fixed inset-0 z-0 transition-transform duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          panelMode === "sidebar" && "max-sm:-translate-y-[27dvh]",
        )}
      >
        <OrbitalGlobeDynamic
          arcs={ws.visibleGlobeArcs}
          traceKey={ws.activeDomain}
          revealKey={ws.activeDomain ? `${ws.activeDomain}:${ws.consentFilter}` : null}
          onTraceProgress={handleTraceProgress}
          viewer={ws.activeDomain && viewer ? { coords: viewer.coords, label: viewer.label } : null}
          originCoords={ws.dossier?.originCoords ?? null}
          originLabel={
            ws.dossier
              ? placeLine
                ? `${ws.dossier.domain} (${placeLine})`
                : ws.dossier.domain
              : undefined
          }
          originPlace={ws.dossier?.domain === ws.activeDomain ? placeLine : undefined}
          rejectNote={rejectNote}
          replayToken={replayToken}
          highlightArcId={hoveredArcId}
          initialCenter={LANDING_CENTER}
          initialZoom={2.25}
          viewportPaddingBottom={200}
          viewportPaddingRight={panelMode === "sidebar" ? 420 : 0}
          autoRotate={shouldRotate}
          orbitSpeedDegPerSec={1.35}
          showCelestialBody={panelMode !== "expanded"}
          interactiveCelestial={panelMode !== "expanded"}
          showAttribution={false}
          selectedArcId={ws.selectedArcId}
          showAllOwnerLegs={ws.showAllOwnerLegs}
          persistingHosts={ws.persistingHosts}
          rejectOutcome={ws.dossier?.rejectOutcome}
          paused={panelMode === "expanded"}
          onSelectArc={handleSelectArcFromGlobe}
          onCenterChange={handleCenterChange}
          className="size-full"
        />
      </div>

      {/* Bottom scrim keeps the search readable over the globe. */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none fixed inset-x-0 bottom-0 z-10 h-[38vh] transition-opacity duration-400",
          isDay
            ? "bg-gradient-to-t from-[#e4e6e3]/94 via-[#d8dfe6]/55 to-transparent"
            : "bg-gradient-to-t from-[#0d1117]/95 via-[#0d1117]/52 to-transparent",
          panelMode === "collapsed" ? "opacity-100" : "opacity-0",
        )}
      />

      {/* Top-left of the globe: live scan progress, else the selected connection. */}
      <div
        style={{ right: panelMode === "sidebar" ? 444 : 24 }}
        className={cn(
          "pointer-events-none fixed top-[92px] left-6 z-20 hidden transition-opacity duration-300 sm:block",
          panelMode === "expanded" ? "opacity-0" : "opacity-100",
        )}
      >
        {ws.scan.running ? (
          <div className="w-[300px] rounded-[8px] border border-border-strong bg-canvas/92 px-3.5 py-3 text-xs">
            <p className="text-[11px] text-muted">Live scan</p>
            <p className="mt-0.5 truncate font-mono text-[13px] font-medium text-ink">
              {ws.activeDomain}
            </p>
            <p className="mt-2 truncate font-mono text-[11px] text-body">{ws.scan.message}</p>
            <div className="relative mt-2.5 h-[2px] overflow-hidden rounded-full bg-subtle">
              <span className="absolute inset-y-0 left-0 w-1/3 animate-[scan-sweep_1.6s_ease-in-out_infinite] bg-cobalt-ink" />
            </div>
          </div>
        ) : ws.selectedArc ? (
          <SelectedConnection arc={ws.selectedArc} onClear={() => ws.setSelectedArcId(null)} />
        ) : null}
      </div>

      {/* Bottom-left: rotation toggle, trace readout and arc legend. */}
      <div
        className={cn(
          "fixed bottom-4 left-6 z-20 hidden items-center gap-4 font-mono text-[11px] transition-opacity duration-300 sm:flex",
          panelMode === "expanded" ? "pointer-events-none opacity-0" : "opacity-100",
          ws.activeDomain && "-ml-2.5 rounded-[6px] px-2.5 py-1.5",
          ws.activeDomain && (isDay ? "bg-white/80" : "bg-[#0d1117]/75"),
          isDay ? "text-[#4a4e57]" : "text-white/60",
        )}
      >
        {ws.activeDomain ? (
          <>
            <span className={isDay ? "text-[#1f2328]" : "text-white/85"}>
              <span ref={traceReadoutRef}>{ws.activeDomain}</span>
              <span
                className={cn(
                  "ml-2",
                  ws.consentFilter === "post_reject"
                    ? "text-amber-ink"
                    : ws.consentFilter === "pre_consent"
                      ? "text-cobalt-ink"
                      : "text-eu-ink",
                )}
              >
                {phaseLabel}
              </span>
            </span>
            {ws.visibleGlobeArcs.length > 0 ? (
              <button
                type="button"
                onClick={() => {
                  ws.setSelectedArcId(null);
                  setReplayToken((n) => n + 1);
                }}
                className={cn(
                  "pointer-events-auto cursor-pointer transition-colors",
                  isDay ? "hover:text-[#141413]" : "hover:text-white",
                )}
              >
                Replay
              </button>
            ) : null}
            {panelMode === "collapsed" ? (
              <button
                type="button"
                onClick={ws.clearDomain}
                className={cn(
                  "pointer-events-auto cursor-pointer transition-colors",
                  isDay ? "hover:text-[#141413]" : "hover:text-white",
                )}
              >
                Clear
              </button>
            ) : (
              <span
                className={cn(
                  "hidden items-center gap-3 border-l pl-3 text-[10.5px] xl:flex",
                  isDay ? "border-[#141413]/20" : "border-white/15",
                )}
              >
                <Swatch className="bg-[#10b981]" label="EU" title="Server and owner in the EU" />
                <Swatch
                  className="bg-[#38bdf8]"
                  label="EU edge"
                  title="Server in the EU, owner not confirmed"
                />
                <Swatch
                  className="bg-[#f59e0b]"
                  label="US or persists"
                  title="US owner, or still contacted after Reject all"
                />
                <Swatch className="bg-[#ef4444]" label="Non-EU" title="Server outside the EU" />
              </span>
            )}
          </>
        ) : (
          <button
            type="button"
            onClick={() => setOrbiting((prev) => !prev)}
            className={cn(
              "cursor-pointer transition-colors",
              isDay ? "hover:text-[#141413]" : "hover:text-white",
            )}
          >
            {orbiting ? "Orbiting" : "Paused"}
          </button>
        )}
      </div>

      {/* Bottom-right on the landing view: live orbital coordinates. */}
      <div
        ref={coordsElRef}
        aria-hidden="true"
        className={cn(
          "pointer-events-none fixed right-6 bottom-4 z-20 hidden font-mono text-[11px] tabular-nums transition-opacity duration-300 sm:block",
          isDay ? "text-[#4f545e]" : "text-white/55",
          panelMode === "collapsed" && !ws.activeDomain ? "opacity-100" : "opacity-0",
        )}
      >
        {formatCoord(LANDING_CENTER[1], "N", "S")} {formatCoord(LANDING_CENTER[0], "E", "W")}
      </div>

      {/* Landing search. Once a site is traced only the search stays, so the trace is visible. */}
      <section
        aria-label="Trace a site"
        className={cn(
          "pointer-events-none fixed inset-x-0 bottom-0 z-20 mx-auto flex max-w-[820px] flex-col items-center px-6 pb-12 text-center transition-[transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)] sm:pb-14",
          panelMode === "collapsed" ? "translate-y-0 opacity-100" : "translate-y-8 opacity-0",
        )}
      >
        {ws.activeDomain ? null : (
          <div
            className={cn(
              "flex flex-col items-center transition-opacity duration-200",
              showSuggestions ? "opacity-0" : "opacity-100",
            )}
          >
            <h1
              className={cn(
                "text-balance font-sans text-[clamp(1.85rem,3.8vw,2.75rem)] leading-[1.08] font-medium tracking-[-0.035em] md:whitespace-nowrap",
                isDay ? "text-[#141413]" : "text-white",
              )}
            >
              See where Europe&rsquo;s web data travels.
            </h1>
            <p
              className={cn(
                "mt-2 max-w-[440px] text-[13px] leading-relaxed",
                isDay ? "text-[#383c44]" : "text-white/70",
              )}
            >
              Where every server sits, who owns it, and what stays after Reject all.
            </p>
          </div>
        )}

        <form
          onSubmit={handleTraceSubmit}
          className={cn(
            "relative mt-5 w-full max-w-[510px]",
            panelMode === "collapsed" ? "pointer-events-auto" : "pointer-events-none",
          )}
          noValidate
        >
          {showSuggestions ? (
            <div
              id="orbit-suggestions"
              role="listbox"
              aria-label="Measured sites"
              className="absolute inset-x-0 bottom-full mb-2 overflow-hidden rounded-[8px] border border-border-strong bg-canvas py-1 text-left"
            >
              {suggestions.map((row, index) => (
                <div
                  key={row.domain}
                  id={`orbit-option-${index}`}
                  role="option"
                  tabIndex={-1}
                  aria-selected={index === activeOption}
                  onMouseDown={(event) => {
                    event.preventDefault();
                    trace(row.domain);
                  }}
                  onMouseEnter={() => {
                    setActiveOption(index);
                    ws.prefetchDomain(row.domain);
                  }}
                  className={cn(
                    "grid cursor-pointer grid-cols-[1rem_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2",
                    index === activeOption ? "bg-subtle" : "",
                  )}
                >
                  {row.grade ? <GradeBadge grade={row.grade} className="text-[12px]" /> : <span />}
                  <span className="min-w-0">
                    <span className="block truncate font-mono text-[12.5px] text-ink">
                      {row.domain}
                    </span>
                    <span className="block truncate text-[11px] text-muted">{row.sector}</span>
                  </span>
                  <span className="font-mono text-[11px] text-muted tabular-nums">
                    {row.score ?? "not scored"}
                  </span>
                </div>
              ))}
            </div>
          ) : null}

          <div
            className={cn(
              "flex items-center gap-2 rounded-[8px] border p-1.5 pl-4 transition-colors",
              isDay
                ? "border-[#141413]/20 bg-[#ffffff]/92 focus-within:border-[#141413]/50"
                : "border-[#21262D] bg-[#0D1117]/94 focus-within:border-[#30363D]",
            )}
          >
            <label htmlFor="orbit-domain-input" className="sr-only">
              Trace a site
            </label>
            <input
              id="orbit-domain-input"
              ref={searchInputRef}
              type="text"
              role="combobox"
              aria-expanded={showSuggestions}
              aria-controls="orbit-suggestions"
              aria-autocomplete="list"
              aria-activedescendant={
                showSuggestions && activeOption >= 0 ? `orbit-option-${activeOption}` : undefined
              }
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                setSearchOpen(true);
                setActiveOption(-1);
                if (inputError) setInputError(null);
              }}
              onFocus={() => setSearchOpen(true)}
              onBlur={() => setSearchOpen(false)}
              onKeyDown={handleSearchKeys}
              placeholder={
                ws.activeDomain ? "Trace another site" : "Trace a site, e.g. udl.cat or bbva.es"
              }
              autoComplete="off"
              spellCheck={false}
              className={cn(
                "w-full bg-transparent font-mono text-[13px] focus:outline-none",
                isDay
                  ? "text-[#1f2328] placeholder:text-[#656d76]"
                  : "text-[#f0f6fc] placeholder:text-[#8b949e]",
              )}
            />
            {ws.activeDomain ? (
              <button
                type="button"
                onClick={handleClearSearch}
                aria-label={`Clear ${ws.activeDomain} search and arrows`}
                title="Clear search and arrows"
                className={cn(
                  "inline-flex shrink-0 cursor-pointer items-center gap-1 rounded-[6px] border px-2.5 py-1.5 text-xs font-medium transition-colors",
                  isDay
                    ? "border-[#141413]/15 text-[#424a53] hover:border-[#141413]/30 hover:bg-[#eef2f6] hover:text-[#1f2328]"
                    : "border-[#30363D] text-[#8b949e] hover:border-[#484f58] hover:bg-[#161b22] hover:text-[#f0f6fc]",
                )}
              >
                <RotateCcw className="size-3" aria-hidden="true" />
                <span>Clear</span>
              </button>
            ) : null}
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
          ) : ws.activeDomain ? null : (
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
              {quickSamples.map((sample) =>
                sample.grade ? (
                  <button
                    key={sample.domain}
                    type="button"
                    onMouseEnter={() => ws.prefetchDomain(sample.domain)}
                    onClick={() => trace(sample.domain)}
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

      {/* Reopen the panel of the traced site after closing it, or clear its trace. */}
      {ws.activeDomain ? (
        <div
          className={cn(
            "fixed top-1/2 right-0 z-30 flex -translate-y-1/2 items-stretch overflow-hidden rounded-l-[8px] border border-r-0 border-border bg-canvas/95 transition-[transform,opacity] duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            panelMode === "collapsed"
              ? "translate-x-0 opacity-100"
              : "pointer-events-none translate-x-full opacity-0",
          )}
        >
          <button
            type="button"
            onClick={() => ws.setViewMode("sidebar")}
            aria-label={`Open the panel for ${ws.activeDomain}`}
            className="flex cursor-pointer items-center gap-2 px-3 py-2.5 font-mono text-[11px] text-ink transition-colors hover:bg-subtle"
          >
            <ChevronLeft className="size-4 text-muted" />
            <span className="max-w-[130px] truncate">{ws.activeDomain}</span>
            {activeGrade ? <GradeBadge grade={activeGrade} className="text-[11px]" /> : null}
          </button>
          <button
            type="button"
            onClick={handleClearSearch}
            aria-label={`Clear ${ws.activeDomain} search`}
            title="Clear search"
            className="grid cursor-pointer place-items-center border-l border-border px-2.5 text-muted transition-colors hover:bg-subtle hover:text-ink"
          >
            <X className="size-3.5" />
          </button>
        </div>
      ) : null}

      <aside
        aria-label={ws.activeDomain ? `${ws.activeDomain} analysis` : "Site analysis"}
        className={cn(
          "fixed right-0 transition-[width,top,height,transform,opacity] duration-[420ms] ease-[cubic-bezier(0.22,1,0.36,1)]",
          panelMode === "expanded"
            ? "top-0 z-50 h-dvh w-screen translate-x-0 border-l-0 opacity-100"
            : panelMode === "sidebar"
              ? "top-[46dvh] z-30 h-[54dvh] w-full translate-x-0 max-sm:overflow-hidden rounded-t-[12px] border-t border-border opacity-100 sm:top-[76px] sm:h-[calc(100dvh-76px)] sm:w-[420px] sm:rounded-none sm:border-t-0 sm:border-l"
              : "pointer-events-none top-[76px] z-30 h-[calc(100dvh-76px)] w-[420px] translate-x-full border-l border-border opacity-0",
        )}
      >
        {/* Side-edge arrow controls mounted on the left border separator with the globe (desktop) */}
        {panelMode === "sidebar" ? (
          <div className="absolute top-1/2 -left-8 z-40 hidden -translate-y-1/2 flex-col overflow-hidden rounded-l-[8px] border border-r-0 border-border bg-canvas sm:flex">
            <button
              type="button"
              onClick={() => ws.setViewMode("collapsed")}
              aria-label="Collapse sidebar to Orbit"
              title="Collapse to Orbit"
              className="grid size-8 cursor-pointer place-items-center border-b border-border text-muted transition-colors hover:bg-subtle hover:text-ink"
            >
              <ChevronRight className="size-4" />
            </button>
            {ws.dossier ? (
              <button
                type="button"
                onClick={() => ws.setViewMode("expanded")}
                aria-label="Expand to full screen"
                title="Expand to full screen"
                className="grid size-8 cursor-pointer place-items-center border-b border-border text-muted transition-colors hover:bg-subtle hover:text-ink"
              >
                <Maximize2 className="size-3.5" />
              </button>
            ) : null}
            <button
              type="button"
              onClick={handleClearSearch}
              aria-label="Clear search and arrows"
              title="Clear search"
              className="grid size-8 cursor-pointer place-items-center text-muted transition-colors hover:bg-subtle hover:text-ink"
            >
              <X className="size-3.5" />
            </button>
          </div>
        ) : null}
        {panelMode === "expanded" ? (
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
            onTraceSite={(site) => ws.traceSite(site, "expanded")}
            onConsentChange={ws.setConsentFilter}
            onRegionChange={ws.setRegionFilter}
            onRunScan={() => void ws.runScan()}
            onExportJson={ws.exportJsonReport}
          />
        ) : (
          <OrbitPanelSidebar
            activeDomain={ws.activeDomain}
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
            onExpand={() => ws.setViewMode("expanded")}
            onClose={() => ws.setViewMode("collapsed")}
            onConsentChange={ws.setConsentFilter}
            onRegionChange={ws.setRegionFilter}
            onSelectArc={ws.setSelectedArcId}
            onHoverArc={setHoveredArcId}
            onToggleAllOwnerLegs={() => ws.setShowAllOwnerLegs((v) => !v)}
            onRunScan={() => void ws.runScan()}
            onRetry={ws.dossierQuery.refetch}
          />
        )}
      </aside>
    </main>
  );
}

function Swatch({ className, label, title }: { className: string; label: string; title: string }) {
  return (
    <span className="inline-flex items-center gap-1.5" title={title}>
      <span aria-hidden="true" className={cn("size-1.5 rounded-full", className)} />
      {label}
    </span>
  );
}

/** Server and legal owner of the connection selected on the globe or in the list. */
function SelectedConnection({ arc, onClear }: { arc: EgressArc; onClear: () => void }) {
  const server = arc.physicalCity
    ? `${arc.physicalCity}, ${arc.physicalCountry}`
    : `${arc.physicalCountry} (country only)`;
  const ownerPlace = arc.ownerCity
    ? `${arc.ownerCity}, ${arc.ownerCountry}`
    : (arc.ownerCountry ?? null);
  const receiver = receiverOf(arc);
  return (
    <div className="pointer-events-auto w-[320px] rounded-[8px] border border-border-strong bg-canvas/92 px-3.5 py-3 text-xs">
      <div className="flex items-start justify-between gap-3">
        <p className="min-w-0 truncate font-mono text-[13px] font-medium text-ink">
          {arc.targetDomain}
        </p>
        <button
          type="button"
          onClick={onClear}
          className="shrink-0 cursor-pointer text-[11px] text-muted hover:text-ink"
        >
          Close
        </button>
      </div>
      <dl className="mt-2.5 grid grid-cols-[4.5rem_minmax(0,1fr)] gap-x-3 gap-y-1.5 text-[11.5px]">
        <dt className="text-muted">Server</dt>
        <dd className="truncate text-body">
          {server}
          {arc.edgePop ? <span className="text-muted"> ({arc.edgePop})</span> : null}
        </dd>
        {receiver.own ? (
          <>
            <dt className="text-muted">Receiver</dt>
            <dd className="text-body">
              <span className="text-ink">{receiver.name}</span>
              <span className={receiver.tracking ? "text-amber-ink" : "text-muted"}>
                , {receiver.tracking ? "its own tracking" : "its own server"}
              </span>
            </dd>
          </>
        ) : null}
        <dt className="text-muted">{receiver.own ? "Hosted by" : "Owner"}</dt>
        <dd className="text-body">
          {arc.legalParent ? (
            <>
              <span className="text-ink">{arc.legalParent}</span>
              {ownerPlace ? <span className="text-muted">, {ownerPlace}</span> : null}
            </>
          ) : (
            <span className="text-muted">Not confirmed by GLEIF</span>
          )}
        </dd>
        <dt className="text-muted">Network</dt>
        <dd className="truncate font-mono text-[11px] text-muted">
          {arc.asn ?? "unknown"} {arc.asnHolder ?? ""}
        </dd>
      </dl>
      {arc.legalParent && arc.ownerCountry && arc.ownerCountry !== arc.physicalCountry ? (
        <p className="mt-2.5 flex items-center gap-2 text-[11px] text-muted">
          <span aria-hidden="true" className="h-px w-4 bg-[#14b8a6]" />
          {receiver.own
            ? "The teal line on the globe joins the server to its host’s headquarters."
            : "The teal line on the globe joins the server to its owner’s headquarters."}
        </p>
      ) : null}
    </div>
  );
}
