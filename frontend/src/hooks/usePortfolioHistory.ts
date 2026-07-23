"use client";

import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import type { PortfolioSnapshot } from "@/types/api";

export function usePortfolioHistory(refreshKey: number, pollIntervalMs = 30000): PortfolioSnapshot[] {
  const [snapshots, setSnapshots] = useState<PortfolioSnapshot[]>([]);

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await api.getPortfolioHistory(200);
        if (!cancelled) setSnapshots(data.snapshots);
      } catch {
        // History is a nice-to-have chart; a transient failure just leaves
        // the last-known series on screen instead of blowing up the page.
      }
    };
    load();
    const id = setInterval(load, pollIntervalMs);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [refreshKey, pollIntervalMs]);

  return snapshots;
}
