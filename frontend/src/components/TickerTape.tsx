"use client";

import { usePriceStream } from "@/context/PriceStreamContext";
import { formatPercent, formatPrice } from "@/lib/format";

const DIRECTION_COLOR: Record<string, string> = {
  up: "text-signal-up",
  down: "text-signal-down",
  flat: "text-ink-dim",
};

const ARROW: Record<string, string> = { up: "▲", down: "▼", flat: "·" };

/**
 * The header's signature element: a continuously scrolling ticker tape,
 * the one visual idea unmistakably borrowed from a real trading floor
 * rather than a generic dashboard. Built from the same live SSE prices
 * every other panel uses -- no separate data source.
 */
export function TickerTape() {
  const { prices } = usePriceStream();
  const entries = Object.values(prices).sort((a, b) => a.ticker.localeCompare(b.ticker));

  if (entries.length === 0) {
    return (
      <div className="h-8 border-b border-border bg-base-950 px-4 text-xs text-ink-faint flex items-center">
        Waiting for market data…
      </div>
    );
  }

  const renderItems = (keyPrefix: string) =>
    entries.map((p) => (
      <span key={`${keyPrefix}-${p.ticker}`} className="inline-flex items-baseline gap-1.5 px-4">
        <span className="font-mono text-xs font-semibold text-ink">{p.ticker}</span>
        <span className="font-mono text-xs tabular-nums text-ink-dim">{formatPrice(p.price)}</span>
        <span className={`font-mono text-[11px] tabular-nums ${DIRECTION_COLOR[p.direction]}`}>
          {ARROW[p.direction]} {formatPercent(p.change_percent)}
        </span>
      </span>
    ));

  return (
    <div className="marquee-pausable h-8 overflow-hidden border-b border-border bg-base-950">
      <div className="marquee-track flex w-max animate-marquee whitespace-nowrap py-1.5">
        {renderItems("a")}
        {/* Duplicate the list so the -50% loop is seamless. */}
        {renderItems("b")}
      </div>
    </div>
  );
}
