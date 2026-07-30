"use client";

import { ResponsiveContainer, Tooltip, Treemap } from "recharts";
import { pnlToFill } from "@/lib/colors";
import { formatPercent, formatSignedCurrency } from "@/lib/format";
import type { Position } from "@/types/api";

interface CellDatum {
  name: string;
  size: number;
  pnlPercent: number;
  pnlAbsolute: number;
  // Recharts' TreemapDataType requires an index signature.
  [key: string]: unknown;
}

interface TreemapContentProps {
  x?: number;
  y?: number;
  width?: number;
  height?: number;
  name?: string;
  pnlPercent?: number;
}

export function TreemapCell({ x = 0, y = 0, width = 0, height = 0, name, pnlPercent = 0 }: TreemapContentProps) {
  const showLabel = width > 44 && height > 28;
  const showPnl = width > 60 && height > 40;
  return (
    <g>
      <rect
        x={x}
        y={y}
        width={width}
        height={height}
        fill={pnlToFill(pnlPercent)}
        // 2px surface-color stroke gives every cell a visible gap from its
        // neighbors, matching the mark spec for adjacent fills.
        stroke="#0d1117"
        strokeWidth={2}
        rx={3}
      />
      {showLabel && (
        <text x={x + 8} y={y + 18} fontFamily="ui-monospace, monospace" fontSize={12} fontWeight={700} fill="#e6e8ee">
          {name}
        </text>
      )}
      {showPnl && (
        <text
          x={x + 8}
          y={y + 34}
          fontFamily="ui-monospace, monospace"
          fontSize={11}
          fill={pnlPercent > 0 ? "#3fb950" : pnlPercent < 0 ? "#f85149" : "#8b93a7"}
        >
          {formatPercent(pnlPercent)}
        </text>
      )}
    </g>
  );
}

export function HeatmapTooltip({ active, payload }: { active?: boolean; payload?: { payload: CellDatum }[] }) {
  const entry = payload?.[0];
  if (!active || !entry) return null;
  const d = entry.payload;
  return (
    <div className="rounded border border-border-strong bg-base-700 px-2.5 py-1.5 text-xs shadow-lg">
      <div className="font-mono font-semibold text-ink">{d.name}</div>
      <div className="text-ink-dim">Weight: {formatSignedCurrency(d.size)}</div>
      <div className={d.pnlAbsolute >= 0 ? "text-signal-up" : "text-signal-down"}>
        {formatSignedCurrency(d.pnlAbsolute)} ({formatPercent(d.pnlPercent)})
      </div>
    </div>
  );
}

export function PortfolioHeatmap({ positions }: { positions: Position[] }) {
  if (positions.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-4 text-center text-sm text-ink-faint">
        Positions will appear here as a size-by-weight, color-by-P&amp;L heatmap.
      </div>
    );
  }

  const data: CellDatum[] = positions.map((p) => ({
    name: p.ticker,
    size: Math.max(p.market_value, 0.01),
    pnlPercent: p.pnl_percent,
    pnlAbsolute: p.unrealized_pnl,
  }));

  return (
    <div className="flex h-full flex-col">
      <div className="flex-1">
        <ResponsiveContainer width="100%" height="100%">
          <Treemap
            data={data}
            dataKey="size"
            stroke="#0d1117"
            isAnimationActive={false}
            content={<TreemapCell />}
          >
            <Tooltip content={<HeatmapTooltip />} />
          </Treemap>
        </ResponsiveContainer>
      </div>
      <div className="flex items-center gap-3 border-t border-border px-3 py-1.5 text-[10px] uppercase tracking-wider text-ink-faint">
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-signal-down" /> Loss
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-base-600" /> Flat
        </span>
        <span className="flex items-center gap-1">
          <span className="h-2 w-2 rounded-sm bg-signal-up" /> Profit
        </span>
        <span className="ml-auto">Sized by weight</span>
      </div>
    </div>
  );
}
