"use client";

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
import type { TrendPoint } from "@/lib/types";

interface TrendsChartProps {
  data: TrendPoint[];
}

export function TrendsChart({ data }: TrendsChartProps) {
  return (
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#8494aa", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
            tickLine={false}
          />
          <YAxis
            yAxisId="score"
            domain={[0, 100]}
            tick={{ fill: "#8494aa", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            yAxisId="leaks"
            orientation="right"
            tick={{ fill: "#8494aa", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0a0f1a",
              border: "1px solid rgba(255,255,255,0.16)",
              borderRadius: "8px",
              fontSize: "12px",
              color: "#f1f5f9",
            }}
          />
          <Legend
            wrapperStyle={{ fontSize: "11px", paddingTop: "8px", color: "#cbd5e1" }}
            iconType="plainline"
          />
          <Line
            yAxisId="score"
            type="monotone"
            dataKey="avgScore"
            name="Avg Sovereignty Score"
            stroke="#6ee096"
            strokeWidth={2}
            dot={{ r: 3, fill: "#6ee096" }}
          />
          <Line
            yAxisId="leaks"
            type="monotone"
            dataKey="preConsentThirdParties"
            name="Third parties before consent"
            stroke="#f2be5c"
            strokeWidth={2}
            dot={{ r: 3, fill: "#f2be5c" }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
