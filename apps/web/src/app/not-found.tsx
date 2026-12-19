import Link from "next/link";

export default function NotFoundPage() {
  return (
    <main className="min-h-dvh bg-canvas">
      <div className="mx-auto max-w-[720px] px-5 pt-32 pb-24 sm:px-8">
        <p className="border-b border-ink pb-3 font-mono text-[10.5px] font-medium tracking-[0.14em] text-ink uppercase">
          EgressMap <span className="mx-1.5 text-muted">/</span> 404
        </p>
        <h1 className="mt-8 font-serif text-[48px] leading-[1] tracking-[-0.02em] text-ink">
          This page left <em>no trace.</em>
        </h1>
        <p className="mt-5 max-w-[52ch] text-[15px] leading-relaxed text-body">
          The page or site report you asked for does not exist. Trace a site on the globe, or read
          the Atlas for every site we have measured.
        </p>
        <div className="mt-8 flex flex-wrap items-center gap-5">
          <Link
            href="/"
            className="bg-ink px-4 py-2.5 text-[13px] font-medium text-canvas transition-opacity hover:opacity-85"
          >
            Back to the globe
          </Link>
          <Link
            href="/atlas"
            className="text-[13px] text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
          >
            Open the Atlas
          </Link>
        </div>
      </div>
    </main>
  );
}
