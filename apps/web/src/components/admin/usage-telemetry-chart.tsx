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
            stroke={isLight ? "#e3e1da" : "rgba(255,255,255,0.07)"}
            strokeDasharray="2 3"
            horizontal={false}
          />
          <XAxis
            type="number"
            tick={{
              fill: isLight ? "#706e66" : "#7c7c86",
              fontSize: 11,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={{ stroke: isLight ? "#d4d1c8" : "rgba(255,255,255,0.1)" }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="endpoint"
            width={185}
            tick={{
              fill: isLight ? "#3d3c37" : "#c4c4cc",
              fontSize: 10.5,
              fontFamily: "var(--font-geist-mono)",
            }}
            axisLine={false}
            tickLine={false}
          />
          <Tooltip
            cursor={{ fill: isLight ? "rgba(20,20,19,0.04)" : "rgba(255,255,255,0.04)" }}
            contentStyle={{
              backgroundColor: isLight ? "#fbfaf6" : "#1b1d22",
              border: isLight ? "1px solid #d4d1c8" : "1px solid rgba(255,255,255,0.18)",
              borderRadius: "4px",
              fontSize: "12px",
              fontFamily: "var(--font-geist)",
              color: isLight ? "#141413" : "#f4f5f7",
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
            fill={isLight ? "#141413" : "#60a5fa"}
            radius={[0, 0, 0, 0]}
            maxBarSize={16}
            isAnimationActive={false}
          />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
});
