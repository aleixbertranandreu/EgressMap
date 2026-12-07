"use client";

import { ArrowRight, Pause, Play, Sparkles } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { type FormEvent, useMemo, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { PREVIEW_DOSSIERS } from "@/lib/api/preview-data";

const QUICK_DOMAINS = ["bcn.cat", "udl.cat", "caixabank.es", "elperiodico.com"] as const;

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

export function OrbitalLanding() {
  const router = useRouter();
  const [query, setQuery] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [orbiting, setOrbiting] = useState(true);
  const [showArcs, setShowArcs] = useState(false);

  const sampleArcs = useMemo(() => {
    if (!showArcs) return [];
    return Object.values(PREVIEW_DOSSIERS).flatMap((d) =>
      d.arcs.filter((arc) => arc.phase === "pre_consent"),
    );
  }, [showArcs]);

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
      {/* Fullscreen realistic Earth from space */}
      <OrbitalGlobeDynamic
        arcs={sampleArcs}
        initialCenter={[8, 34]}
        initialZoom={1.55}
        autoRotate={orbiting}
        orbitSpeedDegPerSec={0.85}
        className="absolute inset-0 size-full"
      />

      {/* Soft bottom vignette so minimal text remains effortlessly legible without hiding Earth */}
      <div
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-0 bottom-0 z-10 h-[44vh] bg-gradient-to-t from-[#03060c]/92 via-[#03060c]/45 to-transparent"
      />

      {/* Whisper-quiet orbital controls (bottom-left) */}
      <div className="absolute bottom-6 left-6 z-20 hidden items-center gap-2 sm:flex">
        <button
          type="button"
          onClick={() => setOrbiting((prev) => !prev)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-[#070c17]/70 px-3 py-1.5 font-mono text-[11px] text-muted backdrop-blur-md transition-colors hover:border-border-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          {orbiting ? <Pause className="size-3" /> : <Play className="size-3" />}
          {orbiting ? "Orbiting" : "Paused"}
        </button>

        <button
          type="button"
          onClick={() => setShowArcs((prev) => !prev)}
          className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border bg-[#070c17]/70 px-3 py-1.5 font-mono text-[11px] text-muted backdrop-blur-md transition-colors hover:border-border-strong hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <Sparkles className="size-3" />
          {showArcs ? "Hide flows" : "Reveal flows"}
        </button>
      </div>

      {/* Calm, minimalist focal content */}
      <section className="pointer-events-none absolute inset-x-0 bottom-0 z-20 mx-auto flex max-w-[680px] flex-col items-center px-6 pb-12 text-center sm:pb-16">
        <p className="font-mono text-[10.5px] tracking-[0.22em] text-muted uppercase">
          European Data Sovereignty Observatory
        </p>

        <h1 className="mt-2.5 font-sans text-[clamp(2rem,4.5vw,3.15rem)] leading-[1.08] font-medium tracking-[-0.035em] text-ink">
          See where Europe&rsquo;s web data travels.
        </h1>

        <p className="mt-3 max-w-[490px] text-[13.5px] text-muted">
          Physical server location via RIPEstat. Legal corporate parent via GLEIF. Measured before
          consent and after Reject All.
        </p>

        <form
          onSubmit={handleSubmit}
          className="pointer-events-auto mt-6 w-full max-w-[500px]"
          noValidate
        >
          <div className="flex items-center gap-2 rounded-full border border-border-strong bg-[#080e1c]/80 p-1.5 pl-4 backdrop-blur-md transition-colors focus-within:border-white/35">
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
              className="w-full bg-transparent font-mono text-[13px] text-ink placeholder:text-muted/75 focus:outline-none"
            />
            <button
              type="submit"
              className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-full bg-ink px-4 py-2 text-[12.5px] font-medium text-[#03060c] transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
            >
              Trace
              <ArrowRight className="size-3.5" />
            </button>
          </div>

          {error ? (
            <p role="alert" className="mt-2 font-mono text-[11px] text-crimson-ink">
              {error}
            </p>
          ) : (
            <div className="mt-3 flex flex-wrap items-center justify-center gap-2 text-xs text-muted">
              <span className="font-mono text-[10.5px] text-muted/80">Try:</span>
              {QUICK_DOMAINS.map((sample) => (
                <Link
                  key={sample}
                  href={`/domains/${sample}`}
                  className="rounded-full border border-border bg-white/4 px-2.5 py-0.5 font-mono text-[11px] text-body transition-colors hover:border-border-strong hover:text-ink"
                >
                  {sample}
                </Link>
              ))}
              <span aria-hidden="true" className="text-border-strong">
                ·
              </span>
              <Link
                href="/dashboard"
                className="font-mono text-[11px] text-cobalt-ink hover:underline"
              >
                Open Analytics (C1) →
              </Link>
            </div>
          )}
        </form>
      </section>
    </main>
  );
}
