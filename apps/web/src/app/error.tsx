"use client";

import Link from "next/link";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalErrorPage({ error, reset }: ErrorBoundaryProps) {
  return (
    <main className="flex min-h-[calc(100dvh-56px)] items-center justify-center bg-canvas px-6">
      <section className="w-full max-w-md space-y-4 rounded-lg border border-white/10 bg-surface-solid p-7">
        <p className="text-xs font-medium text-crimson-ink">Application error</p>
        <h1 className="text-xl font-medium tracking-[-0.025em] text-ink">Something went wrong</h1>
        <p className="font-mono text-xs leading-relaxed text-muted">
          {error.message || "Unexpected rendering exception."}
        </p>
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <button
            type="button"
            onClick={reset}
            className="cursor-pointer rounded-md bg-ink px-4 py-2 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-md border border-white/14 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-white/30"
          >
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
