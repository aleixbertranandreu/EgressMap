"use client";

import { useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Check, ChevronDown, Copy, Download, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { OrbitalGlobeDynamic } from "@/components/globe/orbital-globe-dynamic";
import { DataNotice } from "@/components/ui/data-state";
import { DOT_COLOR } from "@/components/ui/sovereignty-category";
import { ApiRequestError } from "@/lib/api/client";
import { useDomainDossier, useScanQuota } from "@/lib/api/hooks";
import { followRun, startDomainScan } from "@/lib/api/stream";
import { useAuthSession } from "@/lib/api/use-auth";
import { GRADE_META } from "@/lib/grades";
import type { EgressArc, ScanPhase, SovereigntyCategory } from "@/lib/types";
import { cn } from "@/lib/utils";
import { useDeviceLocation } from "@/lib/viewer-location";

const DOSSIER_GLOBE_CENTER: [number, number] = [-18, 41];

/** Plain-English verdict per category: what a visitor needs to know, no jargon. */
const CATEGORY_META: Record<SovereigntyCategory, { label: string; textClass: string }> = {
  NON_EU_DIRECT: { label: "Server outside the EU", textClass: "text-crimson-ink" },
  EU_EDGE_US_PARENT: { label: "EU server, non-EU company", textClass: "text-amber-ink" },
  EU_EDGE_UNCONFIRMED: { label: "EU server, owner unknown", textClass: "text-cobalt-ink" },
  EU_SOVEREIGN: { label: "EU server, EU company", textClass: "text-eu-ink" },
};
const APPROXIMATE_META = { label: "Location approximate", textClass: "text-muted" };

const CATEGORY_ORDER: readonly (SovereigntyCategory | null)[] = [
  "NON_EU_DIRECT",
  "EU_EDGE_US_PARENT",
  "EU_EDGE_UNCONFIRMED",
  "EU_SOVEREIGN",
  null,
];

interface CompanyGroup {
  key: string;
  company: string;
  country: string | null;
  worstCategory: SovereigntyCategory | null;
  arcs: EgressArc[];
}

function verdictOf(arc: EgressArc) {
  return arc.category ? CATEGORY_META[arc.category] : APPROXIMATE_META;
}

interface DomainDossierViewProps {
  domain: string;
}

export function DomainDossierView({ domain }: DomainDossierViewProps) {
  const queryClient = useQueryClient();
  const query = useDomainDossier(domain, { keepPrevious: true });
  const { viewer, requestExactLocation } = useDeviceLocation();
  const signedIn = useAuthSession() !== null;
  const quota = useScanQuota();
  // Unknown quota (loading/offline) lets the click through: the server is the one that decides.
  const scanAccess: ScanAccess = signedIn
    ? "member"
    : quota.data && (quota.data.remaining ?? 0) <= 0
      ? "trial_used"
      : "free_trial";
  // If an unscanned domain returns 404, don't show the previous domain's dossier behind it
  const dossier = query.error === "not_found" ? undefined : query.data;

  const [phase, setPhase] = useState<ScanPhase>("pre_consent");
  const [selectedArcId, setSelectedArcId] = useState<string | null>(null);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [scan, setScan] = useState<{ running: boolean; message: string | null }>({
    running: false,
    message: null,
  });

  const handleSelectArc = useCallback((arc: EgressArc) => {
    setSelectedArcId(arc.id);
  }, []);

  function copyValue(key: string, value: string) {
    void navigator.clipboard?.writeText(value);
    setCopiedKey(key);
    window.setTimeout(() => {
      setCopiedKey((current) => (current === key ? null : current));
    }, 1500);
  }

  const arcs = dossier?.arcs;
  const phaseArcs = useMemo(() => arcs?.filter((a) => a.phase === phase) ?? [], [arcs, phase]);
  const rows = useMemo(
    () =>
      [...phaseArcs].sort((a, b) => {
        const diff = CATEGORY_ORDER.indexOf(a.category) - CATEGORY_ORDER.indexOf(b.category);
        return diff !== 0 ? diff : b.requests - a.requests;
      }),
    [phaseArcs],
  );
  const companyGroups = useMemo<CompanyGroup[]>(() => {
    const byCompany = new Map<string, CompanyGroup>();
    for (const arc of rows) {
      const company = arc.legalParent ?? "Owner not confirmed";
      const key = `${company}::${arc.ownerCountry ?? ""}`;
      const existing = byCompany.get(key);
      if (existing) {
        existing.arcs.push(arc);
        if (CATEGORY_ORDER.indexOf(arc.category) < CATEGORY_ORDER.indexOf(existing.worstCategory)) {
          existing.worstCategory = arc.category;
        }
      } else {
        byCompany.set(key, {
          key,
          company,
          country: arc.ownerCountry,
          worstCategory: arc.category,
          arcs: [arc],
        });
      }
    }
    return Array.from(byCompany.values()).sort((a, b) => {
      const diff =
        CATEGORY_ORDER.indexOf(a.worstCategory) - CATEGORY_ORDER.indexOf(b.worstCategory);
      return diff !== 0 ? diff : b.arcs.length - a.arcs.length;
    });
  }, [rows]);
  const phaseUnlocated = useMemo(
    () => dossier?.unlocated.filter((u) => u.phase === phase) ?? [],
    [dossier?.unlocated, phase],
  );
  const persisting = useMemo(
    () => new Set(dossier?.summary.persistingHosts ?? []),
    [dossier?.summary.persistingHosts],
  );
  const selectedArc = useMemo(
    () => phaseArcs.find((arc) => arc.id === selectedArcId) ?? null,
    [phaseArcs, selectedArcId],
  );

  async function runScan() {
    setScan({ running: true, message: "Queuing scan…" });
    try {
      const { runId } = await startDomainScan(`https://${domain}`);
      await followRun(runId, (event) => {
        setScan({ running: true, message: event.message });
        if (
          event.stage.startsWith("stored:") ||
          event.stage.startsWith("gleif:") ||
          event.finished
        ) {
          void queryClient.invalidateQueries({ queryKey: ["analytics"] });
        }
      });
      await queryClient.invalidateQueries({ queryKey: ["analytics"] });
      setScan({ running: false, message: null });
    } catch (err) {
      setScan({
        running: false,
        message:
          err instanceof ApiRequestError
            ? err.status === 401
              ? "Sign in to run a scan."
              : err.message
            : "Could not reach the scan service.",
      });
    } finally {
      // the free try may have just been spent (or refused): refresh what the buttons show
      void queryClient.invalidateQueries({ queryKey: ["scan-quota"] });
    }
  }

  function exportJsonReport() {
    if (!dossier) return;
    const payload = { exportedAt: new Date().toISOString(), dossier };
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `egressmap-${dossier.domain}.json`;
    link.click();
    URL.revokeObjectURL(url);
  }

  if (!dossier) {
    return (
      <main className="min-h-[calc(100dvh-48px)] bg-canvas">
        <div className="mx-auto max-w-[920px] px-6 pt-12 pb-24">
          <div className="mb-8">
            <Link
              href="/dashboard"
              className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
            >
              <ArrowLeft className="size-3.5" />
              Back to rankings
            </Link>
          </div>
          {query.isLoading ? (
            <DataNotice kind="loading" title={`Loading ${domain}`} />
          ) : query.error === "not_found" ? (
            <DataNotice
              kind="empty"
              title={`${domain} has not been checked yet`}
              action={<ScanButton running={scan.running} access={scanAccess} onScan={runScan} />}
            >
              {scan.running
                ? (scan.message ?? "Scanning…")
                : (scan.message ??
                  "A scan opens this website in a browser, records every outside service it contacts before and after you reject cookies, and finds where those servers are and who owns them.")}
            </DataNotice>
          ) : (
            <DataNotice
              kind="offline"
              title="Report unavailable"
              action={
                <button
                  type="button"
                  onClick={query.refetch}
                  className="cursor-pointer rounded-[4px] border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:bg-subtle"
                >
                  Try again
                </button>
              }
            >
              The EgressMap API did not respond.
            </DataNotice>
          )}
        </div>
      </main>
    );
  }

  const { summary, status } = dossier;
  const gradeMeta = dossier.grade ? GRADE_META[dossier.grade] : null;
  const visibleGroups = showAll ? companyGroups : companyGroups.slice(0, 4);
  const placeLine = [dossier.originCity, dossier.originCountry].filter(Boolean).join(", ");

  return (
    <main className="min-h-[calc(100dvh-48px)] bg-canvas">
      <div className="mx-auto max-w-[1120px] space-y-10 px-6 pt-8 pb-24">
        <Link
          href="/dashboard"
          className="inline-flex items-center gap-1.5 text-xs text-muted transition-colors hover:text-ink"
        >
          <ArrowLeft className="size-3.5" />
          Back to rankings
        </Link>

        {/* 1. The answer, in one sentence */}
        <section aria-labelledby="verdict-title" className="space-y-5">
          <div className="flex items-start justify-between gap-6">
            <div className="min-w-0 space-y-2">
              <h1
                id="verdict-title"
                className="truncate text-3xl font-semibold tracking-[-0.03em] text-ink"
              >
                {dossier.domain}
              </h1>
              <p className="text-xs text-muted">
                {dossier.sector}
                {placeLine ? ` · hosted in ${placeLine}` : ""}
              </p>
            </div>
            {dossier.grade && gradeMeta ? (
              <div className="shrink-0 text-right">
                <span
                  className={cn(
                    "block select-none font-grade text-[4.5rem] leading-[0.82] font-extrabold tracking-[-0.04em]",
                    gradeMeta.textClass,
                  )}
                >
                  {dossier.grade}
                </span>
                <span className="mt-1.5 block text-xs text-muted">
                  {gradeMeta.label} ·{" "}
                  <span className="font-mono tabular-nums">{dossier.score}</span>
                  /100
                </span>
              </div>
            ) : (
              <span className="shrink-0 pt-2 text-xs text-muted">Not graded</span>
            )}
          </div>

          <p className="max-w-[760px] text-lg leading-snug text-ink">{summary.headline}</p>

          <dl className="grid max-w-[760px] grid-cols-3 gap-6 border-y border-border py-4">
            <Figure
              value={summary.contacted}
              label="outside services contacted"
              hint="Third-party hosts this site loads before you answer the cookie banner."
            />
            <Figure
              value={summary.nonEuOwned}
              label="owned by non-EU companies"
              tone={summary.nonEuOwned > 0 ? "text-amber-ink" : undefined}
              hint="Located third-party services whose parent company is based outside the EU."
            />
            <Figure
              value={summary.approximate + summary.unlocated}
              label="could not be placed exactly"
              hint="Drawn only at country level, or not placed at all. They do not count in the grade."
            />
          </dl>

          <p
            className={cn("text-xs", status.kind === "complete" ? "text-muted" : "text-amber-ink")}
          >
            {status.reason}
          </p>
        </section>

        {/* 2. Where the data goes */}
        <section aria-labelledby="map-title" className="space-y-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div className="flex flex-wrap items-baseline gap-3">
              <h2 id="map-title" className="text-sm font-semibold text-ink">
                Where the data goes
              </h2>
              {viewer?.canRequestExact ? (
                <button
                  type="button"
                  onClick={requestExactLocation}
                  className="cursor-pointer text-[11px] text-muted underline underline-offset-4 transition-colors hover:text-ink"
                >
                  Use exact device location
                </button>
              ) : null}
            </div>
            <MapLegend />
          </div>
          <div className="h-[440px] overflow-hidden border border-border">
            <OrbitalGlobeDynamic
              arcs={phaseArcs}
              viewer={viewer ? { coords: viewer.coords, label: viewer.label } : null}
              originCoords={dossier.originCoords}
              originLabel={placeLine ? `${dossier.domain} (${placeLine})` : dossier.domain}
              initialCenter={DOSSIER_GLOBE_CENTER}
              initialZoom={1.5}
              focusCenter={selectedArc ? selectedArc.targetCoords : null}
              autoRotate={false}
              showControls
              showAttribution={false}
              selectedArcId={selectedArcId}
              onSelectArc={handleSelectArc}
              className="size-full"
            />
          </div>
        </section>

        {/* 3. What happens when you say no to cookies */}
        <section aria-labelledby="services-title" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-4">
            <div className="space-y-1">
              <h2 id="services-title" className="text-sm font-semibold text-ink">
                Who receives the data
              </h2>
              <p
                className={cn(
                  "max-w-[640px] text-sm",
                  summary.persistingCount ? "text-crimson-ink" : "text-body",
                )}
              >
                {summary.afterReject}
              </p>
            </div>
            <div
              role="tablist"
              aria-label="Cookie choice"
              className="inline-flex rounded-[4px] border border-border-strong p-0.5 text-xs"
            >
              {(
                [
                  ["pre_consent", "Before you answer"],
                  ["post_reject", "After rejecting cookies"],
                ] as const
              ).map(([value, label]) => (
                <button
                  key={value}
                  role="tab"
                  type="button"
                  aria-selected={phase === value}
                  onClick={() => {
                    setPhase(value);
                    setSelectedArcId(null);
                    setShowAll(false);
                  }}
                  className={cn(
                    "cursor-pointer rounded-[3px] px-3 py-1.5 transition-colors",
                    phase === value
                      ? "bg-ink font-medium text-canvas"
                      : "text-muted hover:text-ink",
                  )}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

          {rows.length === 0 ? (
            <p className="py-8 text-sm text-muted">
              {phase === "post_reject"
                ? "No outside service was contacted after rejecting cookies."
                : "No outside service was recorded for this scan."}
            </p>
          ) : (
            <div className="space-y-6">
              {visibleGroups.map((group) => {
                const groupVerdict = group.worstCategory
                  ? CATEGORY_META[group.worstCategory]
                  : APPROXIMATE_META;
                return (
                  <div key={group.key} className="space-y-1">
                    <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-border pb-2">
                      <div className="flex items-baseline gap-2">
                        <h3 className="text-sm font-semibold text-ink">{group.company}</h3>
                        {group.country ? (
                          <span className="font-mono text-xs text-muted">{group.country}</span>
                        ) : null}
                      </div>
                      <div className="flex items-center gap-3 text-xs">
                        <span className={cn("font-medium", groupVerdict.textClass)}>
                          {groupVerdict.label}
                        </span>
                        <span className="font-mono text-muted tabular-nums">
                          {group.arcs.length} {group.arcs.length === 1 ? "service" : "services"}
                        </span>
                      </div>
                    </div>

                    <div className="divide-y divide-border">
                      {group.arcs.map((arc) => (
                        <ServiceRow
                          key={arc.id}
                          arc={arc}
                          stillContacted={
                            phase === "pre_consent" && persisting.has(arc.targetDomain)
                          }
                          expanded={selectedArcId === arc.id}
                          copiedKey={copiedKey}
                          onToggle={() =>
                            setSelectedArcId(selectedArcId === arc.id ? null : arc.id)
                          }
                          onCopy={copyValue}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}

              {companyGroups.length > 4 ? (
                <button
                  type="button"
                  onClick={() => setShowAll((v) => !v)}
                  className="cursor-pointer text-xs font-medium text-ink underline underline-offset-4"
                >
                  {showAll
                    ? "Show fewer companies"
                    : `Show all ${companyGroups.length} companies (${rows.length} services)`}
                </button>
              ) : null}
            </div>
          )}

          {phaseUnlocated.length > 0 ? (
            <details className="text-xs text-muted">
              <summary className="cursor-pointer select-none hover:text-ink">
                {phaseUnlocated.length} contact{phaseUnlocated.length === 1 ? "" : "s"} could not be
                placed on the map
              </summary>
              <ul className="mt-2 space-y-1 font-mono">
                {phaseUnlocated.map((u) => (
                  <li key={`${u.phase}:${u.host}:${u.ip}`}>
                    {u.host} <span className="text-muted/70">({u.ip})</span>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>

        {/* 4. How it was graded + actions */}
        <section className="space-y-4 border-t border-border pt-6">
          <details className="text-xs text-muted">
            <summary className="cursor-pointer select-none hover:text-ink">
              How is the grade calculated?
            </summary>
            <p className="mt-2 max-w-[640px] leading-relaxed">
              Half the grade comes from the website&rsquo;s own servers and half from the unique
              third-party companies it loads (or 100% from its own servers if no third party was
              placed). Each located server scores 1 (EU server, EU company), 0.5 (EU server, company
              outside the EU or unconfirmed) or 0 (server outside the EU). Services placed only by
              country are left out because the country often only shows where the owner is
              registered.
            </p>
          </details>
          {scan.message ? (
            <p className={cn("text-xs", scan.running ? "text-cobalt-ink" : "text-amber-ink")}>
              {scan.message}
            </p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            {scanAccess === "trial_used" ? (
              <Link
                href="/login"
                className="inline-flex items-center justify-center rounded-[4px] bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas transition-opacity hover:opacity-85"
              >
                Sign in to scan again
              </Link>
            ) : (
              <button
                type="button"
                disabled={scan.running}
                onClick={runScan}
                className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[4px] bg-ink px-3.5 py-1.5 text-xs font-medium text-canvas transition-opacity hover:opacity-85 disabled:opacity-45"
              >
                <RefreshCw className={cn("size-3.5", scan.running && "animate-spin")} />
                {scan.running
                  ? "Scanning…"
                  : scanAccess === "free_trial"
                    ? "Scan again (free try)"
                    : "Scan again"}
              </button>
            )}
            <button
              type="button"
              onClick={exportJsonReport}
              className="inline-flex cursor-pointer items-center justify-center gap-1.5 rounded-[4px] border border-border-strong px-3.5 py-1.5 text-xs font-medium text-ink transition-colors hover:border-ink"
            >
              <Download className="size-3.5" />
              Download JSON
            </button>
          </div>
        </section>
      </div>
    </main>
  );
}

function Figure({
  value,
  label,
  hint,
  tone,
}: {
  value: number;
  label: string;
  hint: string;
  tone?: string;
}) {
  return (
    <div className="space-y-1" title={hint}>
      <dd className={cn("font-mono text-3xl font-semibold tabular-nums", tone ?? "text-ink")}>
        {value}
      </dd>
      <dt className="text-xs leading-snug text-muted">{label}</dt>
    </div>
  );
}

function MapLegend() {
  const items: [string, string][] = [
    ["bg-[rgb(56,189,248)]", "Your device to website server"],
    ["bg-eu-ink", "EU server, EU company"],
    ["bg-amber-ink", "EU server, non-EU company"],
    ["bg-crimson-ink", "Server outside the EU"],
    ["bg-[rgb(20,184,166)]", "From the server to the company's home country (approximate)"],
    ["bg-[rgb(148,155,168)]", "Only the country is known"],
  ];
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] text-muted">
      {items.map(([dot, label]) => (
        <li key={label} className="inline-flex items-center gap-1.5">
          <span aria-hidden="true" className={cn("h-0.5 w-4 rounded-full", dot)} />
          {label}
        </li>
      ))}
    </ul>
  );
}

function ServiceRow({
  arc,
  stillContacted,
  expanded,
  copiedKey,
  onToggle,
  onCopy,
}: {
  arc: EgressArc;
  stillContacted: boolean;
  expanded: boolean;
  copiedKey: string | null;
  onToggle: () => void;
  onCopy: (key: string, value: string) => void;
}) {
  const verdict = verdictOf(arc);
  const place = arc.physicalCity
    ? `${arc.physicalCity}, ${arc.physicalCountry}`
    : arc.physicalCountry;

  return (
    <div>
      <button
        type="button"
        aria-expanded={expanded}
        onClick={onToggle}
        className="grid w-full cursor-pointer grid-cols-1 items-center gap-1 py-2.5 text-left transition-colors hover:bg-subtle/70 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)_minmax(0,1.3fr)_20px] md:gap-3"
      >
        <div className="flex min-w-0 items-center gap-2.5">
          <span
            aria-hidden="true"
            className={cn(
              "size-1.5 shrink-0 rounded-full",
              arc.category ? DOT_COLOR[arc.category] : "bg-muted",
            )}
          />
          <span className="min-w-0">
            <span className="block truncate font-mono text-[12.5px] font-medium text-ink">
              {arc.targetDomain}
            </span>
            {stillContacted ? (
              <span className="block text-[11px] text-crimson-ink">
                Still contacted after rejecting cookies
              </span>
            ) : null}
          </span>
        </div>
        <div className="truncate text-xs text-body">
          {place}
          {arc.precision === "country" ? <span className="text-muted"> (approx.)</span> : null}
        </div>
        <div className={cn("text-xs font-medium", verdict.textClass)}>{verdict.label}</div>
        <div className="hidden justify-end text-muted md:flex">
          <ChevronDown
            className={cn(
              "size-3.5 transition-transform duration-150",
              expanded && "rotate-180 text-ink",
            )}
          />
        </div>
      </button>

      {expanded ? <ForensicDrawer arc={arc} copiedKey={copiedKey} onCopy={onCopy} /> : null}
    </div>
  );
}

function ForensicDrawer({
  arc,
  copiedKey,
  onCopy,
}: {
  arc: EgressArc;
  copiedKey: string | null;
  onCopy: (key: string, value: string) => void;
}) {
  const ipKey = `ip-${arc.id}`;
  const leiKey = `lei-${arc.id}`;

  return (
    <div className="bg-subtle px-4 py-3.5 text-xs">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="space-y-1">
          <p className="text-[11px] text-muted">IP address</p>
          <div className="flex items-center gap-2">
            <span className="font-mono text-ink">{arc.ip}</span>
            <button
              type="button"
              onClick={() => onCopy(ipKey, arc.ip)}
              className="inline-flex cursor-pointer items-center gap-1 text-[11px] text-muted transition-colors hover:text-ink"
            >
              {copiedKey === ipKey ? (
                <>
                  <Check className="size-3 text-eu-ink" />
                  Copied
                </>
              ) : (
                <>
                  <Copy className="size-3" />
                  Copy
                </>
              )}
            </button>
          </div>
        </div>

        <div className="space-y-1">
          <p className="text-[11px] text-muted">Network (ASN)</p>
          <p className="font-mono text-ink">{arc.asn ?? "Not resolved"}</p>
        </div>

        <div className="space-y-1">
          <p className="text-[11px] text-muted">GLEIF LEI</p>
          {arc.lei ? (
            <div className="flex items-center gap-2">
              <span className="truncate font-mono text-ink">{arc.lei}</span>
              <button
                type="button"
                onClick={() => onCopy(leiKey, arc.lei ?? "")}
                className="inline-flex shrink-0 cursor-pointer items-center text-muted transition-colors hover:text-ink"
              >
                {copiedKey === leiKey ? (
                  <Check className="size-3 text-eu-ink" />
                ) : (
                  <Copy className="size-3" />
                )}
              </button>
            </div>
          ) : (
            <p className="text-muted">Unresolved</p>
          )}
        </div>

        <div className="space-y-1">
          <p className="text-[11px] text-muted">JS initiator</p>
          <p className="truncate font-mono text-body" title={arc.jsInitiator ?? undefined}>
            {arc.jsInitiator ?? "Document / direct"}
          </p>
        </div>
      </div>

      {arc.advice ? (
        <div className="mt-3 border-t border-border pt-2.5">
          <p className="leading-relaxed text-body">{arc.advice}</p>
        </div>
      ) : null}
    </div>
  );
}

type ScanAccess = "member" | "free_trial" | "trial_used";

function ScanButton({
  running,
  access,
  onScan,
}: {
  running: boolean;
  access: ScanAccess;
  onScan: () => void;
}) {
  if (access === "trial_used") {
    return (
      <div className="flex flex-col items-center gap-1.5">
        <Link
          href="/login"
          className="inline-flex rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85"
        >
          Sign in to scan this site
        </Link>
        <span className="text-[11px] text-muted">Your free scan has been used.</span>
      </div>
    );
  }
  return (
    <div className="flex flex-col items-center gap-1.5">
      <button
        type="button"
        disabled={running}
        onClick={onScan}
        className="inline-flex cursor-pointer items-center gap-1.5 rounded-[4px] bg-ink px-4 py-2 text-xs font-medium text-canvas transition-opacity hover:opacity-85 disabled:opacity-50"
      >
        <RefreshCw className={cn("size-3.5", running && "animate-spin")} />
        {running ? "Scanning…" : access === "free_trial" ? "Run your free scan" : "Scan now"}
      </button>
      {access === "free_trial" && !running ? (
        <span className="text-[11px] text-muted">No account needed · 1 free scan per visitor</span>
      ) : null}
    </div>
  );
}
