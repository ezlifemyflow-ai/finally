"use client";

import { usePriceStream } from "@/context/PriceStreamContext";
import { ConnectionDot } from "./ConnectionDot";
import { TickerTape } from "./TickerTape";
import { formatCurrencyPrecise } from "@/lib/format";
import type { Portfolio } from "@/types/api";

const STARTING_CASH = 10000;

export function Header({ portfolio }: { portfolio: Portfolio | null }) {
  const { status } = usePriceStream();
  const totalValue = portfolio?.total_value ?? STARTING_CASH;
  const sessionDelta = totalValue - STARTING_CASH;
  const deltaColor =
    sessionDelta > 0 ? "text-signal-up" : sessionDelta < 0 ? "text-signal-down" : "text-ink-dim";

  return (
    <header className="sticky top-0 z-20 bg-base-950">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-border px-5 py-3">
        <div className="flex items-center gap-3">
          <span className="font-mono text-lg font-bold tracking-tight text-ink">
            Fin<span className="text-accent-yellow">Ally</span>
          </span>
          <span className="hidden text-xs uppercase tracking-widest text-ink-faint sm:inline">
            AI Trading Workstation
          </span>
        </div>

        <div className="flex items-center gap-6">
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-ink-faint">Cash</div>
            <div className="font-mono text-sm tabular-nums text-ink">
              {formatCurrencyPrecise(portfolio?.cash_balance ?? STARTING_CASH)}
            </div>
          </div>
          <div className="text-right">
            <div className="text-[11px] uppercase tracking-wider text-ink-faint">Portfolio Value</div>
            <div className="font-mono text-xl font-semibold tabular-nums text-ink">
              {formatCurrencyPrecise(totalValue)}
              <span className={`ml-2 text-xs font-medium ${deltaColor}`}>
                {sessionDelta >= 0 ? "+" : "−"}
                {formatCurrencyPrecise(Math.abs(sessionDelta))}
              </span>
            </div>
          </div>
          <ConnectionDot status={status} />
        </div>
      </div>
      <TickerTape />
    </header>
  );
}
