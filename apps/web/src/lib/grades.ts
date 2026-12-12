export const GRADES = ["S", "A", "B", "C", "D", "F"] as const;

export type SovereigntyGrade = (typeof GRADES)[number];

export interface GradeMeta {
  grade: SovereigntyGrade;
  label: string;
  hex: string;
  textClass: string;
  bgClass: string;
  borderClass: string;
  sectionWash: string;
  barGlow: string;
}

export const GRADE_META: Record<SovereigntyGrade, GradeMeta> = {
  S: {
    grade: "S",
    label: "Sovereign",
    hex: "#4ade80",
    textClass: "text-[#4ade80]",
    bgClass: "bg-[#4ade80]/12",
    borderClass: "border-[#4ade80]/35",
    sectionWash:
      "radial-gradient(ellipse 85% 55% at 10% 100%, rgba(74, 222, 128, 0.11) 0%, rgba(74, 222, 128, 0.03) 45%, rgba(9, 9, 11, 0) 80%)",
    barGlow: "0 0 12px rgba(74, 222, 128, 0.45)",
  },
  A: {
    grade: "A",
    label: "Strong EU",
    hex: "#34d399",
    textClass: "text-[#34d399]",
    bgClass: "bg-[#34d399]/12",
    borderClass: "border-[#34d399]/35",
    sectionWash:
      "radial-gradient(ellipse 85% 55% at 26% 100%, rgba(52, 211, 153, 0.11) 0%, rgba(52, 211, 153, 0.03) 45%, rgba(9, 9, 11, 0) 80%)",
    barGlow: "0 0 12px rgba(52, 211, 153, 0.45)",
  },
  B: {
    grade: "B",
    label: "Moderate",
    hex: "#60a5fa",
    textClass: "text-[#60a5fa]",
    bgClass: "bg-[#60a5fa]/12",
    borderClass: "border-[#60a5fa]/35",
    sectionWash:
      "radial-gradient(ellipse 85% 55% at 42% 100%, rgba(96, 165, 250, 0.11) 0%, rgba(96, 165, 250, 0.03) 45%, rgba(9, 9, 11, 0) 80%)",
    barGlow: "0 0 12px rgba(96, 165, 250, 0.45)",
  },
  C: {
    grade: "C",
    label: "Exposed",
    hex: "#f59e0b",
    textClass: "text-[#f59e0b]",
    bgClass: "bg-[#f59e0b]/12",
    borderClass: "border-[#f59e0b]/35",
    sectionWash:
      "radial-gradient(ellipse 85% 55% at 58% 100%, rgba(245, 158, 11, 0.11) 0%, rgba(245, 158, 11, 0.03) 45%, rgba(9, 9, 11, 0) 80%)",
    barGlow: "0 0 12px rgba(245, 158, 11, 0.45)",
  },
  D: {
    grade: "D",
    label: "High Risk",
    hex: "#fb923c",
    textClass: "text-[#fb923c]",
    bgClass: "bg-[#fb923c]/12",
    borderClass: "border-[#fb923c]/35",
    sectionWash:
      "radial-gradient(ellipse 85% 55% at 74% 100%, rgba(251, 146, 60, 0.11) 0%, rgba(251, 146, 60, 0.03) 45%, rgba(9, 9, 11, 0) 80%)",
    barGlow: "0 0 12px rgba(251, 146, 60, 0.45)",
  },
  F: {
    grade: "F",
    label: "Critical",
    hex: "#f87171",
    textClass: "text-[#f87171]",
    bgClass: "bg-[#f87171]/12",
    borderClass: "border-[#f87171]/35",
    sectionWash:
      "radial-gradient(ellipse 85% 55% at 90% 100%, rgba(248, 113, 113, 0.12) 0%, rgba(248, 113, 113, 0.03) 45%, rgba(9, 9, 11, 0) 80%)",
    barGlow: "0 0 12px rgba(248, 113, 113, 0.5)",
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
