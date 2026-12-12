import { GRADE_META, GRADES, type SovereigntyGrade } from "@/lib/grades";
import { cn } from "@/lib/utils";

interface GradeBadgeProps {
  grade: SovereigntyGrade;
  size?: "sm" | "md";
  className?: string;
}

export function GradeBadge({ grade, size = "sm", className }: GradeBadgeProps) {
  const meta = GRADE_META[grade];

  return (
    <span
      className={cn(
        "inline-block font-grade leading-none font-extrabold",
        meta.textClass,
        size === "sm" ? "text-sm" : "text-base",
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

export function GradeSpectrumBar({ grade, className }: GradeSpectrumBarProps) {
  return (
    <div
      role="img"
      aria-label={`Grade ${grade} on S to F scale`}
      className={cn("grid grid-cols-6 gap-1.5", className)}
    >
      {GRADES.map((tier) => {
        const meta = GRADE_META[tier];
        const isCurrent = tier === grade;

        return (
          <div key={tier} className="flex flex-col items-center gap-2">
            <div
              style={{
                backgroundColor: isCurrent ? meta.hex : "rgba(255, 255, 255, 0.09)",
                boxShadow: isCurrent ? meta.barGlow : "none",
                opacity: isCurrent ? 1 : 0.55,
              }}
              className={cn("w-full rounded-[2px] transition-all", isCurrent ? "h-2" : "h-1")}
            />
            <span
              className={cn(
                "font-grade text-[11px]",
                isCurrent ? cn("font-extrabold", meta.textClass) : "font-bold text-muted/45",
              )}
            >
              {tier}
            </span>
          </div>
        );
      })}
    </div>
  );
}
