"use client";

import dynamic from "next/dynamic";
import { memo } from "react";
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
        theme === "light" ? "bg-[#c8d4e0]" : "bg-[#050811]",
        className,
      )}
    >
      <Starfield
        density={260}
        deepSpace={theme !== "light"}
        className={theme === "light" ? "opacity-45" : "opacity-100"}
      />
      <div className="relative z-10 text-center">
        <div className="mx-auto size-16 animate-pulse rounded-full border border-white/15" />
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

export const OrbitalGlobeDynamic = memo(function OrbitalGlobeDynamic(props: OrbitalGlobeProps) {
  return <DynamicOrbitalGlobe {...props} />;
});
