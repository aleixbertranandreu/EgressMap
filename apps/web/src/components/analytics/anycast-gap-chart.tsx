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
          <CartesianGrid stroke="#e3e1da" strokeDasharray="2 3" vertical={false} />
          <XAxis
            dataKey="sector"
            tick={{ fill: "#6e6c65", fontSize: 11, fontFamily: "var(--font-geist)" }}
            axisLine={{ stroke: "#d4d1c8" }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            unit="%"
            tick={{ fill: "#6e6c65", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(20,20,19,0.04)" }}
            contentStyle={{
              backgroundColor: "#ffffff",
              border: "1px solid #d4d1c8",
              borderRadius: "4px",
              fontSize: "12px",
              fontFamily: "var(--font-geist)",
              color: "#141413",
              boxShadow: "none",
            }}
            formatter={(value, name) => [`${value}%`, String(name)]}
          />
          <Legend
            wrapperStyle={{
              fontSize: "11px",
              fontFamily: "var(--font-geist)",
              paddingTop: "10px",
              color: "#353430",
            }}
            iconType="square"
            iconSize={8}
          />
          <Bar
            dataKey="physicalEuPct"
            name="Physical EU edge (RIPEstat)"
            fill="#1d4ed8"
            radius={[0, 0, 0, 0]}
            maxBarSize={24}
          />
          <Bar
            dataKey="legalEuPct"
            name="Legal EU parent (GLEIF)"
            fill="#15803d"
            radius={[0, 0, 0, 0]}
            maxBarSize={24}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
