"use client";

import { formatPrice, formatQuantity, formatSignedCurrency, formatPercent } from "@/lib/format";
import type { Position } from "@/types/api";

export function PositionsTable({ positions }: { positions: Position[] }) {
  if (positions.length === 0) {
    return (
      <div className="flex h-full items-center justify-center p-6 text-center text-sm text-ink-faint">
        No open positions yet. Buy shares from the trade bar or ask the AI assistant.
      </div>
    );
  }

  return (
    <div className="h-full overflow-auto">
      <table className="w-full min-w-[560px] border-collapse text-sm">
        <thead className="sticky top-0 bg-base-800 text-[10px] uppercase tracking-wider text-ink-faint">
          <tr>
            <th className="py-2 pl-4 pr-2 text-left font-medium">Ticker</th>
            <th className="px-2 py-2 text-right font-medium">Qty</th>
            <th className="px-2 py-2 text-right font-medium">Avg Cost</th>
            <th className="px-2 py-2 text-right font-medium">Price</th>
            <th className="px-2 py-2 text-right font-medium">Unrealized P&amp;L</th>
            <th className="py-2 pl-2 pr-4 text-right font-medium">% Chg</th>
          </tr>
        </thead>
        <tbody>
          {positions.map((p) => {
            const pnlColor =
              p.unrealized_pnl > 0
                ? "text-signal-up"
                : p.unrealized_pnl < 0
                  ? "text-signal-down"
                  : "text-ink-dim";
            return (
              <tr key={p.ticker} className="border-b border-border/60">
                <td className="py-2 pl-4 pr-2 font-mono font-semibold text-ink">{p.ticker}</td>
                <td className="px-2 py-2 text-right font-mono tabular-nums text-ink">
                  {formatQuantity(p.quantity)}
                </td>
                <td className="px-2 py-2 text-right font-mono tabular-nums text-ink-dim">
                  {formatPrice(p.avg_cost)}
                </td>
                <td className="px-2 py-2 text-right font-mono tabular-nums text-ink">
                  {p.has_live_price ? formatPrice(p.current_price) : "—"}
                </td>
                <td className={`px-2 py-2 text-right font-mono tabular-nums ${pnlColor}`}>
                  {formatSignedCurrency(p.unrealized_pnl)}
                </td>
                <td className={`py-2 pl-2 pr-4 text-right font-mono tabular-nums ${pnlColor}`}>
                  {formatPercent(p.pnl_percent)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
