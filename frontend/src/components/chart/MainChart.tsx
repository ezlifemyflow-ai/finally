"use client";

import { Area, AreaChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { usePriceStream } from "@/context/PriceStreamContext";
import { formatPercent, formatPrice, formatTime } from "@/lib/format";

const TREND_COLOR: Record<"up" | "down" | "flat", string> = {
  up: "#3fb950",
  down: "#f85149",
  flat: "#209dd7",
};

function ChartTooltip({ active, payload }: { active?: boolean; payload?: { value: number; payload: { t: number } }[] }) {
  const point = payload?.[0];
  if (!active || !point) return null;
  return (
    <div className="rounded border border-border-strong bg-base-700 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="font-mono tabular-nums text-ink">{formatPrice(point.value)}</div>
      <div className="text-ink-faint">{formatTime(point.payload.t / 1000)}</div>
    </div>
  );
}

export function MainChart({ ticker }: { ticker: string | null }) {
  const { prices, getHistory } = usePriceStream();

  if (!ticker) {
    return (
      <div className="flex h-full items-center justify-center text-sm text-ink-faint">
        Select a ticker from the watchlist to see its chart.
      </div>
    );
  }

  const history = getHistory(ticker);
  const update = prices[ticker];
  const first = history[0]?.price;
  const last = history[history.length - 1]?.price;
  const trend: "up" | "down" | "flat" = !first || !last || first === last ? "flat" : last > first ? "up" : "down";
  const color = TREND_COLOR[trend];
  const gradientId = `chart-gradient-${ticker}`;

  return (
    <div className="flex h-full flex-col">
      <div className="flex items-baseline justify-between px-4 pt-3">
        <div className="flex items-baseline gap-3">
          <h2 className="font-mono text-lg font-bold text-ink">{ticker}</h2>
          <span className="font-mono text-2xl font-semibold tabular-nums text-ink">
            {formatPrice(update?.price ?? null)}
          </span>
          {update && (
            <span
              className={`font-mono text-sm tabular-nums ${
                update.direction === "up"
                  ? "text-signal-up"
                  : update.direction === "down"
                    ? "text-signal-down"
                    : "text-ink-dim"
              }`}
            >
              {formatPercent(update.change_percent)}
            </span>
          )}
        </div>
        <span className="text-[11px] uppercase tracking-wider text-ink-faint">
          Since page load · {history.length} ticks
        </span>
      </div>

      <div className="min-h-0 flex-1 px-2 pb-3 pt-2">
        {history.length < 2 ? (
          <div className="flex h-full items-center justify-center text-sm text-ink-faint">
            Accumulating live price history…
          </div>
        ) : (
          <ResponsiveContainer width="100%" height="100%">
            <AreaChart data={history} margin={{ top: 4, right: 12, bottom: 0, left: 0 }}>
              <defs>
                <linearGradient id={gradientId} x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={color} stopOpacity={0.35} />
                  <stop offset="100%" stopColor={color} stopOpacity={0} />
                </linearGradient>
              </defs>
              <XAxis dataKey="t" hide />
              <YAxis domain={["dataMin", "dataMax"]} hide />
              <Tooltip content={<ChartTooltip />} cursor={{ stroke: "#333a4d", strokeWidth: 1 }} />
              <Area
                type="monotone"
                dataKey="price"
                stroke={color}
                strokeWidth={2}
                fill={`url(#${gradientId})`}
                isAnimationActive={false}
              />
            </AreaChart>
          </ResponsiveContainer>
        )}
      </div>
    </div>
  );
}
