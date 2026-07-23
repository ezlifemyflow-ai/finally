"use client";

import { useState } from "react";
import { Header } from "@/components/Header";
import { WatchlistPanel } from "@/components/watchlist/WatchlistPanel";
import { MainChart } from "@/components/chart/MainChart";
import { TradeBar } from "@/components/trade/TradeBar";
import { PositionsTable } from "@/components/portfolio/PositionsTable";
import { PortfolioHeatmap } from "@/components/portfolio/PortfolioHeatmap";
import { PnlChart } from "@/components/portfolio/PnlChart";
import { ChatPanel } from "@/components/chat/ChatPanel";
import { PriceStreamProvider } from "@/context/PriceStreamContext";
import { usePortfolio } from "@/hooks/usePortfolio";
import { usePortfolioHistory } from "@/hooks/usePortfolioHistory";
import { useWatchlist } from "@/hooks/useWatchlist";

function Panel({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex h-full flex-col rounded-lg border border-border bg-base-800">
      <div className="border-b border-border px-4 py-2.5">
        <h2 className="text-xs font-semibold uppercase tracking-wider text-ink-dim">{title}</h2>
      </div>
      <div className="min-h-0 flex-1">{children}</div>
    </section>
  );
}

function Workstation() {
  const [selectedTicker, setSelectedTicker] = useState<string | null>("AAPL");
  const [chatCollapsed, setChatCollapsed] = useState(false);
  const [historyRefreshKey, setHistoryRefreshKey] = useState(0);

  const { portfolio, refresh, executeTrade, tradeError, tradePending } = usePortfolio();
  const watchlist = useWatchlist();
  const snapshots = usePortfolioHistory(historyRefreshKey);

  const bumpHistory = () => setHistoryRefreshKey((k) => k + 1);

  const handleTrade = async (ticker: string, quantity: number, side: "buy" | "sell") => {
    const ok = await executeTrade(ticker, quantity, side);
    if (ok) bumpHistory();
    return ok;
  };

  const handleTradesExecutedFromChat = () => {
    refresh();
    bumpHistory();
  };

  return (
    <div className="flex min-h-screen flex-col">
      <Header portfolio={portfolio} />

      <main className="grid flex-1 gap-3 p-3 lg:grid-cols-[280px_1fr_320px]">
        <div className="min-h-[320px] lg:min-h-0">
          <WatchlistPanel selected={selectedTicker} onSelect={setSelectedTicker} watchlist={watchlist} />
        </div>

        <div className="flex min-h-0 flex-col gap-3">
          <section className="flex h-[360px] flex-col rounded-lg border border-border bg-base-800">
            <div className="min-h-0 flex-1">
              <MainChart ticker={selectedTicker} />
            </div>
            <TradeBar
              selectedTicker={selectedTicker}
              onTrade={handleTrade}
              tradePending={tradePending}
              tradeError={tradeError}
            />
          </section>

          <div className="grid flex-1 gap-3 md:grid-cols-2">
            <div className="min-h-[280px]">
              <Panel title="Positions">
                <PositionsTable positions={portfolio?.positions ?? []} />
              </Panel>
            </div>
            <div className="flex min-h-[280px] flex-col gap-3">
              <div className="min-h-[160px] flex-1">
                <Panel title="Portfolio Heatmap">
                  <PortfolioHeatmap positions={portfolio?.positions ?? []} />
                </Panel>
              </div>
              <div className="min-h-[160px] flex-1">
                <Panel title="Portfolio Value">
                  <PnlChart snapshots={snapshots} />
                </Panel>
              </div>
            </div>
          </div>
        </div>

        <div className="min-h-[320px] lg:min-h-0">
          <ChatPanel
            collapsed={chatCollapsed}
            onToggleCollapsed={() => setChatCollapsed((c) => !c)}
            onTradesExecuted={handleTradesExecutedFromChat}
            onWatchlistChanged={watchlist.refresh}
          />
        </div>
      </main>
    </div>
  );
}

export default function Page() {
  return (
    <PriceStreamProvider>
      <Workstation />
    </PriceStreamProvider>
  );
}
