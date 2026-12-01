// MI-RELIABILITY-v1: Institutional Radar data API falls back to the last cached dataset when Binance is down or slow.
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mem = new Map<string, unknown>();
const ttl = new Map<string, number>();
const redisState = { failGet: false, failSet: false };
const fake = {
  get: vi.fn(async (k: string) => { if (redisState.failGet) throw new Error("redis down"); return mem.get(k) ?? null; }),
  set: vi.fn(async (k: string, v: unknown, o?: { ex?: number }) => { if (redisState.failSet) throw new Error("redis down"); mem.set(k, v); if (o?.ex) ttl.set(k, o.ex); return "OK"; }),
};
let useRedis = true;
vi.mock("@/lib/userStore", () => ({ getRedis: () => (useRedis ? fake : null) }));
vi.mock("@/lib/marketIntelSnapshots", () => ({ getBaselineSnapshot: async () => null, getUniverseLog: async () => [] }));

const tickersMock = vi.fn();
vi.mock("@/lib/binance", () => ({
  getAllTickers24h: () => tickersMock(),
  getKlines: async () => [],
}));

const KEY = "mi:cache:data";
const dataset = (ageMs: number) => ({
  generatedAt: new Date(Date.now() - ageMs).toISOString(), baselineDate: "2026-10-17",
  assets: [{ symbol: "BTC", rank: 1, categories: ["grayscale"] }], sincePerf: [], btcSincePct: null, universeLog: [], categoryMeta: {},
});
const okTickers = [{ symbol: "BTCUSDT", lastPrice: "70000", priceChangePercent: "1", quoteVolume: "1000000", volume: "10", highPrice: "71000", lowPrice: "69000", openPrice: "69500", weightedAvgPrice: "70000", count: 1 }];
const get = async () => (await import("@/app/api/market-intel/data/route")).GET();

beforeEach(() => {
  mem.clear(); ttl.clear(); useRedis = true; redisState.failGet = false; redisState.failSet = false;
  tickersMock.mockReset(); fake.get.mockClear(); fake.set.mockClear();
  vi.spyOn(console, "error").mockImplementation(() => {});
});
afterEach(() => { vi.useRealTimers(); vi.restoreAllMocks(); });

describe("fresh data and the 5-minute cache are unchanged", () => {
  it("a recent cached dataset is returned without calling Binance", async () => {
    mem.set(KEY, dataset(60_000));
    const res = await get(); const j = await res.json();
    expect(res.status).toBe(200); expect(j.cached).toBe(true); expect(j.stale).toBeUndefined();
    expect(tickersMock).not.toHaveBeenCalled();
    expect(res.headers.get("cache-control")).toContain("s-maxage=60");
  });
  it("a successful rebuild keeps the stale copy for 24 hours and returns the same fields as before", async () => {
    tickersMock.mockResolvedValue(okTickers);
    const res = await get(); const j = await res.json();
    expect(res.status).toBe(200); expect(j.cached).toBe(false);
    for (const k of ["generatedAt", "baselineDate", "assets", "sincePerf", "btcSincePct", "universeLog", "categoryMeta"]) expect(j).toHaveProperty(k);
    expect(ttl.get(KEY)).toBe(24 * 60 * 60);
  });
});

describe("upstream failure", () => {
  it("Binance error -> the last cached dataset (older than 5 minutes) is served, marked stale", async () => {
    mem.set(KEY, dataset(3 * 60 * 60 * 1000)); // 3 hours old: the old 1-hour limit would have lost it
    tickersMock.mockRejectedValue(new Error("Failed to load ticker data"));
    const res = await get(); const j = await res.json();
    expect(res.status).toBe(200); expect(j).toMatchObject({ cached: true, stale: true });
    expect(j.assets[0].symbol).toBe("BTC");
    expect(res.headers.get("cache-control")).toBeNull(); // stale fallbacks are never CDN-cached
  });
  it("Binance timeout -> the cached dataset is served instead of waiting", async () => {
    vi.useFakeTimers();
    mem.set(KEY, dataset(30 * 60 * 1000));
    tickersMock.mockReturnValue(new Promise(() => {})); // never answers
    const p = get();
    await vi.advanceTimersByTimeAsync(8_100);
    const res = await p; const j = await res.json();
    expect(res.status).toBe(200); expect(j).toMatchObject({ cached: true, stale: true });
  });
  it("no cached dataset -> 503 market_data_unavailable (error, and timeout)", async () => {
    tickersMock.mockRejectedValue(new Error("down"));
    let res = await get();
    expect(res.status).toBe(503); expect(await res.json()).toEqual({ error: "market_data_unavailable" });
    vi.useFakeTimers();
    tickersMock.mockReturnValue(new Promise(() => {}));
    const p = get(); await vi.advanceTimersByTimeAsync(8_100); res = await p;
    expect(res.status).toBe(503);
  });
  it("without Redis there is nothing to fall back on: 503", async () => {
    useRedis = false; tickersMock.mockRejectedValue(new Error("down"));
    expect((await get()).status).toBe(503);
  });
  it("a malformed cached value is not served as stale", async () => {
    mem.set(KEY, { nonsense: true }); tickersMock.mockRejectedValue(new Error("down"));
    expect((await get()).status).toBe(503);
  });
});

describe("Redis trouble does not take the page down", () => {
  it("a failing cache write still returns the fresh data", async () => {
    tickersMock.mockResolvedValue(okTickers); redisState.failSet = true;
    const res = await get(); expect(res.status).toBe(200); expect((await res.json()).cached).toBe(false);
  });
  it("a failing cache read is a miss: fresh data is built; if that fails too the answer is a 503, not a crash", async () => {
    tickersMock.mockResolvedValue(okTickers); redisState.failGet = true;
    expect((await get()).status).toBe(200);
    tickersMock.mockRejectedValue(new Error("down"));
    expect((await get()).status).toBe(503);
  });
});

describe("scope", () => {
  it("the 24h retention and the ticker timeout are in the data route; no Bitwise asset was added to the registry", () => {
    const s = readFileSync("app/api/market-intel/data/route.ts", "utf8");
    expect(s).toContain("const CACHE_KEEP_SEC = 24 * 60 * 60");
    expect(s).toContain("TICKER_TIMEOUT_MS");
    expect(readFileSync("lib/marketIntelAssets.ts", "utf8")).not.toMatch(/categories: \[[^\]]*"bitwise"/);
  });
});
