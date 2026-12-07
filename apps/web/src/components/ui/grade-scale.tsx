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
        "inline-grid place-items-center rounded-md border font-grade font-extrabold",
        meta.bgClass,
        meta.borderClass,
        meta.textClass,
        size === "sm" ? "size-7 text-[11px]" : "size-9 text-sm",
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
      className={cn("grid grid-cols-6 gap-2", className)}
    >
      {GRADES.map((tier) => {
        const meta = GRADE_META[tier];
        const isCurrent = tier === grade;

        return (
          <div key={tier} className="flex flex-col items-center gap-2">
            <div
              style={{
                backgroundColor: isCurrent ? meta.hex : "rgba(255, 255, 255, 0.1)",
                boxShadow: isCurrent ? meta.barGlow : "none",
                opacity: isCurrent ? 1 : 0.45,
              }}
              className={cn("h-1.5 w-full rounded-full transition-all", isCurrent && "h-2.5")}
            />
            <span
              className={cn(
                "font-grade text-xs",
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

interface GradeHeroProps {
  grade: SovereigntyGrade;
  score: number;
}

export function GradeHero({ grade, score }: GradeHeroProps) {
  const activeMeta = GRADE_META[grade];

  return (
    <div className="space-y-4">
      <div className="flex items-end gap-5">
        <span
          className={cn(
            "select-none font-grade text-[5.5rem] leading-[0.84] font-extrabold tracking-[-0.04em]",
            activeMeta.textClass,
          )}
        >
          {grade}
        </span>

        <div className="min-w-0 space-y-1 pb-1">
          <p className={cn("text-xl font-semibold tracking-tight", activeMeta.textClass)}>
            {activeMeta.label}
          </p>
          <p className="font-mono text-sm text-muted tabular-nums">
            <span className="font-semibold text-ink">{score}</span> / 100
          </p>
          <p className="font-mono text-[10px] tracking-[0.12em] text-muted/75 uppercase">
            Sovereignty Grade
          </p>
        </div>
      </div>

      <GradeSpectrumBar grade={grade} />
    </div>
  );
}
