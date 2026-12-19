"use client";

import { Tabs } from "@base-ui/react/tabs";
import Link from "next/link";
import { AdminPipelines } from "@/components/admin/admin-pipelines";
import { AdminRawData } from "@/components/admin/admin-raw-data";
import { AdminUsage } from "@/components/admin/admin-usage";
import { AdminUsers } from "@/components/admin/admin-users";
import { Kicker } from "@/components/atlas/atlas-kit";
import { useSystemHealth } from "@/lib/api/hooks";
import { useAuthSession } from "@/lib/api/use-auth";
import type { ServiceHealthItem } from "@/lib/types";
import { cn } from "@/lib/utils";

const SECTIONS = [
  { id: "pipelines", number: "01", label: "Pipelines" },
  { id: "raw", number: "02", label: "Raw data" },
  { id: "users", number: "03", label: "Users" },
  { id: "usage", number: "04", label: "Usage" },
] as const;

export function AdminControlPlane() {
  const session = useAuthSession();

  if (!session) {
    return (
      <Gate
        kicker="Control room · sign-in required"
        title="This room is for operators."
        body="Sign in with an administrator account to run the ingestion pipelines, read the raw data and manage users."
        primary={{ href: "/login?next=/admin", label: "Sign in" }}
        secondary={{ href: "/atlas", label: "Read the Atlas" }}
      />
    );
  }

  if (session.role !== "admin") {
    return (
      <Gate
        kicker="Control room · admin role required"
        title="You are signed in, but not as an operator."
        body={
          <>
            <span className="font-mono text-ink">{session.email}</span> has the{" "}
            <span className="text-ink">user</span> role. Ask an administrator to promote the
            account.
          </>
        }
        primary={{ href: "/atlas", label: "Read the Atlas" }}
        secondary={{ href: "/account", label: "Account settings" }}
      />
    );
  }

  return (
    <main className="min-h-dvh bg-canvas pb-20 text-body">
      <div className="mx-auto max-w-[1280px] px-5 pt-20 sm:px-8 lg:pt-24">
        <div className="flex flex-wrap items-baseline justify-between gap-x-8 gap-y-2 border-b border-ink pb-3">
          <Kicker className="text-ink">
            EgressMap <span className="mx-1.5 text-muted">/</span> Control room
          </Kicker>
          <Kicker>
            Operator <span className="text-ink normal-case tracking-normal">{session.email}</span>
          </Kicker>
        </div>
        <div className="grid gap-x-14 gap-y-6 pt-8 pb-8 lg:grid-cols-[minmax(0,1fr)_minmax(0,560px)] lg:items-end">
          <h1 className="font-serif text-[46px] leading-[0.98] tracking-[-0.02em] text-ink sm:text-[60px]">
            Control room
          </h1>
          <ServiceLedger />
        </div>
      </div>

      <Tabs.Root defaultValue="pipelines">
        <div className="sticky top-12 z-30 border-y border-border bg-canvas/92 backdrop-blur-sm">
          <Tabs.List
            aria-label="Control room sections"
            className="relative mx-auto flex h-11 max-w-[1280px] items-center gap-7 overflow-x-auto px-5 sm:px-8 [scrollbar-width:none]"
          >
            {SECTIONS.map((section) => (
              <Tabs.Tab
                key={section.id}
                value={section.id}
                className="inline-flex shrink-0 cursor-pointer items-baseline gap-1.5 py-2 text-[13px] text-muted transition-colors hover:text-ink focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink data-[active]:text-ink"
              >
                <span className="font-mono text-[10.5px] tabular-nums">{section.number}</span>
                {section.label}
              </Tabs.Tab>
            ))}
            <Tabs.Indicator className="absolute bottom-0 left-[var(--active-tab-left)] h-px w-[var(--active-tab-width)] bg-ink transition-[left,width] duration-200 ease-out" />
          </Tabs.List>
        </div>

        <div className="mx-auto max-w-[1280px] px-5 sm:px-8">
          <Tabs.Panel value="pipelines" className="pt-10 focus-visible:outline-none">
            <AdminPipelines />
          </Tabs.Panel>
          <Tabs.Panel value="raw" className="pt-10 focus-visible:outline-none">
            <AdminRawData />
          </Tabs.Panel>
          <Tabs.Panel value="users" className="pt-10 focus-visible:outline-none">
            <AdminUsers currentUserId={session.userId} />
          </Tabs.Panel>
          <Tabs.Panel value="usage" className="pt-10 focus-visible:outline-none">
            <AdminUsage />
          </Tabs.Panel>
        </div>
      </Tabs.Root>
    </main>
  );
}

function statusTone(status: ServiceHealthItem["status"]) {
  return status === "healthy"
    ? { dot: "bg-eu-ink", text: "text-eu-ink" }
    : status === "degraded"
      ? { dot: "bg-amber-ink", text: "text-amber-ink" }
      : { dot: "bg-crimson-ink", text: "text-crimson-ink" };
}

/** Every dependency on one line: database, cache, ingestion and both external sources. */
function ServiceLedger() {
  const health = useSystemHealth();
  const services = health.data?.services ?? [];
  const unhealthy = services.filter((s) => s.status !== "healthy");

  return (
    <section aria-label="Service health">
      <p className="mb-2.5 text-[13px] text-body">
        {health.isLoading ? (
          "Checking services…"
        ) : !health.data ? (
          <span className="text-crimson-ink">The API is not answering.</span>
        ) : unhealthy.length === 0 ? (
          <span className="text-eu-ink">All {services.length} services nominal.</span>
        ) : (
          <span className="text-amber-ink">
            {unhealthy.map((s) => s.name).join(", ")} {unhealthy.length === 1 ? "needs" : "need"}{" "}
            attention.
          </span>
        )}
      </p>
      <dl className="grid grid-cols-3 border-t border-border sm:grid-cols-5">
        {services.map((svc) => {
          const tone = statusTone(svc.status);
          return (
            <div
              key={svc.name}
              title={svc.detail}
              className="border-b border-border py-2.5 pr-3 sm:border-b-0 sm:border-l sm:pl-3 sm:first:border-l-0 sm:first:pl-0"
            >
              <dt className="flex items-center gap-1.5 text-[12.5px] text-ink">
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", tone.dot)} />
                {svc.name}
              </dt>
              <dd className={cn("mt-0.5 font-mono text-[11px] tabular-nums", tone.text)}>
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
    </section>
  );
}

function Gate({
  kicker,
  title,
  body,
  primary,
  secondary,
}: {
  kicker: string;
  title: string;
  body: React.ReactNode;
  primary: { href: string; label: string };
  secondary: { href: string; label: string };
}) {
  return (
    <main className="min-h-dvh bg-canvas">
      <div className="mx-auto max-w-[720px] px-5 pt-32 pb-24 sm:px-8">
        <Kicker className="border-b border-ink pb-3 text-ink">{kicker}</Kicker>
        <h1 className="mt-8 font-serif text-[44px] leading-[1.02] tracking-[-0.015em] text-ink">
          {title}
        </h1>
        <p className="mt-5 max-w-[52ch] text-[15px] leading-relaxed text-body">{body}</p>
        <div className="mt-8 flex flex-wrap items-center gap-5">
          <Link
            href={primary.href}
            className="bg-ink px-4 py-2.5 text-[13px] font-medium text-canvas transition-opacity hover:opacity-85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink"
          >
            {primary.label}
          </Link>
          <Link
            href={secondary.href}
            className="text-[13px] text-ink underline decoration-border-strong underline-offset-4 hover:decoration-ink"
          >
            {secondary.label}
          </Link>
        </div>
      </div>
    </main>
  );
}
