"use client";

import { memo } from "react";
import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { useTheme } from "@/components/providers/theme-provider";
import type { EndpointUsageStat } from "@/lib/types";

interface UsageTelemetryChartProps {
  data: EndpointUsageStat[];
}

export const UsageTelemetryChart = memo(function UsageTelemetryChart({
  data,
}: UsageTelemetryChartProps) {
  const { theme } = useTheme();
  const isLight = theme === "light";

  return (
    <div className="h-[230px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
          <CartesianGrid
            stroke={isLight ? "#e2e8f0" : "#21262d"}
            strokeDasharray="2 3"
            horizontal={false}
          />
          <XAxis
            type="number"
            tick={{
              fill: isLight ? "#656d76" : "#8b949e",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={{ stroke: isLight ? "#d0d7de" : "#21262d" }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="endpoint"
            width={185}
            tick={{
              fill: isLight ? "#424a53" : "#c9d1d9",
              fontSize: 10.5,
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
            formatter={(value, _name, item) => {
              const payload = item?.payload as EndpointUsageStat | undefined;
              const detail = payload
                ? ` · err ${payload.errorRatePct}% · p95 ${payload.p95Ms}ms`
                : "";
              return [`${value} req${detail}`, "Volume"];
            }}
          />
          <Bar
            dataKey="requests"
            fill={isLight ? "#1f2328" : "#38bdf8"}
            radius={[0, 0, 0, 0]}
            maxBarSize={16}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});
