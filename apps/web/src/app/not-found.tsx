import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="flex min-h-[calc(100dvh-48px)] items-center justify-center bg-canvas px-5">
      <section className="w-full max-w-md space-y-4 rounded-md border border-border bg-surface-solid p-6">
        <p className="font-mono text-xs text-muted">404</p>
        <h1 className="text-lg font-medium tracking-[-0.02em] text-ink">Page not found</h1>
        <p className="text-xs leading-relaxed text-muted">
          The page or domain report you requested does not exist. Return to the home view or open
          the analytics dashboard.
        </p>
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Link
            href="/"
            className="rounded-md bg-ink px-3.5 py-1.5 text-xs font-medium text-[#09090b] transition-opacity hover:opacity-90"
          >
            Back to home
          </Link>
          <Link
            href="/dashboard"
            className="rounded-md border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
          >
            Open Analytics
          </Link>
        </div>
      </section>
    </main>
  );
}
