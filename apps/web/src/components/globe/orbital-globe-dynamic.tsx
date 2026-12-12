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
        theme === "light" ? "bg-[#091529]" : "bg-[#04060b]",
        className,
      )}
    >
      <Starfield density={theme === "light" ? 90 : 220} />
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

export function OrbitalGlobeDynamic(props: OrbitalGlobeProps) {
  return <DynamicOrbitalGlobe {...props} />;
}
