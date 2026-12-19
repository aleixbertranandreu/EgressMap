"use client";

import { Toggle } from "@base-ui/react/toggle";
import { ToggleGroup } from "@base-ui/react/toggle-group";
import { type ReactNode, useCallback, useState } from "react";
import { cn } from "@/lib/utils";

/* ------------------------------------------------------------------------------------------
 * Atlas editorial kit: the typographic grammar shared by every chapter.
 * Hairline rules, a numbered margin, serif display, mono provenance. No cards, no shadows.
 * ---------------------------------------------------------------------------------------- */

export function Kicker({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <p
      className={cn(
        "font-mono text-[10.5px] font-medium tracking-[0.14em] text-muted uppercase",
        className,
      )}
    >
      {children}
    </p>
  );
}

interface ChapterProps {
  id: string;
  number: string;
  kicker: string;
  title: ReactNode;
  dek: ReactNode;
  /** Extra material under the dek in the sticky margin (key figure, legend). */
  margin?: ReactNode;
  source: string;
  children: ReactNode;
}

/** One chapter: sticky narrative margin on the left, the figure on the right. */
export function Chapter({
  id,
  number,
  kicker,
  title,
  dek,
  margin,
  source,
  children,
}: ChapterProps) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="scroll-mt-[88px] border-t border-border-strong"
    >
      <div className="mx-auto grid max-w-[1280px] gap-x-14 gap-y-10 px-5 py-16 sm:px-8 lg:grid-cols-[minmax(0,330px)_minmax(0,1fr)] lg:py-24">
        <div className="lg:sticky lg:top-20 lg:self-start">
          <div className="flex items-baseline gap-3">
            <span className="font-serif text-[44px] leading-none text-ink/25 tabular-nums italic">
              {number}
            </span>
            <Kicker>{kicker}</Kicker>
          </div>
          <h2
            id={`${id}-title`}
            className="mt-5 font-serif text-[38px] leading-[1.02] tracking-[-0.015em] text-balance text-ink sm:text-[44px]"
          >
            {title}
          </h2>
          <div className="mt-5 max-w-[46ch] text-[15px] leading-[1.65] text-pretty text-body">
            {dek}
          </div>
          {margin ? <div className="mt-8">{margin}</div> : null}
        </div>

        <figure className="min-w-0">
          {children}
          <figcaption className="mt-6 flex items-start gap-2 border-t border-border pt-3 font-mono text-[10.5px] leading-relaxed text-muted">
            <span aria-hidden="true" className="text-ink/40">
              Source
            </span>
            <span>{source}</span>
          </figcaption>
        </figure>
      </div>
    </section>
  );
}

/** A large serif figure with a mono label. Used in the margin and in the masthead. */
export function Figure({
  value,
  unit,
  label,
  tone = "ink",
  className,
}: {
  value: ReactNode;
  unit?: string;
  label: ReactNode;
  tone?: "ink" | "eu" | "amber" | "crimson";
  className?: string;
}) {
  const toneClass = {
    ink: "text-ink",
    eu: "text-eu-ink",
    amber: "text-amber-ink",
    crimson: "text-crimson-ink",
  }[tone];
  return (
    <div className={className}>
      <div className={cn("font-serif text-[56px] leading-[0.9] tabular-nums", toneClass)}>
        {value}
        {unit ? <span className="ml-0.5 text-[0.5em] align-top">{unit}</span> : null}
      </div>
      <div className="mt-2.5 max-w-[30ch] text-[13px] leading-snug text-muted">{label}</div>
    </div>
  );
}

interface SegmentedOption<T extends string> {
  value: T;
  label: string;
}

/** Accessible single-choice segmented control (Base UI ToggleGroup) drawn as underlined text. */
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string;
  value: T;
  options: readonly SegmentedOption<T>[];
  onChange: (next: T) => void;
  className?: string;
}) {
  return (
    <ToggleGroup
      aria-label={label}
      value={[value]}
      onValueChange={(next) => {
        const picked = next[0] as T | undefined;
        if (picked) onChange(picked);
      }}
      className={cn("flex flex-wrap items-center gap-x-4 gap-y-1", className)}
    >
      {options.map((option) => (
        <Toggle
          key={option.value}
          value={option.value}
          className={cn(
            "relative cursor-pointer py-1 text-[12.5px] text-muted transition-colors hover:text-ink",
            "focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink",
            "data-[pressed]:font-medium data-[pressed]:text-ink",
            "after:absolute after:inset-x-0 after:-bottom-px after:h-px after:origin-left after:scale-x-0 after:bg-ink after:transition-transform after:duration-200",
            "data-[pressed]:after:scale-x-100",
          )}
        >
          {option.label}
        </Toggle>
      ))}
    </ToggleGroup>
  );
}

/** Small inline legend swatch. */
export function Swatch({
  shape = "dot",
  className,
}: {
  shape?: "dot" | "ring" | "bar" | "square";
  className?: string;
}) {
  const base = {
    dot: "size-2 rounded-full bg-current",
    ring: "size-2 rounded-full border-[1.5px] border-current",
    bar: "h-[3px] w-3.5 bg-current",
    square: "size-2 bg-current",
  }[shape];
  return <span aria-hidden="true" className={cn("inline-block shrink-0", base, className)} />;
}

export function pct(value: number | null | undefined, digits = 0): string {
  if (value === null || value === undefined) return "—";
  return `${value.toFixed(digits)}%`;
}

const ISO_NAMES =
  typeof Intl !== "undefined" && "DisplayNames" in Intl
    ? new Intl.DisplayNames(["en"], { type: "region" })
    : null;

export function countryName(code: string | null | undefined): string {
  if (!code) return "Unconfirmed";
  try {
    return ISO_NAMES?.of(code.toUpperCase()) ?? code;
  } catch {
    return code;
  }
}

/** Corporate legal names arrive upper-case from GLEIF: set them in a readable case. */
export function legalName(name: string): string {
  if (name !== name.toUpperCase()) return name;
  const keepUpper = new Set([
    "LLC",
    "INC",
    "AG",
    "SE",
    "SA",
    "SAS",
    "BV",
    "NV",
    "GMBH",
    "PLC",
    "AB",
    "OY",
    "ASA",
    "SL",
    "SRL",
    "SPA",
    "LTD",
    "US",
    "EU",
    "UK",
  ]);
  return name
    .toLowerCase()
    .split(/(\s+|-|\.|,)/)
    .map((part) => {
      const bare = part.replace(/[^a-z]/g, "").toUpperCase();
      if (keepUpper.has(bare)) return bare === "GMBH" ? "GmbH" : part.toUpperCase();
      return part.charAt(0).toUpperCase() + part.slice(1);
    })
    .join("");
}

/** Tracks an element's content width so SVG figures keep crisp 1:1 text at every size. */
export function useElementWidth<T extends HTMLElement>(fallback = 720) {
  const [width, setWidth] = useState(fallback);
  const ref = useCallback(
    (node: T | null) => {
      if (!node) return;
      setWidth(node.clientWidth || fallback);
      const observer = new ResizeObserver(([entry]) => {
        if (entry) setWidth(Math.round(entry.contentRect.width));
      });
      observer.observe(node);
      return () => observer.disconnect();
    },
    [fallback],
  );
  return [ref, width] as const;
}
