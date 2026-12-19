"use client";

import { ArcLayer, ScatterplotLayer } from "@deck.gl/layers";
import { MapLibreOverlay } from "@deck.gl/maplibre";
import { Compass, Minus, Plus } from "lucide-react";
import {
  Map as MapLibreMap,
  type SkySpecification,
  type StyleSpecification,
  setWorkerUrl,
} from "maplibre-gl";
import { type CSSProperties, memo, useEffect, useMemo, useRef, useState } from "react";
import { CelestialOrb } from "@/components/globe/celestial-orb";
import { Starfield } from "@/components/globe/starfield";
import { useTheme } from "@/components/providers/theme-provider";
import type { EgressArc, RejectOutcome, SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

const ARC_COLORS: Record<SovereigntyCategory, [number, number, number]> = {
  EU_SOVEREIGN: [16, 185, 129],
  EU_EDGE_US_PARENT: [245, 158, 11],
  EU_EDGE_UNCONFIRMED: [56, 189, 248],
  NON_EU_DIRECT: [239, 68, 68],
};

/** First leg (visitor's PC -> website server): sky-blue so it never blends with data flows. */
const VIEWER_COLOR: [number, number, number] = [56, 189, 248];
/** Second leg (edge node -> owner's HQ): amber-slate hairline accent. */
const OWNER_COLOR: [number, number, number] = [20, 184, 166];
/** GDPR Art. 45 adequate countries (CH, GB, JP, CA, ...): sober green. */
const GDPR_ADEQUATE_COLOR: [number, number, number] = [16, 185, 129];
/** Country-only contacts: neutral slate. */
const APPROXIMATE_COLOR: [number, number, number] = [100, 116, 139];

function arcColor(arc: EgressArc, persistingHosts?: ReadonlySet<string>): [number, number, number] {
  if (arc.phase === "post_reject" || persistingHosts?.has(arc.targetDomain)) {
    return [245, 158, 11];
  }
  if (arc.jurisdictionTier === "gdpr_adequate" && arc.category === "NON_EU_DIRECT") {
    return GDPR_ADEQUATE_COLOR;
  }
  return arc.category ? ARC_COLORS[arc.category] : APPROXIMATE_COLOR;
}

function consentVerdict(
  arc: EgressArc,
  persistingHosts?: ReadonlySet<string>,
  rejectOutcome?: RejectOutcome,
): { label: string; toneClass: string } {
  if (arc.phase === "post_reject") {
    return {
      label: "After Reject · Persists",
      toneClass: "border-[#f59e0b]/40 bg-[#f59e0b]/12 text-[#f59e0b]",
    };
  }
  if (persistingHosts?.has(arc.targetDomain)) {
    return {
      label: "Pre-cookie · Persists after Reject",
      toneClass: "border-[#f59e0b]/40 bg-[#f59e0b]/12 text-[#f59e0b]",
    };
  }
  if (rejectOutcome === "clicked") {
    return {
      label: "Pre-cookie · Stopped on Reject",
      toneClass: "border-[#10b981]/40 bg-[#10b981]/12 text-[#10b981]",
    };
  }
  return {
    label: "Pre-cookie · No banner",
    toneClass: "border-[#38bdf8]/40 bg-[#38bdf8]/12 text-[#38bdf8]",
  };
}

/** Owner leg exists when the owner's country is known and differs from the server's country. */
function hasOwnerLeg(arc: EgressArc): arc is EgressArc & { ownerCoords: [number, number] } {
  return (
    arc.ownerCoords !== null &&
    arc.ownerCountry !== null &&
    arc.ownerCountry !== arc.physicalCountry
  );
}

const NIGHT_SKY: SkySpecification = {
  "sky-color": "rgba(10, 16, 29, 0)",
  "horizon-color": "#4f84cc",
  "fog-color": "#122442",
  "sky-horizon-blend": 0.45,
  "horizon-fog-blend": 0.62,
  "fog-ground-blend": 0.32,
  "atmosphere-blend": 0.88,
};

const DAY_SKY: SkySpecification = {
  "sky-color": "rgba(202, 214, 226, 0)",
  "horizon-color": "#7fb7ec",
  "fog-color": "#d6e0ea",
  "sky-horizon-blend": 0.44,
  "horizon-fog-blend": 0.52,
  "fog-ground-blend": 0.28,
  "atmosphere-blend": 0.85,
};

/**
 * Single unified MapLibre style holding both Esri terrain and NASA Black Marble city lights.
 * Toggling Day <-> Night mutates only paint properties + sky, so zero raster tiles or WebGL
 * resources are ever torn down or re-downloaded.
 */
function buildUnifiedEarthStyle(isDay: boolean): StyleSpecification {
  return {
    version: 8,
    projection: {
      type: "globe",
    },
    sky: isDay ? DAY_SKY : NIGHT_SKY,
    sources: {
      "earth-terrain": {
        type: "raster",
        tiles: [
          "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
        ],
        tileSize: 256,
        maxzoom: 12,
        attribution: "Imagery © Esri · Night lights © NASA Earth Observatory",
      },
      "earth-night-lights": {
        type: "raster",
        tiles: [
          "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png",
        ],
        tileSize: 256,
        maxzoom: 8,
      },
    },
    layers: [
      {
        id: "earth-night-lights-layer",
        type: "raster",
        source: "earth-night-lights",
        paint: {
          "raster-opacity": isDay ? 0 : 1,
          "raster-opacity-transition": { duration: 400, delay: 0 },
          "raster-saturation": 0.42,
          "raster-contrast": 0,
          "raster-brightness-min": 0.02,
          "raster-brightness-max": 1,
          "raster-fade-duration": 250,
        },
      },
      {
        id: "earth-terrain-layer",
        type: "raster",
        source: "earth-terrain",
        paint: {
          "raster-opacity": isDay ? 1 : 0.26,
          "raster-opacity-transition": { duration: 400, delay: 0 },
          "raster-saturation": isDay ? 0.08 : -0.35,
          "raster-contrast": isDay ? 0.06 : 0.12,
          "raster-brightness-min": isDay ? 0.1 : 0.02,
          "raster-brightness-max": isDay ? 1 : 0.64,
          "raster-fade-duration": 250,
        },
      },
    ],
  };
}

function applyCelestialPaint(map: MapLibreMap, isDay: boolean) {
  // Never gate on map.isStyleLoaded(): MapLibre returns false whenever high-zoom tiles are in flight.
  if (!map.getLayer("earth-terrain-layer") || !map.getLayer("earth-night-lights-layer")) return;
  map.setSky(isDay ? DAY_SKY : NIGHT_SKY);
  map.setPaintProperty("earth-night-lights-layer", "raster-opacity", isDay ? 0 : 1);
  map.setPaintProperty("earth-terrain-layer", "raster-opacity", isDay ? 1 : 0.26);
  map.setPaintProperty("earth-terrain-layer", "raster-saturation", isDay ? 0.08 : -0.35);
  map.setPaintProperty("earth-terrain-layer", "raster-contrast", isDay ? 0.06 : 0.12);
  map.setPaintProperty("earth-terrain-layer", "raster-brightness-min", isDay ? 0.1 : 0.02);
  map.setPaintProperty("earth-terrain-layer", "raster-brightness-max", isDay ? 1 : 0.64);
  map.triggerRepaint();
}

interface CityNode {
  id: string;
  coords: [number, number];
  color: [number, number, number];
  radius: number;
  label: string;
}

interface ViewerLeg {
  sourceCoords: [number, number];
  targetCoords: [number, number];
  viewerLabel: string;
  domainLabel: string;
}

type HoverState =
  | { kind: "egress"; arc: EgressArc; x: number; y: number }
  | { kind: "viewer"; leg: ViewerLeg; x: number; y: number };

export interface GlobeViewer {
  coords: [number, number];
  label: string;
}

export interface OrbitalGlobeProps {
  arcs?: EgressArc[];
  viewer?: GlobeViewer | null;
  originCoords?: [number, number] | null;
  originLabel?: string;
  initialCenter?: [number, number];
  initialZoom?: number;
  focusCenter?: [number, number] | null;
  autoRotate?: boolean;
  orbitSpeedDegPerSec?: number;
  interactive?: boolean;
  showControls?: boolean;
  showCelestialBody?: boolean;
  interactiveCelestial?: boolean;
  viewportPaddingBottom?: number;
  viewportPaddingRight?: number;
  selectedArcId?: string | null;
  showAllOwnerLegs?: boolean;
  persistingHosts?: ReadonlySet<string>;
  rejectOutcome?: RejectOutcome;
  paused?: boolean;
  onSelectArc?: (arc: EgressArc) => void;
  onCenterChange?: (center: [number, number]) => void;
  showAttribution?: boolean;
  className?: string;
}

type DrawableArc = EgressArc & { sourceCoords: [number, number] };

const EMPTY_ARCS: EgressArc[] = [];
const DEFAULT_CENTER: [number, number] = [6, 36];

export const OrbitalGlobe = memo(function OrbitalGlobe({
  arcs: allArcs = EMPTY_ARCS,
  viewer = null,
  originCoords = null,
  originLabel,
  initialCenter = DEFAULT_CENTER,
  initialZoom = 1.65,
  focusCenter = null,
  autoRotate = true,
  orbitSpeedDegPerSec = 1.1,
  interactive = true,
  showControls = false,
  showCelestialBody = false,
  interactiveCelestial = false,
  viewportPaddingBottom = 0,
  viewportPaddingRight = 0,
  selectedArcId = null,
  showAllOwnerLegs = false,
  persistingHosts,
  rejectOutcome,
  paused = false,
  onSelectArc,
  onCenterChange,
  showAttribution = true,
  className,
}: OrbitalGlobeProps) {
  const { theme, toggleTheme } = useTheme();
  const isDay = theme === "light";

  const arcs = useMemo(
    () => allArcs.filter((arc): arc is DrawableArc => arc.sourceCoords !== null),
    [allArcs],
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const overlayRef = useRef<MapLibreOverlay | null>(null);
  const initialConfigRef = useRef({
    center: initialCenter,
    zoom: initialZoom,
    interactive,
    showAttribution,
    paddingBottom: viewportPaddingBottom,
    paddingRight: viewportPaddingRight,
    isDay,
  });
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;
  const onSelectArcRef = useRef(onSelectArc);
  onSelectArcRef.current = onSelectArc;
  const lastCoordsEmitRef = useRef(0);
  const isInteractingRef = useRef(false);
  const resumeTimerRef = useRef<number | null>(null);
  const isDayRef = useRef(isDay);
  isDayRef.current = isDay;
  const [hoverInfo, setHoverInfo] = useState<HoverState | null>(null);
  const [styleReady, setStyleReady] = useState(false);

  const ownerArcs = useMemo(
    () =>
      allArcs.filter(
        (arc): arc is EgressArc & { ownerCoords: [number, number] } =>
          hasOwnerLeg(arc) && (showAllOwnerLegs || arc.id === selectedArcId),
      ),
    [allArcs, showAllOwnerLegs, selectedArcId],
  );

  const viewerLegs = useMemo<ViewerLeg[]>(() => {
    if (!viewer) return [];
    const dst = originCoords ?? arcs[0]?.sourceCoords ?? null;
    if (!dst) return [];
    return [
      {
        sourceCoords: viewer.coords,
        targetCoords: dst,
        viewerLabel: viewer.label,
        domainLabel: originLabel ?? allArcs[0]?.sourceDomain ?? "Website server",
      },
    ];
  }, [viewer, originCoords, originLabel, arcs, allArcs]);

  const cityNodes = useMemo<CityNode[]>(() => {
    const byKey = new Map<string, CityNode>();

    if (viewer) {
      byKey.set("viewer", {
        id: "viewer",
        coords: viewer.coords,
        color: VIEWER_COLOR,
        radius: 95000,
        label: viewer.label,
      });
    }

    for (const arc of allArcs) {
      if (arc.sourceCoords !== null) {
        const originKey = `origin:${arc.sourceCoords[0].toFixed(2)},${arc.sourceCoords[1].toFixed(2)}`;
        if (!byKey.has(originKey)) {
          byKey.set(originKey, {
            id: originKey,
            coords: arc.sourceCoords,
            color: [244, 244, 245],
            radius: 75000,
            label: arc.sourceDomain,
          });
        }
      }

      const targetKey = `target:${arc.targetCoords[0].toFixed(2)},${arc.targetCoords[1].toFixed(2)}:${arc.category}`;
      if (!byKey.has(targetKey)) {
        const place = arc.physicalCity
          ? `${arc.physicalCity}, ${arc.physicalCountry}`
          : arc.physicalCountry;
        byKey.set(targetKey, {
          id: targetKey,
          coords: arc.targetCoords,
          color: arcColor(arc, persistingHosts),
          radius: selectedArcId === arc.id ? 120000 : 65000,
          label: arc.precision === "country" ? `${place} (approximate)` : place,
        });
      }

      if (hasOwnerLeg(arc) && (showAllOwnerLegs || arc.id === selectedArcId)) {
        const ownerKey = `owner:${arc.ownerCoords[0].toFixed(2)},${arc.ownerCoords[1].toFixed(2)}`;
        if (!byKey.has(ownerKey)) {
          const hqPlace = arc.ownerCity
            ? `${arc.ownerCity}, ${arc.ownerCountry}`
            : (arc.ownerCountry ?? "");
          byKey.set(ownerKey, {
            id: ownerKey,
            coords: arc.ownerCoords,
            color: OWNER_COLOR,
            radius: 90000,
            label: `${arc.legalParent ?? hqPlace} (${arc.ownerCoordsApproximate ? "approx. HQ" : hqPlace})`,
          });
        }
      }
    }

    return Array.from(byKey.values());
  }, [allArcs, selectedArcId, showAllOwnerLegs, viewer, persistingHosts]);

  // Mount MapLibre WebGL Globe ONCE for the lifetime of this component — never recreated on parent updates
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    setWorkerUrl("/maplibre-gl-worker.mjs");
    const cfg = initialConfigRef.current;

    const map = new MapLibreMap({
      container,
      style: buildUnifiedEarthStyle(cfg.isDay),
      center: cfg.center,
      zoom: cfg.zoom,
      minZoom: 0.9,
      maxZoom: 8,
      pitch: 14,
      bearing: 0,
      interactive: cfg.interactive,
      attributionControl: cfg.showAttribution ? { compact: true } : false,
      canvasContextAttributes: {
        antialias: true,
        alpha: true,
      },
    });

    if (cfg.paddingBottom > 0) {
      map.setPadding({
        top: 16,
        bottom: cfg.paddingBottom,
        left: 0,
        right: 0,
      });
    }

    const overlay = new MapLibreOverlay({
      interleaved: true,
      layers: [],
    });

    map.addControl(overlay);

    // Use `style.load` (fires in ~5ms once style JSON is parsed) rather than `load`,
    // because `load` waits for every external Esri/NASA tile and can stall indefinitely
    // while orbiting or zooming deeply — which previously blocked Day/Night paint updates!
    const handleStyleReady = () => {
      map.setProjection({ type: "globe" });
      applyCelestialPaint(map, isDayRef.current);
      if (cfg.paddingBottom > 0) {
        map.setPadding({
          top: 16,
          bottom: cfg.paddingBottom,
          left: 0,
          right: 0,
        });
      }
      setStyleReady(true);
    };

    map.on("style.load", handleStyleReady);
    map.on("load", () => {
      applyCelestialPaint(map, isDayRef.current);
      setStyleReady(true);
    });

    map.on("move", () => {
      const cb = onCenterChangeRef.current;
      if (!cb) return;
      const now = performance.now();
      if (now - lastCoordsEmitRef.current < 160) return;
      lastCoordsEmitRef.current = now;
      const c = map.getCenter();
      cb([c.lng, c.lat]);
    });

    const pauseOrbit = () => {
      isInteractingRef.current = true;
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
    };

    const scheduleResume = () => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
      resumeTimerRef.current = window.setTimeout(() => {
        isInteractingRef.current = false;
      }, 4500);
    };

    map.on("mousedown", pauseOrbit);
    map.on("touchstart", pauseOrbit);
    map.on("wheel", pauseOrbit);
    map.on("mouseup", scheduleResume);
    map.on("touchend", scheduleResume);
    map.on("dragend", scheduleResume);
    map.on("zoomend", scheduleResume);

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      if (resumeTimerRef.current !== null) {
        window.clearTimeout(resumeTimerRef.current);
      }
      map.remove();
      mapRef.current = null;
      overlayRef.current = null;
    };
  }, []);

  // Instant 0ms Day <-> Night lighting switch via paint properties (works at every zoom level!)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    applyCelestialPaint(map, isDay);
  }, [isDay, styleReady]);

  // Smooth orbital glide when focusCenter coordinates actually change
  const focusLng = focusCenter ? focusCenter[0] : null;
  const focusLat = focusCenter ? focusCenter[1] : null;
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady || focusLng === null || focusLat === null) return;

    map.flyTo({
      center: [focusLng, focusLat],
      duration: 900,
      essential: true,
    });
  }, [focusLng, focusLat, styleReady]);

  // Serene orbital rotation synchronized with frame delta
  useEffect(() => {
    if (!autoRotate || paused || !styleReady) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let frameId = 0;
    let lastTime = performance.now();

    function spin(now: number) {
      const dtSec = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      const map = mapRef.current;
      if (map && !isInteractingRef.current && !map.isMoving()) {
        const center = map.getCenter();
        let nextLng = center.lng + orbitSpeedDegPerSec * dtSec;
        if (nextLng > 180) nextLng -= 360;
        map.jumpTo({ center: [nextLng, center.lat] });
      }

      frameId = window.requestAnimationFrame(spin);
    }

    frameId = window.requestAnimationFrame(spin);

    return () => {
      window.cancelAnimationFrame(frameId);
    };
  }, [autoRotate, orbitSpeedDegPerSec, paused, styleReady]);

  // Update deck.gl ArcLayer + ScatterplotLayer ONLY when arcs or selectedArcId change
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay || !styleReady) return;

    const nodesLayer = new ScatterplotLayer<CityNode>({
      id: "egressmap-orbital-nodes",
      data: cityNodes,
      pickable: false,
      filled: true,
      stroked: true,
      lineWidthMinPixels: 1,
      radiusMinPixels: 3.5,
      radiusMaxPixels: 9,
      getPosition: (d) => d.coords,
      getRadius: (d) => d.radius,
      getFillColor: (d) => [...d.color, 235],
      getLineColor: [255, 255, 255, 160],
      updateTriggers: {
        getRadius: [selectedArcId],
      },
    });

    const arcLayer = new ArcLayer<DrawableArc>({
      id: "egressmap-orbital-arcs",
      data: arcs,
      greatCircle: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 235],
      getSourcePosition: (d) => d.sourceCoords,
      getTargetPosition: (d) => d.targetCoords,
      getSourceColor: (d) => [
        ...arcColor(d, persistingHosts),
        d.precision === "country" ? 95 : 200,
      ],
      getTargetColor: (d) => [
        ...arcColor(d, persistingHosts),
        d.precision === "country" ? 130 : 235,
      ],
      getWidth: (d) => (selectedArcId && d.id === selectedArcId ? 2.8 : 1.55),
      getHeight: (d) =>
        d.phase === "post_reject" || persistingHosts?.has(d.targetDomain)
          ? 0.42
          : d.category === "NON_EU_DIRECT"
            ? 0.36
            : 0.25,
      widthMinPixels: 1.2,
      widthMaxPixels: 3.5,
      updateTriggers: {
        getWidth: [selectedArcId],
        getSourceColor: [arcs, persistingHosts],
        getTargetColor: [arcs, persistingHosts],
        getHeight: [arcs, persistingHosts],
      },
      onHover: (info) => {
        if (info.object) {
          isInteractingRef.current = true;
          setHoverInfo({ kind: "egress", arc: info.object as EgressArc, x: info.x, y: info.y });
        } else {
          setHoverInfo(null);
          isInteractingRef.current = false;
        }
      },
      onClick: (info) => {
        if (info.object && onSelectArcRef.current) {
          onSelectArcRef.current(info.object as EgressArc);
        }
      },
    });

    const viewerLayer = new ArcLayer<ViewerLeg>({
      id: "egressmap-viewer-arc",
      data: viewerLegs,
      greatCircle: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 240],
      getSourcePosition: (d) => d.sourceCoords,
      getTargetPosition: (d) => d.targetCoords,
      getSourceColor: [...VIEWER_COLOR, 240],
      getTargetColor: [240, 249, 255, 240],
      getWidth: 2.5,
      getHeight: 0.34,
      widthMinPixels: 2,
      widthMaxPixels: 4.5,
      onHover: (info) => {
        if (info.object) {
          isInteractingRef.current = true;
          setHoverInfo({ kind: "viewer", leg: info.object as ViewerLeg, x: info.x, y: info.y });
        } else {
          setHoverInfo(null);
          isInteractingRef.current = false;
        }
      },
    });

    const ownerLayer = new ArcLayer<EgressArc & { ownerCoords: [number, number] }>({
      id: "egressmap-owner-arcs",
      data: ownerArcs,
      greatCircle: true,
      pickable: false,
      getSourcePosition: (d) => d.targetCoords,
      getTargetPosition: (d) => d.ownerCoords,
      getSourceColor: (d) => [...OWNER_COLOR, d.id === selectedArcId ? 255 : 120],
      getTargetColor: (d) => [...OWNER_COLOR, d.id === selectedArcId ? 255 : 170],
      getWidth: (d) => (d.id === selectedArcId ? 3 : 1.5),
      getHeight: 0.5,
      widthMinPixels: 1,
      widthMaxPixels: 4,
      updateTriggers: {
        getWidth: [selectedArcId],
        getSourceColor: [selectedArcId],
        getTargetColor: [selectedArcId],
      },
    });

    overlay.setProps({ layers: [nodesLayer, ownerLayer, viewerLayer, arcLayer] });
  }, [arcs, ownerArcs, viewerLegs, cityNodes, styleReady, selectedArcId, persistingHosts]);

  function handleZoom(delta: number) {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ zoom: Math.min(8, Math.max(1.0, map.getZoom() + delta)), duration: 320 });
  }

  function handleResetView() {
    const map = mapRef.current;
    if (!map) return;
    const cfg = initialConfigRef.current;
    map.flyTo({
      center: cfg.center,
      zoom: cfg.zoom,
      pitch: 14,
      bearing: 0,
      duration: 900,
    });
  }

  // Pure GPU horizontal shift when the right sidebar opens: keeps MapLibre's internal camera
  // untouched so closing the sidebar is guaranteed to return the globe to exact center every time.
  const sidebarShiftX = viewportPaddingRight > 0 ? Math.round(viewportPaddingRight / 2) : 0;
  const sidebarShiftY = viewportPaddingRight > 0 ? 32 : 0;
  const globeShiftTransform =
    sidebarShiftX > 0
      ? `translate3d(-${sidebarShiftX}px, ${sidebarShiftY}px, 0)`
      : "translate3d(0, 0, 0)";
  const celestialShiftTransform =
    viewportPaddingRight > 0
      ? `translate3d(-${viewportPaddingRight}px, 0, 0)`
      : "translate3d(0, 0, 0)";

  return (
    <div
      className={cn(
        "relative overflow-hidden transition-colors duration-500",
        isDay ? "bg-[#c8d4e0]" : "bg-[#050811]",
        className,
      )}
    >
      {/* Atmospheric space wash (cross-fades purely on GPU opacity) */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_85%_16%,rgba(255,244,218,0.72)_0%,rgba(220,228,236,0.52)_32%,rgba(196,209,224,0.72)_68%,rgba(180,196,214,0.92)_100%)] transition-opacity duration-500",
          isDay ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_46%,rgba(34,62,112,0.34)_0%,rgba(12,22,42,0.45)_46%,rgba(4,7,14,0.95)_88%)] transition-opacity duration-500",
          isDay ? "opacity-0" : "opacity-100",
        )}
      />

      {/* Deep-space Milky Way, parallax stars & meteors by Night; subtle upper-sky specks by Day */}
      <Starfield
        density={240}
        deepSpace={!isDay}
        paused={paused}
        className={isDay ? "opacity-45" : "opacity-100"}
      />

      {/* Pure GPU slide keeps globe centered in open space without mutating MapLibre padding */}
      <div
        style={
          {
            "--globe-shift": globeShiftTransform,
            transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
          } as CSSProperties
        }
        className="relative z-10 size-full will-change-transform sm:[transform:var(--globe-shift)]"
      >
        <div ref={containerRef} className="size-full" />
      </div>

      {/* Photorealistic Sun (Day) / Moon (Night) — shifts left cleanly when right sidebar opens */}
      {showCelestialBody ? (
        <div
          style={
            {
              "--celestial-shift": celestialShiftTransform,
              transition: "transform 420ms cubic-bezier(0.22, 1, 0.36, 1)",
            } as CSSProperties
          }
          className="absolute top-16 right-4 z-30 will-change-transform sm:top-16 sm:right-[4%] sm:[transform:var(--celestial-shift)]"
        >
          <CelestialOrb
            mode={isDay ? "day" : "night"}
            interactive={interactiveCelestial}
            onToggle={interactiveCelestial ? toggleTheme : undefined}
          />
        </div>
      ) : null}

      {showControls ? (
        <div className="absolute right-2.5 bottom-7 z-20 flex flex-col gap-1">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => handleZoom(0.65)}
            className="grid size-7 cursor-pointer place-items-center rounded-[4px] border border-white/15 bg-[#090d16]/80 text-white/80 backdrop-blur-sm transition-colors hover:border-white/35 hover:text-white"
          >
            <Plus className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => handleZoom(-0.65)}
            className="grid size-7 cursor-pointer place-items-center rounded-[4px] border border-white/15 bg-[#090d16]/80 text-white/80 backdrop-blur-sm transition-colors hover:border-white/35 hover:text-white"
          >
            <Minus className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Reset orbital view"
            onClick={handleResetView}
            className="grid size-7 cursor-pointer place-items-center rounded-[4px] border border-white/15 bg-[#090d16]/80 text-white/80 backdrop-blur-sm transition-colors hover:border-white/35 hover:text-white"
          >
            <Compass className="size-3.5" />
          </button>
        </div>
      ) : null}

      {hoverInfo ? (
        <div
          role="tooltip"
          style={{
            left: Math.max(
              16,
              Math.min(
                hoverInfo.x - sidebarShiftX + 16,
                Math.max(
                  16,
                  (containerRef.current?.clientWidth ?? 800) - viewportPaddingRight - 312,
                ),
              ),
            ),
            top: Math.max(
              60,
              Math.min(
                hoverInfo.y + sidebarShiftY - 12,
                (containerRef.current?.clientHeight ?? 500) - 160,
              ),
            ),
          }}
          className="pointer-events-none absolute z-30 w-72 rounded-[8px] border border-[#21262D] bg-[#0D1117]/95 p-3.5 text-xs text-[#F0F6FC]"
        >
          {hoverInfo.kind === "viewer" ? (
            <>
              <div className="truncate font-mono font-medium text-white">Your connection</div>
              <div className="mt-1.5 space-y-1 font-mono text-[11px] text-white/65">
                <p>
                  From: <span className="text-white/90">{hoverInfo.leg.viewerLabel}</span>
                </p>
                <p>
                  To: <span className="text-white/90">{hoverInfo.leg.domainLabel}</span>
                </p>
              </div>
            </>
          ) : (
            (() => {
              const verdict = consentVerdict(hoverInfo.arc, persistingHosts, rejectOutcome);
              return (
                <>
                  <div className="flex items-center justify-between gap-2">
                    <span className="truncate font-mono font-medium text-white">
                      {hoverInfo.arc.targetDomain}
                    </span>
                    <span className="shrink-0 font-mono text-[10px] text-white/60">
                      {hoverInfo.arc.asn ?? ""}
                    </span>
                  </div>

                  <div className="mt-2 flex flex-wrap items-center gap-1.5">
                    <span
                      className={cn(
                        "rounded-[4px] border px-1.5 py-0.5 font-mono text-[10px] font-medium",
                        verdict.toneClass,
                      )}
                    >
                      {verdict.label}
                    </span>
                    <span className="font-mono text-[10px] text-white/65 tabular-nums">
                      {hoverInfo.arc.requests} req
                      {hoverInfo.arc.cookiesSet > 0 ? ` · ${hoverInfo.arc.cookiesSet} cookies` : ""}
                    </span>
                  </div>

                  <div className="mt-2 space-y-1 border-t border-[#21262D] pt-2 font-mono text-[11px] text-white/65">
                    <p>
                      Server:{" "}
                      <span className="text-white/90">
                        {hoverInfo.arc.physicalCity ? `${hoverInfo.arc.physicalCity}, ` : ""}
                        {hoverInfo.arc.physicalCountry}
                        {hoverInfo.arc.edgePop ? ` (${hoverInfo.arc.edgePop})` : ""}
                        {hoverInfo.arc.rttMs != null
                          ? ` · ${Math.round(hoverInfo.arc.rttMs)}ms`
                          : ""}
                        {hoverInfo.arc.precision === "country" ? " (approx.)" : ""}
                      </span>
                    </p>
                    <p>
                      Owner:{" "}
                      <span className="text-white/90">
                        {hoverInfo.arc.legalParent
                          ? `${hoverInfo.arc.legalParent} (${hoverInfo.arc.ownerCity ? `${hoverInfo.arc.ownerCity}, ` : ""}${hoverInfo.arc.legalJurisdiction})`
                          : "Not confirmed"}
                      </span>
                    </p>
                  </div>
                </>
              );
            })()
          )}
        </div>
      ) : null}
    </div>
  );
});
