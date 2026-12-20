import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="min-h-dvh bg-canvas">
      <div className="mx-auto max-w-[560px] px-5 pt-32 pb-24 sm:px-8">
        <p className="font-mono text-xs text-muted">404</p>
        <h1 className="mt-2 text-[22px] font-semibold tracking-[-0.03em] text-ink">
          Page not found
        </h1>
        <p className="mt-2 max-w-[52ch] text-[14px] leading-relaxed text-muted">
          The page or site report you asked for does not exist. Trace a site on Orbit, or open the
          ranking to see every site we have measured.
        </p>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Link
            href="/"
            className="rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-90"
          >
            Back to Orbit
          </Link>
          <Link
            href="/ranking"
            className="rounded-[8px] border border-border-strong px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle"
          >
            Open the ranking
          </Link>
        </div>
      </div>
    </main>
  );
}
