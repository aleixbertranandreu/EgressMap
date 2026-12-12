"use client";

import Link from "next/link";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalErrorPage({ error, reset }: ErrorBoundaryProps) {
  return (
    <main className="flex min-h-[calc(100dvh-48px)] items-center justify-center bg-canvas px-5">
      <section className="w-full max-w-md space-y-4 rounded-md border border-border bg-surface-solid p-6">
        <p className="text-xs font-medium text-crimson-ink">Application error</p>
        <h1 className="text-lg font-medium tracking-[-0.02em] text-ink">Something went wrong</h1>
        <p className="font-mono text-xs leading-relaxed text-muted">
          {error.message || "Unexpected rendering exception."}
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <button
            type="button"
            onClick={reset}
            className="cursor-pointer rounded-md bg-ink px-3.5 py-1.5 text-xs font-medium text-[#09090b] transition-opacity hover:opacity-90"
          >
            Try again
          </button>
          <Link
            href="/"
            className="rounded-md border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
          >
            Back to home
          </Link>
        </div>
      </section>
    </main>
  );
}
