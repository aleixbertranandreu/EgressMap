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
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 12, right: 16, left: -12, bottom: 12 }} barGap={4}>
          <CartesianGrid
            stroke={isLight ? "#e2e8f0" : "#21262d"}
            strokeDasharray="2 3"
            vertical={false}
          />
          <XAxis
            dataKey="sector"
            tick={{
              fill: isLight ? "#656d76" : "#8b949e",
              fontSize: 11,
              fontFamily: "var(--font-geist)",
            }}
            axisLine={{ stroke: isLight ? "#d0d7de" : "#21262d" }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            unit="%"
            tick={{
              fill: isLight ? "#656d76" : "#8b949e",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: isLight ? "rgba(31,35,40,0.04)" : "rgba(240,246,252,0.04)" }}
            contentStyle={{
              backgroundColor: isLight ? "#ffffff" : "#161b22",
              border: isLight ? "1px solid #d0d7de" : "1px solid #30363d",
              borderRadius: "8px",
              fontSize: "12px",
              fontFamily: "var(--font-geist)",
              color: isLight ? "#1f2328" : "#f0f6fc",
              boxShadow: "none",
            }}
            formatter={(value, name) => [`${value}%`, String(name)]}
          />
          <Legend
            wrapperStyle={{
              fontSize: "11px",
              fontFamily: "var(--font-geist)",
              paddingTop: "16px",
              color: isLight ? "#424a53" : "#c9d1d9",
            }}
            iconType="square"
            iconSize={8}
          />
          <Bar
            dataKey="physicalEuPct"
            name="Physical EU edge (RIPEstat)"
            fill={isLight ? "#0284c7" : "#38bdf8"}
            radius={[0, 0, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          />
          <Bar
            dataKey="legalEuPct"
            name="Legal EU parent (GLEIF)"
            fill={isLight ? "#059669" : "#10b981"}
            radius={[0, 0, 0, 0]}
            maxBarSize={24}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});
