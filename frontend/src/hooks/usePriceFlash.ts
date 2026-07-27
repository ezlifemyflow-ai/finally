import { useEffect, useRef, useState } from "react";
import type { PriceDirection, PriceUpdate } from "@/types/api";

export interface FlashState {
  /** Bump this into a `key` prop to force-remount the flashing node -- the CSS
   * keyframe animation (see tailwind.config.js `flash-up`/`flash-down`) then
   * restarts on its own with no JS timer needed to add/remove a class. */
  token: number;
  direction: PriceDirection;
}

/**
 * Tracks whether a ticker's price actually changed since the last commit and,
 * if so, produces a fresh `token` + the direction to flash. Deliberately does
 * this in an effect (after paint) rather than during render, and never uses
 * setTimeout to peel a class back off -- the animation itself fades out via
 * its own keyframes.
 */
export function usePriceFlash(update: PriceUpdate | undefined): FlashState {
  const [flash, setFlash] = useState<FlashState>({ token: 0, direction: "flat" });
  const lastPriceRef = useRef<number | undefined>(undefined);

  useEffect(() => {
    if (update && update.price !== lastPriceRef.current) {
      const isFirstObservation = lastPriceRef.current === undefined;
      lastPriceRef.current = update.price;
      if (!isFirstObservation) {
        setFlash((f) => ({ token: f.token + 1, direction: update.direction }));
      }
    }
  }, [update]);

  return flash;
}
