"use client";
import {chartScale,formatAxis,exactMoney} from "@/lib/chart-scale";

import { Bar, BarChart, Cell, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { DailyHoldingDriver } from "@/lib/daily-drivers";


export function PortfolioContributionChart({
  rows,
  limit = 8,
  height = 260
}: {
  rows: DailyHoldingDriver[];
  limit?: number;
  height?: number;
}) {
  const data = [...rows]
    .sort((a, b) => Math.abs(b.impactTwd) - Math.abs(a.impactTwd))
    .slice(0, limit)
    .map((row) => ({
      symbol: row.symbol,
      name: row.name,
      type: row.holdingType,
      impactTwd: row.impactTwd,
      changePct: row.changePct
    }));

  if (!data.length) return null;
  const scale=chartScale([0,...data.map(x=>x.impactTwd)],5,1);

  return (
    <div className="w-full" style={{ height }} aria-label="持股每日績效貢獻圖">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={data} layout="vertical" margin={{ top: 4, right: 16, bottom: 4, left: 0 }}>
          <XAxis
            type="number"
            tick={{ fontSize: 12,fill:"var(--pp-chart-muted)" }}
            domain={scale.domain} ticks={scale.ticks} tickFormatter={v=>formatAxis(Number(v),scale.step)}
          />
          <YAxis
            type="category"
            dataKey="symbol"
            width={62}
            axisLine={false}
            tickLine={false}
            tick={{ fontSize: 12,fill:"var(--pp-chart-muted)" }}
          />
          <ReferenceLine x={0} stroke="rgba(127,127,127,.45)" />
          <Tooltip
            cursor={{ fill: "rgba(69,107,88,.07)" }}
            formatter={(value) => [exactMoney(Number(value)), "當日持倉影響"]}
            labelFormatter={(label, payload) => {
              const row = payload?.[0]?.payload;
              if (!row) return String(label);
              return `${row.symbol} · ${row.name} · ${row.type === "etf" ? "ETF" : "個股"} · ${row.changePct >= 0 ? "+" : ""}${Number(row.changePct).toFixed(2)}%`;
            }}
          />
          <Bar dataKey="impactTwd" radius={[4, 4, 4, 4]} isAnimationActive={false}>
            {data.map((row) => (
              <Cell key={row.symbol} fill={row.impactTwd > 0 ? "var(--pp-profit)" : row.impactTwd < 0 ? "var(--pp-loss)" : "var(--pp-neutral)"} />
            ))}
          </Bar>
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
