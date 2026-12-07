"use client";

import Link from "next/link";
import { Starfield } from "@/components/globe/starfield";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalErrorPage({ error, reset }: ErrorBoundaryProps) {
  return (
    <main className="relative flex min-h-[calc(100dvh-68px)] items-center justify-center overflow-hidden px-6 text-center">
      <Starfield density={180} />

      <div className="relative z-10 max-w-md space-y-4 rounded-2xl border border-border-strong bg-surface p-7 backdrop-blur-md">
        <p className="font-mono text-[11px] tracking-[0.18em] text-crimson-ink uppercase">
          Telemetry Fault
        </p>
        <h1 className="font-serif text-3xl font-normal text-ink">Something drifted off course.</h1>
        <p className="font-mono text-xs text-muted">
          {error.message || "Unexpected rendering exception."}
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <button
            type="button"
            onClick={reset}
            className="cursor-pointer rounded-full bg-ink px-5 py-2 text-xs font-medium text-[#03060c] transition-opacity hover:opacity-90"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-full border border-border-strong bg-white/6 px-5 py-2 text-xs font-medium text-ink transition-colors hover:bg-white/12"
          >
            Return to Orbit
          </Link>
        </div>
      </div>
    </main>
  );
}
