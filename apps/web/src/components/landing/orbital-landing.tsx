"use client";

import { ArrowRight, Pause, Play, Sparkles } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useMemo, useRef, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { useTheme } from "@/components/providers/theme-provider";
import { GradeBadge } from "@/components/ui/grade-scale";
import { useAnalyticsDomains, useDomainDossier } from "@/lib/api/hooks";
import { cn } from "@/lib/utils";

function normalizeDomain(raw: string): string | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
    const parsed = new URL(withProtocol);
    if (!parsed.hostname?.includes(".")) return null;
    return parsed.hostname.toLowerCase();
  } catch {
    return null;
  }
}

function formatCoord(value: number, pos: string, neg: string): string {
  const dir = value >= 0 ? pos : neg;
  return `${Math.abs(value).toFixed(1)}° ${dir}`;
}

const LANDING_CENTER: [number, number] = [8, 34];

export function OrbitalLanding() {
  const router = useRouter();
  const { theme } = useTheme();
  const isDay = theme === "light";

  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [orbiting, setOrbiting] = useState(true);
  const [showArcs, setShowArcs] = useState(false);
  const coordsElRef = useRef<HTMLDivElement | null>(null);

  // Update the live coordinate readout directly via DOM ref so Earth orbiting causes 0 React re-renders
  const handleCenterChange = useCallback((next: [number, number]) => {
    if (coordsElRef.current) {
      coordsElRef.current.textContent = `${formatCoord(next[1], "N", "S")} · ${formatCoord(next[0], "E", "W")}`;
    }
  }, []);

  const ranked = useAnalyticsDomains(8).data?.filter((row) => row.grade !== null) ?? [];
  const samples = ranked.slice(0, 4);
  const flowDomain = showArcs ? (ranked[0]?.domain ?? null) : null;
  const flowDossier = useDomainDossier(flowDomain).data;
  const sampleArcs = useMemo(
    () => flowDossier?.arcs.filter((arc) => arc.phase === "pre_consent") ?? [],
    [flowDossier],
  );

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const domain = normalizeDomain(query);
    if (!domain) {
      setError("Enter a domain like udl.cat or https://elperiodico.com");
      return;
    }
    setError(null);
    router.push(`/domains/${encodeURIComponent(domain)}`);
  }

  return (
    <main
      className={cn(
        "relative h-dvh w-full overflow-hidden transition-colors duration-500",
        isDay ? "bg-[#c8d4e0] text-[#141413]" : "bg-[#050811] text-[#f4f5f7]",
      )}
    >
      {/* Fullscreen realistic Earth — click the Sun or Moon in space to switch Day <-> Night */}
      <OrbitalGlobeDynamic
        arcs={sampleArcs}
        initialCenter={LANDING_CENTER}
        initialZoom={2.35}
        viewportPaddingBottom={225}
        autoRotate={orbiting}
        orbitSpeedDegPerSec={0.8}
        showCelestialBody
        interactiveCelestial
        showAttribution={false}
        onCenterChange={handleCenterChange}
        className="absolute inset-0 size-full"
      />

      {/* Calm bottom horizon fade — soft muted daylight mist in Day, deep space in Night */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[38vh] transition-opacity duration-500",
          "bg-gradient-to-t from-[#e4e6e3]/95 via-[#d8dfe6]/58 to-transparent",
          isDay ? "opacity-100" : "opacity-0",
        )}
      />
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[38vh] transition-opacity duration-500",
          "bg-gradient-to-t from-[#050811]/92 via-[#070d1b]/46 to-transparent",
          isDay ? "opacity-0" : "opacity-100",
        )}
      />

      {/* Whisper-quiet orbital controls (bottom-left) */}
      <div className="absolute bottom-6 left-6 z-20 hidden items-center gap-4 sm:flex">
        <button
          type="button"
          onClick={() => setOrbiting((prev) => !prev)}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
            isDay
              ? "text-[#4a4e57] hover:text-[#141413] focus-visible:outline-[#141413]"
              : "text-white/60 hover:text-white focus-visible:outline-white",
          )}
        >
          {orbiting ? <Pause className="size-3" /> : <Play className="size-3" />}
          {orbiting ? "Orbiting" : "Paused"}
        </button>

        <button
          type="button"
          hidden={ranked.length === 0}
          onClick={() => setShowArcs((prev) => !prev)}
          className={cn(
            "inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2",
            isDay
              ? "text-[#4a4e57] hover:text-[#141413] focus-visible:outline-[#141413]"
              : "text-white/60 hover:text-white focus-visible:outline-white",
          )}
        >
          <Sparkles className="size-3" />
          {showArcs ? "Hide flows" : `Reveal flows${ranked[0] ? ` · ${ranked[0].domain}` : ""}`}
        </button>
      </div>

      {/* Live orbital telemetry coordinates (bottom-right) */}
      <div
        ref={coordsElRef}
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute right-6 bottom-6 z-20 hidden font-mono text-[11px] tabular-nums sm:block",
          isDay ? "text-[#4f545e]" : "text-white/55",
        )}
      >
        {formatCoord(LANDING_CENTER[1], "N", "S")} · {formatCoord(LANDING_CENTER[0], "E", "W")}
      </div>

      {/* Calm, minimalist focal content */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto flex max-w-[660px] flex-col items-center px-6 pb-10 text-center sm:pb-14"
      >
        <p
          className={cn(
            "font-mono text-[10.5px] tracking-[0.2em] uppercase",
            isDay ? "text-[#4c515c]" : "text-white/60",
          )}
        >
          European Data Sovereignty Observatory
        </p>

        <h1
          className={cn(
            "mt-2 font-sans text-[clamp(1.9rem,4.2vw,3rem)] leading-[1.08] font-medium tracking-[-0.035em]",
            isDay ? "text-[#141413]" : "text-white",
          )}
        >
          See where Europe&rsquo;s web data travels.
        </h1>

        <p
          className={cn(
            "mt-2.5 max-w-[470px] text-[13.5px]",
            isDay ? "text-[#383c44]" : "text-white/70",
          )}
        >
          Physical server location via RIPEstat. Legal corporate parent via GLEIF. Measured before
          consent and after Reject All.
        </p>

        <form
          onSubmit={handleSubmit}
          className="pointer-events-auto mt-5 w-full max-w-[490px]"
          noValidate
        >
          <div
            className={cn(
              "flex items-center gap-2 rounded-full border p-1.5 pl-4 backdrop-blur-md transition-colors",
              isDay
                ? "border-[#141413]/18 bg-[#f7f6f2]/82 focus-within:border-[#141413]/45"
                : "border-white/20 bg-[#0b1222]/78 focus-within:border-white/40",
            )}
          >
            <label htmlFor="orbital-domain-input" className="sr-only">
              Domain to inspect
            </label>
            <input
              id="orbital-domain-input"
              type="text"
              value={query}
              onChange={(event) => {
                setQuery(event.target.value);
                if (error) setError(null);
              }}
              placeholder="Trace a domain (e.g. udl.cat)"
              autoComplete="url"
              spellCheck={false}
              aria-invalid={error ? "true" : "false"}
              className={cn(
                "w-full bg-transparent font-mono text-[13px] focus:outline-none",
                isDay
                  ? "text-[#141413] placeholder:text-[#636770]"
                  : "text-white placeholder:text-white/50",
              )}
            />
            <button
              type="submit"
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2",
                isDay
                  ? "bg-[#141413] text-[#f7f6f2] focus-visible:outline-[#141413]"
                  : "bg-white text-[#08101e] focus-visible:outline-white",
              )}
            >
              Trace
              <ArrowRight className="size-3.5" />
            </button>
          </div>

          {error ? (
            <p role="alert" className="mt-2.5 font-mono text-[11px] text-crimson-ink">
              {error}
            </p>
          ) : (
            <div className="mt-3.5 flex flex-wrap items-center justify-center gap-x-4 gap-y-1.5 text-xs">
              {samples.map((sample) =>
                sample.grade ? (
                  <Link
                    key={sample.domain}
                    href={`/domains/${sample.domain}`}
                    className={cn(
                      "inline-flex items-center gap-1.5 font-mono text-[11.5px] transition-colors",
                      isDay
                        ? "text-[#42464f] hover:text-[#141413]"
                        : "text-white/65 hover:text-white",
                    )}
                  >
                    <GradeBadge grade={sample.grade} className="text-[11px]" />
                    <span>{sample.domain}</span>
                  </Link>
                ) : null,
              )}
            </div>
          )}
        </form>
      </motion.section>
    </main>
  );
}
