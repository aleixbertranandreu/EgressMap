"use client";

import dynamic from "next/dynamic";
import type { OrbitalGlobeProps } from "@/components/globe/orbital-globe";
import { Starfield } from "@/components/globe/starfield";
import { cn } from "@/lib/utils";

const OrbitalGlobeImpl = dynamic(
  () => import("@/components/globe/orbital-globe").then((mod) => mod.OrbitalGlobe),
  {
    ssr: false,
    loading: () => (
      <div className="relative flex size-full min-h-[360px] items-center justify-center overflow-hidden bg-canvas">
        <Starfield />
        <p className="relative z-10 font-mono text-xs tracking-[0.12em] text-muted uppercase">
          Initializing orbital telemetry…
        </p>
      </div>
    ),
  },
);

export function OrbitalGlobeDynamic(props: OrbitalGlobeProps) {
  return (
    <div className={cn("relative size-full", props.className)}>
      <OrbitalGlobeImpl {...props} className="size-full" />
    </div>
  );
}
