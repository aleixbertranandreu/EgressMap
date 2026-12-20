"use client";

import { Select } from "@base-ui/react/select";
import { cn } from "@/lib/utils";

export interface SelectOption {
  value: string;
  label: string;
}

/** A compact single-choice dropdown in the same language as the account menu. */
export function SelectField({
  value,
  options,
  onChange,
  label,
  className,
}: {
  value: string;
  options: SelectOption[];
  onChange: (value: string) => void;
  /** Accessible name; the trigger shows the selected option. */
  label: string;
  className?: string;
}) {
  return (
    <Select.Root
      items={options}
      value={value}
      onValueChange={(next) => {
        if (typeof next === "string") onChange(next);
      }}
    >
      <Select.Trigger
        aria-label={label}
        className={cn(
          "inline-flex cursor-pointer items-center justify-between gap-3 rounded-[8px] border border-border bg-subtle py-2 pr-2.5 pl-3 text-xs text-ink transition-colors hover:border-border-strong focus-visible:border-border-strong focus-visible:outline-none data-[popup-open]:border-border-strong",
          className,
        )}
      >
        <Select.Value className="truncate" />
        <Select.Icon className="text-muted">
          <svg aria-hidden="true" width="9" height="6" viewBox="0 0 9 6" fill="none">
            <path d="M1 1.25 4.5 4.75 8 1.25" stroke="currentColor" strokeWidth="1.3" />
          </svg>
        </Select.Icon>
      </Select.Trigger>
      <Select.Portal>
        <Select.Positioner sideOffset={6} alignItemWithTrigger={false} className="z-50">
          <Select.Popup className="max-h-[min(var(--available-height),320px)] min-w-[var(--anchor-width)] origin-[var(--transform-origin)] overflow-y-auto rounded-[8px] border border-border-strong bg-surface-solid p-1 shadow-[0_8px_24px_rgba(0,0,0,0.18)] transition-[transform,opacity] duration-150 data-[ending-style]:scale-[0.98] data-[ending-style]:opacity-0 data-[starting-style]:scale-[0.98] data-[starting-style]:opacity-0">
            {options.map((option) => (
              <Select.Item
                key={option.value}
                value={option.value}
                className="flex cursor-pointer items-center justify-between gap-6 rounded-[6px] px-2.5 py-1.5 text-xs text-body outline-none select-none data-[highlighted]:bg-subtle data-[highlighted]:text-ink data-[selected]:text-ink"
              >
                <Select.ItemText>{option.label}</Select.ItemText>
                <Select.ItemIndicator>
                  <span aria-hidden="true" className="block size-1.5 rounded-full bg-ink" />
                </Select.ItemIndicator>
              </Select.Item>
            ))}
          </Select.Popup>
        </Select.Positioner>
      </Select.Portal>
    </Select.Root>
  );
}
