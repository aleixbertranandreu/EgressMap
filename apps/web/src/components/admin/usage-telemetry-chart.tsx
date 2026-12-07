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
          <CartesianGrid stroke="rgba(255,255,255,0.06)" horizontal={false} />
          <XAxis
            type="number"
            tick={{ fill: "#8494aa", fontSize: 11, fontFamily: "var(--font-jetbrains-mono)" }}
            axisLine={{ stroke: "rgba(255,255,255,0.1)" }}
            tickLine={false}
          />
          <YAxis
            type="category"
            dataKey="endpoint"
            width={185}
            tick={{ fill: "#cbd5e1", fontSize: 10.5, fontFamily: "var(--font-jetbrains-mono)" }}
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
            formatter={(value, _name, item) => {
              const payload = item?.payload as EndpointUsageStat | undefined;
              const detail = payload
                ? ` (err ${payload.errorRatePct}%, p95 ${payload.p95Ms}ms)`
                : "";
              return [`${value} reqs${detail}`, "Volume"];
            }}
          />
          <Bar dataKey="requests" fill="#58a6dc" radius={[0, 4, 4, 0]} maxBarSize={20} />
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
