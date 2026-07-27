import { renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { usePriceFlash } from "./usePriceFlash";
import type { PriceUpdate } from "@/types/api";

function makeUpdate(price: number, direction: PriceUpdate["direction"]): PriceUpdate {
  return {
    ticker: "AAPL",
    price,
    previous_price: price - 1,
    timestamp: Date.now() / 1000,
    change: 1,
    change_percent: 1,
    direction,
  };
}

describe("usePriceFlash", () => {
  it("does not flash on the very first observed price (no prior baseline to compare)", () => {
    const { result } = renderHook(() => usePriceFlash(makeUpdate(100, "up")));
    expect(result.current.token).toBe(0);
  });

  it("bumps the flash token and records the direction when the price actually changes", () => {
    const { result, rerender } = renderHook(({ update }) => usePriceFlash(update), {
      initialProps: { update: makeUpdate(100, "up") as PriceUpdate | undefined },
    });
    expect(result.current.token).toBe(0);

    rerender({ update: makeUpdate(101, "up") });
    expect(result.current.token).toBe(1);
    expect(result.current.direction).toBe("up");

    rerender({ update: makeUpdate(99, "down") });
    expect(result.current.token).toBe(2);
    expect(result.current.direction).toBe("down");
  });

  it("does not bump the token when the price is unchanged", () => {
    const update = makeUpdate(100, "flat");
    const { result, rerender } = renderHook(({ u }) => usePriceFlash(u), {
      initialProps: { u: makeUpdate(100, "up") as PriceUpdate | undefined },
    });
    rerender({ u: makeUpdate(105, "up") });
    expect(result.current.token).toBe(1);

    rerender({ u: { ...update, price: 105 } });
    expect(result.current.token).toBe(1);
  });
});
