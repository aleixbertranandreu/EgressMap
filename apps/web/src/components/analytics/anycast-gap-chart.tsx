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
    <div className="h-[260px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} margin={{ top: 10, right: 12, left: -16, bottom: 0 }} barGap={4}>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" vertical={false} />
          <XAxis
            dataKey="sector"
            tick={{ fill: "#8494aa", fontSize: 11 }}
            axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
            tickLine={false}
          />
          <YAxis
            domain={[0, 100]}
            unit="%"
            tick={{ fill: "#8494aa", fontSize: 11, fontFamily: "var(--font-jetbrains-mono)" }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: "rgba(255,255,255,0.04)" }}
            contentStyle={{
              backgroundColor: "#0a0f1a",
              border: "1px solid rgba(255,255,255,0.16)",
              borderRadius: "8px",
              fontSize: "12px",
              color: "#f1f5f9",
            }}
            formatter={(value, name) => [`${value}%`, String(name)]}
          />
          <Legend
            wrapperStyle={{ fontSize: "11px", paddingTop: "8px", color: "#cbd5e1" }}
            iconType="circle"
          />
          <Bar
            dataKey="physicalEuPct"
            name="Physical EU Edge (RIPEstat)"
            fill="#58a6dc"
            radius={[4, 4, 0, 0]}
            maxBarSize={26}
          />
          <Bar
            dataKey="legalEuPct"
            name="Legal EU Parent (GLEIF)"
            fill="#6ee096"
            radius={[4, 4, 0, 0]}
            maxBarSize={26}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
