"use client";

import { Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useTheme } from "@/components/providers/theme-provider";
import { BrandMark } from "@/components/ui/brand-logo";
import { useAuthSession } from "@/lib/api/use-auth";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Orbit" },
  { href: "/dashboard", label: "Analytics" },
  { href: "/admin", label: "Admin" },
] as const;

export function TopNav() {
  const pathname = usePathname();
  const session = useAuthSession();
  const { theme, toggleTheme } = useTheme();
  const isHome = pathname === "/";
  const isFloatingHero = isHome || pathname === "/login";
  const isLightHero = isFloatingHero && theme === "light";

  return (
    <header
      className={cn(
        "z-40 w-full transition-colors",
        isFloatingHero
          ? isLightHero
            ? "fixed top-0 right-0 left-0 bg-transparent text-[#141413]"
            : "fixed top-0 right-0 left-0 bg-transparent text-white"
          : "sticky top-0 border-b border-border bg-canvas/95 text-ink backdrop-blur-sm",
      )}
    >
      <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between px-5">
        <Link
          href="/"
          className={cn(
            "inline-flex items-center gap-2 py-1 transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2",
            isFloatingHero
              ? isLightHero
                ? "text-[#141413] focus-visible:outline-[#141413]"
                : "text-white focus-visible:outline-white"
              : "text-ink focus-visible:outline-ink",
          )}
        >
          <BrandMark className="size-[18px]" />
          <span className="text-[14px] font-semibold tracking-[-0.025em]">EgressMap</span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-4">
          {NAV_ITEMS.map((item) => {
            const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "py-1 text-[13px] transition-colors",
                  isFloatingHero
                    ? isLightHero
                      ? isActive
                        ? "font-medium text-[#141413]"
                        : "text-[#434852] hover:text-[#141413]"
                      : isActive
                        ? "font-medium text-white"
                        : "text-white/65 hover:text-white"
                    : isActive
                      ? "font-medium text-ink"
                      : "text-muted hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}

          <span
            aria-hidden="true"
            className={cn(
              "h-3.5 w-px",
              isFloatingHero ? (isLightHero ? "bg-[#141413]/20" : "bg-white/20") : "bg-border",
            )}
          />

          {/* On `/` you click the Sun or Moon directly in space; subpages keep the navbar toggle */}
          {!isHome ? (
            <button
              type="button"
              onClick={toggleTheme}
              aria-label={theme === "dark" ? "Switch to day mode" : "Switch to night mode"}
              title={theme === "dark" ? "Day mode (Sun)" : "Night mode (Moon)"}
              className={cn(
                "inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] px-2 py-1 text-xs transition-colors",
                isFloatingHero
                  ? isLightHero
                    ? "text-[#3f444e] hover:bg-[#141413]/8 hover:text-[#141413]"
                    : "text-white/75 hover:bg-white/10 hover:text-white"
                  : "text-muted hover:bg-subtle hover:text-ink",
              )}
            >
              {theme === "dark" ? <Sun className="size-3.5" /> : <Moon className="size-3.5" />}
              <span className="hidden sm:inline">{theme === "dark" ? "Day" : "Night"}</span>
            </button>
          ) : null}

          {session ? (
            <Link
              href="/account"
              className={cn(
                "inline-flex items-center gap-2 text-xs transition-colors",
                isFloatingHero
                  ? isLightHero
                    ? "text-[#2c3038] hover:text-[#141413]"
                    : "text-white/85 hover:text-white"
                  : pathname === "/account"
                    ? "font-medium text-ink"
                    : "text-body hover:text-ink",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 rounded-full",
                  session.role === "admin" ? "bg-cobalt-ink" : "bg-eu-ink",
                )}
              />
              <span className="max-w-[140px] truncate">{session.email}</span>
            </Link>
          ) : (
            <Link
              href="/login"
              className={cn(
                "text-xs font-medium transition-colors",
                isFloatingHero
                  ? isLightHero
                    ? "text-[#2c3038] hover:text-[#141413]"
                    : "text-white/85 hover:text-white"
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
