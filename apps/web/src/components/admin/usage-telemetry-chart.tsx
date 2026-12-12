"use client";

import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { EndpointUsageStat } from "@/lib/types";

interface UsageTelemetryChartProps {
  data: EndpointUsageStat[];
}

export function UsageTelemetryChart({ data }: UsageTelemetryChartProps) {
  return (
    <div className="h-[230px] w-full">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, left: 10, bottom: 0 }}>
          <CartesianGrid stroke="rgba(255,255,255,0.06)" strokeDasharray="3 3" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fill: "#8a8a93", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={{ stroke: "rgba(255,255,255,0.08)" }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="endpoint"
            width={185}
            tick={{ fill: "#d4d4d8", fontSize: 10.5, fontFamily: "var(--font-geist-mono)" }}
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
            formatter={(value, _name, item) => {
              const payload = item?.payload as EndpointUsageStat | undefined;
              const detail = payload
                ? ` · err ${payload.errorRatePct}% · p95 ${payload.p95Ms}ms`
                : "";
              return [`${value} req${detail}`, "Volume"];
            }}
          />
          <Bar dataKey="requests" fill="#60a5fa" radius={[0, 2, 2, 0]} maxBarSize={18} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
