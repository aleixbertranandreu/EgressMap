import Link from "next/link";
import { Starfield } from "@/components/globe/starfield";

export default function NotFoundPage() {
  return (
    <main className="relative flex min-h-[calc(100dvh-68px)] items-center justify-center overflow-hidden px-6 text-center">
      <Starfield density={180} />

      <div className="relative z-10 max-w-md space-y-4">
        <p className="font-mono text-[11px] tracking-[0.2em] text-muted uppercase">
          404 · Signal Lost
        </p>
        <h1 className="font-serif text-4xl font-normal text-ink">Route outside orbital range.</h1>
        <p className="text-sm text-muted">
          The page or domain dossier you requested could not be located. Return to Earth orbit or
          open the analytics workbench.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-2">
          <Link
            href="/"
            className="rounded-full bg-ink px-5 py-2 text-xs font-medium text-[#03060c] transition-opacity hover:opacity-90"
          >
            Return to Orbit
          </Link>
          <Link
            href="/dashboard"
            className="rounded-full border border-border-strong bg-white/6 px-5 py-2 text-xs font-medium text-ink transition-colors hover:bg-white/12"
          >
            Open Analytics
          </Link>
        </div>
      </div>
    </main>
  );
}
