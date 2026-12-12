"use client";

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
import type { AnycastGapPoint } from "@/lib/types";

interface AnycastGapChartProps {
  data: AnycastGapPoint[];
}

export function AnycastGapChart({ data }: AnycastGapChartProps) {
  return (
    <div className="h-[240px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 8, right: 8, left: -18, bottom: 0 }} barGap={3}>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey="sector"
            tick={{ fill: "#8a8a93", fontSize: 11, fontFamily: "var(--font-geist)" }}
            axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            unit="%"
            tick={{ fill: "#8a8a93", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{
              backgroundColor: "#111114",
              border: "1px solid rgba(255,255,255,0.14)",
              borderRadius: "6px",
              fontSize: "12px",
              fontFamily: "var(--font-geist)",
              color: "#fafafa",
            }}
            formatter={(value, name) => [`${value}%`, String(name)]}
          />
          <Legend
            wrapperStyle={{
              fontSize: "11px",
              fontFamily: "var(--font-geist)",
              paddingTop: "10px",
              color: "#a1a1aa",
            }}
            iconType="square"
            iconSize={8}
          />
          <Bar
            dataKey="physicalEuPct"
            name="Physical EU edge (RIPEstat)"
            fill="#60a5fa"
            radius={[2, 2, 0, 0]}
            maxBarSize={24}
          />
          <Bar
            dataKey="legalEuPct"
            name="Legal EU parent (GLEIF)"
            fill="#4ade80"
            radius={[2, 2, 0, 0]}
            maxBarSize={24}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
