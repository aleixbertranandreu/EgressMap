"use client";

import { useEffect, useRef } from "react";
import { cn } from "@/lib/utils";

interface Star {
  x: number;
  y: number;
  radius: number;
  baseAlpha: number;
  twinkleSpeed: number;
  twinklePhase: number;
  driftX: number;
  color: string;
}

const STAR_COLORS = ["#f8fafc", "#e6effc", "#dce8ff", "#fff5e6", "#cbd9f0"] as const;

interface StarfieldProps {
  density?: number;
  className?: string;
}

export function Starfield({ density = 260, className }: StarfieldProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let width = 0;
    let height = 0;
    let stars: Star[] = [];
    let frameId = 0;

    function seedStars() {
      const count = Math.max(120, Math.round((width * height) / 6200) + Math.round(density * 0.4));
      const nextStars: Star[] = [];
      let seed = 133791;
      const rand = () => {
        seed = (seed * 1664525 + 1013904223) % 4294967296;
        return seed / 4294967296;
      };

      for (let i = 0; i < count; i++) {
        const sizeRoll = rand();
        const radius = sizeRoll > 0.96 ? 1.55 : sizeRoll > 0.8 ? 1.05 : 0.65;
        const colorIndex = Math.floor(rand() * STAR_COLORS.length);
        nextStars.push({
          x: rand() * width,
          y: rand() * height,
          radius,
          baseAlpha: 0.22 + rand() * 0.65,
          twinkleSpeed: 0.00035 + rand() * 0.00085,
          twinklePhase: rand() * Math.PI * 2,
          driftX: 0.002 + rand() * 0.004,
          color: STAR_COLORS[colorIndex] ?? "#f8fafc",
        });
      }
      stars = nextStars;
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
      seedStars();
    }

    function draw(now: number) {
      if (!ctx) return;
      ctx.clearRect(0, 0, width, height);

      // Subtle astronomical depth gradient (natural deep midnight — no neon)
      const bg = ctx.createRadialGradient(
        width * 0.5,
        height * 0.48,
        Math.min(width, height) * 0.05,
        width * 0.5,
        height * 0.5,
        Math.max(width, height) * 0.85,
      );
      bg.addColorStop(0, "#091224");
      bg.addColorStop(0.45, "#050914");
      bg.addColorStop(1, "#020408");
      ctx.fillStyle = bg;
      ctx.fillRect(0, 0, width, height);

      for (const star of stars) {
        const twinkle = reducedMotion
          ? 1
          : 0.65 + 0.35 * Math.sin(now * star.twinkleSpeed + star.twinklePhase);
        const alpha = star.baseAlpha * twinkle;

        if (!reducedMotion) {
          star.x = (star.x + star.driftX) % width;
        }

        ctx.globalAlpha = alpha;
        ctx.fillStyle = star.color;
        ctx.beginPath();
        ctx.arc(star.x, star.y, star.radius, 0, Math.PI * 2);
        ctx.fill();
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
      className={cn("pointer-events-none absolute inset-0 size-full", className)}
    />
  );
}
