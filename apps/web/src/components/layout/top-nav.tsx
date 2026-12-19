"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { useTheme } from "@/components/providers/theme-provider";
import { BrandMark } from "@/components/ui/brand-logo";
import { GradeBadge } from "@/components/ui/grade-scale";
import { useAnalyticsDomains } from "@/lib/api/hooks";
import { useAuthSession } from "@/lib/api/use-auth";
import { cn } from "@/lib/utils";

export function TopNav() {
  const pathname = usePathname();
  const session = useAuthSession();
  const { theme, toggleTheme } = useTheme();
  const isHome = pathname === "/";
  const isDomainOrbit = pathname.startsWith("/domains/");
  const isFloatingHero = isHome || isDomainOrbit || pathname === "/login";
  const isLightHero = isFloatingHero && theme === "light";

  const [pickerOpen, setPickerOpen] = useState(false);
  const pickerRef = useRef<HTMLDivElement | null>(null);
  const domainsQuery = useAnalyticsDomains(30);

  // Close quick Analytics picker on click outside or Escape
  useEffect(() => {
    if (!pickerOpen) return;
    const onPointerDown = (event: MouseEvent) => {
      if (pickerRef.current && !pickerRef.current.contains(event.target as Node)) {
        setPickerOpen(false);
      }
    };
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") setPickerOpen(false);
    };
    window.addEventListener("mousedown", onPointerDown);
    window.addEventListener("keydown", onKeyDown);
    return () => {
      window.removeEventListener("mousedown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown);
    };
  }, [pickerOpen]);

  const preloadedSites = (domainsQuery.data ?? []).filter((r) => r.grade !== null).slice(0, 12);

  function selectOnOrbit(domain: string) {
    setPickerOpen(false);
    window.dispatchEvent(
      new CustomEvent("egressmap:select-domain", { detail: { domain, mode: "sidebar" } }),
    );
  }

  function openWatchlistSidebar() {
    setPickerOpen(false);
    window.dispatchEvent(new CustomEvent("egressmap:open-watchlist"));
  }

  return (
    <header
      className={cn(
        "z-40 w-full transition-colors",
        isFloatingHero
          ? isLightHero
            ? "fixed top-0 right-0 left-0 border-b border-[#1f2328]/10 bg-[#f6f8fa]/75 text-[#1f2328] backdrop-blur-sm"
            : "fixed top-0 right-0 left-0 border-b border-[#21262D]/80 bg-[#0D1117]/78 text-[#F0F6FC] backdrop-blur-sm"
          : "sticky top-0 border-b border-border bg-canvas text-ink",
      )}
    >
      <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between px-5">
        <Link
          href="/"
          className={cn(
            "inline-flex items-center gap-2 py-1 transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2",
            isFloatingHero
              ? isLightHero
                ? "text-[#1f2328] focus-visible:outline-[#1f2328]"
                : "text-[#f0f6fc] focus-visible:outline-white"
              : "text-ink focus-visible:outline-ink",
          )}
        >
          <BrandMark className="size-[18px]" />
          <span className="text-[14px] font-semibold tracking-[-0.025em]">EgressMap</span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-4">
          <Link
            href="/"
            className={cn(
              "py-1 text-[13px] transition-colors",
              isFloatingHero
                ? isLightHero
                  ? isHome || isDomainOrbit
                    ? "font-medium text-[#1f2328]"
                    : "text-[#424a53] hover:text-[#1f2328]"
                  : isHome || isDomainOrbit
                    ? "font-medium text-white"
                    : "text-[#8b949e] hover:text-white"
                : isHome
                  ? "font-medium text-ink"
                  : "text-muted hover:text-ink",
            )}
          >
            Orbit
          </Link>

          {/* On Orbit (`/` or `/domains/*`), clicking Analytics lets you pick any preloaded URL without leaving the 3D globe */}
          {isHome || isDomainOrbit ? (
            <div ref={pickerRef} className="relative">
              <button
                type="button"
                aria-expanded={pickerOpen}
                onClick={() => setPickerOpen((prev) => !prev)}
                className={cn(
                  "cursor-pointer py-1 text-[13px] transition-colors",
                  isLightHero
                    ? pickerOpen
                      ? "font-medium text-[#1f2328]"
                      : "text-[#424a53] hover:text-[#1f2328]"
                    : pickerOpen
                      ? "font-medium text-white"
                      : "text-[#8b949e] hover:text-white",
                )}
              >
                Analytics
              </button>

              {pickerOpen ? (
                <div className="absolute top-10 right-0 z-50 w-72 overflow-hidden rounded-[8px] border border-border-strong bg-canvas text-left text-body">
                  <div className="flex items-center justify-between border-b border-border px-3.5 py-2.5 text-[11px]">
                    <span className="font-medium text-ink">Preloaded Watchlist</span>
                    <Link
                      href="/dashboard"
                      onClick={() => setPickerOpen(false)}
                      className="text-cobalt-ink hover:underline"
                    >
                      Rankings →
                    </Link>
                  </div>

                  <div className="max-h-72 divide-y divide-border overflow-y-auto">
                    {preloadedSites.length === 0 ? (
                      <p className="px-3.5 py-4 text-xs text-muted">No scanned sites yet.</p>
                    ) : (
                      preloadedSites.map((site) => (
                        <button
                          key={site.domain}
                          type="button"
                          onClick={() => selectOnOrbit(site.domain)}
                          className="flex w-full cursor-pointer items-center justify-between gap-2 px-3.5 py-2 text-left text-xs transition-colors hover:bg-subtle"
                        >
                          <div className="min-w-0">
                            <span className="block truncate font-mono text-ink">{site.domain}</span>
                            <span className="block text-[10.5px] text-muted">{site.sector}</span>
                          </div>
                          <div className="flex shrink-0 items-baseline gap-2 font-mono text-[11px] tabular-nums">
                            <span className="text-muted">{site.score}</span>
                            {site.grade ? <GradeBadge grade={site.grade} /> : null}
                          </div>
                        </button>
                      ))
                    )}
                  </div>

                  <div className="border-t border-border px-3.5 py-2">
                    <button
                      type="button"
                      onClick={openWatchlistSidebar}
                      className="w-full cursor-pointer text-left text-[11px] text-muted transition-colors hover:text-ink"
                    >
                      Open full watchlist in sidebar →
                    </button>
                  </div>
                </div>
              ) : null}
            </div>
          ) : (
            <Link
              href="/dashboard"
              className={cn(
                "py-1 text-[13px] transition-colors",
                pathname.startsWith("/dashboard")
                  ? "font-medium text-ink"
                  : "text-muted hover:text-ink",
              )}
            >
              Analytics
            </Link>
          )}

          <Link
            href="/admin"
            className={cn(
              "py-1 text-[13px] transition-colors",
              isFloatingHero
                ? isLightHero
                  ? pathname.startsWith("/admin")
                    ? "font-medium text-[#1f2328]"
                    : "text-[#424a53] hover:text-[#1f2328]"
                  : pathname.startsWith("/admin")
                    ? "font-medium text-white"
                    : "text-[#8b949e] hover:text-white"
                : pathname.startsWith("/admin")
                  ? "font-medium text-ink"
                  : "text-muted hover:text-ink",
            )}
          >
            Admin
          </Link>

          <span
            aria-hidden="true"
            className={cn(
              "h-3.5 w-px",
              isFloatingHero ? (isLightHero ? "bg-[#1f2328]/20" : "bg-[#21262D]") : "bg-border",
            )}
          />

          {/* On `/` you click the Sun or Moon directly in space; subpages keep the navbar toggle */}
          {!isHome && !isDomainOrbit ? (
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to day mode" : "Switch to night mode"}
              title={theme === "dark" ? "Switch to day mode" : "Switch to night mode"}
              className={cn(
                "cursor-pointer px-1.5 py-1 text-xs transition-colors",
                isFloatingHero
                  ? isLightHero
                    ? "text-[#424a53] hover:text-[#1f2328]"
                    : "text-[#8b949e] hover:text-white"
                  : "text-muted hover:text-ink",
              )}
            >
              {theme === "dark" ? "Day" : "Night"}
            </button>
          ) : null}

          {session ? (
            <Link
              href="/account"
              className={cn(
                "text-xs transition-colors",
                isFloatingHero
                  ? isLightHero
                    ? "text-[#1f2328] hover:opacity-75"
                    : "text-[#c9d1d9] hover:text-white"
                  : pathname === "/account"
                    ? "font-medium text-ink"
                    : "text-body hover:text-ink",
              )}
            >
              <span className="inline-block max-w-[150px] truncate align-bottom">
                {session.email}
              </span>
            </Link>
          ) : (
            <Link
              href="/login"
              className={cn(
                "text-xs font-medium transition-colors",
                isFloatingHero
                  ? isLightHero
                    ? "text-[#1f2328] hover:opacity-75"
                    : "text-[#c9d1d9] hover:text-white"
                  : pathname === "/login"
                    ? "text-ink"
                    : "text-body hover:text-ink",
              )}
            >
              Sign in
            </Link>
          )}
        </nav>
      </div>
    </header>
  );
}
