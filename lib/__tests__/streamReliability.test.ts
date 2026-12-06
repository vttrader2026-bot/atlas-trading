// STREAM-FIX-v1: the shared Binance ticker stream after the "!ticker@arr" retirement. Fake WebSocket, fake fetch, fake timers.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

class FakeWS {
  static all: FakeWS[] = [];
  onopen: (() => void) | null = null; onmessage: ((e: { data: string }) => void) | null = null; onclose: (() => void) | null = null; onerror: (() => void) | null = null;
  closed = false;
  constructor(public url: string) { FakeWS.all.push(this); }
  close() { this.closed = true; this.onclose?.(); }
  open() { this.onopen?.(); }
  send(frame: unknown) { this.onmessage?.({ data: typeof frame === "string" ? frame : JSON.stringify(frame) }); }
}
const REST = [
  { symbol: "NVDABUSDT", lastPrice: "100", priceChangePercent: "1", highPrice: "101", lowPrice: "99", quoteVolume: "10", count: 7 },
  { symbol: "BTCUSDT", lastPrice: "60000", priceChangePercent: "2", highPrice: "61000", lowPrice: "59000", quoteVolume: "999", count: 5 },
];
// Verbatim shape of Binance's documented "!ticker_1d@arr" element (1dTicker), with a USDT symbol.
const row = (o: Record<string, unknown> = {}) => ({ e: "1dTicker", E: 1672515782136, s: "NVDABUSDT", p: "0.0015", P: "250.00", o: "1", h: "132", l: "129", c: "131.2", w: "0.0018", v: "10000", q: "9500", O: 0, C: 1675216573749, F: 0, L: 18150, n: 55, ...o });

type Mod = typeof import("@/lib/binanceStream");
let mod: Mod;
let fetchMock: ReturnType<typeof vi.fn>;
beforeEach(async () => {
  vi.useFakeTimers(); vi.setSystemTime(1_800_000_000_000);
  FakeWS.all = [];
  vi.stubGlobal("window", {});
  vi.stubGlobal("WebSocket", FakeWS);
  fetchMock = vi.fn(async () => ({ ok: true, json: async () => REST }));
  vi.stubGlobal("fetch", fetchMock);
  vi.resetModules();
  mod = await import("@/lib/binanceStream");
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

describe("replacement stream", () => {
  it("connects to !ticker_1d@arr on 9443 and never to the retired stream", () => {
    const off = mod.subscribe(() => {});
    expect(FakeWS.all).toHaveLength(1);
    expect(FakeWS.all[0].url).toBe("wss://stream.binance.com:9443/ws/!ticker_1d@arr");
    off();
    const src = readFileSync("lib/binanceStream.ts", "utf8");
    expect(src).not.toContain("!ticker@arr");
    expect(src).not.toContain("miniTicker");
  });
  it("parses the documented payload into the same cache entry and trade count", () => {
    const seen = vi.fn();
    const off = mod.subscribe(seen);
    FakeWS.all[0].open();
    FakeWS.all[0].send([row(), row({ s: "BTCEUR" })]);
    expect(mod.getCachedTickers().NVDABUSDT).toEqual({ symbol: "NVDABUSDT", lastPrice: "131.2", priceChangePercent: "250.00", highPrice: "132", lowPrice: "129", quoteVolume: "9500" });
    expect(mod.getCachedTickers().BTCEUR).toBeUndefined(); // non-USDT still ignored
    expect(mod.getTickerMeta().NVDABUSDT).toEqual({ trades: 55 });
    expect(seen).toHaveBeenCalled();
    off();
  });
  it("ignores malformed frames, non-arrays and incomplete rows without counting them as data", () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open();
    for (const bad of ["not json", "{}", "null", JSON.stringify([null, 5, { s: 1 }, { s: "NVDABUSDT" }])]) FakeWS.all[0].send(bad);
    expect(mod.getStreamStatus().lastMessageAt).toBe(0);
    expect(mod.getCachedTickers().NVDABUSDT).toBeUndefined();
    FakeWS.all[0].send([row({ P: undefined })]); // a USDT row missing a field is skipped, the cache is never half-written
    expect(mod.getCachedTickers().NVDABUSDT).toBeUndefined();
    off();
  });
});

describe("live status needs real data", () => {
  it("opening the socket alone leaves lastMessageAt at 0 and attempt unchanged; the first frame sets both", () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open();
    expect(mod.getStreamStatus()).toMatchObject({ socket: "open", lastMessageAt: 0, openedAt: 1_800_000_000_000 });
    vi.setSystemTime(1_800_000_003_000);
    FakeWS.all[0].send([row()]);
    expect(mod.getStreamStatus().lastMessageAt).toBe(1_800_000_003_000);
    off();
  });
  it("an empty array is not data", () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open(); FakeWS.all[0].send([]);
    expect(mod.getStreamStatus().lastMessageAt).toBe(0);
    off();
  });
});

describe("watchdog and fallback", () => {
  it("replaces an open-but-silent socket after SILENCE_MS, on port 443", () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open();
    vi.advanceTimersByTime(mod.SILENCE_MS - 1);
    expect(FakeWS.all).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(FakeWS.all[0].closed).toBe(true);
    expect(mod.getStreamStatus().socket).toBe("closed");
    vi.advanceTimersByTime(1000);
    expect(FakeWS.all).toHaveLength(2);
    expect(FakeWS.all[1].url).toBe("wss://stream.binance.com:443/ws/!ticker_1d@arr");
    off();
  });
  it("frames keep the watchdog quiet", () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open();
    for (let i = 0; i < 10; i++) { vi.advanceTimersByTime(mod.SILENCE_MS - 1000); FakeWS.all[0].send([row()]); }
    expect(FakeWS.all).toHaveLength(1);
    off();
  });
  it("abandons a socket that never opens, and a failure on 9443 falls back to 443 then back to 9443", () => {
    const off = mod.subscribe(() => {});
    vi.advanceTimersByTime(mod.CONNECT_TIMEOUT_MS);
    vi.advanceTimersByTime(1000);
    expect(FakeWS.all.map((w) => w.url.match(/:(\d+)\//)?.[1])).toEqual(["9443", "443"]);
    FakeWS.all[1].onerror?.();
    vi.advanceTimersByTime(2000);
    expect(FakeWS.all.map((w) => w.url.match(/:(\d+)\//)?.[1])).toEqual(["9443", "443", "9443"]);
    off();
  });
  it("never has two sockets at once, and backs off up to a bound", () => {
    const off = mod.subscribe(() => {});
    const delays: number[] = [];
    for (let i = 0; i < 9; i++) {
      const before = FakeWS.all.length;
      FakeWS.all[before - 1].onclose?.();
      let waited = 0;
      while (FakeWS.all.length === before) { vi.advanceTimersByTime(500); waited += 500; }
      delays.push(waited);
      expect(FakeWS.all.filter((w) => !w.closed && w.onclose).length).toBeLessThanOrEqual(2); // old ones are detached
    }
    expect(delays[0]).toBe(1000); expect(delays[1]).toBe(2000); expect(delays[2]).toBe(4000);
    expect(Math.max(...delays)).toBeLessThanOrEqual(30000);
    expect(delays[8]).toBe(30000);
    off();
  });
  it("only the first real frame resets the backoff", () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].onclose?.(); vi.advanceTimersByTime(1000);
    FakeWS.all[1].open();
    expect(mod.getStreamStatus().attempt).toBe(1);
    FakeWS.all[1].send([row()]);
    expect(mod.getStreamStatus().attempt).toBe(0);
    off();
  });
});

describe("stale sockets", () => {
  it("a replaced socket can no longer write to the cache, the status or the watchdog", () => {
    const off = mod.subscribe(() => {});
    const old = FakeWS.all[0];
    old.open();
    const staleHandler = old.onmessage;
    vi.advanceTimersByTime(mod.SILENCE_MS); vi.advanceTimersByTime(1000);
    const fresh = FakeWS.all[1];
    fresh.open();
    fresh.send([row({ c: "200" })]);
    staleHandler?.({ data: JSON.stringify([row({ c: "1" })]) }); // even a handler captured earlier is ignored
    old.onmessage?.({ data: JSON.stringify([row({ c: "1" })]) });
    expect(mod.getCachedTickers().NVDABUSDT.lastPrice).toBe("200");
    expect(old.onmessage).toBeNull(); expect(old.onclose).toBeNull();
    off();
  });
  it("late events from a dead socket do not schedule extra reconnects", () => {
    const off = mod.subscribe(() => {});
    const old = FakeWS.all[0]; const oldClose = old.onclose;
    vi.advanceTimersByTime(mod.CONNECT_TIMEOUT_MS); vi.advanceTimersByTime(1000);
    oldClose?.(); oldClose?.();
    vi.advanceTimersByTime(60000);
    expect(FakeWS.all.length).toBeLessThanOrEqual(5); // only the watchdog-driven chain, never a duplicate per late event
    expect(FakeWS.all.filter((w) => w.onclose).length).toBe(1);
    off();
  });
});

describe("last known data and REST fallback", () => {
  it("keeps cached prices through an outage and REST still bootstraps without a socket", async () => {
    const off = mod.subscribe(() => {});
    await vi.advanceTimersByTimeAsync(0);
    expect(fetchMock).toHaveBeenCalledTimes(1);
    expect(mod.getCachedTickers().BTCUSDT.lastPrice).toBe("60000");
    expect(mod.getStreamStatus().lastRestAt).toBe(1_800_000_000_000);
    FakeWS.all[0].open(); FakeWS.all[0].send([row()]);
    FakeWS.all[0].onclose?.();
    expect(mod.getCachedTickers().NVDABUSDT.lastPrice).toBe("131.2");
    expect(mod.getCachedTickers().BTCUSDT.lastPrice).toBe("60000");
    expect(mod.getStreamStatus().lastMessageAt).toBe(1_800_000_000_000); // timestamp is the last real frame, not "now"
    off();
  });
  it("a slow REST answer never overwrites live data", async () => {
    let release: (v: unknown) => void = () => {};
    fetchMock.mockImplementationOnce(() => new Promise((r) => { release = r; }));
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open(); FakeWS.all[0].send([row({ c: "131.2" })]);
    release({ ok: true, json: async () => REST });
    await vi.advanceTimersByTimeAsync(0);
    expect(mod.getCachedTickers().NVDABUSDT.lastPrice).toBe("131.2");
    off();
  });
});

describe("cleanup", () => {
  it("the last unsubscribe clears every timer and detaches the socket; nothing reconnects afterwards", () => {
    const off = mod.subscribe(() => {});
    FakeWS.all[0].open();
    FakeWS.all[0].onclose?.(); // pending reconnect timer
    off();
    expect(vi.getTimerCount()).toBe(0);
    vi.advanceTimersByTime(120000);
    expect(FakeWS.all).toHaveLength(1);
    const off2 = mod.subscribe(() => {});
    expect(FakeWS.all).toHaveLength(2);
    expect(FakeWS.all[1].url).toContain(":9443/"); // fresh start
    FakeWS.all[1].open();
    expect(vi.getTimerCount()).toBeGreaterThan(0); // watchdog armed
    off2();
    expect(vi.getTimerCount()).toBe(0);
    expect(FakeWS.all[1].onmessage).toBeNull();
  });
  it("many subscribers share one socket and one watchdog", () => {
    const offs = [1, 2, 3, 4].map(() => mod.subscribe(() => {}));
    expect(FakeWS.all).toHaveLength(1);
    offs.slice(0, 3).forEach((o) => o());
    expect(FakeWS.all[0].closed).toBe(false);
    offs[3]();
    expect(FakeWS.all[0].closed).toBe(true);
  });
});

describe("consumers keep their interfaces", () => {
  it("still exports the same functions and exactly one WebSocket construction exists in the app", () => {
    for (const n of ["subscribe", "getCachedTickers", "getStreamStatus", "subscribeStatus", "getTickerMeta"]) expect(typeof (mod as Record<string, unknown>)[n]).toBe("function");
    for (const f of ["app/radar/page.tsx", "components/TickerStrip.tsx", "components/charts/workspace/ChartSidebar.tsx", "app/investor/page.tsx", "components/investor/InvestorOverview.tsx", "components/radar/BStocksRadar.tsx"]) {
      const src = readFileSync(f, "utf8");
      expect(src).not.toMatch(/new WebSocket\(/);
      expect(src).not.toContain("!ticker@arr");
    }
    expect((readFileSync("lib/binanceStream.ts", "utf8").match(/new WebSocket\(/g) ?? []).length).toBe(1);
  });
  it("the retired stream name appears nowhere in app code", () => {
    for (const f of ["lib/klineStream.ts", "lib/binanceStream.ts", "lib/useLiveTickers.ts", "lib/bstocksFreshness.ts"]) expect(readFileSync(f, "utf8")).not.toContain("!ticker@arr");
  });
});
