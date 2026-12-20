"use client";

import { Moon, Sun } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import Image from "next/image";
import type { MouseEvent } from "react";
import { cn } from "@/lib/utils";

interface CelestialOrbProps {
  mode: "day" | "night";
  onToggle?: (event: MouseEvent<HTMLButtonElement>) => void;
  interactive?: boolean;
  className?: string;
}

export function CelestialOrb({ mode, onToggle, interactive = true, className }: CelestialOrbProps) {
  const isDay = mode === "day";

  const visual = (
    <div className="relative size-[78px] sm:size-[90px]">
      {/* Precision orbital reticle ring — appears smoothly on hover/focus */}
      {interactive ? (
        <div
          aria-hidden="true"
          className={cn(
            "pointer-events-none absolute -inset-3 rounded-full border transition-all duration-300 ease-[cubic-bezier(0.22,1,0.36,1)]",
            "scale-95 opacity-0 group-hover:scale-100 group-hover:opacity-100 group-focus-visible:scale-100 group-focus-visible:opacity-100",
            isDay ? "border-[#8c6220]/30" : "border-[#c8daf8]/25",
          )}
        >
          <span
            className={cn(
              "absolute -top-[2.5px] left-1/2 size-[5px] -translate-x-1/2 rounded-full",
              isDay ? "bg-[#b87c1e]/75" : "bg-[#dbeafe]/80",
            )}
          />
        </div>
      ) : null}

      <AnimatePresence mode="wait" initial={false}>
        {isDay ? (
          <motion.div
            key="sun"
            initial={{ opacity: 0, scale: 0.84, rotate: -18 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.84, rotate: 18 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="relative size-full"
          >
            {/* Wide atmospheric solar scatter — pure optical luminance, zero muddy halo */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-12 rounded-full bg-[radial-gradient(circle,rgba(255,236,178,0.58)_0%,rgba(255,212,118,0.28)_34%,rgba(255,192,84,0.09)_58%,transparent_76%)] transition-transform duration-500 ease-out group-hover:scale-110"
            />
            {/* Delicate rotating optical corona shimmer */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-5 animate-[spin_90s_linear_infinite] rounded-full opacity-45 [background:conic-gradient(from_0deg,rgba(255,244,205,0.45)_0deg,transparent_28deg,rgba(255,226,148,0.35)_64deg,transparent_108deg,rgba(255,246,214,0.42)_156deg,transparent_196deg,rgba(255,224,142,0.38)_248deg,transparent_296deg,rgba(255,244,205,0.45)_360deg)] [mask-image:radial-gradient(circle,black_38%,transparent_72%)]"
            />
            {/* Tight luminous inner solar corona */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-2.5 rounded-full bg-[radial-gradient(circle,rgba(255,252,235,0.92)_38%,rgba(255,224,132,0.52)_64%,transparent_80%)]"
            />
            {/* Photorealistic solar photosphere sphere */}
            <div className="relative size-full overflow-hidden rounded-full shadow-[0_0_24px_rgba(255,214,106,0.75),0_0_56px_rgba(255,188,70,0.38)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06] group-active:scale-[0.97]">
              <Image
                src="/celestial/sun.webp"
                alt=""
                width={512}
                height={512}
                priority
                unoptimized
                draggable={false}
                className="size-full scale-[1.04] select-none object-cover saturate-[1.12]"
              />
              {/* Radiant solar limb bloom — eliminates any flat cutout feel */}
              <div
                aria-hidden="true"
                className="pointer-events-none absolute inset-0 rounded-full shadow-[inset_0_0_10px_rgba(255,253,242,0.92),inset_0_0_24px_rgba(255,218,128,0.42)]"
              />
            </div>
          </motion.div>
        ) : (
          <motion.div
            key="moon"
            initial={{ opacity: 0, scale: 0.84, rotate: 18 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.84, rotate: -18 }}
            transition={{ duration: 0.36, ease: [0.22, 1, 0.36, 1] }}
            className="relative size-full"
          >
            {/* Whisper-subtle directional moonlight sheen only on the sunlit upper-left side */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle_at_30%_34%,rgba(214,228,255,0.16)_0%,rgba(164,192,240,0.05)_38%,transparent_66%)] transition-transform duration-500 ease-out group-hover:scale-105"
            />
            {/* Photorealistic 3D phase-lit lunar sphere floating cleanly in space */}
            <div className="relative size-full overflow-hidden rounded-full drop-shadow-[-4px_-2px_14px_rgba(205,222,250,0.18)] transition-transform duration-300 ease-[cubic-bezier(0.22,1,0.36,1)] group-hover:scale-[1.06] group-active:scale-[0.97]">
              <Image
                src="/celestial/moon.webp"
                alt=""
                width={512}
                height={512}
                priority
                unoptimized
                draggable={false}
                className="size-full scale-[1.02] select-none object-cover"
              />
            </div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  );

  if (!interactive || !onToggle) {
    return (
      <div aria-hidden="true" className={cn("pointer-events-none select-none", className)}>
        {visual}
      </div>
    );
  }

  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={isDay ? "Switch to night mode (Moon)" : "Switch to day mode (Sun)"}
      title={isDay ? "Switch to Night mode" : "Switch to Day mode"}
      className={cn(
        "group relative flex cursor-pointer flex-col items-center rounded-full p-1 focus-visible:outline-2 focus-visible:outline-offset-6",
        isDay ? "focus-visible:outline-[#1f2328]" : "focus-visible:outline-[#f0f6fc]",
        className,
      )}
    >
      {visual}
      <span
        className={cn(
          "pointer-events-none mt-2.5 inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 font-mono text-[10px] font-medium tracking-[0.06em] uppercase backdrop-blur-sm transition-all duration-200 ease-out",
          "translate-y-1 opacity-0 group-hover:translate-y-0 group-hover:opacity-100 group-focus-visible:translate-y-0 group-focus-visible:opacity-100",
          isDay
            ? "border-[#1f2328]/15 bg-white/85 text-[#1f2328]"
            : "border-white/15 bg-[#0d1117]/85 text-[#f0f6fc]",
        )}
      >
        {isDay ? (
          <>
            <Moon className="size-2.5" aria-hidden="true" />
            Night
          </>
        ) : (
          <>
            <Sun className="size-2.5" aria-hidden="true" />
            Day
          </>
        )}
      </span>
    </button>
  );
}
