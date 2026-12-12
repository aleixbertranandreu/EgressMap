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
          <CartesianGrid stroke="#e3e1da" strokeDasharray="2 3" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fill: "#6e6c65", fontSize: 11, fontFamily: "var(--font-geist-mono)" }}
            axisLine={{ stroke: "#d4d1c8" }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="endpoint"
            width={185}
            tick={{ fill: "#353430", fontSize: 10.5, fontFamily: "var(--font-geist-mono)" }}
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
            formatter={(value, _name, item) => {
              const payload = item?.payload as EndpointUsageStat | undefined;
              const detail = payload
                ? ` · err ${payload.errorRatePct}% · p95 ${payload.p95Ms}ms`
                : "";
              return [`${value} req${detail}`, "Volume"];
            }}
          />
          <Bar dataKey="requests" fill="#141413" radius={[0, 0, 0, 0]} maxBarSize={16} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
