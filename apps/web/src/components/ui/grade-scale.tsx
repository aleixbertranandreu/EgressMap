import { GRADE_META, GRADES, type SovereigntyGrade } from "@/lib/grades";
import { cn } from "@/lib/utils";

interface GradeBadgeProps {
  grade: SovereigntyGrade;
  className?: string;
}

/** Pure typographic grade letter — zero box, gradient, or glow. */
export function GradeBadge({ grade, className }: GradeBadgeProps) {
  const meta = GRADE_META[grade];
  return (
    <span
      className={cn(
        "inline-block font-grade text-sm leading-none font-extrabold tracking-tight",
        meta.textClass,
        className,
      )}
    >
      {grade}
    </span>
  );
}

interface GradeSpectrumBarProps {
  grade: SovereigntyGrade;
  className?: string;
}

/**
 * Completely flat, matte 6-step S -> F architectural scale.
 * Keeps only crisp single-letter markers inside the 6 columns so labels never collide
 * in narrow 410px sidebars; the human-readable verdict sits in the header pill above.
 */
export function GradeSpectrumBar({ grade, className }: GradeSpectrumBarProps) {
  return (
    <div
      role="img"
      aria-label={`Sovereignty grade ${grade} (${GRADE_META[grade].label}) on a scale from S to F`}
      className={cn("grid grid-cols-6 gap-2", className)}
    >
      {GRADES.map((item) => {
        const meta = GRADE_META[item];
        const isActive = item === grade;

        return (
          <div key={item} className="space-y-1.5">
            <div
              className={cn(
                "h-[3px] rounded-[1px] transition-colors",
                isActive ? meta.barClass : "bg-border",
              )}
            />
            <div className="flex items-center justify-between">
              <span
                className={cn(
                  "font-grade text-[11px] leading-none font-bold",
                  isActive ? meta.textClass : "text-muted/50",
                )}
              >
                {item}
              </span>
              {isActive ? (
                <span aria-hidden="true" className={cn("size-1.5 rounded-full", meta.barClass)} />
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
