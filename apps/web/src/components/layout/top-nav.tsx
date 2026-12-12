"use client";

import { LogOut } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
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
          ? "fixed inset-x-0 top-0 bg-gradient-to-b from-[#03060c]/80 via-[#03060c]/35 to-transparent"
          : "sticky top-0 border-b border-border bg-[#03060c]/85 backdrop-blur-md",
      )}
    >
      <div className="mx-auto flex max-w-[1220px] flex-wrap items-center justify-between gap-4 px-6 py-4">
        <Link
          href="/"
          className="flex items-center gap-2.5 text-ink transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
        >
          <span
            aria-hidden="true"
            className="grid size-6 place-items-center rounded-full border border-border-strong bg-white/10 font-mono text-[10px] font-semibold tracking-tight text-ink"
          >
            EM
          </span>
          <span className="text-[15px] font-medium tracking-[-0.015em]">EgressMap</span>
        </Link>

        <nav aria-label="Primary navigation" className="flex flex-wrap items-center gap-1">
          {NAV_ITEMS.map((item) => {
            const isActive = item.href === "/" ? pathname === "/" : pathname.startsWith(item.href);

            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={isActive ? "page" : undefined}
                className={cn(
                  "rounded-full px-3.5 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                  isActive ? "bg-white/12 text-ink" : "text-muted hover:bg-white/6 hover:text-ink",
                )}
              >
                {item.label}
              </Link>
            );
          })}

          {session ? (
            <div className="ml-2 flex items-center gap-3">
              <Link
                href="/account"
                aria-current={pathname === "/account" ? "page" : undefined}
                className={cn(
                  "inline-flex items-center gap-2 rounded-full px-3 py-1.5 font-mono text-[11.5px] transition-colors",
                  pathname === "/account"
                    ? "bg-white/12 text-ink"
                    : "text-body hover:bg-white/6 hover:text-ink",
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "size-1.5 rounded-full",
                    session.role === "admin" ? "bg-cobalt-ink" : "bg-eu-ink",
                  )}
                />
                <span className="hidden sm:inline">{session.email}</span>
                <span className="sm:hidden">Account</span>
              </Link>

              <button
                type="button"
                aria-label="Sign out"
                onClick={handleLogout}
                className="inline-flex cursor-pointer items-center gap-1.5 rounded-full border border-border-strong bg-white/5 px-3.5 py-1.5 text-[12.5px] font-medium text-ink transition-colors hover:border-white/35 hover:bg-white/10"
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
                "ml-2 rounded-full border px-4 py-1.5 text-[13px] font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
                pathname === "/login"
                  ? "border-ink bg-ink text-[#03060c]"
                  : "border-border-strong bg-white/5 text-ink hover:border-white/35 hover:bg-white/10",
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
