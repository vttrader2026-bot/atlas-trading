// BSTOCKS-CLASSIFY-v1: official Binance bStocks never appear in the Crypto Radar (page, home, watchlist, push alerts); real coins stay.
import { afterEach, describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { isBStockBase, isRadarEligible, setOfficialBStockCodes } from "@/lib/radarUniverse";
import { buildRadarRows } from "@/lib/radar";
import type { Ticker24h } from "@/lib/binance";

const NOW = Date.now();
const tk = (symbol: string): Ticker24h => ({ symbol, lastPrice: "10", priceChangePercent: "1", quoteVolume: "5000000", highPrice: "11", lowPrice: "9", closeTime: NOW } as Ticker24h);
const STATIC_17 = ["CBRSB", "COINB", "DRAMB", "GLWB", "GOOGLB", "NBISB", "QCOMB", "SOXLB", "SPYB", "WDCB", "AMDB", "EWYB", "INTCB", "MSTRB", "NVDAB", "TSLAB", "CRCLB"];
// Real coins, many of them ending in "B": no rule based on the letter B may ever remove them.
const REAL = ["BTC", "ETH", "BNB", "ARB", "SUB", "SOL", "XRP", "DOGE", "SYRUP", "1INCH", "JUP", "ZRB", "PNUT", "NEIRO", "SKL", "HBAR"];

describe("static fallback", () => {
  it("excludes the original 17 codes and the confirmed MUB and SNDKB", () => {
    for (const c of [...STATIC_17, "MUB", "SNDKB"]) { expect(isBStockBase(c), c).toBe(true); expect(isRadarEligible(tk(`${c}USDT`), NOW), c).toBe(false); }
  });
  it("keeps genuine crypto, including coins whose ticker ends in B", () => {
    for (const c of REAL) expect(isRadarEligible(tk(`${c}USDT`), NOW), c).toBe(true);
  });
});

describe("official list (registered from Binance's tokenized-assets list)", () => {
  afterEach(() => setOfficialBStockCodes(["MUB"])); // keeps the registry non-empty; static fallback is unaffected
  it("a bStock that is NOT in the static set leaves the Crypto universe as soon as it is registered", () => {
    expect(isRadarEligible(tk("AAPLBUSDT"), NOW)).toBe(true); // not registered yet, not in the fallback
    setOfficialBStockCodes([" aaplb ", "MSFTB"]);
    expect(isRadarEligible(tk("AAPLBUSDT"), NOW)).toBe(false);
    expect(isRadarEligible(tk("MSFTBUSDT"), NOW)).toBe(false);
    for (const c of REAL) expect(isRadarEligible(tk(`${c}USDT`), NOW), c).toBe(true);
  });
  it("an empty or unusable list changes nothing and never un-excludes a code", () => {
    setOfficialBStockCodes(["AAPLB"]);
    setOfficialBStockCodes([]); setOfficialBStockCodes([""]); setOfficialBStockCodes([5 as unknown as string]);
    expect(isRadarEligible(tk("AAPLBUSDT"), NOW)).toBe(false);
    expect(isRadarEligible(tk("TSLABUSDT"), NOW)).toBe(false); // static fallback still applies
  });
  it("buildRadarRows (used by Radar, home, watchlist and push alerts) drops them and keeps real coins", () => {
    setOfficialBStockCodes(["NEWSTKB"]);
    const spot = new Set(["BTCUSDT", "BNBUSDT", "ARBUSDT", "NEWSTKBUSDT", "MUBUSDT", "TSLABUSDT"]);
    const rows = buildRadarRows(["BTCUSDT", "BNBUSDT", "ARBUSDT", "NEWSTKBUSDT", "MUBUSDT", "TSLABUSDT"].map(tk), 0, spot);
    expect(rows.map((r) => r.ticker.symbol).sort()).toEqual(["ARBUSDT", "BNBUSDT", "BTCUSDT"]);
  });
});

describe("wiring", () => {
  it("the spot-list loader registers the official codes (browser) without changing the returned set", () => {
    const s = readFileSync("lib/binance.ts", "utf8");
    expect(s).toContain('fetch("/api/bstocks"'); expect(s).toContain("setOfficialBStockCodes(");
    expect(s).toMatch(/await official;[\s\S]*spotCache = \{ at: Date\.now\(\), set \};\s*return set;/);
    expect(s).not.toMatch(/BINANCE_API_KEY/);
  });
  it("push alerts load the official list on the server through the existing loader and use the same exclusion", () => {
    const s = readFileSync("lib/push.ts", "utf8");
    expect(s).toContain('import { loadBStocks } from "@/lib/bstocksServer"'); expect(s).toContain("setOfficialBStockCodes(r.assets.map((a) => a.code))");
    expect(s).toMatch(/Promise\.all\(\[getAllTickers24h\(\), getTicker24h\("BTCUSDT"\), getSpotTradingSymbols\(\), official\]\)/);
  });
  it("a failed or unavailable official list is not fatal: the loaders swallow the error and the fallback applies", () => {
    expect(readFileSync("lib/binance.ts", "utf8")).toMatch(/catch \{\s*\/\* keep the static fallback \*\/\s*\}/);
    expect(readFileSync("lib/push.ts", "utf8")).toMatch(/\.catch\(\(\) => \{\}\)/);
  });
  it("the bStocks tab, its loader, the API route, the Live Market page and the Analyzer pair list are not touched", () => {
    expect(readFileSync("lib/pairList.ts", "utf8")).not.toContain("setOfficialBStockCodes");
    expect(readFileSync("app/ticker/page.tsx", "utf8")).not.toMatch(/radarUniverse|isBStockBase/);
    expect(readFileSync("components/radar/BStocksRadar.tsx", "utf8")).not.toContain("setOfficialBStockCodes");
  });
});
