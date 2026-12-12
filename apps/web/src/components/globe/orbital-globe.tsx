"use client";

import { ArcLayer, ScatterplotLayer } from "@deck.gl/layers";
import { MapLibreOverlay } from "@deck.gl/maplibre";
import { Compass, Minus, Plus } from "lucide-react";
import { Map as MapLibreMap, type StyleSpecification, setWorkerUrl } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Starfield } from "@/components/globe/starfield";
import type { EgressArc, SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

const ARC_COLORS: Record<SovereigntyCategory, [number, number, number]> = {
  EU_SOVEREIGN: [110, 224, 150],
  EU_EDGE_US_PARENT: [242, 190, 92],
  NON_EU_DIRECT: [243, 132, 132],
};

const ORBITAL_SATELLITE_STYLE: StyleSpecification = {
  version: 8,
  projection: {
    type: "globe",
  },
  sky: {
    "sky-color": "rgba(3, 6, 12, 0)",
    "horizon-color": "#4f8dd4",
    "fog-color": "#0b1a30",
    "sky-horizon-blend": 0.45,
    "horizon-fog-blend": 0.65,
    "fog-ground-blend": 0.35,
    "atmosphere-blend": 0.88,
  },
  sources: {
    "earth-imagery": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 12,
      attribution: "Earth imagery © Esri · Sovereignty telemetry © EgressMap",
    },
  },
  layers: [
    {
      id: "earth-satellite",
      type: "raster",
      source: "earth-imagery",
      paint: {
        "raster-saturation": -0.08,
        "raster-contrast": 0.1,
        "raster-brightness-min": 0.04,
        "raster-brightness-max": 0.94,
      },
    },
  ],
};

interface CityNode {
  id: string;
  coords: [number, number];
  color: [number, number, number];
  radius: number;
  label: string;
}

interface HoverState {
  arc: EgressArc;
  x: number;
  y: number;
}

export interface OrbitalGlobeProps {
  arcs?: EgressArc[];
  initialCenter?: [number, number];
  initialZoom?: number;
  focusCenter?: [number, number] | null;
  autoRotate?: boolean;
  orbitSpeedDegPerSec?: number;
  interactive?: boolean;
  showControls?: boolean;
  selectedArcId?: string | null;
  onSelectArc?: (arc: EgressArc) => void;
  onCenterChange?: (center: [number, number]) => void;
  showAttribution?: boolean;
  className?: string;
}

/** An arc can only be drawn when both ends are located. */
type DrawableArc = EgressArc & { sourceCoords: [number, number] };

const EMPTY_ARCS: EgressArc[] = [];

export function OrbitalGlobe({
  arcs: allArcs = EMPTY_ARCS,
  initialCenter = [6, 36],
  initialZoom = 1.65,
  focusCenter = null,
  autoRotate = true,
  orbitSpeedDegPerSec = 1.1,
  interactive = true,
  showControls = false,
  selectedArcId = null,
  onSelectArc,
  onCenterChange,
  showAttribution = true,
  className,
}: OrbitalGlobeProps) {
  const arcs = useMemo(
    () => allArcs.filter((arc): arc is DrawableArc => arc.sourceCoords !== null),
    [allArcs],
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const overlayRef = useRef<MapLibreOverlay | null>(null);
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;
  const lastCoordsEmitRef = useRef(0);
  const isInteractingRef = useRef(false);
  const resumeTimerRef = useRef<number | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverState | null>(null);
  const [mapReady, setMapReady] = useState(false);

  // Deduplicate luminous endpoint/origin nodes for ScatterplotLayer
  const cityNodes = useMemo<CityNode[]>(() => {
    const byKey = new Map<string, CityNode>();

    for (const arc of arcs) {
      const originKey = `origin:${arc.sourceCoords[0].toFixed(2)},${arc.sourceCoords[1].toFixed(2)}`;
      if (!byKey.has(originKey)) {
        byKey.set(originKey, {
          id: originKey,
          coords: arc.sourceCoords,
          color: [241, 245, 249],
          radius: 75000,
          label: arc.sourceDomain,
        });
      }

      const targetKey = `target:${arc.targetCoords[0].toFixed(2)},${arc.targetCoords[1].toFixed(2)}:${arc.category}`;
      if (!byKey.has(targetKey)) {
        byKey.set(targetKey, {
          id: targetKey,
          coords: arc.targetCoords,
          color: ARC_COLORS[arc.category],
          radius: selectedArcId === arc.id ? 120000 : 65000,
          label: `${arc.physicalCity}, ${arc.physicalCountry}`,
        });
      }
    }

    return Array.from(byKey.values());
  }, [arcs, selectedArcId]);

  // Initialize MapLibre Globe + deck.gl interleaved overlay once
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // MapLibre GL JS v6 resolves its worker via import.meta.url, which breaks under Turbopack chunks.
    setWorkerUrl("/maplibre-gl-worker.mjs");

    const map = new MapLibreMap({
      container,
      style: ORBITAL_SATELLITE_STYLE,
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 0.9,
      maxZoom: 9,
      pitch: 14,
      bearing: 0,
      interactive,
      attributionControl: showAttribution ? { compact: true } : false,
      canvasContextAttributes: {
        antialias: true,
        alpha: true,
      },
    });

    const overlay = new MapLibreOverlay({
      interleaved: true,
      layers: [],
    });

    map.addControl(overlay);

    map.on("load", () => {
      map.setProjection({ type: "globe" });
      setMapReady(true);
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
  }, [initialCenter, initialZoom, interactive, showAttribution]);

  // Smooth orbital glide when focusCenter changes (e.g., switching domains or clicking an arc)
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusCenter) return;

    map.flyTo({
      center: focusCenter,
      duration: 1100,
      essential: true,
    });
  }, [focusCenter, mapReady]);

  // Smooth, serene orbital rotation synchronized with frame delta
  useEffect(() => {
    if (!autoRotate) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reducedMotion) return;

    let frameId = 0;
    let lastTime = performance.now();

    function spin(now: number) {
      const dtSec = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;

      const map = mapRef.current;
      if (map && !isInteractingRef.current && map.isStyleLoaded()) {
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
  }, [autoRotate, orbitSpeedDegPerSec]);

  // Update deck.gl ArcLayer + ScatterplotLayer whenever arcs or selection change
  useEffect(() => {
    const overlay = overlayRef.current;
    if (!overlay || !mapReady) return;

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
      getFillColor: (d) => [...d.color, 225],
      getLineColor: [255, 255, 255, 140],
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
      highlightColor: [255, 255, 255, 230],
      getSourcePosition: (d) => d.sourceCoords,
      getTargetPosition: (d) => d.targetCoords,
      getSourceColor: (d) => [...ARC_COLORS[d.category], 215],
      getTargetColor: (d) => [...ARC_COLORS[d.category], 250],
      getWidth: (d) => (selectedArcId && d.id === selectedArcId ? 3.5 : 2),
      getHeight: (d) => (d.category === "NON_EU_DIRECT" ? 0.44 : 0.28),
      widthMinPixels: 1.5,
      widthMaxPixels: 5,
      updateTriggers: {
        getWidth: [selectedArcId],
        getSourceColor: [arcs],
        getTargetColor: [arcs],
      },
      onHover: (info) => {
        if (info.object) {
          isInteractingRef.current = true;
          setHoverInfo({ arc: info.object as EgressArc, x: info.x, y: info.y });
        } else {
          setHoverInfo(null);
          isInteractingRef.current = false;
        }
      },
      onClick: (info) => {
        if (info.object && onSelectArc) {
          onSelectArc(info.object as EgressArc);
        }
      },
    });

    overlay.setProps({ layers: [nodesLayer, arcLayer] });
  }, [arcs, cityNodes, mapReady, selectedArcId, onSelectArc]);

  function handleZoom(delta: number) {
    const map = mapRef.current;
    if (!map) return;
    map.easeTo({ zoom: Math.min(8, Math.max(1.0, map.getZoom() + delta)), duration: 320 });
  }

  function handleResetView() {
    const map = mapRef.current;
    if (!map) return;
    map.flyTo({ center: initialCenter, zoom: initialZoom, pitch: 14, bearing: 0, duration: 900 });
  }

  return (
    <div className={cn("relative overflow-hidden bg-canvas", className)}>
      <Starfield />

      {/* Subtle atmospheric glow vignette behind Earth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(68,128,205,0.14)_0%,rgba(14,32,62,0.06)_36%,rgba(3,6,12,0.45)_78%)]"
      />

      <div ref={containerRef} className="relative z-10 size-full" />

      {showControls ? (
        <div className="absolute right-3 bottom-8 z-20 flex flex-col gap-1.5">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => handleZoom(0.65)}
            className="grid size-8 cursor-pointer place-items-center rounded-lg border border-border bg-[#070c17]/80 text-body backdrop-blur-md transition-colors hover:border-border-strong hover:text-ink"
          >
            <Plus className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => handleZoom(-0.65)}
            className="grid size-8 cursor-pointer place-items-center rounded-lg border border-border bg-[#070c17]/80 text-body backdrop-blur-md transition-colors hover:border-border-strong hover:text-ink"
          >
            <Minus className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Reset orbital view"
            onClick={handleResetView}
            className="grid size-8 cursor-pointer place-items-center rounded-lg border border-border bg-[#070c17]/80 text-body backdrop-blur-md transition-colors hover:border-border-strong hover:text-ink"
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
              12,
              Math.min(hoverInfo.x + 14, (containerRef.current?.clientWidth ?? 600) - 300),
            ),
            top: Math.max(
              12,
              Math.min(hoverInfo.y - 12, (containerRef.current?.clientHeight ?? 420) - 124),
            ),
          }}
          className="pointer-events-none absolute z-30 w-72 rounded-lg border border-border-strong bg-surface-solid/95 p-3 text-xs shadow-2xl backdrop-blur-md"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono font-medium text-ink">
              {hoverInfo.arc.targetDomain}
            </span>
            <span className="font-mono text-[10px] text-muted">{hoverInfo.arc.asn}</span>
          </div>
          <div className="mt-1.5 space-y-1 font-mono text-[11px] text-muted">
            <p>
              Physical:{" "}
              <span className="text-body">
                {hoverInfo.arc.physicalCity}, {hoverInfo.arc.physicalCountry} ({hoverInfo.arc.ip})
              </span>
            </p>
            <p>
              Legal Parent:{" "}
              <span className="text-body">
                {hoverInfo.arc.legalParent} ({hoverInfo.arc.legalJurisdiction})
              </span>
            </p>
            <p>
              Cookies: <span className="text-body">{hoverInfo.arc.cookiesSet}</span> · Init:{" "}
              <span className="text-body">{hoverInfo.arc.jsInitiator}</span>
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
