import { vi } from "vitest";

/**
 * A minimal EventSource stand-in for jsdom (which has no native
 * implementation). Tests grab the most recently constructed instance and
 * call `.emit(data)` / `.emitError()` to simulate server pushes, exercising
 * the exact `onmessage`/`onerror`/`onopen` wiring `PriceStreamContext` uses.
 */
export class MockEventSource {
  static CONNECTING = 0;
  static OPEN = 1;
  static CLOSED = 2;
  static instances: MockEventSource[] = [];

  readyState = MockEventSource.CONNECTING;
  onopen: (() => void) | null = null;
  onmessage: ((ev: MessageEvent<string>) => void) | null = null;
  onerror: (() => void) | null = null;
  url: string;

  constructor(url: string) {
    this.url = url;
    MockEventSource.instances.push(this);
  }

  emitOpen() {
    this.readyState = MockEventSource.OPEN;
    this.onopen?.();
  }

  emit(data: unknown) {
    this.readyState = MockEventSource.OPEN;
    this.onmessage?.({ data: JSON.stringify(data) } as MessageEvent<string>);
  }

  emitError(readyState: number = MockEventSource.CONNECTING) {
    this.readyState = readyState;
    this.onerror?.();
  }

  close() {
    this.readyState = MockEventSource.CLOSED;
  }

  static reset() {
    MockEventSource.instances = [];
  }

  static latest(): MockEventSource {
    const instance = MockEventSource.instances[MockEventSource.instances.length - 1];
    if (!instance) throw new Error("No MockEventSource has been constructed yet");
    return instance;
  }
}

export function installMockEventSource() {
  MockEventSource.reset();
  vi.stubGlobal("EventSource", MockEventSource);
}
