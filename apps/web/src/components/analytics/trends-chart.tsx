"use client";

import { memo } from "react";
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { useTheme } from "@/components/providers/theme-provider";
import type { TrendPoint } from "@/lib/types";

interface TrendsChartProps {
  data: TrendPoint[];
}

export const TrendsChart = memo(function TrendsChart({ data }: TrendsChartProps) {
  const { theme } = useTheme();
  const isLight = theme === "light";

  return (
    <div className="h-[280px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 12, right: 16, left: -12, bottom: 12 }}>
          <CartesianGrid
            stroke={isLight ? "#e2e8f0" : "#21262d"}
            strokeDasharray="2 3"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            tick={{
              fill: isLight ? "#656d76" : "#8b949e",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={{ stroke: isLight ? "#d0d7de" : "#21262d" }}
            tickLine={false}
          />
          <YAxis
            yAxisId="score"
            domain={[0, 100]}
            tick={{
              fill: isLight ? "#656d76" : "#8b949e",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            yAxisId="leaks"
            orientation="right"
            tick={{
              fill: isLight ? "#656d76" : "#8b949e",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: isLight ? "#ffffff" : "#161b22",
              border: isLight ? "1px solid #d0d7de" : "1px solid #30363d",
              borderRadius: "8px",
              fontSize: "12px",
              fontFamily: "var(--font-geist)",
              color: isLight ? "#1f2328" : "#f0f6fc",
              boxShadow: "none",
            }}
          />
          <Legend
            wrapperStyle={{
              fontSize: "11px",
              fontFamily: "var(--font-geist)",
              paddingTop: "16px",
              color: isLight ? "#424a53" : "#c9d1d9",
            }}
            iconType="plainline"
          />
          <Line
            yAxisId="score"
            type="monotone"
            dataKey="avgScore"
            name="Average sovereignty score"
            stroke={isLight ? "#059669" : "#10b981"}
            strokeWidth={1.75}
            dot={{ r: 2.5, fill: isLight ? "#059669" : "#10b981" }}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="leaks"
            type="monotone"
            dataKey="preConsentThirdParties"
            name="Third parties before consent"
            stroke={isLight ? "#d97706" : "#f59e0b"}
            strokeWidth={1.75}
            dot={{ r: 2.5, fill: isLight ? "#d97706" : "#f59e0b" }}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
});
