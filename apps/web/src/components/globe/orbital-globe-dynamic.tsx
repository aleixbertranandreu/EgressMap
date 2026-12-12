"use client";

import dynamic from "next/dynamic";
import type { OrbitalGlobeProps } from "@/components/globe/orbital-globe";
import { Starfield } from "@/components/globe/starfield";
import { useTheme } from "@/components/providers/theme-provider";
import { cn } from "@/lib/utils";

function GlobePlaceholder({ className }: { className?: string }) {
  const { theme } = useTheme();
  return (
    <div
      className={cn(
        "relative flex items-center justify-center overflow-hidden",
        theme === "light" ? "bg-[#dde8f4]" : "bg-[#05070c]",
        className,
      )}
    >
      {theme === "dark" ? <Starfield /> : null}
      <div className="relative z-10 text-center">
        <div
          className={cn(
            "mx-auto size-16 animate-pulse rounded-full border",
            theme === "light" ? "border-[#141413]/15" : "border-white/15",
          )}
        />
      </div>
    </div>
  );
}

const DynamicOrbitalGlobe = dynamic<OrbitalGlobeProps>(
  () => import("@/components/globe/orbital-globe").then((mod) => mod.OrbitalGlobe),
  {
    ssr: false,
    loading: () => <GlobePlaceholder className="size-full" />,
  },
);

export function OrbitalGlobeDynamic(props: OrbitalGlobeProps) {
  return <DynamicOrbitalGlobe {...props} />;
}
