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
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid
            stroke={isLight ? "#e3e1da" : "rgba(255,255,255,0.07)"}
            strokeDasharray="2 3"
            vertical={false}
          />
          <XAxis
            dataKey="date"
            tick={{
              fill: isLight ? "#706e66" : "#7c7c86",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={{ stroke: isLight ? "#d4d1c8" : "rgba(255,255,255,0.1)" }}
            tickLine={false}
          />
          <YAxis
            yAxisId="score"
            domain={[0, 100]}
            tick={{
              fill: isLight ? "#706e66" : "#7c7c86",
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
              fill: isLight ? "#706e66" : "#7c7c86",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: isLight ? "#fbfaf6" : "#1b1d22",
              border: isLight ? "1px solid #d4d1c8" : "1px solid rgba(255,255,255,0.18)",
              borderRadius: "4px",
              fontSize: "12px",
              fontFamily: "var(--font-geist)",
              color: isLight ? "#141413" : "#f4f5f7",
              boxShadow: "none",
            }}
          />
          <Legend
            wrapperStyle={{
              fontSize: "11px",
              fontFamily: "var(--font-geist)",
              paddingTop: "10px",
              color: isLight ? "#3d3c37" : "#c4c4cc",
            }}
            iconType="plainline"
          />
          <Line
            yAxisId="score"
            type="monotone"
            dataKey="avgScore"
            name="Average sovereignty score"
            stroke={isLight ? "#15803d" : "#4ade80"}
            strokeWidth={1.75}
            dot={{ r: 2.5, fill: isLight ? "#15803d" : "#4ade80" }}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
          <Line
            yAxisId="leaks"
            type="monotone"
            dataKey="preConsentThirdParties"
            name="Third parties before consent"
            stroke={isLight ? "#b45309" : "#f59e0b"}
            strokeWidth={1.75}
            dot={{ r: 2.5, fill: isLight ? "#b45309" : "#f59e0b" }}
            activeDot={{ r: 4 }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
});
