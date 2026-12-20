"use client";

import { Tabs } from "@base-ui/react/tabs";
import Link from "next/link";
import { AdminPipelines } from "@/components/admin/admin-pipelines";
import { AdminRawData } from "@/components/admin/admin-raw-data";
import { AdminUsage } from "@/components/admin/admin-usage";
import { AdminUsers } from "@/components/admin/admin-users";
import { useSystemHealth } from "@/lib/api/hooks";
import { useAuthSession } from "@/lib/api/use-auth";
import type { ServiceHealthItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "pipelines", label: "Pipelines" },
  { id: "raw", label: "Raw data" },
  { id: "users", label: "Users" },
  { id: "usage", label: "Usage" },
] as const;

export function AdminControlPlane() {
  const session = useAuthSession();

  if (!session) {
    return (
      <Gate
        title="Sign in to open Admin"
        body="Admin runs the ingestion pipelines, shows the raw stored data and manages accounts. It needs an administrator account."
        primary={{ href: "/login?next=/admin", label: "Sign in" }}
        secondary={{ href: "/ranking", label: "Open the ranking" }}
      />
    );
  }

  if (session.role !== "admin") {
    return (
      <Gate
        title="Administrator role required"
        body={
          <>
            <span className="font-mono text-ink">{session.email}</span> is a regular account. Ask an
            administrator to promote it.
          </>
        }
        primary={{ href: "/ranking", label: "Open the ranking" }}
        secondary={{ href: "/account", label: "Account settings" }}
      />
    );
  }

  return (
    <main className="min-h-dvh bg-canvas pb-20 text-body">
      <div className="mx-auto max-w-[1200px] px-5 pt-20 sm:px-8">
        <header className="pb-6">
          <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">Admin</h1>
          <p className="mt-1 text-[13px] text-muted">
            Pipelines, stored data, accounts and platform usage.
          </p>
        </header>

        <ServiceStrip />

        <Tabs.Root defaultValue="pipelines" className="mt-8">
          <Tabs.List
            aria-label="Admin sections"
            className="flex items-center gap-1 overflow-x-auto border-b border-border pb-3 [scrollbar-width:none]"
          >
            {SECTIONS.map((section) => (
              <Tabs.Tab
                key={section.id}
                value={section.id}
                className="shrink-0 cursor-pointer rounded-[6px] border border-transparent px-2.5 py-1 text-[13px] font-medium text-muted transition-colors hover:border-border hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink data-[active]:border-border-strong data-[active]:bg-subtle data-[active]:text-ink"
              >
                {section.label}
              </Tabs.Tab>
            ))}
          </Tabs.List>

          <Tabs.Panel value="pipelines" className="pt-8 focus-visible:outline-none">
            <AdminPipelines />
          </Tabs.Panel>
          <Tabs.Panel value="raw" className="pt-8 focus-visible:outline-none">
            <AdminRawData />
          </Tabs.Panel>
          <Tabs.Panel value="users" className="pt-8 focus-visible:outline-none">
            <AdminUsers currentUserId={session.userId} />
          </Tabs.Panel>
          <Tabs.Panel value="usage" className="pt-8 focus-visible:outline-none">
            <AdminUsage />
          </Tabs.Panel>
        </Tabs.Root>
      </div>
    </main>
  );
}

function tone(status: ServiceHealthItem["status"]) {
  return status === "healthy"
    ? { dot: "bg-eu-ink", text: "text-eu-ink" }
    : status === "degraded"
      ? { dot: "bg-amber-ink", text: "text-amber-ink" }
      : { dot: "bg-crimson-ink", text: "text-crimson-ink" };
}

/** Database, cache, ingestion and both external sources in one row. */
function ServiceStrip() {
  const health = useSystemHealth();
  const services = health.data?.services ?? [];

  if (!health.data) {
    return (
      <p className="border-y border-border px-4 py-4 text-[13px]">
        {health.isLoading ? (
          <span className="text-muted">Checking services</span>
        ) : (
          <span className="text-crimson-ink">The API is not answering.</span>
        )}
      </p>
    );
  }

  return (
    <dl
      aria-label="Service health"
      className="grid grid-cols-2 border-y border-border sm:grid-cols-5"
    >
      {services.map((svc, index) => {
        const t = tone(svc.status);
        return (
          <div
            key={svc.name}
            title={svc.detail}
            className={cn(
              "px-4 py-3.5",
              index % 2 === 1 && "border-l border-border",
              index >= 2 && "border-t border-border sm:border-t-0",
              index > 0 && "sm:border-l sm:border-border",
            )}
          >
            <dt className="flex items-center gap-2 text-[11.5px] text-muted">
              <span aria-hidden="true" className={cn("size-1.5 rounded-full", t.dot)} />
              {svc.name}
            </dt>
            <dd className={cn("mt-1 font-mono text-[13px] tabular-nums", t.text)}>
              {svc.circuitState
                ? `circuit ${svc.circuitState.replace("_", "-")}`
                : svc.latencyMs != null
                  ? `${svc.latencyMs} ms`
                  : svc.status}
            </dd>
          </div>
        );
      })}
    </dl>
  );
}

function Gate({
  title,
  body,
  primary,
  secondary,
}: {
  title: string;
  body: React.ReactNode;
  primary: { href: string; label: string };
  secondary: { href: string; label: string };
}) {
  return (
    <main className="min-h-dvh bg-canvas">
      <div className="mx-auto max-w-[560px] px-5 pt-32 pb-24 sm:px-8">
        <h1 className="text-[22px] font-semibold tracking-[-0.03em] text-ink">{title}</h1>
        <p className="mt-2 text-[14px] leading-relaxed text-muted">{body}</p>
        <div className="mt-6 flex flex-wrap items-center gap-2">
          <Link
            href={primary.href}
            className="rounded-[8px] bg-ink px-3.5 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-90"
          >
            {primary.label}
          </Link>
          <Link
            href={secondary.href}
            className="rounded-[8px] border border-border-strong px-3.5 py-2 text-xs font-medium text-ink transition-colors hover:bg-subtle"
          >
            {secondary.label}
          </Link>
        </div>
      </div>
    </main>
  );
}
