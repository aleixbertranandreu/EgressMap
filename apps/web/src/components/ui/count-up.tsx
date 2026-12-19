"use client";

import { useEffect, useRef } from "react";

/**
 * A number that counts up to its value when it first appears and eases between later values.
 * It writes straight to the DOM, so the animation never re-renders the surrounding panel.
 * Remount it (change its `key`) to count from zero again.
 */
export function CountUp({
  value,
  duration = 650,
  className,
}: {
  value: number;
  duration?: number;
  className?: string;
}) {
  const ref = useRef<HTMLSpanElement | null>(null);
  const shown = useRef(0);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = shown.current;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced || from === value) {
      el.textContent = String(value);
      shown.current = value;
      return;
    }
    const start = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const t = Math.min(1, (now - start) / duration);
      const next = Math.round(from + (value - from) * (1 - (1 - t) ** 3));
      el.textContent = String(next);
      shown.current = next;
      if (t < 1) frame = window.requestAnimationFrame(step);
    };
    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [value, duration]);

  return (
    <span ref={ref} className={className}>
      0
    </span>
  );
}
