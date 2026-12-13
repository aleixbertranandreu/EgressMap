export const GRADES = ["S", "A", "B", "C", "D", "F"] as const;

export type SovereigntyGrade = (typeof GRADES)[number];

export interface GradeMeta {
  grade: SovereigntyGrade;
  label: string;
  textClass: string;
  barClass: string;
}

export const GRADE_META: Record<SovereigntyGrade, GradeMeta> = {
  S: {
    grade: "S",
    label: "Sovereign",
    textClass: "text-grade-s",
    barClass: "bg-grade-s",
  },
  A: {
    grade: "A",
    label: "Strong EU",
    textClass: "text-grade-a",
    barClass: "bg-grade-a",
  },
  B: {
    grade: "B",
    label: "Moderate",
    textClass: "text-grade-b",
    barClass: "bg-grade-b",
  },
  C: {
    grade: "C",
    label: "Exposed",
    textClass: "text-grade-c",
    barClass: "bg-grade-c",
  },
  D: {
    grade: "D",
    label: "High Risk",
    textClass: "text-grade-d",
    barClass: "bg-grade-d",
  },
  F: {
    grade: "F",
    label: "Critical",
    textClass: "text-grade-f",
    barClass: "bg-grade-f",
  },
};

export function scoreToGrade(score: number): SovereigntyGrade {
  if (score >= 95) return "S";
  if (score >= 85) return "A";
  if (score >= 70) return "B";
  if (score >= 55) return "C";
  if (score >= 35) return "D";
  return "F";
}
