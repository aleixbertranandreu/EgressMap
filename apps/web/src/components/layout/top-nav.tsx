"use client";

import { Menu } from "@base-ui/react/menu";
import { Moon, Sun } from "lucide-react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { DemoNotice } from "@/components/layout/demo-notice";
import { type ThemeMode, useTheme } from "@/components/providers/theme-provider";
import { BrandMark } from "@/components/ui/brand-logo";
import { logoutSession } from "@/lib/api/client";
import { useAuthSession } from "@/lib/api/use-auth";
import { cn } from "@/lib/utils";

const focusRing =
  "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink";

export function TopNav() {
  const pathname = usePathname();
  const session = useAuthSession();
  const { theme, toggleTheme } = useTheme();

  const onOrbit = pathname === "/" || pathname.startsWith("/domains/");
  // Orbit and sign-in draw the globe edge to edge: the bar floats over it instead of pushing it.
  const floating = onOrbit || pathname === "/login";

  const links = [
    { href: "/", label: "Orbit", active: onOrbit },
    { href: "/ranking", label: "Ranking", active: pathname.startsWith("/ranking") },
    { href: "/quantum", label: "Quantum", active: pathname.startsWith("/quantum") },
    ...(session?.role === "admin"
      ? [{ href: "/admin", label: "Admin", active: pathname.startsWith("/admin") }]
      : []),
  ];

  return (
    <header
      className={cn(
        "z-40 w-full border-b border-border text-ink",
        floating ? "fixed inset-x-0 top-0 bg-canvas/80 backdrop-blur-sm" : "sticky top-0 bg-canvas",
      )}
    >
      <div className="mx-auto flex h-12 max-w-[1440px] items-center gap-2 px-3 sm:gap-3 sm:px-6">
        <Link
          href="/"
          aria-label="EgressMap home"
          className={cn(
            "mr-2 inline-flex items-center gap-2 rounded-[6px] py-1 sm:mr-4",
            focusRing,
          )}
        >
          <BrandMark className="size-[18px]" />
          <span className="hidden text-[14px] font-semibold tracking-[-0.025em] sm:inline">
            EgressMap
          </span>
        </Link>

        <nav aria-label="Primary" className="flex items-center gap-0.5">
          {links.map((link) => (
            <Link
              key={link.href}
              href={link.href}
              aria-current={link.active ? "page" : undefined}
              className={cn(
                "rounded-[6px] px-2 py-1 text-[13px] whitespace-nowrap transition-colors sm:px-2.5",
                link.active
                  ? "bg-subtle font-medium text-ink"
                  : "text-muted hover:bg-subtle/60 hover:text-ink",
                focusRing,
              )}
            >
              {link.label}
            </Link>
          ))}
        </nav>

        <div className="ml-auto flex shrink-0 items-center gap-1 sm:gap-1.5">
          {session ? (
            <AccountMenu email={session.email} role={session.role} />
          ) : (
            <>
              <button
                type="button"
                onClick={toggleTheme}
                aria-label={theme === "dark" ? "Switch to day mode" : "Switch to night mode"}
                className={cn(
                  "inline-flex cursor-pointer items-center gap-1.5 rounded-[6px] border border-border px-2.5 py-1 text-[12px] font-medium whitespace-nowrap text-body transition-colors hover:border-border-strong hover:bg-subtle hover:text-ink",
                  focusRing,
                )}
              >
                {theme === "dark" ? (
                  <>
                    <Sun className="size-3.5" aria-hidden="true" />
                    <span>Day</span>
                  </>
                ) : (
                  <>
                    <Moon className="size-3.5" aria-hidden="true" />
                    <span>Night</span>
                  </>
                )}
              </button>
              {pathname === "/login" ? null : (
                <Link
                  href="/login"
                  className={cn(
                    "rounded-[6px] border border-border-strong px-2.5 py-1 text-[13px] font-medium whitespace-nowrap text-ink transition-colors hover:bg-subtle",
                    focusRing,
                  )}
                >
                  Sign in
                </Link>
              )}
            </>
          )}
        </div>
      </div>
      <DemoNotice />
    </header>
  );
}

const itemClass =
  "flex w-full cursor-pointer items-center justify-between rounded-[6px] px-2.5 py-1.5 text-[13px] text-body outline-none select-none data-[highlighted]:bg-subtle data-[highlighted]:text-ink";

function AccountMenu({ email, role }: { email: string; role: "user" | "admin" }) {
  const router = useRouter();
  const { theme, setTheme } = useTheme();
  const initial = email.charAt(0).toUpperCase();

  return (
    <Menu.Root>
      <Menu.Trigger
        aria-label={`Account menu for ${email}`}
        className={cn(
          "inline-flex cursor-pointer items-center gap-2 rounded-[6px] py-1 pr-2 pl-1 text-[13px] text-muted transition-colors hover:bg-subtle/60 hover:text-ink data-[popup-open]:bg-subtle data-[popup-open]:text-ink",
          focusRing,
        )}
      >
        <span className="inline-flex size-6 items-center justify-center rounded-full border border-border-strong bg-subtle font-mono text-[11px] font-medium text-ink">
          {initial}
        </span>
        <span className="hidden max-w-[160px] truncate md:inline">{email}</span>
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner side="bottom" align="end" sideOffset={6} className="z-50">
          <Menu.Popup className="w-60 origin-[var(--transform-origin)] rounded-[8px] border border-border-strong bg-surface-solid p-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)] transition-[transform,opacity] duration-150 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0">
            <div className="px-2.5 pt-2 pb-2.5">
              <p className="truncate font-mono text-[12px] text-ink">{email}</p>
              <p
                className={cn(
                  "mt-0.5 text-[11px] capitalize",
                  role === "admin" ? "text-cobalt-ink" : "text-muted",
                )}
              >
                {role}
              </p>
            </div>
            <Menu.Separator className="mx-1 my-1 h-px bg-border" />
            <Menu.LinkItem render={<Link href="/account" />} className={itemClass}>
              Account settings
            </Menu.LinkItem>
            <Menu.Separator className="mx-1 my-1 h-px bg-border" />
            <Menu.Group>
              <Menu.GroupLabel className="px-2.5 pt-1.5 pb-1 text-[11px] text-muted">
                Appearance
              </Menu.GroupLabel>
              <Menu.RadioGroup
                value={theme}
                onValueChange={(value) => setTheme(value as ThemeMode)}
              >
                {(
                  [
                    ["light", "Day"],
                    ["dark", "Night"],
                  ] as const
                ).map(([value, label]) => (
                  <Menu.RadioItem
                    key={value}
                    value={value}
                    closeOnClick={false}
                    className={itemClass}
                  >
                    <span className="inline-flex items-center gap-2">
                      {value === "light" ? (
                        <Sun className="size-3.5" aria-hidden="true" />
                      ) : (
                        <Moon className="size-3.5" aria-hidden="true" />
                      )}
                      {label}
                    </span>
                    <Menu.RadioItemIndicator className="size-1.5 rounded-full bg-ink" />
                  </Menu.RadioItem>
                ))}
              </Menu.RadioGroup>
            </Menu.Group>
            <Menu.Separator className="mx-1 my-1 h-px bg-border" />
            <Menu.Item
              onClick={async () => {
                await logoutSession();
                router.push("/");
              }}
              className={itemClass}
            >
              Sign out
            </Menu.Item>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  );
}
