import { act, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { installMockEventSource, MockEventSource } from "@/test/mockEventSource";
import type { PriceUpdate } from "@/types/api";
import { PriceStreamProvider, usePriceStream } from "./PriceStreamContext";

function makeUpdate(ticker: string, price: number, t: number): PriceUpdate {
  return {
    ticker,
    price,
    previous_price: price - 0.1,
    timestamp: t,
    change: 0.1,
    change_percent: 0.05,
    direction: "up",
  };
}

function renderStream() {
  return renderHook(() => usePriceStream(), { wrapper: PriceStreamProvider });
}

describe("PriceStreamContext", () => {
  beforeEach(() => installMockEventSource());
  afterEach(() => vi.unstubAllGlobals());

  it("reports disconnected before any stream event has arrived", () => {
    const { result } = renderStream();
    expect(result.current.status).toBe("disconnected");
  });

  it("moves to connected when the EventSource opens", () => {
    const { result } = renderStream();

    act(() => {
      MockEventSource.latest().emitOpen();
    });

    expect(result.current.status).toBe("connected");
  });

  it("moves to connected on a message even without a prior open event (a frame implies a live connection)", () => {
    const { result } = renderStream();

    act(() => {
      MockEventSource.latest().emit({ AAPL: makeUpdate("AAPL", 190, 1) });
    });

    expect(result.current.status).toBe("connected");
  });

  it("reports reconnecting when the stream errors while still CONNECTING (native retry in flight)", () => {
    const { result } = renderStream();

    act(() => {
      MockEventSource.latest().emitError(MockEventSource.CONNECTING);
    });

    expect(result.current.status).toBe("reconnecting");
  });

  it("reports disconnected when the stream errors after the connection is CLOSED", () => {
    const { result } = renderStream();

    act(() => {
      MockEventSource.latest().emitError(MockEventSource.CLOSED);
    });

    expect(result.current.status).toBe("disconnected");
  });

  it("transitions from connected back to disconnected when an established stream closes", () => {
    const { result } = renderStream();

    act(() => {
      MockEventSource.latest().emitOpen();
    });
    expect(result.current.status).toBe("connected");

    act(() => {
      MockEventSource.latest().emitError(MockEventSource.CLOSED);
    });

    expect(result.current.status).toBe("disconnected");
  });

  it("exposes every ticker in a multi-ticker frame under its own key in prices", () => {
    const { result } = renderStream();

    act(() => {
      MockEventSource.latest().emit({
        AAPL: makeUpdate("AAPL", 190.5, 1),
        GOOGL: makeUpdate("GOOGL", 175.25, 1),
      });
    });

    expect(result.current.prices.AAPL!.price).toBe(190.5);
    expect(result.current.prices.GOOGL!.price).toBe(175.25);
  });

  it("drops a malformed frame without changing prices, bumping historyVersion, or throwing", () => {
    const { result } = renderStream();

    act(() => {
      MockEventSource.latest().emit({ AAPL: makeUpdate("AAPL", 190, 1) });
    });

    const pricesBefore = result.current.prices;
    const versionBefore = result.current.historyVersion;
    const historyLengthBefore = result.current.getHistory("AAPL").length;

    // `emit()` JSON.stringifies its argument, so it can never produce a
    // malformed frame -- the handler has to be invoked directly to exercise
    // the JSON.parse catch (which returns early, leaving all state untouched).
    expect(() => {
      act(() => {
        MockEventSource.latest().onmessage?.({ data: "not json" } as MessageEvent<string>);
      });
    }).not.toThrow();

    expect(result.current.prices).toBe(pricesBefore);
    expect(result.current.prices.AAPL!.price).toBe(190);
    expect(result.current.historyVersion).toBe(versionBefore);
    expect(result.current.getHistory("AAPL")).toHaveLength(historyLengthBefore);
  });

  it("accumulates one history point per accepted frame, in emission order", () => {
    const { result } = renderStream();

    act(() => {
      MockEventSource.latest().emit({ AAPL: makeUpdate("AAPL", 190, 1) });
    });
    act(() => {
      MockEventSource.latest().emit({ AAPL: makeUpdate("AAPL", 191, 2) });
    });
    act(() => {
      MockEventSource.latest().emit({ AAPL: makeUpdate("AAPL", 192, 3) });
    });

    const history = result.current.getHistory("AAPL");
    expect(history).toHaveLength(3);
    expect(history[0]!.price).toBe(190);
    expect(history[1]!.price).toBe(191);
    expect(history[2]!.price).toBe(192);
  });

  it("returns an empty history array for a ticker that has never ticked", () => {
    const { result } = renderStream();

    act(() => {
      MockEventSource.latest().emit({ AAPL: makeUpdate("AAPL", 190, 1) });
    });

    expect(result.current.getHistory("TSLA")).toEqual([]);
  });

  it("increments historyVersion on every accepted frame so chart consumers can re-render", () => {
    const { result } = renderStream();
    expect(result.current.historyVersion).toBe(0);

    act(() => {
      MockEventSource.latest().emit({ AAPL: makeUpdate("AAPL", 190, 1) });
    });
    expect(result.current.historyVersion).toBe(1);

    act(() => {
      MockEventSource.latest().emit({ AAPL: makeUpdate("AAPL", 191, 2) });
    });
    expect(result.current.historyVersion).toBe(2);
  });

  it("throws a named error when usePriceStream is called outside a PriceStreamProvider", () => {
    // React re-throws the render error through renderHook and also logs it;
    // silence the log so a deliberate failure does not look like a broken suite.
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    try {
      expect(() => renderHook(() => usePriceStream())).toThrow(
        /must be used within a PriceStreamProvider/
      );
    } finally {
      consoleError.mockRestore();
    }
  });

  it("closes the EventSource on unmount so a remounting page cannot leak open streams", () => {
    const { unmount } = renderStream();
    const source = MockEventSource.latest();
    expect(source.readyState).not.toBe(MockEventSource.CLOSED);

    unmount();

    expect(source.readyState).toBe(MockEventSource.CLOSED);
  });
});
