"use client";

import { ArrowRight, Moon, Pause, Play, Sparkles, Sun } from "lucide-react";
import { motion } from "motion/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useCallback, useMemo, useState } from "react";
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

export function OrbitalLanding() {
  const router = useRouter();
  const { theme, toggleTheme } = useTheme();
  const isDay = theme === "light";

  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [orbiting, setOrbiting] = useState(true);
  const [showArcs, setShowArcs] = useState(false);
  const [coords, setCoords] = useState<[number, number]>([8, 34]);

  const handleCenterChange = useCallback((next: [number, number]) => {
    setCoords(next);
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
    <main className="relative h-dvh w-full overflow-hidden bg-canvas">
      {/* Fullscreen realistic Earth — Sunlit Day (Esri) vs. City-Lights Night (NASA Black Marble) */}
      <OrbitalGlobeDynamic
        arcs={sampleArcs}
        initialCenter={[8, 34]}
        initialZoom={1.5}
        autoRotate={orbiting}
        orbitSpeedDegPerSec={0.8}
        showCelestialBody
        onCenterChange={handleCenterChange}
        className="absolute inset-0 size-full"
      />

      {/* Soft bottom horizon fade matching Day or Night sky */}
      <div
        aria-hidden="true"
        className={cn(
          "pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[42vh] transition-colors duration-500",
          isDay
            ? "bg-gradient-to-t from-[#f6f5f0]/95 via-[#f6f5f0]/50 to-transparent"
            : "bg-gradient-to-t from-[#05070c]/92 via-[#05070c]/42 to-transparent",
        )}
      />

      {/* Whisper-quiet orbital & Sun/Moon controls (bottom-left) */}
      <div className="absolute bottom-6 left-6 z-20 hidden items-center gap-4 sm:flex">
        <button
          type="button"
          onClick={() => setOrbiting((prev) => !prev)}
          className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {orbiting ? <Pause className="size-3" /> : <Play className="size-3" />}
          {orbiting ? "Orbiting" : "Paused"}
        </button>

        <button
          type="button"
          onClick={toggleTheme}
          className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {isDay ? <Moon className="size-3" /> : <Sun className="size-3" />}
          {isDay ? "Night · Moon" : "Day · Sun"}
        </button>

        <button
          type="button"
          hidden={ranked.length === 0}
          onClick={() => setShowArcs((prev) => !prev)}
          className="inline-flex cursor-pointer items-center gap-1.5 font-mono text-[11px] text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <Sparkles className="size-3" />
          {showArcs ? "Hide flows" : `Reveal flows${ranked[0] ? ` · ${ranked[0].domain}` : ""}`}
        </button>
      </div>

      {/* Live orbital telemetry coordinates (bottom-right) */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute right-6 bottom-6 z-20 hidden font-mono text-[11px] text-muted tabular-nums sm:block"
      >
        {formatCoord(coords[1], "N", "S")} · {formatCoord(coords[0], "E", "W")}
      </div>

      {/* Calm, minimalist focal content */}
      <motion.section
        initial={{ opacity: 0, y: 8 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ duration: 0.4, ease: "easeOut" }}
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto flex max-w-[660px] flex-col items-center px-6 pb-10 text-center sm:pb-14"
      >
        <p className="font-mono text-[10.5px] tracking-[0.2em] text-muted uppercase">
          European Data Sovereignty Observatory
        </p>

        <h1 className="mt-2 font-sans text-[clamp(1.9rem,4.2vw,3rem)] leading-[1.08] font-medium tracking-[-0.035em] text-ink">
          See where Europe&rsquo;s web data travels.
        </h1>

        <p className="mt-2.5 max-w-[470px] text-[13.5px] text-body">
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
                ? "border-border-strong bg-white/85 focus-within:border-ink"
                : "border-white/20 bg-[#080d17]/80 focus-within:border-white/40",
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
              className="w-full bg-transparent font-mono text-[13px] text-ink placeholder:text-muted/80 focus:outline-none"
            />
            <button
              type="submit"
              className={cn(
                "inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full px-4 py-2 text-[12.5px] font-medium transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                isDay ? "bg-ink text-[#f6f5f0]" : "bg-ink text-[#0b0b0c]",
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
                    className="inline-flex items-center gap-1.5 font-mono text-[11.5px] text-muted transition-colors hover:text-ink"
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
