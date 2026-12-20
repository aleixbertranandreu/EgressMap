import { cn } from "@/lib/utils";

interface BrandMarkProps {
  className?: string;
}

/**
 * EgressMap geometric monochrome mark:
 * Concentric orbital rings with an open northeast horizon and a single precision egress vector.
 */
export function BrandMark({ className }: BrandMarkProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      aria-hidden="true"
      className={cn("size-6 shrink-0", className)}
    >
      {/* Outer orbital ring with clean northeast egress break */}
      <path
        d="M26.2 14.2A10.4 10.4 0 1 1 17.8 5.8"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
      />

      {/* Inner horizon ring */}
      <path
        d="M21.2 15.2A5.3 5.3 0 1 1 16.8 10.8"
        stroke="currentColor"
        strokeOpacity="0.38"
        strokeWidth="1.9"
        strokeLinecap="round"
      />

      {/* Precision egress trajectory exiting the orbital ring */}
      <path d="M16 16L25.8 6.2" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" />
      <path
        d="M21 6.2H25.8V11"
        stroke="currentColor"
        strokeWidth="2.2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
