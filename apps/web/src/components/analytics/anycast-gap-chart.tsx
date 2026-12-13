"use client";

import { memo } from "react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/components/providers/theme-provider";
import type { AnycastGapPoint } from "@/lib/types";

interface AnycastGapChartProps {
  data: AnycastGapPoint[];
}

export const AnycastGapChart = memo(function AnycastGapChart({ data }: AnycastGapChartProps) {
  const { theme } = useTheme();
  const isLight = theme === "light";

  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barGap={3}>
          <CartesianGrid
            stroke={isLight ? "#e3e1da" : "rgba(255,255,255,0.07)"}
            strokeDasharray="2 3"
            vertical={false}
          />
          <XAxis
            dataKey="sector"
            tick={{
              fill: isLight ? "#706e66" : "#7c7c86",
              fontSize: 11,
              fontFamily: "var(--font-geist)",
            }}
            axisLine={{ stroke: isLight ? "#d4d1c8" : "rgba(255,255,255,0.1)" }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            unit="%"
            tick={{
              fill: isLight ? "#706e66" : "#7c7c86",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: isLight ? "rgba(20,20,19,0.04)" : "rgba(255,255,255,0.04)" }}
            contentStyle={{
              backgroundColor: isLight ? "#fbfaf6" : "#1b1d22",
              border: isLight ? "1px solid #d4d1c8" : "1px solid rgba(255,255,255,0.18)",
              borderRadius: "4px",
              fontSize: "12px",
              fontFamily: "var(--font-geist)",
              color: isLight ? "#141413" : "#f4f5f7",
              boxShadow: "none",
            }}
            formatter={(value, name) => [`${value}%`, String(name)]}
          />
          <Legend
            wrapperStyle={{
              fontSize: "11px",
              fontFamily: "var(--font-geist)",
              paddingTop: "10px",
              color: isLight ? "#3d3c37" : "#c4c4cc",
            }}
            iconType="square"
            iconSize={8}
          />
          <Bar
            dataKey="physicalEuPct"
            name="Physical EU edge (RIPEstat)"
            fill={isLight ? "#1d4ed8" : "#60a5fa"}
            radius={[0, 0, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          />
          <Bar
            dataKey="legalEuPct"
            name="Legal EU parent (GLEIF)"
            fill={isLight ? "#15803d" : "#4ade80"}
            radius={[0, 0, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});
