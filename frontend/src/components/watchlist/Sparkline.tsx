"use client";

import { Line, LineChart, ResponsiveContainer, YAxis } from "recharts";
import type { HistoryPoint } from "@/context/PriceStreamContext";

const STROKE: Record<"up" | "down" | "flat", string> = {
  up: "#3fb950",
  down: "#f85149",
  flat: "#5b6377",
};

/**
 * A minimal spark -- trend at a glance, no axes/grid/tooltip. Its job is
 * identity of direction, not precise reading (the main chart covers that),
 * so it deliberately skips the interaction layer a full chart would need.
 */
export function Sparkline({ data }: { data: HistoryPoint[] }) {
  if (data.length < 2) {
    return <div className="h-8 w-24 text-center text-[10px] leading-8 text-ink-faint">…</div>;
  }

  const first = data[0]!.price;
  const last = data[data.length - 1]!.price;
  const trend: "up" | "down" | "flat" = last > first ? "up" : last < first ? "down" : "flat";

  return (
    <div className="h-8 w-24">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 2, right: 2, bottom: 2, left: 2 }}>
          <YAxis domain={["dataMin", "dataMax"]} hide />
          <Line
            type="monotone"
            dataKey="price"
            stroke={STROKE[trend]}
            strokeWidth={1.5}
            dot={false}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </div>
  );
}
