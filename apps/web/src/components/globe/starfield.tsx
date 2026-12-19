"use client";

import { memo, useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface Star {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  driftX: number;
  driftY: number;
  color: string;
  hasSpike: boolean;
  layer: 0 | 1 | 2;
}

interface Meteor {
  x: number;
  y: number;
  vx: number;
  vy: number;
  length: number;
  life: number;
  maxLife: number;
}

// Real stellar spectral tints (O/B blue-white, A white, F/G pale gold, K warm amber)
const STAR_COLORS = ["#f8fafc", "#e2eeff", "#c9dfff", "#fff7e6", "#ffe4be", "#d7e6ff"] as const;

interface StarfieldProps {
  density?: number;
  deepSpace?: boolean;
  paused?: boolean;
  className?: string;
}

export const Starfield = memo(function Starfield({
  density = 260,
  deepSpace = true,
  paused = false,
  className,
}: StarfieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const deepSpaceRef = useRef(deepSpace);
  deepSpaceRef.current = deepSpace;
  const pausedRef = useRef(paused);
  pausedRef.current = paused;

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let stars: Star[] = [];
    let nebulaCanvas: HTMLCanvasElement | null = null;
    let meteor: Meteor | null = null;
    let nextMeteorAt = performance.now() + 3800;
    let frameId = 0;
    let lastTime = performance.now();

    function buildNebulaBackdrop() {
      const off = document.createElement("canvas");
      off.width = Math.max(1, Math.floor(width));
      off.height = Math.max(1, Math.floor(height));
      const octx = off.getContext("2d");
      if (!octx) return;

      // Subtle diagonal Milky Way galactic band (natural astronomical indigo-silver, zero neon)
      octx.save();
      octx.translate(width * 0.45, height * 0.38);
      octx.rotate(-0.42);

      const band = octx.createLinearGradient(0, -height * 0.34, 0, height * 0.34);
      band.addColorStop(0, "rgba(110, 146, 206, 0)");
      band.addColorStop(0.32, "rgba(118, 154, 214, 0.045)");
      band.addColorStop(0.5, "rgba(168, 194, 232, 0.075)");
      band.addColorStop(0.68, "rgba(118, 154, 214, 0.04)");
      band.addColorStop(1, "rgba(110, 146, 206, 0)");
      octx.fillStyle = band;
      octx.fillRect(-width, -height * 0.34, width * 2, height * 0.68);
      octx.restore();

      // Soft star-cloud pockets along the galactic plane
      const clouds: ReadonlyArray<{ x: number; y: number; r: number; color: string }> = [
        { x: 0.2, y: 0.24, r: 0.28, color: "rgba(130, 168, 224, 0.065)" },
        { x: 0.56, y: 0.18, r: 0.24, color: "rgba(196, 212, 238, 0.05)" },
        { x: 0.8, y: 0.3, r: 0.26, color: "rgba(148, 174, 220, 0.055)" },
        { x: 0.34, y: 0.46, r: 0.22, color: "rgba(218, 198, 174, 0.032)" },
      ];

      for (const c of clouds) {
        const rx = width * c.x;
        const ry = height * c.y;
        const rr = Math.max(width, height) * c.r;
        const grad = octx.createRadialGradient(rx, ry, 0, rx, ry, rr);
        grad.addColorStop(0, c.color);
        grad.addColorStop(0.55, c.color.replace(/[\d.]+\)$/, "0.015)"));
        grad.addColorStop(1, "rgba(0,0,0,0)");
        octx.fillStyle = grad;
        octx.fillRect(0, 0, width, height);
      }

      // Fine distant galactic stardust speckles baked once into the offscreen layer
      let seed = 987654;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };
      const dustCount = Math.min(480, Math.round((width * height) / 4200));
      for (let i = 0; i < dustCount; i += 1) {
        const u = rand();
        const spread = (rand() - 0.5 + (rand() - 0.5)) * 0.26;
        const dx = u * width;
        const dy = height * (0.58 - u * 0.46 + spread);
        octx.fillStyle = i % 5 === 0 ? "rgba(255, 240, 216, 0.22)" : "rgba(214, 230, 252, 0.2)";
        octx.fillRect(dx, dy, 1, 1);
      }

      nebulaCanvas = off;
    }

    function seedStars() {
      const count = Math.max(160, Math.round((width * height) / 4800) + Math.round(density * 0.55));
      const nextStars: Star[] = [];
      let seed = 133791;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };

      for (let i = 0; i < count; i += 1) {
        const roll = rand();
        const layer: 0 | 1 | 2 = roll > 0.92 ? 2 : roll > 0.65 ? 1 : 0;
        const radius =
          layer === 2
            ? 1.35 + rand() * 0.55
            : layer === 1
              ? 0.85 + rand() * 0.35
              : 0.45 + rand() * 0.35;
        const speedMul = layer === 2 ? 1.8 : layer === 1 ? 1.0 : 0.45;
        const colorIndex = Math.floor(rand() * STAR_COLORS.length);

        nextStars.push({
          x: rand() * width,
          y: rand() * height,
          radius,
          baseAlpha: layer === 2 ? 0.65 + rand() * 0.32 : 0.2 + rand() * 0.55,
          twinkleSpeed: 0.00045 + rand() * 0.0011,
          twinklePhase: rand() * Math.PI * 2,
          driftX: (0.003 + rand() * 0.005) * speedMul,
          driftY: (rand() - 0.5) * 0.0012 * speedMul,
          color: STAR_COLORS[colorIndex] ?? "#f8fafc",
          hasSpike: layer === 2 && rand() > 0.62,
          layer,
        });
      }
      stars = nextStars;
    }

    function spawnMeteor(): Meteor {
      const startX = width * (0.14 + Math.random() * 0.68);
      const startY = height * (0.04 + Math.random() * 0.34);
      const angle = 0.34 + Math.random() * 0.34;
      const speed = 520 + Math.random() * 260;
      return {
        x: startX,
        y: startY,
        vx: Math.cos(angle) * speed,
        vy: Math.sin(angle) * speed,
        length: 70 + Math.random() * 55,
        life: 0,
        maxLife: 0.65 + Math.random() * 0.35,
      };
    }

    function resize() {
      if (!canvas || !ctx) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const rect = canvas.getBoundingClientRect();
      width = rect.width;
      height = rect.height;
      canvas.width = Math.max(1, Math.floor(width * dpr));
      canvas.height = Math.max(1, Math.floor(height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      buildNebulaBackdrop();
      seedStars();
    }

    function draw(now: number) {
      if (!ctx) return;
      if (pausedRef.current) {
        lastTime = now;
        if (!reducedMotion) {
          frameId = window.requestAnimationFrame(draw);
        }
        return;
      }
      const dt = Math.min((now - lastTime) / 1000, 0.1);
      lastTime = now;
      const isNightSpace = deepSpaceRef.current;

      ctx.clearRect(0, 0, width, height);

      if (isNightSpace && nebulaCanvas) {
        ctx.drawImage(nebulaCanvas, 0, 0, width, height);
      }

      for (const star of stars) {
        // In daylight sky, only keep the brightest upper-zenith stars faintly visible
        if (!isNightSpace && (star.layer === 0 || star.y > height * 0.55)) continue;

        const twinkle = reducedMotion
          ? 1
          : 0.62 + 0.38 * Math.sin(now * star.twinkleSpeed + star.twinklePhase);
        const alpha = star.baseAlpha * twinkle * (isNightSpace ? 1 : 0.45);

        if (!reducedMotion) {
          star.x = (star.x + star.driftX + width) % width;
          star.y = (star.y + star.driftY + height) % height;
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = star.color;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fill();

        // Subtle astronomical 4-point diffraction cross on rare brightest stars at night
        if (isNightSpace && star.hasSpike) {
          const spikeLen = star.radius * 4.2;
          ctx.globalAlpha = alpha * 0.38;
          ctx.strokeStyle = star.color;
          ctx.lineWidth = 0.65;
          ctx.beginPath();
          ctx.moveTo(star.x - spikeLen, star.y);
          ctx.lineTo(star.x + spikeLen, star.y);
          ctx.moveTo(star.x, star.y - spikeLen);
          ctx.lineTo(star.x, star.y + spikeLen);
          ctx.stroke();
        }
      }

      // Rare, serene shooting star across deep night sky
      if (isNightSpace && !reducedMotion) {
        if (!meteor && now >= nextMeteorAt) {
          meteor = spawnMeteor();
        }
        if (meteor) {
          meteor.life += dt;
          meteor.x += meteor.vx * dt;
          meteor.y += meteor.vy * dt;

          const progress = meteor.life / meteor.maxLife;
          if (progress >= 1) {
            meteor = null;
            nextMeteorAt = now + 5500 + Math.random() * 6500;
          } else {
            const fade = Math.sin(progress * Math.PI);
            const speed = Math.hypot(meteor.vx, meteor.vy) || 1;
            const tailX = meteor.x - (meteor.vx / speed) * meteor.length;
            const tailY = meteor.y - (meteor.vy / speed) * meteor.length;

            const grad = ctx.createLinearGradient(meteor.x, meteor.y, tailX, tailY);
            grad.addColorStop(0, `rgba(248, 250, 252, ${0.85 * fade})`);
            grad.addColorStop(0.35, `rgba(196, 220, 255, ${0.35 * fade})`);
            grad.addColorStop(1, "rgba(196, 220, 255, 0)");

            ctx.globalAlpha = 1;
            ctx.strokeStyle = grad;
            ctx.lineWidth = 1.25;
            ctx.lineCap = "round";
            ctx.beginPath();
            ctx.moveTo(meteor.x, meteor.y);
            ctx.lineTo(tailX, tailY);
            ctx.stroke();
          }
        }
      } else {
        meteor = null;
      }

      ctx.globalAlpha = 1;

      if (!reducedMotion) {
        frameId = window.requestAnimationFrame(draw);
      }
    }

    resize();
    frameId = window.requestAnimationFrame(draw);

    const observer = new ResizeObserver(() => {
      resize();
      if (reducedMotion) {
        draw(0);
      }
    });
    observer.observe(canvas);

    return () => {
      window.cancelAnimationFrame(frameId);
      observer.disconnect();
    };
  }, [density]);

  return (
    <canvas
      ref={canvasRef}
      className={cn(
        "pointer-events-none absolute inset-0 size-full transition-opacity duration-500",
        className,
      )}
    />
  );
});
