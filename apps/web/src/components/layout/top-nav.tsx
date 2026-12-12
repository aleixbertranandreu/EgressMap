"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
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
  const isFloatingHero = pathname === "/" || pathname === "/login";

  return (
    <header
      className={cn(
        "z-40 w-full transition-colors",
        isFloatingHero
          ? "fixed top-0 right-0 left-0 bg-transparent text-ink"
          : "paper-surface sticky top-0 border-b border-border bg-canvas/95 backdrop-blur-sm",
      )}
    >
      <div className="mx-auto flex h-12 max-w-[1080px] items-center justify-between px-6">
        <Link
          href="/"
          className="inline-flex items-center gap-2 py-1 text-ink transition-opacity hover:opacity-75 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <BrandMark className="size-[18px]" />
          <span className="text-[14px] font-semibold tracking-[-0.025em]">EgressMap</span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-5">
          {NAV_ITEMS.map((item) => {
            const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                className={cn(
                  "py-1 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  isActive ? "font-medium text-ink" : "text-muted hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}

          <span aria-hidden="true" className="h-3.5 w-px bg-border" />

          {session ? (
            <Link
              href="/account"
              className={cn(
                "inline-flex items-center gap-2 text-xs transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                pathname === "/account" ? "font-medium text-ink" : "text-body hover:text-ink",
              )}
            >
              <span
                aria-hidden="true"
                className={cn(
                  "size-1.5 rounded-full",
                  session.role === "admin" ? "bg-cobalt-ink" : "bg-eu-ink",
                )}
              />
              <span className="max-w-[150px] truncate">{session.email}</span>
            </Link>
          ) : (
            <Link
              href="/login"
              className={cn(
                "text-xs font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                pathname === "/login" ? "text-ink" : "text-body hover:text-ink",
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
