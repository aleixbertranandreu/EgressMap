"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface CelestialOrbProps {
  mode: "day" | "night";
  onToggle?: () => void;
  interactive?: boolean;
  className?: string;
}

/** Deterministic pseudo-random helper so lunar craters and solar granulation never flicker. */
function hash2d(x: number, y: number): number {
  const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453123;
  return n - Math.floor(n);
}

function valueNoise(x: number, y: number): number {
  const xi = Math.floor(x);
  const yi = Math.floor(y);
  const xf = x - xi;
  const yf = y - yi;
  const u = xf * xf * (3 - 2 * xf);
  const v = yf * yf * (3 - 2 * yf);

  const a = hash2d(xi, yi);
  const b = hash2d(xi + 1, yi);
  const c = hash2d(xi, yi + 1);
  const d = hash2d(xi + 1, yi + 1);

  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}

function fbm(x: number, y: number, octaves = 5): number {
  let value = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i += 1) {
    value += amp * valueNoise(x * freq, y * freq);
    freq *= 2.04;
    amp *= 0.5;
  }
  return value;
}

/** Major recognizable lunar maria + crater definitions in normalized disk coordinates (-1..1). */
const LUNAR_MARIA: ReadonlyArray<{
  x: number;
  y: number;
  rx: number;
  ry: number;
  rot: number;
  depth: number;
}> = [
  { x: -0.34, y: -0.24, rx: 0.34, ry: 0.28, rot: -0.3, depth: 0.34 }, // Mare Imbrium
  { x: -0.52, y: 0.08, rx: 0.28, ry: 0.38, rot: 0.2, depth: 0.32 }, // Oceanus Procellarum
  { x: 0.12, y: -0.22, rx: 0.22, ry: 0.2, rot: 0.1, depth: 0.3 }, // Mare Serenitatis
  { x: 0.32, y: 0.02, rx: 0.25, ry: 0.2, rot: -0.25, depth: 0.33 }, // Mare Tranquillitatis
  { x: 0.54, y: -0.14, rx: 0.14, ry: 0.12, rot: 0.1, depth: 0.28 }, // Mare Crisium
  { x: 0.22, y: 0.26, rx: 0.18, ry: 0.14, rot: 0.35, depth: 0.26 }, // Mare Nectaris / Fecunditatis
  { x: -0.18, y: 0.3, rx: 0.22, ry: 0.15, rot: -0.15, depth: 0.22 }, // Mare Nubium
];

const LUNAR_CRATERS: ReadonlyArray<{ x: number; y: number; r: number; bright?: boolean }> = [
  { x: -0.12, y: 0.56, r: 0.085, bright: true }, // Tycho
  { x: -0.28, y: 0.02, r: 0.075, bright: true }, // Copernicus
  { x: -0.55, y: 0.02, r: 0.048, bright: true }, // Kepler
  { x: 0.08, y: 0.44, r: 0.095 },
  { x: 0.36, y: 0.4, r: 0.072 },
  { x: -0.42, y: -0.44, r: 0.068 },
  { x: 0.42, y: -0.36, r: 0.062 },
  { x: -0.02, y: -0.52, r: 0.064 },
  { x: -0.22, y: 0.42, r: 0.055 },
  { x: 0.18, y: -0.06, r: 0.045 },
  { x: -0.08, y: 0.16, r: 0.052 },
  { x: 0.48, y: 0.18, r: 0.05 },
  { x: -0.62, y: -0.22, r: 0.046 },
  { x: 0.26, y: -0.48, r: 0.044 },
];

function paintMoon(ctx: CanvasRenderingContext2D, size: number) {
  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.31;

  // Soft outer lunar atmospheric scatter
  const outerGlow = ctx.createRadialGradient(cx, cy, radius * 0.85, cx, cy, size * 0.5);
  outerGlow.addColorStop(0, "rgba(218, 230, 250, 0.28)");
  outerGlow.addColorStop(0.45, "rgba(164, 192, 235, 0.1)");
  outerGlow.addColorStop(1, "rgba(164, 192, 235, 0)");
  ctx.fillStyle = outerGlow;
  ctx.fillRect(0, 0, size, size);

  const img = ctx.createImageData(size, size);
  const data = img.data;

  // Light direction from upper-left-front (gibbous-to-near-full dramatic terminator)
  const lx = -0.62;
  const ly = -0.22;
  const lz = 0.75;

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const dx = (px - cx) / radius;
      const dy = (py - cy) / radius;
      const r2 = dx * dx + dy * dy;
      if (r2 > 1.015) continue;

      const idx = (py * size + px) * 4;
      const edgeAlpha = r2 > 0.96 ? Math.max(0, 1 - (Math.sqrt(r2) - 0.98) / 0.028) : 1;
      const nz = Math.sqrt(Math.max(0, 1 - Math.min(1, r2)));

      // Spherical longitude/latitude distortion for realistic surface wrap
      const sx = Math.asin(Math.max(-1, Math.min(1, dx))) * 1.15;
      const sy = Math.asin(Math.max(-1, Math.min(1, dy))) * 1.15;

      // Base lunar regolith highland albedo
      const microNoise = fbm(sx * 5.8 + 11.4, sy * 5.8 + 4.7, 5);
      const fineGrain = fbm(sx * 16.5 + 3.1, sy * 16.5 + 9.2, 3);
      let albedo = 0.64 + (microNoise - 0.5) * 0.24 + (fineGrain - 0.5) * 0.12;

      // Dark basalt maria basins
      for (const m of LUNAR_MARIA) {
        const mx = dx - m.x;
        const my = dy - m.y;
        const cos = Math.cos(m.rot);
        const sin = Math.sin(m.rot);
        const rx = (mx * cos - my * sin) / m.rx;
        const ry = (mx * sin + my * cos) / m.ry;
        const dist = Math.sqrt(rx * rx + ry * ry) + (microNoise - 0.5) * 0.34;
        if (dist < 1) {
          const factor = (1 - dist) ** 1.35;
          albedo -= m.depth * factor;
        }
      }

      // Impact craters with illuminated rims and shadowed bowls
      let craterBumpX = 0;
      let craterBumpY = 0;
      for (const c of LUNAR_CRATERS) {
        const cdx = dx - c.x;
        const cdy = dy - c.y;
        const cd = Math.sqrt(cdx * cdx + cdy * cdy);
        if (cd < c.r * 2.4 && c.bright) {
          const ray = Math.max(0, 1 - cd / (c.r * 2.4));
          const angle = Math.atan2(cdy, cdx);
          const streak = 0.5 + 0.5 * Math.sin(angle * 7 + c.x * 20);
          albedo += ray * ray * 0.11 * (0.45 + 0.55 * streak);
        }
        if (cd < c.r * 1.25 && cd > 0.0001) {
          const normD = cd / c.r;
          if (normD < 0.85) {
            // Concave interior bowl
            const slope = normD * 0.55;
            craterBumpX -= (cdx / cd) * slope;
            craterBumpY -= (cdy / cd) * slope;
            albedo -= (1 - normD) * 0.08;
          } else {
            // Raised rim ridge
            const rim = 1 - Math.abs(normD - 1.0) / 0.25;
            craterBumpX += (cdx / cd) * rim * 0.5;
            craterBumpY += (cdy / cd) * rim * 0.5;
            albedo += rim * 0.09;
          }
        }
      }

      // Perturbed surface normal for crisp sunlit crater topography
      const nx = dx + craterBumpX * 0.45;
      const ny = dy + craterBumpY * 0.45;
      const nLen = Math.sqrt(nx * nx + ny * ny + nz * nz) || 1;
      const ndotl = (nx * lx + ny * ly + nz * lz) / nLen;

      // Lommel-Seeliger-inspired flat-ish lunar photometric response + gentle earthshine
      const lit = Math.max(0, ndotl);
      const diffuse = lit ** 0.72;
      const limb = nz ** 0.28;
      const earthshine = 0.055 * limb;
      const brightness = Math.min(
        1.08,
        Math.max(0, albedo * (diffuse * 1.18 + earthshine) * (0.72 + 0.28 * limb)),
      );

      // Cool pale lunar silver-stone tint with subtle bluish earthshine on the night side
      const r = Math.min(255, Math.round((brightness * 238 + earthshine * 18) * 1.0));
      const g = Math.min(255, Math.round((brightness * 241 + earthshine * 28) * 1.0));
      const b = Math.min(255, Math.round((brightness * 248 + earthshine * 52) * 1.0));

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round(edgeAlpha * 255);
    }
  }

  // Composite pixelated moon sphere on top of soft outer glow
  const temp = document.createElement("canvas");
  temp.width = size;
  temp.height = size;
  const tctx = temp.getContext("2d");
  if (tctx) {
    tctx.putImageData(img, 0, 0);
    ctx.drawImage(temp, 0, 0);
  }
}

function paintSun(ctx: CanvasRenderingContext2D, size: number) {
  ctx.clearRect(0, 0, size, size);
  const cx = size / 2;
  const cy = size / 2;
  const radius = size * 0.24;

  // Multi-layered realistic solar corona & atmospheric scatter
  const wideHalo = ctx.createRadialGradient(cx, cy, radius * 0.65, cx, cy, size * 0.5);
  wideHalo.addColorStop(0, "rgba(255, 245, 210, 0.92)");
  wideHalo.addColorStop(0.32, "rgba(255, 206, 112, 0.42)");
  wideHalo.addColorStop(0.62, "rgba(251, 146, 60, 0.14)");
  wideHalo.addColorStop(1, "rgba(251, 146, 60, 0)");
  ctx.fillStyle = wideHalo;
  ctx.fillRect(0, 0, size, size);

  // Delicate solar corona streamers (realistic equatorial solar wind rays)
  ctx.save();
  ctx.translate(cx, cy);
  for (let i = 0; i < 16; i += 1) {
    const angle = (i / 16) * Math.PI * 2 + 0.18;
    const rayLen = radius * (1.55 + hash2d(i, 7) * 0.65);
    const rayWidth = radius * (0.16 + hash2d(i, 19) * 0.12);
    ctx.save();
    ctx.rotate(angle);
    const rayGrad = ctx.createLinearGradient(radius * 0.8, 0, rayLen, 0);
    rayGrad.addColorStop(0, "rgba(255, 236, 179, 0.22)");
    rayGrad.addColorStop(0.55, "rgba(255, 196, 98, 0.06)");
    rayGrad.addColorStop(1, "rgba(255, 196, 98, 0)");
    ctx.fillStyle = rayGrad;
    ctx.beginPath();
    ctx.moveTo(radius * 0.75, -rayWidth * 0.5);
    ctx.lineTo(rayLen, 0);
    ctx.lineTo(radius * 0.75, rayWidth * 0.5);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  ctx.restore();

  // Photosphere with Eddington limb darkening & convection granulation
  const img = ctx.createImageData(size, size);
  const data = img.data;

  for (let py = 0; py < size; py += 1) {
    for (let px = 0; px < size; px += 1) {
      const dx = (px - cx) / radius;
      const dy = (py - cy) / radius;
      const r2 = dx * dx + dy * dy;
      if (r2 > 1.04) continue;

      const idx = (py * size + px) * 4;
      const dist = Math.sqrt(r2);
      const edgeAlpha = dist > 0.96 ? Math.max(0, 1 - (dist - 0.96) / 0.08) : 1;
      const mu = Math.sqrt(Math.max(0, 1 - Math.min(1, r2)));

      // Multi-octave solar plasma granulation
      const sx = Math.asin(Math.max(-1, Math.min(1, dx))) * 1.2;
      const sy = Math.asin(Math.max(-1, Math.min(1, dy))) * 1.2;
      const cells = fbm(sx * 9.5 + 2.3, sy * 9.5 + 7.1, 4);
      const fine = fbm(sx * 22 + 5.7, sy * 22 + 1.9, 3);
      const gran = (cells - 0.5) * 0.18 + (fine - 0.5) * 0.1;

      // Subtle active region / sunspot darkening
      const spotNoise = fbm(sx * 4.2 + 18.2, sy * 4.2 + 9.4, 3);
      const spot = spotNoise < 0.25 ? (0.25 - spotNoise) * 0.9 : 0;

      // Eddington limb darkening: white-hot core -> bright gold -> deep amber-orange rim
      const temp = Math.max(0, Math.min(1, mu ** 0.52 + gran - spot));

      const r = Math.min(255, Math.round(238 + temp * 17));
      const g = Math.min(255, Math.round(135 + temp * 116));
      const b = Math.min(255, Math.round(38 + temp ** 1.9 * 195));

      data[idx] = r;
      data[idx + 1] = g;
      data[idx + 2] = b;
      data[idx + 3] = Math.round(edgeAlpha * 255);
    }
  }

  const temp = document.createElement("canvas");
  temp.width = size;
  temp.height = size;
  const tctx = temp.getContext("2d");
  if (tctx) {
    tctx.putImageData(img, 0, 0);
    ctx.drawImage(temp, 0, 0);
  }
}

export function CelestialOrb({ mode, onToggle, interactive = true, className }: CelestialOrbProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const isDay = mode === "day";

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const cssSize = 136;
    const pixelSize = Math.round(cssSize * dpr);
    canvas.width = pixelSize;
    canvas.height = pixelSize;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    if (isDay) {
      paintSun(ctx, pixelSize);
    } else {
      paintMoon(ctx, pixelSize);
    }
  }, [isDay]);

  const orbCanvas = (
    <canvas
      ref={canvasRef}
      style={{ width: 136, height: 136 }}
      className="block select-none transition-transform duration-300 ease-out group-hover:scale-105"
    />
  );

  if (!interactive || !onToggle) {
    return (
      <div aria-hidden="true" className={cn("pointer-events-none select-none", className)}>
        {orbCanvas}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDay ? "Switch to night mode (Moon)" : "Switch to day mode (Sun)"}
      title={isDay ? "Click the Sun to switch to Night" : "Click the Moon to switch to Day"}
      className={cn(
        "group relative flex cursor-pointer flex-col items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-white",
        className,
      )}
    >
      {orbCanvas}
      <span className="pointer-events-none -mt-3 font-mono text-[10px] tracking-[0.16em] text-white/0 uppercase transition-colors duration-200 group-hover:text-white/75 group-focus-visible:text-white/80">
        {isDay ? "Night" : "Day"}
      </span>
    </button>
  );
}
