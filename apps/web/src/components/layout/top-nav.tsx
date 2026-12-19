"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "@/components/providers/theme-provider";
import { BrandMark } from "@/components/ui/brand-logo";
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

  const linkClass = (active: boolean) =>
    cn(
      "py-1 text-[13px] transition-colors",
      isFloatingHero
        ? isLightHero
          ? active
            ? "font-medium text-[#1f2328]"
            : "text-[#424a53] hover:text-[#1f2328]"
          : active
            ? "font-medium text-white"
            : "text-[#8b949e] hover:text-white"
        : active
          ? "font-medium text-ink"
          : "text-muted hover:text-ink",
    );

  return (
    <header
      className={cn(
        "z-40 w-full transition-colors",
        isFloatingHero
          ? isLightHero
            ? "fixed top-0 right-0 left-0 border-b border-[#1f2328]/10 bg-[#f6f8fa]/78 text-[#1f2328] backdrop-blur-sm"
            : "fixed top-0 right-0 left-0 border-b border-[#21262D]/85 bg-[#0D1117]/82 text-[#F0F6FC] backdrop-blur-sm"
          : "sticky top-0 border-b border-border bg-canvas text-ink",
      )}
    >
      <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between px-5 sm:px-6">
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
          <span className="hidden text-[14px] font-semibold tracking-[-0.025em] min-[420px]:inline">
            EgressMap
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-3.5 whitespace-nowrap sm:gap-5">
          <Link href="/" className={linkClass(isHome || isDomainOrbit)}>
            Orbit
          </Link>

          <Link href="/atlas" className={linkClass(pathname.startsWith("/atlas"))}>
            Atlas
          </Link>

          <Link href="/admin" className={linkClass(pathname.startsWith("/admin"))}>
            Admin
          </Link>

          <span
            aria-hidden="true"
            className={cn(
              "h-3.5 w-px",
              isFloatingHero ? (isLightHero ? "bg-[#1f2328]/20" : "bg-[#21262D]") : "bg-border",
            )}
          />

          {/* On Orbit you click the Sun or Moon directly in space; subpages keep the navbar toggle */}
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
