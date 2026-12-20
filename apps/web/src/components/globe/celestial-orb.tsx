"use client";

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
    <div className="relative size-36 sm:size-44">
      <AnimatePresence mode="wait" initial={false}>
        {isDay ? (
          <motion.div
            key="sun"
            initial={{ opacity: 0, scale: 0.9, rotate: -6 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.9, rotate: 6 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="relative size-full"
          >
            {/* Subtle outer solar scatter */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute -inset-6 rounded-full bg-[radial-gradient(circle,rgba(255,228,162,0.34)_0%,rgba(255,196,105,0.1)_48%,transparent_72%)]"
            />
            <Image
              src="/celestial/sun.webp"
              alt=""
              width={512}
              height={512}
              priority
              unoptimized
              draggable={false}
              className="relative size-full select-none object-contain transition-transform duration-300 ease-out group-hover:scale-105"
            />
          </motion.div>
        ) : (
          <motion.div
            key="moon"
            initial={{ opacity: 0, scale: 0.9, rotate: 6 }}
            animate={{ opacity: 1, scale: 1, rotate: 0 }}
            exit={{ opacity: 0, scale: 0.9, rotate: -6 }}
            transition={{ duration: 0.35, ease: "easeOut" }}
            className="relative size-full"
          >
            {/* Delicate silver-blue lunar halo */}
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-4 rounded-full bg-[radial-gradient(circle,rgba(210,224,248,0.28)_0%,rgba(164,192,235,0.1)_52%,transparent_76%)]"
            />
            <Image
              src="/celestial/moon.webp"
              alt=""
              width={512}
              height={512}
              priority
              unoptimized
              draggable={false}
              className="relative size-full select-none object-contain drop-shadow-[0_0_24px_rgba(196,214,244,0.28)] transition-transform duration-300 ease-out group-hover:scale-105"
            />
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
      title={isDay ? "Click the Sun to switch to Night" : "Click the Moon to switch to Day"}
      className={cn(
        "group relative flex cursor-pointer flex-col items-center rounded-full focus-visible:outline-2 focus-visible:outline-offset-4",
        isDay ? "focus-visible:outline-[#141413]" : "focus-visible:outline-white",
        className,
      )}
    >
      {visual}
      <span
        className={cn(
          "pointer-events-none -mt-4 font-mono text-[10px] tracking-[0.16em] uppercase transition-colors duration-200",
          isDay
            ? "text-[#141413]/0 group-hover:text-[#141413]/75 group-focus-visible:text-[#141413]/85"
            : "text-white/0 group-hover:text-white/80 group-focus-visible:text-white/85",
        )}
      >
        {isDay ? "Night" : "Day"}
      </span>
    </button>
  );
}
