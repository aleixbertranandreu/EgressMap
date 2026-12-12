import { GRADE_META, GRADES, type SovereigntyGrade } from "@/lib/grades";
import { cn } from "@/lib/utils";

interface GradeBadgeProps {
  grade: SovereigntyGrade;
  className?: string;
}

/** Pure typographic grade indicator — zero box, border, or pill behind the letter. */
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

/** Precision 6-step S -> F scale bar with restrained directional highlight on the active tier. */
export function GradeSpectrumBar({ grade, className }: GradeSpectrumBarProps) {
  return (
    <div
      role="img"
      aria-label={`Sovereignty grade ${grade} on a scale from S to F`}
      className={cn("grid grid-cols-6 gap-1.5", className)}
    >
      {GRADES.map((item) => {
        const meta = GRADE_META[item];
        const isActive = item === grade;

        return (
          <div key={item} className="space-y-1.5">
            <div
              className="h-1 rounded-[1px] transition-all"
              style={{
                backgroundColor: isActive ? meta.hex : "rgba(255, 255, 255, 0.08)",
                boxShadow: isActive ? meta.barGlow : "none",
              }}
            />
            <div className="flex items-center justify-between px-0.5">
              <span
                className={cn(
                  "font-grade text-[11px] leading-none font-bold",
                  isActive ? meta.textClass : "text-muted/45",
                )}
              >
                {item}
              </span>
              {isActive ? (
                <span className="hidden text-[11px] font-medium text-body sm:inline">
                  {meta.label}
                </span>
              ) : null}
            </div>
          </div>
        );
      })}
    </div>
  );
}
