// BSTOCKS-FRESHNESS-v1: the shared Binance stream reports its health without changing what it does for existing subscribers.
// A fake WebSocket and a fake fetch stand in for Binance; fake timers stand in for the clock.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeWS {
  static all: FakeWS[] = [];
  onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null; onclose: (() => void) | null = null; onerror: (() => void) | null = null;
  closed = false;
  constructor(public url: string) { FakeWS.all.push(this); }
  close() { this.closed = true; this.onclose?.(); }
  open() { this.onopen?.(); }
  send(frame: unknown) { this.onmessage?.({ data: JSON.stringify(frame) }); }
}
const REST = [
  { symbol: "TSLABUSDT", lastPrice: "250.5", priceChangePercent: "1.2", highPrice: "255", lowPrice: "248", quoteVolume: "0", count: 0 },
  { symbol: "NVDABUSDT", lastPrice: "130", priceChangePercent: "-0.4", highPrice: "131", lowPrice: "129", quoteVolume: "9000", count: 41 },
  { symbol: "BTCEUR", lastPrice: "1", priceChangePercent: "0", highPrice: "1", lowPrice: "1", quoteVolume: "1" },
];
const frame = (extra: Record<string, unknown> = {}) => [{ s: "NVDABUSDT", c: "131.2", P: "0.5", h: "132", l: "129", q: "9500", n: 55, ...extra }];

type Mod = typeof import("@/lib/binanceStream");
let mod: Mod;
beforeEach(async () => {
  vi.useFakeTimers(); vi.setSystemTime(1_800_000_000_000);
  FakeWS.all = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal("WebSocket", FakeWS);
  vi.stubGlobal("fetch", vi.fn(async () => ({ ok: true, json: async () => REST })));
  vi.resetModules();
  mod = await import("@/lib/binanceStream");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("stream status", () => {
  it("is idle before anyone subscribes, then connecting, then open", async () => {
    expect(mod.getStreamStatus()).toMatchObject({ socket: "idle", attempt: 0, lastMessageAt: 0, lastRestAt: 0, everOpened: false });
    const off = mod.subscribe(() => {});
    expect(mod.getStreamStatus().socket).toBe("connecting");
    FakeWS.all[0].open();
    expect(mod.getStreamStatus()).toMatchObject({ socket: "open", everOpened: true, attempt: 0 });
    off();
  });
  it("records when frames and the REST bootstrap arrive", async () => {
    const off = mod.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(mod.getStreamStatus().lastRestAt).toBe(1_800_000_000_000);
    FakeWS.all[0].open();
    vi.setSystemTime(1_800_000_005_000);
    FakeWS.all[0].send(frame());
    expect(mod.getStreamStatus().lastMessageAt).toBe(1_800_000_005_000);
    off();
  });
  it("goes to closed and counts reconnect attempts, then recovers on reopen", () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open();
    FakeWS.all[0].onclose?.();
    expect(mod.getStreamStatus()).toMatchObject({ socket: "closed", attempt: 1 });
    vi.advanceTimersByTime(1000);
    expect(FakeWS.all).toHaveLength(2);
    expect(mod.getStreamStatus().socket).toBe("connecting");
    FakeWS.all[1].open();
    expect(mod.getStreamStatus()).toMatchObject({ socket: "open", attempt: 1 }); // opening alone proves nothing
    FakeWS.all[1].send(frame());
    expect(mod.getStreamStatus()).toMatchObject({ socket: "open", attempt: 0 }); // the first real frame does
    off();
  });
  it("returns to idle when the last subscriber leaves", () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open();
    off();
    expect(mod.getStreamStatus().socket).toBe("idle");
    expect(FakeWS.all[0].closed).toBe(true);
  });
  it("tells status listeners about open, close and the REST bootstrap, but not about every frame", async () => {
    const calls = vi.fn();
    const offS = mod.subscribeStatus(calls);
    const off = mod.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    FakeWS.all[0].open();
    const before = calls.mock.calls.length;
    FakeWS.all[0].send(frame()); FakeWS.all[0].send(frame()); FakeWS.all[0].send(frame());
    expect(calls.mock.calls.length).toBe(before + 1); // only the first frame of a socket (status may become Live)
    const mid = calls.mock.calls.length;
    FakeWS.all[0].onclose?.();
    expect(calls.mock.calls.length).toBe(mid + 1);
    offS(); off();
  });
});

describe("24h trade counts", () => {
  it("keeps the REST count, then lets the live frame's count replace it; unknown stays unknown", async () => {
    const off = mod.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(mod.getTickerMeta()).toMatchObject({ TSLABUSDT: { trades: 0 }, NVDABUSDT: { trades: 41 } });
    expect(mod.getTickerMeta().BTCEUR).toBeUndefined();
    FakeWS.all[0].open();
    FakeWS.all[0].send(frame());
    expect(mod.getTickerMeta().NVDABUSDT).toEqual({ trades: 55 });
    FakeWS.all[0].send(frame({ n: undefined }));
    expect(mod.getTickerMeta().NVDABUSDT).toEqual({ trades: 55 }); // a frame without a count does not erase the last one
    off();
  });
});

describe("existing consumers are unaffected", () => {
  it("still delivers the same ticker shape (no extra fields) to every subscriber, over one socket", async () => {
    const a = vi.fn(); const b = vi.fn();
    const offA = mod.subscribe(a); const offB = mod.subscribe(b);
    expect(FakeWS.all).toHaveLength(1);
    FakeWS.all[0].open();
    FakeWS.all[0].send(frame());
    const last = a.mock.calls.at(-1)![0];
    expect(last.NVDABUSDT).toEqual({ symbol: "NVDABUSDT", lastPrice: "131.2", priceChangePercent: "0.5", highPrice: "132", lowPrice: "129", quoteVolume: "9500" });
    expect(b.mock.calls.at(-1)![0].NVDABUSDT).toEqual(last.NVDABUSDT);
    expect(mod.getCachedTickers().NVDABUSDT).toEqual(last.NVDABUSDT);
    offA(); expect(FakeWS.all[0].closed).toBe(false); // still one subscriber left
    offB(); expect(FakeWS.all[0].closed).toBe(true);
  });
  it("ignores non-USDT frames and malformed data exactly as before", async () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open();
    FakeWS.all[0].send([{ s: "BTCEUR", c: "1", P: "0", h: "1", l: "1", q: "1" }]);
    expect(mod.getCachedTickers().BTCEUR).toBeUndefined();
    FakeWS.all[0].onmessage?.({ data: "not json" });
    expect(() => mod.getStreamStatus()).not.toThrow();
    off();
  });
});
