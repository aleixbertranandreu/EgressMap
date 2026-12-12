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
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="#e3e1da" strokeDasharray="2 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#6e6c65", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={{ stroke: "#d4d1c8" }}
            tickLine={false}
          />
          <YAxis
            yAxisId="score"
            domain={[0, 100]}
            tick={{ fill: "#6e6c65", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            yAxisId="leaks"
            orientation="right"
            tick={{ fill: "#6e6c65", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#ffffff",
              border: "1px solid #d4d1c8",
              borderRadius: "4px",
              fontSize: "12px",
              fontFamily: "var(--font-geist)",
              color: "#141413",
              boxShadow: "none",
            }}
          />
          <Legend
            wrapperStyle={{
              fontSize: "11px",
              fontFamily: "var(--font-geist)",
              paddingTop: "10px",
              color: "#353430",
            }}
            iconType="plainline"
          />
          <Line
            yAxisId="score"
            type="monotone"
            dataKey="avgScore"
            name="Average sovereignty score"
            stroke="#15803d"
            strokeWidth={1.75}
            dot={{ r: 2.5, fill: "#15803d" }}
            activeDot={{ r: 4 }}
          />
          <Line
            yAxisId="leaks"
            type="monotone"
            dataKey="preConsentThirdParties"
            name="Third parties before consent"
            stroke="#b45309"
            strokeWidth={1.75}
            dot={{ r: 2.5, fill: "#b45309" }}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
