"use client";

import { ArcLayer, ScatterplotLayer } from "@deck.gl/layers";
import { MapLibreOverlay } from "@deck.gl/maplibre";
import { Compass, Minus, Plus } from "lucide-react";
import { Map as MapLibreMap, type StyleSpecification, setWorkerUrl } from "maplibre-gl";
import { useEffect, useMemo, useRef, useState } from "react";
import { Starfield } from "@/components/globe/starfield";
import { useTheme } from "@/components/providers/theme-provider";
import type { EgressArc, SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";

const ARC_COLORS: Record<SovereigntyCategory, [number, number, number]> = {
  EU_SOVEREIGN: [74, 222, 128],
  EU_EDGE_US_PARENT: [245, 158, 11],
  NON_EU_DIRECT: [248, 113, 113],
};

const NIGHT_EARTH_STYLE: StyleSpecification = {
  version: 8,
  projection: {
    type: "globe",
  },
  sky: {
    "sky-color": "rgba(5, 7, 12, 0)",
    "horizon-color": "#3d6fb8",
    "fog-color": "#081224",
    "sky-horizon-blend": 0.42,
    "horizon-fog-blend": 0.65,
    "fog-ground-blend": 0.35,
    "atmosphere-blend": 0.85,
  },
  sources: {
    "earth-night": {
      type: "raster",
      tiles: [
        "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png",
      ],
      tileSize: 256,
      maxzoom: 8,
      attribution: "Night lights © NASA Earth Observatory · Sovereignty © EgressMap",
    },
  },
  layers: [
    {
      id: "earth-night-layer",
      type: "raster",
      source: "earth-night",
      paint: {
        "raster-saturation": 0.08,
        "raster-contrast": 0.14,
        "raster-brightness-min": 0.04,
        "raster-brightness-max": 1,
      },
    },
  ],
};

const DAY_EARTH_STYLE: StyleSpecification = {
  version: 8,
  projection: {
    type: "globe",
  },
  sky: {
    "sky-color": "rgba(218, 232, 246, 0)",
    "horizon-color": "#7bb4ec",
    "fog-color": "#cfe2f5",
    "sky-horizon-blend": 0.4,
    "horizon-fog-blend": 0.55,
    "fog-ground-blend": 0.3,
    "atmosphere-blend": 0.82,
  },
  sources: {
    "earth-day": {
      type: "raster",
      tiles: [
        "https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}",
      ],
      tileSize: 256,
      maxzoom: 12,
      attribution: "Earth imagery © Esri · Sovereignty © EgressMap",
    },
  },
  layers: [
    {
      id: "earth-day-layer",
      type: "raster",
      source: "earth-day",
      paint: {
        "raster-saturation": 0.04,
        "raster-contrast": 0.06,
        "raster-brightness-min": 0.06,
        "raster-brightness-max": 0.98,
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
  showCelestialBody?: boolean;
  selectedArcId?: string | null;
  onSelectArc?: (arc: EgressArc) => void;
  onCenterChange?: (center: [number, number]) => void;
  showAttribution?: boolean;
  className?: string;
}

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
  showCelestialBody = false,
  selectedArcId = null,
  onSelectArc,
  onCenterChange,
  showAttribution = true,
  className,
}: OrbitalGlobeProps) {
  const { theme } = useTheme();
  const isDay = theme === "light";

  const arcs = useMemo(
    () => allArcs.filter((arc): arc is DrawableArc => arc.sourceCoords !== null),
    [allArcs],
  );
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<MapLibreMap | null>(null);
  const overlayRef = useRef<MapLibreOverlay | null>(null);
  const activeModeRef = useRef<"day" | "night">(isDay ? "day" : "night");
  const onCenterChangeRef = useRef(onCenterChange);
  onCenterChangeRef.current = onCenterChange;
  const lastCoordsEmitRef = useRef(0);
  const isInteractingRef = useRef(false);
  const resumeTimerRef = useRef<number | null>(null);
  const [hoverInfo, setHoverInfo] = useState<HoverState | null>(null);
  const [mapReady, setMapReady] = useState(false);

  const cityNodes = useMemo<CityNode[]>(() => {
    const byKey = new Map<string, CityNode>();

    for (const arc of arcs) {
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

    setWorkerUrl("/maplibre-gl-worker.mjs");
    const initialMode = activeModeRef.current;

    const map = new MapLibreMap({
      container,
      style: initialMode === "day" ? DAY_EARTH_STYLE : NIGHT_EARTH_STYLE,
      center: initialCenter,
      zoom: initialZoom,
      minZoom: 0.9,
      maxZoom: 8,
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

  // Seamlessly switch Earth imagery between NASA Night Lights and Esri Sunlit Day
  useEffect(() => {
    const nextMode: "day" | "night" = isDay ? "day" : "night";
    if (activeModeRef.current === nextMode) return;
    activeModeRef.current = nextMode;

    const map = mapRef.current;
    if (!map) return;

    map.setStyle(nextMode === "day" ? DAY_EARTH_STYLE : NIGHT_EARTH_STYLE);
    map.once("style.load", () => {
      map.setProjection({ type: "globe" });
    });
  }, [isDay]);

  // Smooth orbital glide when focusCenter changes
  useEffect(() => {
    const map = mapRef.current;
    if (!map || !mapReady || !focusCenter) return;

    map.flyTo({
      center: focusCenter,
      duration: 1000,
      essential: true,
    });
  }, [focusCenter, mapReady]);

  // Serene orbital rotation synchronized with frame delta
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
      getFillColor: (d) => [...d.color, 230],
      getLineColor: isDay ? [20, 20, 19, 150] : [255, 255, 255, 140],
      updateTriggers: {
        getRadius: [selectedArcId],
        getLineColor: [isDay],
      },
    });

    const arcLayer = new ArcLayer<DrawableArc>({
      id: "egressmap-orbital-arcs",
      data: arcs,
      greatCircle: true,
      pickable: true,
      autoHighlight: true,
      highlightColor: isDay ? [20, 20, 19, 230] : [255, 255, 255, 230],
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
  }, [arcs, cityNodes, isDay, mapReady, selectedArcId, onSelectArc]);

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
    <div
      className={cn(
        "relative overflow-hidden transition-colors duration-500",
        isDay ? "bg-[#dde8f4]" : "bg-[#05070c]",
        className,
      )}
    >
      {/* Night Starfield vs. Crisp High-Altitude Daylight Sky */}
      {isDay ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_82%_16%,rgba(255,244,214,0.75)_0%,rgba(221,232,244,0.45)_34%,rgba(205,222,240,0.85)_100%)]"
        />
      ) : (
        <>
          <Starfield />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute inset-0 bg-[radial-gradient(circle_at_50%_50%,rgba(59,111,184,0.14)_0%,rgba(10,20,40,0.06)_38%,rgba(5,7,12,0.5)_80%)]"
          />
        </>
      )}

      {/* Celestial Sun (Day) / Crescent Moon (Night) */}
      {showCelestialBody ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute top-16 right-[10%] z-10 hidden sm:block"
        >
          {isDay ? (
            <div className="relative size-14">
              <div className="absolute -inset-8 rounded-full bg-[radial-gradient(circle,rgba(255,238,186,0.65)_0%,rgba(255,238,186,0.16)_48%,transparent_75%)]" />
              <div className="relative size-14 rounded-full bg-[#fff8e1] shadow-[0_0_28px_rgba(253,224,132,0.75)]" />
            </div>
          ) : (
            <div className="relative size-12">
              <div className="absolute -inset-5 rounded-full bg-[radial-gradient(circle,rgba(196,214,242,0.22)_0%,transparent_72%)]" />
              <svg viewBox="0 0 48 48" aria-hidden="true" className="relative size-12">
                <path
                  d="M31.5 9.2A16.5 16.5 0 1 0 38.8 33.4A13.6 13.6 0 0 1 31.5 9.2Z"
                  fill="#e4ecf8"
                  fillOpacity="0.88"
                />
              </svg>
            </div>
          )}
        </div>
      ) : null}

      <div ref={containerRef} className="relative z-10 size-full" />

      {showControls ? (
        <div className="absolute right-2.5 bottom-7 z-20 flex flex-col gap-1">
          <button
            type="button"
            aria-label="Zoom in"
            onClick={() => handleZoom(0.65)}
            className="grid size-7 cursor-pointer place-items-center rounded-[4px] border border-border bg-surface-solid/85 text-body backdrop-blur-sm transition-colors hover:border-border-strong hover:text-ink"
          >
            <Plus className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Zoom out"
            onClick={() => handleZoom(-0.65)}
            className="grid size-7 cursor-pointer place-items-center rounded-[4px] border border-border bg-surface-solid/85 text-body backdrop-blur-sm transition-colors hover:border-border-strong hover:text-ink"
          >
            <Minus className="size-3.5" />
          </button>
          <button
            type="button"
            aria-label="Reset orbital view"
            onClick={handleResetView}
            className="grid size-7 cursor-pointer place-items-center rounded-[4px] border border-border bg-surface-solid/85 text-body backdrop-blur-sm transition-colors hover:border-border-strong hover:text-ink"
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
              Math.min(hoverInfo.x + 14, (containerRef.current?.clientWidth ?? 600) - 290),
            ),
            top: Math.max(
              12,
              Math.min(hoverInfo.y - 12, (containerRef.current?.clientHeight ?? 420) - 118),
            ),
          }}
          className="pointer-events-none absolute z-30 w-68 rounded-[4px] border border-border-strong bg-surface-solid p-3 text-xs"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="truncate font-mono font-medium text-ink">
              {hoverInfo.arc.targetDomain}
            </span>
            <span className="font-mono text-[10px] text-muted">{hoverInfo.arc.asn}</span>
          </div>
          <div className="mt-1.5 space-y-1 font-mono text-[11px] text-muted">
            <p>
              Edge:{" "}
              <span className="text-body">
                {hoverInfo.arc.physicalCity ? `${hoverInfo.arc.physicalCity}, ` : ""}
                {hoverInfo.arc.physicalCountry} ({hoverInfo.arc.ip})
              </span>
            </p>
            <p>
              Parent:{" "}
              <span className="text-body">
                {hoverInfo.arc.legalParent
                  ? `${hoverInfo.arc.legalParent} (${hoverInfo.arc.legalJurisdiction})`
                  : "Unresolved"}
              </span>
            </p>
          </div>
        </div>
      ) : null}
    </div>
  );
}
