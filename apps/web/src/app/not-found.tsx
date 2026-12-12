import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="paper-surface min-h-[calc(100dvh-48px)]">
      <div className="mx-auto max-w-[560px] px-6 pt-24 pb-24">
        <section className="space-y-4 border-y border-border py-12">
          <p className="font-mono text-xs text-muted">404</p>
          <h1 className="text-2xl font-semibold tracking-[-0.03em] text-ink">Page not found</h1>
          <p className="text-sm leading-relaxed text-muted">
            The page or domain report you requested does not exist. Return to the home view or open
            the analytics dashboard.
          </p>
          <div className="flex flex-wrap items-center gap-3 pt-2">
            <Link
              href="/"
              className="rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-[#f7f6f2] transition-opacity hover:opacity-85"
            >
              Back to home
            </Link>
            <Link
              href="/dashboard"
              className="rounded-[4px] border border-border-strong px-4 py-2 text-xs font-medium text-ink transition-colors hover:border-ink"
            >
              Open Analytics
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
