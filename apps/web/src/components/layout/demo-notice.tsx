/** The backend was self-hosted and has been shut down: say so on every page. */
export function DemoNotice() {
  // One 28px line from `sm` up: the orbit panel is offset by this height (48px bar + 28px).
  return (
    <p
      role="note"
      className="flex items-center justify-center border-t border-amber-border bg-amber-bg px-3 py-1.5 text-center text-[12px] leading-snug text-body sm:h-7 sm:py-0 sm:whitespace-nowrap"
    >
      <span>
        <strong className="font-medium text-amber-ink">Demo mode:</strong> the self-hosted backend
        is shut down, so live scans and data are unavailable.
      </span>
    </p>
  );
}
