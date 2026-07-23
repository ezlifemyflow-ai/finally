"use client";

import { Area, AreaChart, ReferenceLine, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { formatPrice, formatTime } from "@/lib/format";
import type { PortfolioSnapshot } from "@/types/api";

const STARTING_CASH = 10000;

function PnlTooltip({ active, payload }: { active?: boolean; payload?: { value: number; payload: PortfolioSnapshot }[] }) {
  const point = payload?.[0];
  if (!active || !point) return null;
  return (
    <div className="rounded border border-border-strong bg-base-700 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="font-mono tabular-nums text-ink">{formatPrice(point.value)}</div>
      <div className="text-ink-faint">{formatTime(point.payload.recorded_at)}</div>
    </div>
  );
}

export function PnlChart({ snapshots }: { snapshots: PortfolioSnapshot[] }) {
  if (snapshots.length < 2) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-sm text-ink-faint">
        Portfolio value snapshots will chart here (recorded every 30s and after each trade).
      </div>
    );
  }

  return (
    <div className="h-full px-2 pb-2 pt-3">
      <ResponsiveContainer width="100%" height="100%">
        <AreaChart data={snapshots} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
          <defs>
            <linearGradient id="pnl-gradient" x1="0" y1="0" x2="0" y2="1">
              <stop offset="0%" stopColor="#209dd7" stopOpacity={0.3} />
              <stop offset="100%" stopColor="#209dd7" stopOpacity={0} />
            </linearGradient>
          </defs>
          <XAxis dataKey="recorded_at" hide />
          <YAxis domain={["auto", "auto"]} hide />
          <ReferenceLine y={STARTING_CASH} stroke="#5b6377" strokeDasharray="3 3" />
          <Tooltip content={<PnlTooltip />} cursor={{ stroke: "#333a4d", strokeWidth: 1 }} />
          <Area
            type="monotone"
            dataKey="total_value"
            stroke="#209dd7"
            strokeWidth={2}
            fill="url(#pnl-gradient)"
            isAnimationActive={false}
          />
        </AreaChart>
      </ResponsiveContainer>
    </div>
  );
}
