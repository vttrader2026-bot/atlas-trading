// BSTOCKS-v1: the Radar bStocks tab. Official Binance list (mocked here), matching to live USDT tickers, search, sorting, the server
// cache/fallback, key safety, three languages, and the crypto Radar left alone. No real Binance call and no real key are used.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";

const h = vi.hoisted(() => ({ redis: new Map<string, unknown>(), redisOn: true, lang: "en" as "en" | "ar" | "fr" }));
vi.mock("@/lib/redis", () => ({
  getRedis: () => (h.redisOn ? { get: async (k: string) => h.redis.get(k) ?? null, set: async (k: string, v: unknown) => void h.redis.set(k, v) } : null),
}));
vi.mock("@/lib/i18n", () => ({ useLanguage: () => ({ lang: h.lang, t: (k: string) => k }) }));

import {
  buildBStockRows, normalizeBStockQuery, parseTokenizedAssets, searchBStocks, sortBStocks, bstockPair,
  type BStockAsset, type BStockRow,
} from "@/lib/bstocks";
import { BSTOCKS_FRESH_MS, __resetBStocksCache, loadBStocks } from "@/lib/bstocksServer";
import { GET } from "@/app/api/bstocks/route";
import { RadarMarketSwitch } from "@/components/radar/BStocksRadar";
import { bstocksEn } from "@/lib/i18n/parts/bstocks.en";
import { bstocksAr } from "@/lib/i18n/parts/bstocks.ar";
import { bstocksFr } from "@/lib/i18n/parts/bstocks.fr";
import { lookup } from "@/lib/i18n/loader";
import { isRadarEligible } from "@/lib/radarUniverse";
import type { Ticker24h } from "@/lib/binance";

const code = (f: string) => readFileSync(f, "utf8").replace(/^\s*\/\/.*$/gm, ""); // source without comment lines
const KEY = "test-key-NOT-A-REAL-KEY-123";
const official = [
  { assetCode: "AAPLB", assetName: "Apple", underlyingEquitySymbol: "AAPL", multiplier: "1", multiplierValid: true },
  { assetCode: "TSLAB", assetName: "Tesla", underlyingEquitySymbol: "TSLA", multiplier: "1", multiplierValid: true },
  { assetCode: "NVDAB", assetName: "NVIDIA", underlyingEquitySymbol: "NVDA", multiplier: "1", multiplierValid: true },
];
const assets: BStockAsset[] = [
  { code: "AAPLB", name: "Apple", underlying: "AAPL" },
  { code: "TSLAB", name: "Tesla", underlying: "TSLA" },
  { code: "NVDAB", name: "NVIDIA", underlying: "NVDA" },
];
const tk = (symbol: string, last: string, chg: string, vol: string, hi = last, lo = last): Ticker24h => ({ symbol, lastPrice: last, priceChangePercent: chg, quoteVolume: vol, highPrice: hi, lowPrice: lo });
const tickers = { AAPLB_: undefined, AAPLBUSDT: tk("AAPLBUSDT", "250.5", "1.2", "900000", "255", "248"), TSLABUSDT: tk("TSLABUSDT", "400", "-3.5", "5000000", "420", "395"), BTCUSDT: tk("BTCUSDT", "100000", "1", "9e9") };

describe("parseTokenizedAssets (Binance's official list, mocked)", () => {
  it("keeps valid entries, drops duplicates and invalid codes, never invents a name", () => {
    const r = parseTokenizedAssets([...official, official[0], { assetCode: "bad code!" }, { assetName: "No code" }, null, "x", { assetCode: "ZZZB" }]);
    expect(r).toEqual([...assets, { code: "ZZZB", name: null, underlying: null }]);
  });
  it("rejects anything that is not a usable list", () => {
    for (const bad of [null, undefined, {}, "x", 5, [], [{}], [{ assetCode: 5 }]]) expect(parseTokenizedAssets(bad)).toBeNull();
  });
  it("trims and upper-cases the code", () => { expect(parseTokenizedAssets([{ assetCode: " tslab ", assetName: " Tesla " }])).toEqual([{ code: "TSLAB", name: "Tesla", underlying: null }]); });
});

describe("buildBStockRows (official asset + live {code}USDT ticker)", () => {
  const rows = buildBStockRows(assets, tickers);
  it("uses the matching USDT pair", () => {
    expect(bstockPair("TSLAB")).toBe("TSLABUSDT");
    expect(rows.find((r) => r.code === "TSLAB")).toMatchObject({ symbol: "TSLABUSDT", price: 400, change: -3.5, volume: 5000000, high: 420, low: 395, name: "Tesla", underlying: "TSLA" });
  });
  it("a listed token without a live ticker stays in the list with empty numbers (not guessed)", () => {
    expect(rows.find((r) => r.code === "NVDAB")).toMatchObject({ price: null, change: null, volume: null, high: null, low: null });
  });
  it("only official tokens become rows: other tickers (BTC, or a bStock-looking pair Binance did not list) are ignored", () => {
    expect(rows.map((r) => r.code)).toEqual(["AAPLB", "TSLAB", "NVDAB"]);
    expect(buildBStockRows(assets, { ...tickers, MSFTBUSDT: tk("MSFTBUSDT", "1", "1", "1") }).map((r) => r.code)).toEqual(["AAPLB", "TSLAB", "NVDAB"]);
  });
  it("unusable ticker values become null", () => {
    const r = buildBStockRows([assets[0]], { AAPLBUSDT: tk("AAPLBUSDT", "0", "1", "5") })[0];
    expect(r.price).toBeNull(); expect(r.volume).toBeNull();
    expect(buildBStockRows([assets[0]], { AAPLBUSDT: tk("AAPLBUSDT", "abc", "x", "y") })[0].price).toBeNull();
  });
  it("has no hard-coded token list in the source", () => {
    const src = readFileSync("lib/bstocks.ts", "utf8") + readFileSync("lib/bstocksServer.ts", "utf8") + readFileSync("components/radar/BStocksRadar.tsx", "utf8");
    for (const code of ["TSLAB", "NVDAB", "CRCLB", "MUB", "SNDKB", "AAPLB"]) expect(src).not.toContain(code);
  });
});

describe("search", () => {
  const rows = buildBStockRows(assets, tickers);
  it("matches token code, underlying ticker and company name; ignores case, separators and a USDT suffix", () => {
    expect(searchBStocks(rows, "tslab").map((r) => r.code)).toEqual(["TSLAB"]);
    expect(searchBStocks(rows, "TSLA/USDT").map((r) => r.code)).toEqual(["TSLAB"]);
    expect(searchBStocks(rows, "nvidia").map((r) => r.code)).toEqual(["NVDAB"]);
    expect(searchBStocks(rows, " app ").map((r) => r.code)).toEqual(["AAPLB"]);
    expect(normalizeBStockQuery(" tsla-b usdt ")).toBe("TSLAB");
  });
  it("empty query returns everything, no match returns nothing", () => {
    expect(searchBStocks(rows, "  ")).toHaveLength(3);
    expect(searchBStocks(rows, "zzzz")).toEqual([]);
  });
  it("ranks exact before prefix before name matches", () => {
    const r: BStockRow[] = [
      { code: "XB", name: "Tesla Motors", underlying: "X", symbol: "XBUSDT", price: 1, change: 0, volume: 1, high: 1, low: 1 },
      { code: "TSB", name: "A", underlying: "TS", symbol: "TSBUSDT", price: 1, change: 0, volume: 1, high: 1, low: 1 },
      { code: "TS", name: "B", underlying: "TS", symbol: "TSUSDT", price: 1, change: 0, volume: 1, high: 1, low: 1 },
    ];
    expect(searchBStocks(r, "ts").map((x) => x.code)).toEqual(["TSB", "TS"]); // underlying exact: ties keep input order
    expect(searchBStocks(r, "tesla").map((x) => x.code)).toEqual(["XB"]);
  });
});

describe("sorting", () => {
  const rows = buildBStockRows(assets, tickers); // NVDAB has no live numbers
  it("sorts numbers both ways, with rows that have no value always last", () => {
    expect(sortBStocks(rows, "volume", "desc").map((r) => r.code)).toEqual(["TSLAB", "AAPLB", "NVDAB"]);
    expect(sortBStocks(rows, "volume", "asc").map((r) => r.code)).toEqual(["AAPLB", "TSLAB", "NVDAB"]);
    expect(sortBStocks(rows, "change", "desc").map((r) => r.code)).toEqual(["AAPLB", "TSLAB", "NVDAB"]);
    expect(sortBStocks(rows, "price", "asc").map((r) => r.code)).toEqual(["AAPLB", "TSLAB", "NVDAB"]);
    expect(sortBStocks(rows, "high", "desc")[0].code).toBe("TSLAB");
    expect(sortBStocks(rows, "low", "asc")[0].code).toBe("AAPLB");
  });
  it("sorts by company and token", () => {
    expect(sortBStocks(rows, "name", "asc").map((r) => r.name)).toEqual(["Apple", "NVIDIA", "Tesla"]);
    expect(sortBStocks(rows, "symbol", "desc").map((r) => r.code)).toEqual(["TSLAB", "NVDAB", "AAPLB"]);
  });
  it("does not change the input and breaks ties by token code", () => {
    const copy = JSON.stringify(rows);
    sortBStocks(rows, "price", "desc");
    expect(JSON.stringify(rows)).toBe(copy);
    expect(sortBStocks(buildBStockRows(assets, {}), "volume", "desc").map((r) => r.code)).toEqual(["AAPLB", "NVDAB", "TSLAB"]);
  });
});

describe("server loader and /api/bstocks (mocked Binance)", () => {
  let calls: { url: string; headers: Record<string, string> }[];
  let respond: () => Response;
  let errSpy: ReturnType<typeof vi.spyOn>;
  beforeEach(() => {
    vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-02T10:00:00Z"));
    __resetBStocksCache(); h.redis.clear(); h.redisOn = true; process.env.BINANCE_API_KEY = KEY; calls = [];
    respond = () => new Response(JSON.stringify(official), { status: 200 });
    vi.stubGlobal("fetch", vi.fn(async (url: string, init?: { headers?: Record<string, string> }) => { calls.push({ url, headers: init?.headers ?? {} }); return respond(); }));
    errSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
  });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); delete process.env.BINANCE_API_KEY; errSpy.mockRestore(); });

  it("calls the official tokenized-assets endpoint with only the API key header", async () => {
    const r = await loadBStocks();
    expect(r).toMatchObject({ status: "ok", stale: false, assets });
    expect(calls).toHaveLength(1);
    expect(calls[0].url).toBe("https://api.binance.com/sapi/v1/equity/market/tokenized-assets");
    expect(calls[0].headers).toEqual({ "X-MBX-APIKEY": KEY });
  });
  it("never puts the key in the response, the cache or the logs", async () => {
    respond = () => new Response("nope", { status: 401 });
    await loadBStocks();
    const okRes = JSON.stringify(await (await GET()).json());
    expect(okRes).not.toContain(KEY);
    expect(JSON.stringify([...h.redis.entries()])).not.toContain(KEY);
    expect(JSON.stringify(errSpy.mock.calls)).not.toContain(KEY);
    h.redis.clear(); __resetBStocksCache(); respond = () => new Response(JSON.stringify(official), { status: 200 });
    expect(JSON.stringify(await (await GET()).json())).not.toContain(KEY);
    expect(JSON.stringify([...h.redis.entries()])).not.toContain(KEY);
  });
  it("caches for about an hour, then refreshes", async () => {
    await loadBStocks(); await loadBStocks();
    expect(calls).toHaveLength(1);
    vi.setSystemTime(Date.now() + BSTOCKS_FRESH_MS - 1000); await loadBStocks();
    expect(calls).toHaveLength(1);
    vi.setSystemTime(Date.now() + 2000); await loadBStocks();
    expect(calls).toHaveLength(2);
  });
  it("keeps the last successful list when Binance fails (error, bad shape, network), marked stale", async () => {
    await loadBStocks();
    vi.setSystemTime(Date.now() + BSTOCKS_FRESH_MS + 1);
    for (const bad of [() => new Response("x", { status: 500 }), () => new Response(JSON.stringify({ not: "a list" }), { status: 200 }), () => { throw new Error("network"); }]) {
      respond = bad as () => Response;
      expect(await loadBStocks()).toMatchObject({ status: "ok", stale: true, assets });
    }
  });
  it("after a restart (empty memory) the last good list comes from Redis", async () => {
    await loadBStocks(); __resetBStocksCache();
    vi.setSystemTime(Date.now() + BSTOCKS_FRESH_MS + 1); respond = () => new Response("x", { status: 503 });
    expect(await loadBStocks()).toMatchObject({ status: "ok", stale: true, assets });
  });
  it("with no list at all it reports unavailable (503) and never invents a fallback", async () => {
    respond = () => new Response("x", { status: 500 });
    const res = await GET();
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ status: "unavailable", assets: [] });
  });
  it("without BINANCE_API_KEY it does not call Binance, and says not configured", async () => {
    delete process.env.BINANCE_API_KEY;
    expect(await loadBStocks()).toEqual({ status: "not_configured", assets: [] });
    expect(calls).toHaveLength(0);
  });
  it("route has only GET, is no-store, and the key and secret are server-only", () => {
    const route = readFileSync("app/api/bstocks/route.ts", "utf8");
    expect(route).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    expect(route).toContain("no-store");
    const server = code("lib/bstocksServer.ts");
    expect(server).toContain("process.env.BINANCE_API_KEY");
    expect(server).not.toMatch(/SECRET|createHmac|signature=|timestamp=/i);
    for (const f of ["components/radar/BStocksRadar.tsx", "lib/bstocks.ts", "app/radar/page.tsx"]) expect(readFileSync(f, "utf8")).not.toMatch(/BINANCE_API_KEY|X-MBX-APIKEY/);
  });
});

describe("tab, copy and crypto Radar", () => {
  it("has the same keys in English, Arabic and French, and the tokenized-securities notice in each", () => {
    const flat = (d: Record<string, unknown>, p = ""): string[] => Object.entries(d).flatMap(([k, v]) => (typeof v === "string" ? [p + k] : flat(v as Record<string, unknown>, `${p}${k}.`))).sort();
    const keys = flat(bstocksEn);
    expect(keys.length).toBeGreaterThan(30);
    expect(flat(bstocksAr)).toEqual(keys); expect(flat(bstocksFr)).toEqual(keys);
    // every key the component and the switch use resolves through the real dotted-path lookup, in all three languages
    const src = readFileSync("components/radar/BStocksRadar.tsx", "utf8");
    const used = new Set<string>([...src.matchAll(/"bstocks\.([A-Za-z.]+)"/g)].map((m) => m[1]));
    for (const k of ["sort.volume", "sort.change", "sort.price", "sort.high", "sort.low", "sort.name", "sort.symbol", "col.volume", "col.high", "col.low"]) used.add(k);
    expect(used.size).toBeGreaterThan(20);
    for (const d of [bstocksEn, bstocksAr, bstocksFr]) for (const k of used) expect(lookup(d, k), k).toBeTypeOf("string");
    expect(bstocksEn.notice).toMatch(/tokenized securities/); expect(bstocksEn.notice).toMatch(/not shares/); expect(bstocksEn.notice).toMatch(/eligibility/);
    expect(bstocksAr.notice).toMatch(/ملكية مباشرة/); expect(bstocksAr.notice).toMatch(/الأهلية/);
    expect(bstocksFr.notice).toMatch(/titres tokenisés/); expect(bstocksFr.notice).toMatch(/éligibilité/);
    for (const d of [bstocksEn, bstocksAr, bstocksFr]) expect(d.notice).not.toMatch(/Mauritan|موريتان/i);
  });
  it("the switch offers Crypto and bStocks with Crypto pressed by default state", () => {
    const m = renderToStaticMarkup(createElement(RadarMarketSwitch, { market: "crypto", onChange: () => undefined }));
    expect(m).toContain("bstocks.marketCrypto"); expect(m).toContain("bstocks.marketBStocks");
    expect(m.match(/aria-pressed="true"/g)).toHaveLength(1);
    expect(m.indexOf('aria-pressed="true"')).toBeLessThan(m.indexOf("bstocks.marketBStocks"));
  });
  it("Radar defaults to Crypto and only branches to bStocks before the crypto markup", () => {
    const page = readFileSync("app/radar/page.tsx", "utf8");
    expect(page).toContain('useState<"crypto" | "bstocks">("crypto")');
    expect(page).toContain('if (market === "bstocks")');
    expect(page.indexOf('if (market === "bstocks")')).toBeLessThan(page.indexOf('t("radar.shortlistTitle")'));
  });
  it("is market data only: no watchlist, trade, journal or order code in the bStocks tab", () => {
    const c = code("components/radar/BStocksRadar.tsx");
    expect(c).not.toMatch(/StarButton|watchlist|useWatchlist|\/journal|\/investor|\b(buy|sell|order|orders|prepare|trade)\b/i);
  });
  it("crypto Radar's static fallback keeps the original 17 codes and now also has the confirmed MUB and SNDKB (BSTOCKS-CLASSIFY-v1)", () => {
    const src = readFileSync("lib/radarUniverse.ts", "utf8");
    expect(src).toContain('"CBRSB", "COINB"'); expect(src).toMatch(/"MUB"/); expect(src).toMatch(/"SNDKB"/);
    const t = (symbol: string) => ({ symbol, lastPrice: "10", priceChangePercent: "1", quoteVolume: "1000", highPrice: "11", lowPrice: "9", closeTime: Date.now() });
    expect(isRadarEligible(t("TSLABUSDT"))).toBe(false);
    expect(isRadarEligible(t("MUBUSDT"))).toBe(false);
    expect(isRadarEligible(t("SNDKBUSDT"))).toBe(false);
  });
});
