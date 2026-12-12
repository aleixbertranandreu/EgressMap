"use client";

import Link from "next/link";

interface ErrorBoundaryProps {
  error: Error & { digest?: string };
  reset: () => void;
}

export default function GlobalErrorPage({ error, reset }: ErrorBoundaryProps) {
  return (
    <main className="paper-surface min-h-[calc(100dvh-48px)]">
      <div className="mx-auto max-w-[560px] px-6 pt-24 pb-24">
        <section className="space-y-4 border-y border-border py-12">
          <p className="text-xs font-medium text-crimson-ink">Application error</p>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink">
            Something went wrong
          </h1>
          <p className="font-mono text-xs leading-relaxed text-muted">
            {error.message || "Unexpected rendering exception."}
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <button
              type="button"
              onClick={reset}
              className="cursor-pointer rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-[#f7f6f2] transition-opacity hover:opacity-85"
            >
              Try again
            </button>
            <Link
              href="/"
              className="rounded-[4px] border border-border-strong px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
            >
              Back to home
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
