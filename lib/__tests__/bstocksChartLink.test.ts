// BSTOCKS-STAGE2: chart links from the bStocks list, symbol validation states, and remembering the Radar market tab.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BStocksMobileList } from "@/components/radar/BStocksRadar";
import { BSTOCK_CHART_TF, bstockChartHref, bstockChartable } from "@/lib/bstocksChart";
import { parseChartParams } from "@/lib/chartLive";
import { RADAR_MARKET_KEY, readRadarMarket, writeRadarMarket, type MarketStore } from "@/lib/radarMarketTab";
import { bstocksEn } from "@/lib/i18n/parts/bstocks.en";
import { bstocksAr } from "@/lib/i18n/parts/bstocks.ar";
import { bstocksFr } from "@/lib/i18n/parts/bstocks.fr";
import type { Dict } from "@/lib/i18n/types";
import type { BStockRow } from "@/lib/bstocks";

const dicts = { en: bstocksEn, ar: bstocksAr, fr: bstocksFr } as const;
const lookup = (d: Dict, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Dict)[k] : undefined), d);
const row = (o: Partial<BStockRow> = {}): BStockRow => ({ code: "TSLAB", name: "Tesla, Inc.", underlying: "TSLA", symbol: "TSLABUSDT", price: 250.5, change: 1.2, volume: 1234567, high: 255, low: 248, ...o });
const NVDA = row({ code: "NVDAB", name: "NVIDIA", underlying: "NVDA", symbol: "NVDABUSDT" });
const NOPRICE = row({ code: "AAPLB", name: "Apple", underlying: "AAPL", symbol: "AAPLBUSDT", price: null, change: null, volume: null, high: null, low: null });
const SPOT = new Set(["BTCUSDT", "TSLABUSDT", "AAPLBUSDT"]); // NVDABUSDT is not in the loaded list
const render = (lang: keyof typeof dicts, spot: ReadonlySet<string> | null, rows = [row(), NVDA, NOPRICE]) =>
  renderToStaticMarkup(createElement(BStocksMobileList, {
    t: (k: string) => String(lookup({ bstocks: dicts[lang] } as unknown as Dict, k) ?? `MISSING:${k}`),
    rows, inactive: () => false, stale: false, chartable: (r) => bstockChartable(r.symbol, spot),
  }));
const radar = readFileSync("components/radar/BStocksRadar.tsx", "utf8");
const page = readFileSync("app/radar/page.tsx", "utf8");

describe("chart URL", () => {
  it("is exactly /charts?symbol={symbol}&tf=1h for the row's real symbol", () => {
    expect(bstockChartHref("TSLABUSDT")).toBe("/charts?symbol=TSLABUSDT&tf=1h");
    expect(BSTOCK_CHART_TF).toBe("1h");
  });
  it("is read back by the chart page's own parser to the same symbol and timeframe", () => {
    const url = bstockChartHref("TSLABUSDT") as string;
    expect(parseChartParams(url.slice(url.indexOf("?")))).toEqual({ symbol: "TSLABUSDT", interval: "1h" });
  });
  it("is never built for a symbol the chart page would reject", () => {
    for (const bad of ["", "tslabusdt", "TSLAB", "TSLAB/USDT", "BTC USDT", "USDT", "A".repeat(21) + "USDT", "TSLAB&tf=1d USDT"]) expect(bstockChartHref(bad)).toBeNull();
  });
});

describe("symbol validation states", () => {
  it("supported: the loaded list contains the pair", () => expect(bstockChartable("TSLABUSDT", SPOT)).toBe(true));
  it("unsupported: only a LOADED list that lacks the pair disables it", () => expect(bstockChartable("NVDABUSDT", SPOT)).toBe(false));
  it("loading and unknown (null / undefined) keep the link enabled", () => {
    expect(bstockChartable("NVDABUSDT", null)).toBe(true);
    expect(bstockChartable("NVDABUSDT", undefined)).toBe(true);
  });
  it("a malformed symbol is disabled even while loading", () => expect(bstockChartable("nvdab", null)).toBe(false));
  it("a missing live price never disables a supported pair", () => {
    expect(NOPRICE.price).toBeNull();
    expect(bstockChartable(NOPRICE.symbol, SPOT)).toBe(true);
    expect(render("en", SPOT, [NOPRICE])).toContain('href="/charts?symbol=AAPLBUSDT&amp;tf=1h"');
  });
  it("uses the existing getSpotTradingSymbols once, with no new socket, timer or polling", () => {
    expect((radar.match(/getSpotTradingSymbols\(\)/g) ?? []).length).toBe(1);
    const hook = radar.slice(radar.indexOf("function useSpotSymbols"), radar.indexOf("export default function BStocksRadar"));
    expect(hook).not.toMatch(/setInterval|setTimeout|WebSocket/);
    expect(radar).not.toMatch(/new WebSocket|WebSocket\(/);
    expect(readFileSync("lib/bstocksChart.ts", "utf8")).not.toMatch(/fetch\(|WebSocket/);
  });
});

describe("phone list links", () => {
  it("supported rows are links to the chart; unsupported rows are not links and say why", () => {
    const h = render("en", SPOT);
    expect((h.match(/<a /g) ?? []).length).toBe(2);
    expect(h).toContain('href="/charts?symbol=TSLABUSDT&amp;tf=1h"');
    expect(h).not.toContain("NVDABUSDT");
    expect((h.match(/data-chart-unavailable/g) ?? []).length).toBe(1);
    expect(h).toContain("Chart not available for this pair");
  });
  it("loading and unknown lists render every row as a link", () => {
    for (const spot of [null]) expect((render("en", spot).match(/<a /g) ?? []).length).toBe(3);
  });
  it("has an accessible name that includes the open-chart text, and prefetch is off", () => {
    const h = render("en", SPOT);
    expect(h).toContain('<span class="sr-only">Open TSLAB chart</span>');
    expect(h).toContain("TSLAB"); expect(h).toContain("$250.50"); // the row's own text stays readable
    expect(radar.match(/prefetch=\{false\}/g) ?? []).toHaveLength(2); // phone link and desktop link
    expect(radar).not.toMatch(/prefetch=\{true\}|router\.prefetch/);
  });
  it("has a touch target of at least 44px: full-width row link with py-3.5 and a two-line body", () => {
    const h = render("en", SPOT);
    expect(h).toMatch(/<a [^>]*class="flex items-start gap-3 px-4 py-3\.5 /);
    expect(h).not.toMatch(/<a [^>]*class="[^"]*\b(?:h-\d|max-h|w-\d)/);
  });
  it("shows a direction arrow that mirrors in RTL and is hidden from screen readers", () => {
    expect(render("ar", SPOT)).toContain('aria-hidden="true" class="self-center text-text-muted rtl:rotate-180"');
  });
  it("keeps stale dimming, inactive and no-price states, and the layout", () => {
    const h = renderToStaticMarkup(createElement(BStocksMobileList, { t: (k: string) => String(lookup({ bstocks: bstocksEn } as unknown as Dict, k)), rows: [NOPRICE], inactive: () => true, stale: true, chartable: () => true }));
    expect(h).toMatch(/opacity-70[^>]*data-stale="true"/); expect(h).toContain("data-inactive"); expect(h).toContain("data-no-price");
    expect(h).toMatch(/^<ul class="mt-4 panel overflow-hidden divide-y divide-line md:hidden/);
  });
});

describe("desktop table", () => {
  const table = radar.slice(radar.indexOf("<table"), radar.indexOf("</table>") + 8);
  it("keeps seven columns and makes only the Token cell a chart link", () => {
    expect((table.match(/<th /g) ?? []).length).toBe(7);
    expect(radar).toMatch(/panel mt-4 hidden overflow-x-auto md:block/);
    expect((table.match(/data-chart-link/g) ?? []).length).toBe(1);
    expect(table).toContain('href={bstockChartHref(r.symbol) ?? "/charts"}');
    expect(table).toContain('aria-label={t("bstocks.chart.open").replace("{symbol}", r.code)}');
  });
  it("shows the plain code with a title and screen-reader text when the pair is unsupported", () => {
    expect(table).toContain('<span data-chart-unavailable title={t("bstocks.chart.unavailable")}>{r.code}');
    expect(table).toContain('<span className="sr-only">{t("bstocks.chart.unavailable")}</span>');
  });
});

describe("languages", () => {
  it("has identical chart keys and the {symbol} placeholder in EN, AR and FR", () => {
    for (const l of ["en", "ar", "fr"] as const) {
      expect(Object.keys(dicts[l].chart as object)).toEqual(["open", "unavailable"]);
      expect(String(lookup(dicts[l], "chart.open"))).toContain("{symbol}");
      expect(String(lookup(dicts[l], "chart.unavailable")).length).toBeGreaterThan(5);
    }
  });
  it("renders the translated name and message in each language, with nothing missing", () => {
    for (const l of ["en", "ar", "fr"] as const) {
      const h = render(l, SPOT);
      expect(h).not.toContain("MISSING:");
      expect(h).toContain(String(lookup(dicts[l], "chart.open")).replace("{symbol}", "TSLAB"));
      expect(h).toContain(String(lookup(dicts[l], "chart.unavailable")));
    }
    expect(render("ar", SPOT)).toContain("فتح مخطط TSLAB");
  });
  it("keeps codes, prices and tickers left-to-right in Arabic", () => {
    const h = render("ar", SPOT);
    expect((h.match(/dir="ltr"/g) ?? []).length).toBeGreaterThanOrEqual(10);
  });
});

describe("Radar market tab is remembered", () => {
  const store = (init: Record<string, string> = {}): MarketStore & { data: Record<string, string> } => ({
    data: { ...init },
    getItem(k: string) { return k in this.data ? this.data[k] : null; },
    setItem(k: string, v: string) { this.data[k] = v; },
  });
  it("defaults to Crypto when nothing is stored, the value is unknown, or storage is missing", () => {
    expect(readRadarMarket(store())).toBe("crypto");
    expect(readRadarMarket(store({ [RADAR_MARKET_KEY]: "bogus" }))).toBe("crypto");
    expect(readRadarMarket(null)).toBe("crypto");
  });
  it("restores bStocks after it was selected (the return from /charts), and Crypto after Crypto", () => {
    const s = store();
    writeRadarMarket("bstocks", s);
    expect(readRadarMarket(s)).toBe("bstocks"); // new page load after coming back
    writeRadarMarket("crypto", s);
    expect(readRadarMarket(s)).toBe("crypto");
  });
  it("never throws when storage throws", () => {
    const bad: MarketStore = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
    expect(readRadarMarket(bad)).toBe("crypto");
    expect(() => writeRadarMarket("bstocks", bad)).not.toThrow();
  });
  it("is wired into the Radar page with the minimum change: Crypto stays the initial state, restore after mount, save on change", () => {
    expect(page).toContain('useState<"crypto" | "bstocks">("crypto")');
    expect(page).toContain('if (readRadarMarket() === "bstocks") setMarket("bstocks");');
    expect(page).toContain("const changeMarket = (m: RadarMarket) => { setMarket(m); writeRadarMarket(m); };");
    expect(page.match(/onChange=\{changeMarket\}/g) ?? []).toHaveLength(2);
    expect(page).not.toContain("onChange={setMarket}");
    expect(page).toContain('if (market === "bstocks")');
  });
});

describe("scope", () => {
  it("adds no tool shortcuts or watchlist/trade/risk links (Stage 4 and later), and leaves chart code, stream and hooks alone", () => {
    expect(radar).not.toMatch(/StarButton|useWatchlist|\/trade-plan|\/risk|\/analyzer|\/journal|filterBStocks/);
    expect(radar.match(/\/charts/g) ?? []).toHaveLength(1);
    expect(radar).toContain("sortBStocks(searchBStocks(applyBStockFilter(rows, filter, inactive, threshold), query), sortKey, sortDir)");
    expect((readFileSync("lib/binanceStream.ts", "utf8").match(/new WebSocket\(/g) ?? []).length).toBe(1);
    expect(readFileSync("components/charts/hooks/useChartQuery.ts", "utf8")).toContain("parseChartParams(window.location.search)");
  });
});
