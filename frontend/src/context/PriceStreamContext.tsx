"use client";

import {
  createContext,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import type { PriceStreamEvent, PriceUpdate } from "@/types/api";

export type ConnectionStatus = "connected" | "reconnecting" | "disconnected";

export interface HistoryPoint {
  t: number;
  price: number;
}

// ~4 minutes of history at the ~500ms server cadence (PLAN.md S6). Sparklines
// and the main chart both read from this client-accumulated buffer -- there
// is no historical-prices REST endpoint by design (PLAN.md S10).
const MAX_HISTORY_POINTS = 480;

interface PriceStreamValue {
  prices: Record<string, PriceUpdate>;
  status: ConnectionStatus;
  /** Stable per-ticker history reference; mutated in place and capped, exposed via `historyVersion` bumps. */
  getHistory: (ticker: string) => HistoryPoint[];
  /** Increments whenever history buffers are appended to -- read it to know when to re-render a chart. */
  historyVersion: number;
}

const PriceStreamContext = createContext<PriceStreamValue | null>(null);

export function PriceStreamProvider({ children }: { children: ReactNode }) {
  const [prices, setPrices] = useState<Record<string, PriceUpdate>>({});
  const [status, setStatus] = useState<ConnectionStatus>("disconnected");
  const [historyVersion, setHistoryVersion] = useState(0);
  const historyRef = useRef<Record<string, HistoryPoint[]>>({});

  useEffect(() => {
    const source = new EventSource("/api/stream/prices");

    source.onopen = () => setStatus("connected");

    source.onerror = () => {
      // Native EventSource retries automatically. readyState tells us
      // whether it's mid-retry (CONNECTING) or has given up (CLOSED) --
      // that's what drives the header's connection dot per PLAN.md S2.
      setStatus(source.readyState === EventSource.CLOSED ? "disconnected" : "reconnecting");
    };

    source.onmessage = (event: MessageEvent<string>) => {
      let payload: PriceStreamEvent;
      try {
        payload = JSON.parse(event.data);
      } catch {
        return;
      }
      setStatus("connected");
      setPrices(payload);

      const history = historyRef.current;
      const now = Date.now();
      for (const [ticker, update] of Object.entries(payload)) {
        const prevPoints = history[ticker] ?? [];
        const point = { t: now, price: update.price };
        // Build a fresh array each tick rather than mutating in place --
        // this array is handed by reference straight into Recharts' `data`
        // prop (MainChart, Sparkline), and mutating a live chart data array
        // in place is asking for trouble (observed: it goes non-extensible
        // after ~264 pushes and `.push()` starts throwing).
        history[ticker] =
          prevPoints.length >= MAX_HISTORY_POINTS
            ? [...prevPoints.slice(1), point]
            : [...prevPoints, point];
      }
      setHistoryVersion((v) => v + 1);
    };

    return () => source.close();
  }, []);

  const value = useMemo<PriceStreamValue>(
    () => ({
      prices,
      status,
      historyVersion,
      getHistory: (ticker: string) => historyRef.current[ticker] ?? [],
    }),
    [prices, status, historyVersion]
  );

  return <PriceStreamContext.Provider value={value}>{children}</PriceStreamContext.Provider>;
}

export function usePriceStream(): PriceStreamValue {
  const ctx = useContext(PriceStreamContext);
  if (!ctx) throw new Error("usePriceStream must be used within a PriceStreamProvider");
  return ctx;
}
