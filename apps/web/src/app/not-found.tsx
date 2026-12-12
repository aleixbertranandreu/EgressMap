import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-[calc(100dvh-56px)] items-center justify-center bg-canvas px-6">
      <section className="w-full max-w-md space-y-4">
        <p className="font-mono text-xs text-muted">404</p>
        <h1 className="text-2xl font-medium tracking-[-0.03em] text-ink">Page not found</h1>
        <p className="text-sm leading-relaxed text-muted">
          The page or domain report you requested does not exist. Return to the home view or open
          the analytics dashboard.
        </p>
        <div className="flex flex-wrap items-center gap-2.5 pt-2">
          <Link
            href="/"
            className="rounded-md bg-ink px-4 py-2 text-xs font-medium text-[#05070c] transition-opacity hover:opacity-90"
          >
            Back to home
          </Link>
          <Link
            href="/dashboard"
            className="rounded-md border border-white/14 px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-white/30"
          >
            Open Analytics
          </Link>
        </div>
      </section>
    </main>
  );
}
