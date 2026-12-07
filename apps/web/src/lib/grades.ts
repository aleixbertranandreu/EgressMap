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
    hex: "#34d399",
    textClass: "text-[#34d399]",
    bgClass: "bg-[#34d399]/16",
    borderClass: "border-[#34d399]/45",
    sectionWash:
      "radial-gradient(ellipse 115% 80% at 10% 80%, rgba(52, 211, 153, 0.28) 0%, rgba(52, 211, 153, 0.1) 42%, rgba(5, 9, 20, 0) 82%)",
    barGlow: "0 0 18px rgba(52, 211, 153, 0.85), 0 0 40px rgba(52, 211, 153, 0.4)",
  },
  A: {
    grade: "A",
    label: "Strong EU",
    hex: "#6ee096",
    textClass: "text-[#6ee096]",
    bgClass: "bg-[#6ee096]/15",
    borderClass: "border-[#6ee096]/40",
    sectionWash:
      "radial-gradient(ellipse 115% 80% at 26% 80%, rgba(110, 224, 150, 0.26) 0%, rgba(110, 224, 150, 0.09) 42%, rgba(5, 9, 20, 0) 82%)",
    barGlow: "0 0 18px rgba(110, 224, 150, 0.85), 0 0 40px rgba(110, 224, 150, 0.38)",
  },
  B: {
    grade: "B",
    label: "Moderate",
    hex: "#5ec2e6",
    textClass: "text-[#5ec2e6]",
    bgClass: "bg-[#5ec2e6]/15",
    borderClass: "border-[#5ec2e6]/40",
    sectionWash:
      "radial-gradient(ellipse 115% 80% at 42% 80%, rgba(94, 194, 230, 0.26) 0%, rgba(94, 194, 230, 0.09) 42%, rgba(5, 9, 20, 0) 82%)",
    barGlow: "0 0 18px rgba(94, 194, 230, 0.85), 0 0 40px rgba(94, 194, 230, 0.38)",
  },
  C: {
    grade: "C",
    label: "Exposed",
    hex: "#f2be5c",
    textClass: "text-[#f2be5c]",
    bgClass: "bg-[#f2be5c]/15",
    borderClass: "border-[#f2be5c]/40",
    sectionWash:
      "radial-gradient(ellipse 115% 80% at 58% 80%, rgba(242, 190, 92, 0.26) 0%, rgba(242, 190, 92, 0.09) 42%, rgba(5, 9, 20, 0) 82%)",
    barGlow: "0 0 18px rgba(242, 190, 92, 0.85), 0 0 40px rgba(242, 190, 92, 0.38)",
  },
  D: {
    grade: "D",
    label: "High Risk",
    hex: "#f08c4b",
    textClass: "text-[#f08c4b]",
    bgClass: "bg-[#f08c4b]/15",
    borderClass: "border-[#f08c4b]/40",
    sectionWash:
      "radial-gradient(ellipse 115% 80% at 74% 80%, rgba(240, 140, 75, 0.28) 0%, rgba(240, 140, 75, 0.1) 42%, rgba(5, 9, 20, 0) 82%)",
    barGlow: "0 0 18px rgba(240, 140, 75, 0.85), 0 0 40px rgba(240, 140, 75, 0.4)",
  },
  F: {
    grade: "F",
    label: "Critical",
    hex: "#e85a5a",
    textClass: "text-[#e85a5a]",
    bgClass: "bg-[#e85a5a]/16",
    borderClass: "border-[#e85a5a]/45",
    sectionWash:
      "radial-gradient(ellipse 115% 80% at 90% 80%, rgba(232, 90, 90, 0.28) 0%, rgba(232, 90, 90, 0.1) 42%, rgba(5, 9, 20, 0) 82%)",
    barGlow: "0 0 18px rgba(232, 90, 90, 0.9), 0 0 40px rgba(232, 90, 90, 0.42)",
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
