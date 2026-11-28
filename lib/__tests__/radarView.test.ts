import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { buildRadarRows, rangePctOf, type RadarRow } from "@/lib/radar";
import { TABS, applyView, cardTags, tabCounts, volumeRanks } from "@/lib/radarView";
import { radarUiEn } from "@/lib/i18n/parts/radarUi.en";
import { radarUiFr } from "@/lib/i18n/parts/radarUi.fr";
import { radarUiAr } from "@/lib/i18n/parts/radarUi.ar";
import type { Ticker24h } from "@/lib/binance";

const T = (symbol: string, last: number, low: number, high: number, change: number, vol = 5e6): Ticker24h => ({
  symbol, lastPrice: String(last), lowPrice: String(low), highPrice: String(high), priceChangePercent: String(change), quoteVolume: String(vol), closeTime: Date.now(),
});
// 30 calm pairs (range ~3%, change ~+-1%) so the market medians are low, plus the pairs under test.
const calm = Array.from({ length: 30 }, (_, i) => T(`C${i}USDT`.replace(/\d/g, (d) => "ABCDEFGHIJ"[Number(d)]) , 100, 98.5, 101.5, i % 2 ? 1 : -1, 1e6 + i));
const rowsOf = (extra: Ticker24h[]) => buildRadarRows([...calm, ...extra], 0, null);
const bySym = (rows: RadarRow[], s: string) => rows.find((r) => r.ticker.symbol === s)!;

describe("Unusual 24h move (ticker data only, provisional thresholds)", () => {
  it("flags a very wide 24h range and a very large 24h change, not a calm pair", () => {
    const rows = rowsOf([
      T("WIDEUSDT", 100, 90, 112, 2),        // range 24.4%, change 2%
      T("MOVEUSDT", 100, 99, 101, 12),       // range 2%, change 12%
      T("QUIETUSDT", 100, 99, 101, 0.5),
    ]);
    expect(bySym(rows, "WIDEUSDT").tags).toContain("unusual");
    expect(bySym(rows, "MOVEUSDT").tags).toContain("unusual");
    expect(bySym(rows, "QUIETUSDT").tags).not.toContain("unusual");
  });
  it("respects the absolute floors (6% range / 8% change) even when the market is dead calm", () => {
    const rows = rowsOf([T("SMALLUSDT", 100, 95, 100.5, 4)]); // range 5.8%, change 4%
    expect(bySym(rows, "SMALLUSDT").tags).not.toContain("unusual");
  });
  it("does not change the setup label (Watchlist statuses are unaffected)", () => {
    const rows = rowsOf([T("WIDEUSDT", 100, 90, 112, 2)]);
    expect(bySym(rows, "WIDEUSDT").setup).toBeDefined();
    expect(bySym(rows, "WIDEUSDT").setup).not.toBe("unusual");
  });
  it("rangePctOf is null for unusable tickers", () => {
    expect(rangePctOf({ highPrice: "1", lowPrice: "0" })).toBeNull();
    expect(rangePctOf({ highPrice: "abc", lowPrice: "1" })).toBeNull();
    expect(rangePctOf({ highPrice: "110", lowPrice: "100" })).toBeCloseTo(10);
  });
});

describe("tabs, filters and counts", () => {
  const rows = rowsOf([
    T("BRKUSDT", 100, 90, 100.2, 6, 9e9),
    T("PULLUSDT", 100, 90, 112, 5, 4e6),
    T("LOWUSDT", 90.5, 90, 100, -4, 4e6),
  ]);
  it("a tab shows exactly the rows carrying its tag", () => {
    for (const tab of TABS.filter((x) => x.key !== "all"))
      for (const r of applyView(rows, tab.key, { vsBtc: null, nearLow: false })) expect(r.tags).toContain(tab.key);
    expect(applyView(rows, "all", { vsBtc: null, nearLow: false })).toHaveLength(rows.length);
  });
  it("secondary filters narrow a tab and counts match the rows each tab shows", () => {
    for (const f of [{ vsBtc: null, nearLow: false }, { vsBtc: "out" as const, nearLow: false }, { vsBtc: "under" as const, nearLow: true }]) {
      const c = tabCounts(rows, f);
      for (const tab of TABS) expect(c[tab.key]).toBe(applyView(rows, tab.key, f).length);
    }
    expect(applyView(rows, "all", { vsBtc: null, nearLow: true }).every((r) => r.tags.includes("nearLow"))).toBe(true);
    expect(applyView(rows, "all", { vsBtc: "under", nearLow: false }).every((r) => r.tags.includes("underperformBtc"))).toBe(true);
  });
  it("cardTags shows at most two tags in priority order", () => {
    expect(cardTags({ tags: ["highVolume", "unusual", "breakout", "nearHigh"] })).toEqual(["breakout", "unusual"]);
    expect(cardTags({ tags: ["nearHigh", "nearLow"] })).toEqual([]);
  });
  it("volume ranks start at 1 for the highest volume", () => {
    const r = volumeRanks(rows);
    expect(r.get("BRKUSDT")).toBe(1);
  });
});

describe("Radar UI wiring and copy", () => {
  const read = (f: string) => readFileSync(f, "utf8");
  it("EN, FR and AR have the same radarUi keys, none empty", () => {
    const k = (o: object) => Object.keys(o).sort();
    expect(k(radarUiFr)).toEqual(k(radarUiEn));
    expect(k(radarUiAr)).toEqual(k(radarUiEn));
    for (const d of [radarUiEn, radarUiFr, radarUiAr]) for (const v of Object.values(d)) expect(String(v).length).toBeGreaterThan(0);
  });
  it("the unusual copy says it is not a volume spike, and the filter is named Near 24h low", () => {
    expect(String(radarUiEn.unusualNote).toLowerCase()).toContain("not a volume spike");
    expect(String(radarUiEn.unusualRule).toLowerCase()).toContain("not a volume spike");
    const en = read("lib/i18n/en.ts");
    expect(en).toContain('filterNearLow: "Near 24h low"');
  });
  it("cards link to Trade Plan and Journal with the coin, keep the star, and make no new requests", () => {
    const c = read("components/radar/RadarCard.tsx");
    expect(c).toContain("/trade-plan?pair=");
    expect(c).toContain("/journal?pair=");
    expect(c).toContain("<StarButton");
    expect(c).not.toMatch(/fetch\(|klines/i);
    expect(c).toContain("h-11"); // 44px touch targets on mobile
  });
  it("the page keeps cards as the default view, the table as an option, search over all categories, and the shortlist", () => {
    const p = read("app/radar/page.tsx");
    expect(p).toContain('useState<"cards" | "table">("cards")');
    expect(p).toContain('view === "table"');
    expect(p).toContain("searching ? searchRows(rows, query) : applyView(rows, tab, filters)");
    expect(p).toContain("SHORTLIST_SIZE");
    expect(p).not.toMatch(/klines|getKlines/i);
  });
});
