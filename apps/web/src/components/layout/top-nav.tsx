"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { BrandMark } from "@/components/ui/brand-logo";
import { logoutSession } from "@/lib/api/client";
import { useAuthSession } from "@/lib/api/use-auth";
import { cn } from "@/lib/utils";

const NAV_ITEMS = [
  { href: "/", label: "Orbit" },
  { href: "/dashboard", label: "Analytics" },
  { href: "/admin", label: "Admin" },
] as const;

export function TopNav() {
  const pathname = usePathname();
  const router = useRouter();
  const session = useAuthSession();
  const isFullBleedOrbit = pathname === "/" || pathname === "/login";

  async function handleLogout() {
    await logoutSession();
    router.push("/");
  }

  return (
    <header
      className={cn(
        "z-50 transition-colors",
        isFullBleedOrbit
          ? "fixed inset-x-0 top-0 bg-gradient-to-b from-[#05070c]/85 via-[#05070c]/35 to-transparent"
          : "sticky top-0 border-b border-border bg-canvas/95 backdrop-blur-sm",
      )}
    >
      <div className="mx-auto flex h-14 max-w-[1200px] items-center justify-between gap-4 px-6">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-ink transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <BrandMark className="size-5" />
          <span className="text-sm font-medium tracking-[-0.02em]">EgressMap</span>
        </Link>

        <nav aria-label="Primary navigation" className="flex items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "rounded-md px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  isActive ? "bg-white/9 text-ink" : "text-muted hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}

          <span aria-hidden="true" className="mx-2 h-3.5 w-px bg-border" />

          {session ? (
            <div className="flex items-center gap-2">
              <Link
                href="/account"
                aria-current={pathname === "/account" ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-md px-2.5 py-1.5 text-[13px] transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  pathname === "/account" ? "bg-white/9 text-ink" : "text-body hover:text-ink",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 rounded-full",
                    session.role === "admin" ? "bg-cobalt-ink" : "bg-eu-ink",
                  )}
                />
                <span className="hidden max-w-[180px] truncate sm:inline">{session.email}</span>
                <span className="sm:hidden">Account</span>
              </Link>

              <button
                type="button"
                aria-label="Sign out"
                onClick={handleLogout}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-border-strong px-2.5 py-1.5 text-xs font-medium text-body transition-colors hover:border-white/30 hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
              >
                <LogOut className="size-3.5" />
                <span className="hidden sm:inline">Sign out</span>
              </button>
            </div>
          ) : (
            <Link
              href="/login"
              aria-current={pathname === "/login" ? "page" : undefined}
              className={cn(
                "rounded-md border px-3 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                pathname === "/login"
                  ? "border-ink bg-ink text-[#05070c]"
                  : "border-border-strong text-ink hover:border-white/35",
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
