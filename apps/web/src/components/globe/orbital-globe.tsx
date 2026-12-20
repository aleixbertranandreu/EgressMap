"use client";

import { ScatterplotLayer } from "@deck.gl/layers";
import { MapLibreOverlay } from "@deck.gl/maplibre";
import {
  Map as MapLibreMap,
  type SkySpecification,
  type StyleSpecification,
  setWorkerUrl,
} from "maplibre-gl";
import { type CSSProperties, memo, useEffect, useMemo, useRef, useState } from "react";
import { CelestialOrb } from "@/components/globe/celestial-orb";
import { FlowArcLayer } from "@/components/globe/flow-arc-layer";
import { Starfield } from "@/components/globe/starfield";
import { useTheme } from "@/components/providers/theme-provider";
import { receiverOf } from "@/lib/receiver";
import type { EgressArc, FlowEdge, RejectOutcome, SovereigntyCategory } from "@/lib/types";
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
      label: "Persists after Reject all",
      toneClass: "text-[#f59e0b]",
    };
  }
  if (persistingHosts?.has(arc.targetDomain)) {
    return {
      label: "Before consent, persists after Reject all",
      toneClass: "text-[#f59e0b]",
    };
  }
  if (rejectOutcome === "clicked") {
    return {
      label: "Before consent, stops after Reject all",
      toneClass: "text-[#10b981]",
    };
  }
  return {
    label: "Before consent, no banner detected",
    toneClass: "text-[#38bdf8]",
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
  /** Arcs that end here: the node appears when the first of them arrives. */
  arcIds: string[];
  kind: "viewer" | "origin" | "target" | "owner";
}

/** Seconds an arc takes to draw itself from the origin to its server. */
const DRAW_SECONDS = 0.9;
/** Camera flight to the origin before the first arc leaves it. */
const FLIGHT_SECONDS = 1.35;
const HIDDEN = 1e6;
/** Interleaved layers share the globe's depth buffer. Anything drawn exactly on the surface
 * fights the terrain tiles for the same depth and flickers as the camera moves, so points and
 * arc ends sit a little above it: well under a pixel at the zooms the globe uses. */
const NODE_LIFT_M = 24000;
const ARC_LIFT_M = 16000;

function lift(c: [number, number], metres: number): [number, number, number] {
  return [c[0], c[1], metres];
}

function flowSpeed(requests: number): number {
  return Math.min(0.42, 0.11 + 0.1 * Math.log10(1 + requests));
}

/** Great-circle distance in degrees. */
function arcDegrees(a: [number, number], b: [number, number]): number {
  const rad = Math.PI / 180;
  const dLat = (b[1] - a[1]) * rad;
  const dLng = (b[0] - a[0]) * rad;
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(a[1] * rad) * Math.cos(b[1] * rad) * Math.sin(dLng / 2) ** 2;
  return (2 * Math.asin(Math.min(1, Math.sqrt(h)))) / rad;
}

/** The point a fraction `t` of the way from `a` to `b` along the great circle. */
function alongGreatCircle(a: [number, number], b: [number, number], t: number): [number, number] {
  const rad = Math.PI / 180;
  const toVec = ([lon, lat]: [number, number]): [number, number, number] => [
    Math.cos(lat * rad) * Math.cos(lon * rad),
    Math.cos(lat * rad) * Math.sin(lon * rad),
    Math.sin(lat * rad),
  ];
  const [ax, ay, az] = toVec(a);
  const [bx, by, bz] = toVec(b);
  const omega = Math.acos(Math.min(1, Math.max(-1, ax * bx + ay * by + az * bz)));
  if (omega < 1e-6) return a;
  const ka = Math.sin((1 - t) * omega) / Math.sin(omega);
  const kb = Math.sin(t * omega) / Math.sin(omega);
  const x = ka * ax + kb * bx;
  const y = ka * ay + kb * by;
  const z = ka * az + kb * bz;
  return [Math.atan2(y, x) / rad, Math.atan2(z, Math.hypot(x, y)) / rad];
}

/** Arcs that persist after Reject all fly highest, then those leaving the EU. */
function arcHeight(arc: EgressArc, persisting?: ReadonlySet<string>): number {
  if (arc.phase === "post_reject" || persisting?.has(arc.targetDomain)) return 0.42;
  return arc.category === "NON_EU_DIRECT" ? 0.36 : 0.25;
}

function distanceSq(a: [number, number], b: [number, number]): number {
  const dx = a[0] - b[0];
  const dy = a[1] - b[1];
  return dx * dx + dy * dy;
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
  /** Domain being traced: a new value flies to its origin and draws its arcs in sequence. */
  traceKey?: string | null;
  /** Changing it (same domain, other filter) redraws the arcs without moving the camera. */
  revealKey?: string | null;
  /** Watchlist-wide flows drawn faintly while no domain is traced. */
  ambientFlows?: FlowEdge[];
  onTraceProgress?: (drawn: number, total: number, local: number) => void;
  viewer?: GlobeViewer | null;
  originCoords?: [number, number] | null;
  originLabel?: string;
  /** City and country of the traced site's own server, shown next to it on the globe. */
  originPlace?: string;
  initialCenter?: [number, number];
  initialZoom?: number;
  autoRotate?: boolean;
  orbitSpeedDegPerSec?: number;
  interactive?: boolean;
  showCelestialBody?: boolean;
  interactiveCelestial?: boolean;
  viewportPaddingBottom?: number;
  viewportPaddingRight?: number;
  selectedArcId?: string | null;
  showAllOwnerLegs?: boolean;
  persistingHosts?: ReadonlySet<string>;
  rejectOutcome?: RejectOutcome;
  /** Shown on the site's tag once the trace is drawn, while what stops after Reject all dims. */
  rejectNote?: string | null;
  /** Bump to play the traced site's sequence again. */
  replayToken?: number;
  /** A connection hovered in the panel, highlighted on the globe. */
  highlightArcId?: string | null;
  paused?: boolean;
  onSelectArc?: (arc: EgressArc) => void;
  onCenterChange?: (center: [number, number]) => void;
  showAttribution?: boolean;
  className?: string;
}

type DrawableArc = EgressArc & { sourceCoords: [number, number] };

const EMPTY_ARCS: EgressArc[] = [];
const DEFAULT_CENTER: [number, number] = [6, 36];

const EMPTY_FLOWS: FlowEdge[] = [];

export const OrbitalGlobe = memo(function OrbitalGlobe({
  arcs: allArcs = EMPTY_ARCS,
  traceKey = null,
  revealKey = null,
  ambientFlows = EMPTY_FLOWS,
  onTraceProgress,
  viewer = null,
  originCoords = null,
  originLabel,
  originPlace,
  initialCenter = DEFAULT_CENTER,
  initialZoom = 1.65,
  autoRotate = true,
  orbitSpeedDegPerSec = 1.1,
  interactive = true,
  showCelestialBody = false,
  interactiveCelestial = false,
  viewportPaddingBottom = 0,
  viewportPaddingRight = 0,
  selectedArcId = null,
  showAllOwnerLegs = false,
  persistingHosts,
  rejectOutcome,
  rejectNote = null,
  replayToken = 0,
  highlightArcId = null,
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
  const isPointerDownRef = useRef(false);
  const isHoveringArcRef = useRef(false);
  const resumeAtRef = useRef(0);
  const isDayRef = useRef(isDay);
  isDayRef.current = isDay;
  const [hoverInfo, setHoverInfo] = useState<HoverState | null>(null);
  const onTraceProgressRef = useRef(onTraceProgress);
  onTraceProgressRef.current = onTraceProgress;
  const fitTimerRef = useRef<number | null>(null);
  const mountedAtRef = useRef(0);
  const reducedMotionRef = useRef(false);
  const startsRef = useRef(new Map<string, number>());
  const traceRef = useRef({
    trace: null as string | null,
    reveal: null as string | null,
    flown: false,
    fitted: false,
    epoch: 0,
    minStart: 0,
    end: 0,
    version: 0,
    /** When the traced site last changed, to tell a slow scan from a quick load. */
    keyAt: 0,
    replay: 0,
  });
  const ambientRef = useRef({ epoch: 0, version: 0, opacity: 1, frameAt: 0 });
  const progressRef = useRef({ drawn: -1, total: -1, local: -1 });
  const renderRef = useRef<((now: number) => void) | null>(null);
  const originTagRef = useRef<HTMLDivElement | null>(null);
  const viewerTagRef = useRef<HTMLDivElement | null>(null);
  /** A selected connection being travelled: light runs along it while the camera follows. */
  const travelRef = useRef({ id: null as string | null, start: 0, duration: 0 });
  const sceneRef = useRef<{
    arcs: DrawableArc[];
    ownerArcs: (EgressArc & { ownerCoords: [number, number] })[];
    viewerLegs: ViewerLeg[];
    cityNodes: CityNode[];
    selectedArcId: string | null;
    highlightArcId: string | null;
    persistingHosts?: ReadonlySet<string>;
    persistingArcIds: ReadonlySet<string>;
    rejectNote: string | null;
    ambientFlows: FlowEdge[];
    traceKey: string | null;
  } | null>(null);
  const [styleReady, setStyleReady] = useState(false);
  const persistingArcIds = useMemo(
    () =>
      new Set(
        arcs
          .filter((a) => a.phase === "post_reject" || persistingHosts?.has(a.targetDomain))
          .map((a) => a.id),
      ),
    [arcs, persistingHosts],
  );
  const rejectNoteRef = useRef<HTMLSpanElement | null>(null);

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
        arcIds: [],
        kind: "viewer",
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
            arcIds: [],
            kind: "origin",
          });
        }
      }

      const targetKey = `target:${arc.targetCoords[0].toFixed(2)},${arc.targetCoords[1].toFixed(2)}:${arc.category}`;
      const existing = byKey.get(targetKey);
      if (existing) {
        existing.arcIds.push(arc.id);
        if (selectedArcId === arc.id) existing.radius = 120000;
      } else {
        const place = arc.physicalCity
          ? `${arc.physicalCity}, ${arc.physicalCountry}`
          : arc.physicalCountry;
        byKey.set(targetKey, {
          id: targetKey,
          coords: arc.targetCoords,
          color: arcColor(arc, persistingHosts),
          radius: selectedArcId === arc.id ? 120000 : 65000,
          label: arc.precision === "country" ? `${place} (approximate)` : place,
          arcIds: [arc.id],
          kind: "target",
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
            arcIds: [`owner:${arc.id}`],
            kind: "owner",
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

    mountedAtRef.current = performance.now();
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
      // Arcs are a pixel or two wide: pick anything within reach of the pointer.
      pickingRadius: 10,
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
    // Imagery tiles fail or get cancelled while the camera moves; MapLibre retries them and
    // otherwise prints each one as a console error. Anything else is still reported.
    map.on("error", (event) => {
      // Satellite or night tiles that failed or were cancelled mid-flight: the globe redraws them.
      // Match on the text, since production builds minify the error's class name.
      const err = event.error as { name?: string; message?: string; url?: string } | undefined;
      const text = `${err?.name ?? ""} ${err?.message ?? ""} ${err?.url ?? ""}`;
      const tile = /arcgisonline|earthdata/.test(text);
      if (!tile) console.error(event.error);
    });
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

    const cancelFit = () => {
      if (fitTimerRef.current !== null) {
        window.clearTimeout(fitTimerRef.current);
        fitTimerRef.current = null;
      }
    };

    const RESUME_DELAY_MS = 350;

    const handlePointerDown = () => {
      isPointerDownRef.current = true;
      cancelFit();
    };

    const handlePointerRelease = () => {
      if (isPointerDownRef.current) {
        isPointerDownRef.current = false;
        resumeAtRef.current = performance.now() + RESUME_DELAY_MS;
      }
    };

    const handleWheelOrGesture = () => {
      cancelFit();
      resumeAtRef.current = performance.now() + RESUME_DELAY_MS;
    };

    const handleDragOrZoomEnd = () => {
      isPointerDownRef.current = false;
      resumeAtRef.current = performance.now() + RESUME_DELAY_MS;
    };

    const handleCanvasLeave = () => {
      isHoveringArcRef.current = false;
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        isPointerDownRef.current = false;
        isHoveringArcRef.current = false;
      }
    };

    const canvas = map.getCanvas();
    canvas.addEventListener("pointerdown", handlePointerDown);
    canvas.addEventListener("pointerleave", handleCanvasLeave);
    window.addEventListener("pointerup", handlePointerRelease);
    window.addEventListener("mouseup", handlePointerRelease);
    window.addEventListener("pointercancel", handlePointerRelease);
    window.addEventListener("blur", handlePointerRelease);
    document.addEventListener("visibilitychange", handleVisibilityChange);

    map.on("mousedown", handlePointerDown);
    map.on("touchstart", handlePointerDown);
    map.on("wheel", handleWheelOrGesture);
    map.on("dragstart", handlePointerDown);
    map.on("mouseup", handlePointerRelease);
    map.on("touchend", handlePointerRelease);
    map.on("dragend", handleDragOrZoomEnd);
    map.on("zoomend", handleDragOrZoomEnd);
    map.on("rotateend", handleDragOrZoomEnd);
    map.on("pitchend", handleDragOrZoomEnd);

    mapRef.current = map;
    overlayRef.current = overlay;

    return () => {
      canvas.removeEventListener("pointerdown", handlePointerDown);
      canvas.removeEventListener("pointerleave", handleCanvasLeave);
      window.removeEventListener("pointerup", handlePointerRelease);
      window.removeEventListener("mouseup", handlePointerRelease);
      window.removeEventListener("pointercancel", handlePointerRelease);
      window.removeEventListener("blur", handlePointerRelease);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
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
      if (
        map &&
        !isPointerDownRef.current &&
        !isHoveringArcRef.current &&
        !map.isMoving() &&
        now >= resumeAtRef.current
      ) {
        // Gentle ramp-in after user releases the globe so orbit resumes seamlessly
        const sinceResume = resumeAtRef.current > 0 ? Math.max(0, now - resumeAtRef.current) : 450;
        const ramp = Math.min(1, sinceResume / 450);
        const zoomScale = Math.max(0.28, Math.min(1, 2.5 / Math.max(1, map.getZoom())));
        const speed = orbitSpeedDegPerSec * zoomScale * (0.25 + 0.75 * ramp);
        const center = map.getCenter();
        let nextLng = center.lng + speed * dtSec;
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

  // ---- Trace choreography --------------------------------------------------------------------
  // Everything time-based lives in refs and is read by a single requestAnimationFrame loop, so
  // drawing arcs, moving comets and the origin ping never re-render React.
  sceneRef.current = {
    arcs,
    ownerArcs,
    viewerLegs,
    cityNodes,
    selectedArcId,
    highlightArcId,
    persistingHosts,
    persistingArcIds,
    rejectNote,
    ambientFlows,
    traceKey,
  };

  /** Narrow screens show less of the globe at the same zoom: step back to keep the same view. */
  function screenZoomOffset(): number {
    const width = containerRef.current?.clientWidth ?? 1000;
    return Math.log2(Math.min(1, Math.max(320, width) / 900));
  }

  function traceSeconds(now = performance.now()): number {
    return (now - traceRef.current.epoch) / 1000;
  }

  function clearFit() {
    if (fitTimerRef.current !== null) {
      window.clearTimeout(fitTimerRef.current);
      fitTimerRef.current = null;
    }
  }

  /** Centre the camera on `center` and zoom out just enough to keep every point on screen. */
  function frameAround(
    center: [number, number],
    points: [number, number][],
    maxZoom: number,
    duration: number,
  ) {
    const map = mapRef.current;
    if (!map) return;
    let far: [number, number] | null = null;
    let reach = 0;
    for (const p of points) {
      const d = arcDegrees(center, p);
      if (d > reach) {
        reach = d;
        far = p;
      }
    }
    // A server on another continent sits behind the horizon of a globe centred on the site, and
    // zooming out does not bring it back: lean the camera part of the way towards it instead.
    let target = center;
    let span = reach;
    if (far && reach > 35) {
      const lean = Math.min(0.3, (reach - 35) / (2 * reach));
      target = alongGreatCircle(center, far, lean);
      span = reach * (1 - lean);
    }
    const zoom =
      Math.min(maxZoom, Math.max(1.7, 3.3 - Math.log2(Math.max(span, 8) / 12))) +
      screenZoomOffset();
    map.flyTo({
      center: target,
      zoom,
      pitch: 14,
      bearing: 0,
      duration,
      curve: 1.2,
      essential: true,
    });
  }

  /** Give every arc of the traced domain not seen yet a start time: nearby servers first, then
   * the connections that persist after Reject all as a second wave. */
  function schedule(domainArcs: DrawableArc[], persisting?: ReadonlySet<string>): boolean {
    const tr = traceRef.current;
    const starts = startsRef.current;
    const fresh = domainArcs.filter((a) => !starts.has(a.id));
    if (fresh.length === 0) return false;
    if (reducedMotionRef.current) {
      for (const a of fresh) starts.set(a.id, -10);
      tr.version += 1;
      return true;
    }
    const base = Math.max(traceSeconds(), tr.minStart);
    const persists = (a: DrawableArc) =>
      a.phase === "post_reject" || Boolean(persisting?.has(a.targetDomain));
    const byDistance = (x: DrawableArc, y: DrawableArc) =>
      distanceSq(x.sourceCoords, x.targetCoords) - distanceSq(y.sourceCoords, y.targetCoords);
    const firstWave = fresh.filter((a) => !persists(a)).sort(byDistance);
    const secondWave = fresh.filter(persists).sort(byDistance);
    const stagger = Math.min(0.055, 1.5 / fresh.length);
    firstWave.forEach((a, i) => {
      starts.set(a.id, base + i * stagger);
    });
    const secondBase =
      base + firstWave.length * stagger + (firstWave.length && secondWave.length ? 0.55 : 0);
    secondWave.forEach((a, i) => {
      starts.set(a.id, secondBase + i * stagger);
    });
    tr.end = Math.max(tr.end, secondBase + secondWave.length * stagger + DRAW_SECONDS);
    tr.version += 1;
    return true;
  }

  // New domain: fly to its origin, then draw. Same domain, other filter: redraw in place.
  // biome-ignore lint/correctness/useExhaustiveDependencies: helpers only read refs
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    const tr = traceRef.current;
    const now = performance.now();

    if (traceKey !== tr.trace || replayToken !== tr.replay) {
      const wasTracing = tr.trace !== null;
      tr.replay = replayToken;
      clearFit();
      startsRef.current.clear();
      Object.assign(tr, {
        trace: traceKey,
        reveal: revealKey,
        flown: false,
        fitted: false,
        end: 0,
        keyAt: now,
      });
      tr.version += 1;
      if (!traceKey) {
        ambientRef.current.epoch = now;
        ambientRef.current.version += 1;
        setHoverInfo(null);
        isHoveringArcRef.current = false;
        if (wasTracing) {
          const cfg = initialConfigRef.current;
          if (reducedMotionRef.current) {
            map.jumpTo({ center: cfg.center, zoom: cfg.zoom, pitch: 14, bearing: 0 });
          } else {
            map.flyTo({
              center: cfg.center,
              zoom: cfg.zoom,
              pitch: 14,
              bearing: 0,
              duration: 950,
              curve: 1.15,
              essential: true,
            });
          }
        }
      }
    } else if (revealKey !== tr.reveal) {
      startsRef.current.clear();
      Object.assign(tr, { reveal: revealKey, epoch: now, minStart: 0.05, end: 0 });
      tr.version += 1;
    }
    if (!traceKey) return;

    const domainArcs = arcs.filter((a) => a.sourceDomain === traceKey);
    const center = originCoords ?? domainArcs[0]?.sourceCoords ?? null;
    if (!tr.flown) {
      if (domainArcs.length === 0 || !center) return;
      const reduced = reducedMotionRef.current;
      Object.assign(tr, { flown: true, epoch: now, minStart: reduced ? 0 : FLIGHT_SECONDS });
      if (reduced) {
        map.jumpTo({ center, zoom: 2.6 + screenZoomOffset() });
      } else {
        map.flyTo({
          center,
          zoom: 2.9 + screenZoomOffset(),
          pitch: 28,
          bearing: 0,
          duration: FLIGHT_SECONDS * 1000 + 150,
          curve: 1.42,
          essential: true,
        });
      }
    }

    if (schedule(domainArcs, persistingHosts) && !tr.fitted) {
      clearFit();
      const wait = Math.max(0, tr.end - traceSeconds() + 0.35) * 1000;
      fitTimerRef.current = window.setTimeout(() => {
        fitTimerRef.current = null;
        tr.fitted = true;
        if (sceneRef.current?.selectedArcId) return;
        const traced = (sceneRef.current?.arcs ?? []).filter((a) => a.sourceDomain === tr.trace);
        if (traced[0]) {
          frameAround(
            traced[0].sourceCoords,
            // Country-only fixes sit on a country's centre, not on a server: leave them out.
            traced.filter((a) => a.precision !== "country").map((a) => a.targetCoords),
            3.3,
            1900,
          );
        }
      }, wait);
    }
  }, [arcs, traceKey, revealKey, originCoords, styleReady, persistingHosts, replayToken]);

  // A selected connection: the camera travels to its server while light runs along the arc from
  // the site, a pulse marks the arrival, then the owner's headquarters leg draws and is framed.
  // biome-ignore lint/correctness/useExhaustiveDependencies: helpers only read refs
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !styleReady) return;
    if (!selectedArcId) {
      travelRef.current.id = null;
      return;
    }
    const arc = sceneRef.current?.arcs.find((a) => a.id === selectedArcId);
    if (!arc) return;
    clearFit();
    traceRef.current.fitted = true;
    const ownerId = `owner:${arc.id}`;
    const zoomOffset = screenZoomOffset();

    if (reducedMotionRef.current) {
      travelRef.current = { id: null, start: 0, duration: 0 };
      startsRef.current.set(ownerId, -10);
      traceRef.current.version += 1;
      map.jumpTo({ center: arc.targetCoords, zoom: Math.max(map.getZoom(), 3.2 + zoomOffset) });
      return;
    }

    const distance = arcDegrees(arc.sourceCoords, arc.targetCoords);
    const duration = Math.min(2.4, Math.max(1.1, 0.9 + distance / 55));
    const start = traceSeconds() + 0.05;
    travelRef.current = { id: arc.id, start, duration };
    startsRef.current.set(ownerId, start + duration + 0.5);
    traceRef.current.version += 1;
    map.flyTo({
      center: arc.targetCoords,
      zoom: Math.max(3.4 + zoomOffset, Math.min(map.getZoom(), 4.2 + zoomOffset)),
      pitch: 24,
      bearing: 0,
      duration: duration * 1000,
      curve: 1.5,
      essential: true,
    });
    if (hasOwnerLeg(arc)) {
      fitTimerRef.current = window.setTimeout(
        () => {
          fitTimerRef.current = null;
          const mid: [number, number] = [
            (arc.targetCoords[0] + arc.ownerCoords[0]) / 2,
            (arc.targetCoords[1] + arc.ownerCoords[1]) / 2,
          ];
          frameAround(mid, [arc.targetCoords, arc.ownerCoords], 3.6, 1400);
        },
        (duration + 0.45) * 1000,
      );
    }
  }, [selectedArcId, styleReady]);

  // Headquarters legs switched on all at once draw in quickly, one after another.
  // biome-ignore lint/correctness/useExhaustiveDependencies: helpers only read refs
  useEffect(() => {
    const starts = startsRef.current;
    const base = traceSeconds();
    let added = 0;
    for (const arc of ownerArcs) {
      const id = `owner:${arc.id}`;
      if (starts.has(id)) continue;
      starts.set(id, reducedMotionRef.current ? -10 : base + added * 0.04);
      added += 1;
    }
    if (added) traceRef.current.version += 1;
  }, [ownerArcs, revealKey, traceKey]);

  useEffect(() => {
    if (ambientFlows.length === 0) return;
    ambientRef.current.epoch = performance.now();
    ambientRef.current.version += 1;
  }, [ambientFlows]);

  renderRef.current = (now: number) => {
    const overlay = overlayRef.current;
    const scene = sceneRef.current;
    if (!overlay || !scene) return;
    const tr = traceRef.current;
    const starts = startsRef.current;
    const reduced = reducedMotionRef.current;
    const tk = scene.traceKey;
    const clock = (now - mountedAtRef.current) / 1000;
    const reveal = tr.flown ? (reduced ? HIDDEN : traceSeconds(now)) : -1;
    const drawing = !reduced && tr.flown && reveal < tr.end + 0.6;
    const startOf = (id: string) => starts.get(id) ?? HIDDEN;

    // The Reject all beat: once the trace is drawn and framed, what stops after Reject all dims
    // for a few seconds so what keeps receiving data stands out, then everything returns.
    let beat = 0;
    if (tk && tr.flown && !reduced && scene.rejectNote && !scene.selectedArcId && tr.end > 0) {
      const t = traceSeconds(now) - (tr.end + 2.6);
      beat = t < 0 ? 0 : t < 0.6 ? t / 0.6 : t < 4.2 ? 1 : t < 5 ? 1 - (t - 4.2) / 0.8 : 0;
    }
    const beatStep = Math.round(beat * 20);
    const keep = (id: string) => (scene.persistingArcIds.has(id) ? 1 : 1 - 0.82 * (beatStep / 20));
    const note = rejectNoteRef.current;
    if (note) {
      const display = beatStep > 0 ? "block" : "none";
      if (note.style.display !== display) note.style.display = display;
      note.style.opacity = String(beatStep / 20);
    }

    const nodeScale = (n: CityNode): number => {
      if (n.kind === "viewer") return tr.flown ? 1 : 0;
      if (!tr.flown) return 0;
      if (n.kind === "origin") {
        return n.label === tk ? Math.min(1, Math.max(0, (reveal - tr.minStart + 0.4) / 0.35)) : 0;
      }
      let first = HIDDEN;
      for (const id of n.arcIds) first = Math.min(first, startOf(id));
      return Math.min(1, Math.max(0, (reveal - first - DRAW_SECONDS * 0.8) / 0.3));
    };

    // A server's dot picks its busiest connection, so a click does not have to land on a line.
    const arcOfNode = (n: CityNode | undefined): DrawableArc | undefined => {
      if (n?.kind !== "target") return undefined;
      let best: DrawableArc | undefined;
      for (const id of n.arcIds) {
        const a = scene.arcs.find((x) => x.id === id);
        if (a && a.sourceDomain === tk && (!best || a.requests > best.requests)) best = a;
      }
      return best;
    };
    const pointer = (on: boolean) => {
      const canvas = mapRef.current?.getCanvas();
      if (canvas) canvas.style.cursor = on ? "pointer" : "";
    };

    const nodesLayer = new ScatterplotLayer<CityNode>({
      id: "egressmap-orbital-nodes",
      data: scene.cityNodes,
      pickable: true,
      onHover: (info) => {
        const arc = arcOfNode(info.object as CityNode | undefined);
        pointer(Boolean(arc));
        if (arc) {
          isHoveringArcRef.current = true;
          setHoverInfo({ kind: "egress", arc, x: info.x, y: info.y });
        } else {
          setHoverInfo(null);
          isHoveringArcRef.current = false;
        }
      },
      onClick: (info) => {
        const arc = arcOfNode(info.object as CityNode | undefined);
        if (arc && onSelectArcRef.current) {
          setHoverInfo(null);
          onSelectArcRef.current(arc);
        }
      },
      filled: true,
      stroked: true,
      lineWidthMinPixels: 1,
      radiusMinPixels: 0,
      radiusMaxPixels: 9,
      getPosition: (d) => lift(d.coords, NODE_LIFT_M),
      getRadius: (d) => d.radius * nodeScale(d),
      getFillColor: (d) => [
        ...d.color,
        d.kind === "target" ? Math.round(235 * Math.max(...d.arcIds.map(keep))) : 235,
      ],
      getLineColor: [255, 255, 255, 160],
      updateTriggers: {
        getRadius: [scene.selectedArcId, tr.version, drawing ? Math.floor(reveal * 30) : "rest"],
        getFillColor: [beatStep, scene.persistingArcIds],
      },
    });

    const arcLayer = new FlowArcLayer<DrawableArc>({
      id: "egressmap-orbital-arcs",
      data: scene.arcs,
      greatCircle: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 235],
      clock,
      reveal,
      drawSeconds: DRAW_SECONDS,
      pulse: reduced ? 0 : 1,
      getStartTime: (d) => (d.sourceDomain === tk ? startOf(d.id) : HIDDEN),
      getFlowSpeed: (d) => flowSpeed(d.requests),
      getSourcePosition: (d) => lift(d.sourceCoords, ARC_LIFT_M),
      getTargetPosition: (d) => lift(d.targetCoords, ARC_LIFT_M),
      getSourceColor: (d) =>
        d.id === scene.highlightArcId
          ? [255, 255, 255, 235]
          : [
              ...arcColor(d, scene.persistingHosts),
              Math.round((d.precision === "country" ? 85 : 180) * keep(d.id)),
            ],
      getTargetColor: (d) =>
        d.id === scene.highlightArcId
          ? [255, 255, 255, 255]
          : [
              ...arcColor(d, scene.persistingHosts),
              Math.round((d.precision === "country" ? 120 : 225) * keep(d.id)),
            ],
      getWidth: (d) =>
        d.id === scene.selectedArcId ? 2.8 : d.id === scene.highlightArcId ? 2.6 : 1.45,
      getHeight: (d) => arcHeight(d, scene.persistingHosts),
      widthMinPixels: 1.3,
      widthMaxPixels: 3.5,
      updateTriggers: {
        getWidth: [scene.selectedArcId, scene.highlightArcId],
        getStartTime: [tr.version, tk],
        getSourceColor: [scene.arcs, scene.persistingHosts, scene.highlightArcId, beatStep],
        getTargetColor: [scene.arcs, scene.persistingHosts, scene.highlightArcId, beatStep],
        getHeight: [scene.arcs, scene.persistingHosts],
      },
      onHover: (info) => {
        pointer(Boolean(info.object));
        if (info.object) {
          isHoveringArcRef.current = true;
          setHoverInfo({ kind: "egress", arc: info.object as EgressArc, x: info.x, y: info.y });
        } else {
          setHoverInfo(null);
          isHoveringArcRef.current = false;
        }
      },
      onClick: (info) => {
        if (info.object && onSelectArcRef.current) {
          setHoverInfo(null);
          onSelectArcRef.current(info.object as EgressArc);
        }
      },
    });

    const viewerLayer = new FlowArcLayer<ViewerLeg>({
      id: "egressmap-viewer-arc",
      data: scene.viewerLegs,
      greatCircle: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: [255, 255, 255, 240],
      clock,
      reveal,
      drawSeconds: 0.8,
      pulse: reduced ? 0 : 0.7,
      getStartTime: () => (tr.flown ? Math.max(0, tr.minStart - 0.7) : HIDDEN),
      getFlowSpeed: 0.2,
      getSourcePosition: (d) => lift(d.sourceCoords, ARC_LIFT_M),
      getTargetPosition: (d) => lift(d.targetCoords, ARC_LIFT_M),
      getSourceColor: [...VIEWER_COLOR, 230],
      getTargetColor: [240, 249, 255, 230],
      getWidth: 2.2,
      getHeight: 0.34,
      widthMinPixels: 1.8,
      widthMaxPixels: 4,
      updateTriggers: { getStartTime: [tr.version] },
      onHover: (info) => {
        if (info.object) {
          isHoveringArcRef.current = true;
          setHoverInfo({ kind: "viewer", leg: info.object as ViewerLeg, x: info.x, y: info.y });
        } else {
          setHoverInfo(null);
          isHoveringArcRef.current = false;
        }
      },
    });

    const ownerLayer = new FlowArcLayer<EgressArc & { ownerCoords: [number, number] }>({
      id: "egressmap-owner-arcs",
      data: scene.ownerArcs,
      greatCircle: true,
      pickable: false,
      clock,
      reveal: tr.flown ? (reduced ? HIDDEN : traceSeconds(now)) : -1,
      drawSeconds: 1.1,
      pulse: reduced ? 0 : 0.6,
      getStartTime: (d) => startOf(`owner:${d.id}`),
      getFlowSpeed: 0.16,
      getSourcePosition: (d) => lift(d.targetCoords, ARC_LIFT_M),
      getTargetPosition: (d) => lift(d.ownerCoords, ARC_LIFT_M),
      getSourceColor: (d) => [...OWNER_COLOR, d.id === scene.selectedArcId ? 255 : 120],
      getTargetColor: (d) => [...OWNER_COLOR, d.id === scene.selectedArcId ? 255 : 170],
      getWidth: (d) => (d.id === scene.selectedArcId ? 2.6 : 1.4),
      getHeight: 0.5,
      widthMinPixels: 1,
      widthMaxPixels: 4,
      updateTriggers: {
        getStartTime: [tr.version],
        getWidth: [scene.selectedArcId],
        getSourceColor: [scene.selectedArcId],
        getTargetColor: [scene.selectedArcId],
      },
    });

    // Sonar ping on the site's own server: quick while the trace draws, then a slow heartbeat.
    const pingOrigin =
      tk && tr.flown && !reduced
        ? scene.cityNodes.find((n) => n.kind === "origin" && n.label === tk)
        : undefined;
    const since = reveal - tr.minStart + 0.25;
    const period = 2.4;
    const p = since > 0 ? (since % period) / period : 0;
    const strength = reveal < tr.end ? 1 : Math.max(0.35, 1 - (reveal - tr.end) / 4);
    const pingLayer = new ScatterplotLayer<CityNode>({
      id: "egressmap-origin-ping",
      data: pingOrigin && since > 0 ? [pingOrigin] : [],
      pickable: false,
      filled: false,
      stroked: true,
      radiusUnits: "meters",
      lineWidthUnits: "pixels",
      getLineWidth: 1.2,
      getPosition: (d) => lift(d.coords, NODE_LIFT_M),
      getRadius: 40000 + p * 720000,
      getLineColor: [255, 255, 255, Math.round(190 * (1 - p) ** 1.6 * strength)],
    });

    // Watchlist-wide flows on the landing view: faint, slow, and only while nothing is traced.
    const ambient = ambientRef.current;
    const day = isDayRef.current;
    const ambientReveal = (now - ambient.epoch) / 1000;
    // They ease out as the camera flies to a site, and back in on the landing view or while a
    // new site is still being scanned. Holding them through a quick load avoids a flash between
    // two traced sites.
    const ambientTarget = !tk ? 1 : tr.flown ? 0 : now - tr.keyAt > 900 ? 1 : ambient.opacity;
    const dt = Math.min(0.1, Math.max(0, (now - ambient.frameAt) / 1000));
    ambient.frameAt = now;
    ambient.opacity = reduced
      ? ambientTarget
      : ambient.opacity + (ambientTarget - ambient.opacity) * Math.min(1, dt * 4);
    const ambientOpacity = ambient.opacity < 0.01 ? 0 : ambient.opacity;
    const ambientLayer = new FlowArcLayer<FlowEdge>({
      id: "egressmap-ambient-flows",
      data: scene.ambientFlows,
      visible: ambientOpacity > 0,
      opacity: ambientOpacity,
      greatCircle: true,
      pickable: false,
      clock,
      reveal: reduced ? HIDDEN : ambientReveal,
      drawSeconds: 1.2,
      pulse: reduced ? 0 : 0.5,
      getStartTime: (_, { index }) => 0.5 + index * 0.03,
      getFlowSpeed: (d) => 0.05 + 0.025 * Math.log2(1 + d.domains),
      getSourcePosition: (d) => lift(d.sourceCoords, ARC_LIFT_M),
      getTargetPosition: (d) => lift(d.targetCoords, ARC_LIFT_M),
      getSourceColor: (d) => [...ARC_COLORS[d.category], day ? 120 : 45],
      getTargetColor: (d) => [...ARC_COLORS[d.category], day ? 200 : 95],
      getWidth: (d) => Math.min(2.2, 0.7 + d.domains * 0.14),
      getHeight: 0.28,
      widthMinPixels: 0.6,
      widthMaxPixels: 2.2,
      updateTriggers: {
        getStartTime: [ambient.version],
        getSourceColor: [day],
        getTargetColor: [day],
      },
    });

    // The selected connection being travelled, and the pulse when the light reaches its server.
    const travel = travelRef.current;
    const travelArc =
      travel.id && !reduced ? scene.arcs.find((a) => a.id === travel.id) : undefined;
    const traceNow = traceSeconds(now);
    const arrived = traceNow - (travel.start + travel.duration);
    const travelLayer = new FlowArcLayer<DrawableArc>({
      id: "egressmap-travel",
      data: travelArc && arrived < 1 ? [travelArc] : [],
      opacity: arrived < 0 ? 1 : Math.max(0, 1 - arrived),
      greatCircle: true,
      pickable: false,
      clock,
      reveal: traceNow,
      drawSeconds: Math.max(0.1, travel.duration),
      pulse: 0,
      getStartTime: travel.start,
      getFlowSpeed: 0.2,
      getSourcePosition: (d) => lift(d.sourceCoords, ARC_LIFT_M),
      getTargetPosition: (d) => lift(d.targetCoords, ARC_LIFT_M),
      getSourceColor: (d) => [...arcColor(d, scene.persistingHosts), 200],
      getTargetColor: [255, 255, 255, 255],
      getWidth: 3.2,
      getHeight: (d) => arcHeight(d, scene.persistingHosts),
      widthMinPixels: 2,
      widthMaxPixels: 4,
      updateTriggers: { getStartTime: [travel.start], getHeight: [scene.persistingHosts] },
    });
    const arrivalLayer = new ScatterplotLayer<DrawableArc>({
      id: "egressmap-arrival",
      data: travelArc && arrived >= 0 && arrived < 1.4 ? [travelArc] : [],
      pickable: false,
      filled: false,
      stroked: true,
      radiusUnits: "meters",
      lineWidthUnits: "pixels",
      getLineWidth: 1.4,
      getPosition: (d) => lift(d.targetCoords, NODE_LIFT_M),
      getRadius: 30000 + (arrived / 1.4) * 420000,
      getLineColor: [255, 255, 255, Math.round(220 * (1 - Math.max(0, arrived) / 1.4) ** 1.5)],
      updateTriggers: {
        getRadius: [Math.round(arrived * 60)],
        getLineColor: [Math.round(arrived * 60)],
      },
    });

    overlay.setProps({
      layers: [
        ambientLayer,
        pingLayer,
        arrivalLayer,
        nodesLayer,
        ownerLayer,
        viewerLayer,
        arcLayer,
        travelLayer,
      ],
    });

    // The site's name next to its own server and the visitor's next to theirs, written straight
    // to the DOM. Each tag sits on the outer side of its point and, if the two still meet, they
    // move apart vertically, so they never cover each other.
    const map = mapRef.current;
    if (map) {
      const centre = map.getCenter();
      const facing = (c: [number, number]) => arcDegrees([centre.lng, centre.lat], c) < 72;
      const origin = tk ? scene.cityNodes.find((n) => n.kind === "origin" && n.label === tk) : null;
      const viewerNode = scene.cityNodes.find((n) => n.kind === "viewer");
      const tags = [
        {
          el: originTagRef.current,
          node: origin,
          opacity: origin && facing(origin.coords) ? nodeScale(origin) : 0,
          side: 1,
        },
        {
          el: viewerTagRef.current,
          node: viewerNode,
          opacity:
            viewerNode && tr.flown && facing(viewerNode.coords)
              ? Math.min(1, Math.max(0, traceSeconds(now) / 0.6))
              : 0,
          side: -1,
        },
      ];
      const placed: { el: HTMLDivElement; x: number; y: number; w: number; h: number }[] = [];
      const points = tags.map((t) => (t.node && t.opacity > 0 ? map.project(t.node.coords) : null));
      const [po, pv] = points;
      const [siteTag, youTag] = tags;
      if (po && pv && siteTag && youTag) {
        siteTag.side = po.x >= pv.x ? 1 : -1;
        youTag.side = -siteTag.side;
      }
      tags.forEach((t, k) => {
        const p = points[k];
        if (!t.el) return;
        if (!p) {
          if (t.el.style.opacity !== "0") t.el.style.opacity = "0";
          return;
        }
        const w = t.el.offsetWidth;
        const h = t.el.offsetHeight;
        placed.push({ el: t.el, x: t.side > 0 ? p.x + 12 : p.x - 12 - w, y: p.y - h / 2, w, h });
        const align = t.side > 0 ? "left" : "right";
        if (t.el.style.textAlign !== align) t.el.style.textAlign = align;
        t.el.style.opacity = String(t.opacity);
      });
      const [a, b] = placed;
      if (a && b) {
        const overlapX = Math.min(a.x + a.w, b.x + b.w) - Math.max(a.x, b.x);
        const overlapY = Math.min(a.y + a.h, b.y + b.h) - Math.max(a.y, b.y);
        if (overlapX > -4 && overlapY > -4) {
          const push = (overlapY + 6) / 2;
          const [upper, lower] = a.y <= b.y ? [a, b] : [b, a];
          upper.y -= push;
          lower.y += push;
        }
      }
      const box = containerRef.current;
      const maxX = (box?.clientWidth ?? 0) - 4;
      const maxY = (box?.clientHeight ?? 0) - 4;
      for (const t of placed) {
        if (maxX > 0) t.x = Math.min(Math.max(4, t.x), maxX - t.w);
        if (maxY > 0) t.y = Math.min(Math.max(4, t.y), maxY - t.h);
        t.el.style.transform = `translate3d(${Math.round(t.x)}px, ${Math.round(t.y)}px, 0)`;
      }
    }

    const report = onTraceProgressRef.current;
    if (report) {
      let total = 0;
      let drawn = 0;
      let local = 0;
      if (tk && tr.flown) {
        for (const a of scene.arcs) {
          if (a.sourceDomain !== tk) continue;
          const start = starts.get(a.id);
          if (start === undefined) continue;
          total += 1;
          if (start + DRAW_SECONDS <= reveal) drawn += 1;
          if (arcDegrees(a.sourceCoords, a.targetCoords) < 0.3) local += 1;
        }
      }
      const last = progressRef.current;
      if (last.drawn !== drawn || last.total !== total || last.local !== local) {
        progressRef.current = { drawn, total, local };
        report(drawn, total, local);
      }
    }
  };

  // One frame per display refresh while the globe is visible; a single static frame otherwise.
  useEffect(() => {
    if (!styleReady) return;
    reducedMotionRef.current = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (paused || reducedMotionRef.current) {
      renderRef.current?.(performance.now());
      // No frame loop: keep the site's tag on its server while the camera moves.
      const map = mapRef.current;
      const follow = () => renderRef.current?.(performance.now());
      map?.on("move", follow);
      return () => {
        map?.off("move", follow);
      };
    }
    let frame = 0;
    const tick = (now: number) => {
      renderRef.current?.(now);
      frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);
    return () => window.cancelAnimationFrame(frame);
  }, [styleReady, paused]);

  // Static frames (paused / reduced motion) still follow data and selection changes.
  // biome-ignore lint/correctness/useExhaustiveDependencies: redraw trigger list on purpose
  useEffect(() => {
    if (styleReady && (paused || reducedMotionRef.current)) {
      renderRef.current?.(performance.now());
    }
  }, [
    arcs,
    ownerArcs,
    viewerLegs,
    cityNodes,
    selectedArcId,
    persistingHosts,
    ambientFlows,
    traceKey,
    styleReady,
    paused,
  ]);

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
        {traceKey && viewer ? (
          <div
            ref={viewerTagRef}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className={cn(
              "pointer-events-none absolute top-0 left-0 rounded-[5px] px-1.5 py-1 leading-tight whitespace-nowrap",
              isDay ? "bg-white/85 text-[#1f2328]" : "bg-[#0d1117]/80 text-white/90",
            )}
          >
            <span
              className={cn(
                "block text-[11px] font-medium",
                isDay ? "text-[#0369a1]" : "text-[#38bdf8]",
              )}
            >
              You
            </span>
            <span className={cn("block text-[10px]", isDay ? "text-[#57606a]" : "text-white/55")}>
              {viewer.label}
            </span>
          </div>
        ) : null}
        {traceKey ? (
          <div
            ref={originTagRef}
            aria-hidden="true"
            style={{ opacity: 0 }}
            className={cn(
              "pointer-events-none absolute top-0 left-0 rounded-[5px] px-1.5 py-1 leading-tight whitespace-nowrap",
              isDay ? "bg-white/85 text-[#1f2328]" : "bg-[#0d1117]/80 text-white/90",
            )}
          >
            <span className="block font-mono text-[11px] font-medium">{traceKey}</span>
            {originPlace ? (
              <span className={cn("block text-[10px]", isDay ? "text-[#57606a]" : "text-white/55")}>
                {originPlace}
              </span>
            ) : null}
            {rejectNote ? (
              <span
                ref={rejectNoteRef}
                style={{ display: "none", opacity: 0 }}
                className={cn(
                  "mt-0.5 block text-[10.5px] font-medium",
                  isDay ? "text-[#b45309]" : "text-[#f59e0b]",
                )}
              >
                {rejectNote}
              </span>
            ) : null}
          </div>
        ) : null}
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
          className="absolute top-20 right-6 z-30 will-change-transform sm:top-20 sm:right-10 sm:[transform:var(--celestial-shift)]"
        >
          <CelestialOrb
            mode={isDay ? "day" : "night"}
            interactive={interactiveCelestial}
            onToggle={interactiveCelestial ? toggleTheme : undefined}
          />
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
                    <span className={cn("text-[10.5px] font-medium", verdict.toneClass)}>
                      {verdict.label}
                    </span>
                    <span className="font-mono text-[10px] text-white/65 tabular-nums">
                      {hoverInfo.arc.requests} req
                      {hoverInfo.arc.cookiesSet > 0 ? `, ${hoverInfo.arc.cookiesSet} cookies` : ""}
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
                    {receiverOf(hoverInfo.arc).own ? (
                      <p>
                        Receiver:{" "}
                        <span
                          className={
                            hoverInfo.arc.firstPartyTracking ? "text-[#f59e0b]" : "text-white/90"
                          }
                        >
                          {hoverInfo.arc.sourceDomain}, its own{" "}
                          {hoverInfo.arc.firstPartyTracking ? "tracking" : "server"}
                        </span>
                      </p>
                    ) : null}
                    <p>
                      {receiverOf(hoverInfo.arc).own ? "Host" : "Owner"}:{" "}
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
