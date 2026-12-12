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
        <LineChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.05)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="date"
            tick={{ fill: "#8b98ad", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
            tickLine={false}
          />
          <YAxis
            yAxisId="score"
            domain={[0, 100]}
            tick={{ fill: "#8b98ad", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <YAxis
            yAxisId="leaks"
            orientation="right"
            tick={{ fill: "#8b98ad", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            contentStyle={{
              backgroundColor: "#0b0f17",
              border: "1px solid rgba(255,255,255,0.14)",
              borderRadius: "6px",
              fontSize: "12px",
              fontFamily: "var(--font-geist)",
              color: "#eef2f8",
            }}
          />
          <Legend
            wrapperStyle={{
              fontSize: "11px",
              fontFamily: "var(--font-geist)",
              paddingTop: "10px",
              color: "#b7c2d2",
            }}
            iconType="plainline"
          />
          <Line
            yAxisId="score"
            type="monotone"
            dataKey="avgScore"
            name="Average sovereignty score"
            stroke="#34d399"
            strokeWidth={1.75}
            dot={{ r: 2.5, fill: "#34d399" }}
            activeDot={{ r: 4 }}
          />
          <Line
            yAxisId="leaks"
            type="monotone"
            dataKey="preConsentThirdParties"
            name="Third parties before consent"
            stroke="#f2be5c"
            strokeWidth={1.75}
            dot={{ r: 2.5, fill: "#f2be5c" }}
            activeDot={{ r: 4 }}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
