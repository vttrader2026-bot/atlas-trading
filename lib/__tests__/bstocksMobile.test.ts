// BSTOCKS-MOBILE-v1: the phone list (below 768px) built like the Crypto Radar mobile list. The seven-column desktop table is unchanged.
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BStocksMobileList } from "@/components/radar/BStocksRadar";
import { bstocksEn } from "@/lib/i18n/parts/bstocks.en";
import { bstocksAr } from "@/lib/i18n/parts/bstocks.ar";
import { bstocksFr } from "@/lib/i18n/parts/bstocks.fr";
import { buildBStockRows, searchBStocks, sortBStocks, type BStockRow } from "@/lib/bstocks";
import type { Dict } from "@/lib/i18n/types";

const dicts = { en: bstocksEn, ar: bstocksAr, fr: bstocksFr } as const;
const lookup = (d: Dict, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Dict)[k] : undefined), d);
const row = (o: Partial<BStockRow> = {}): BStockRow => ({ code: "TSLAB", name: "Tesla, Inc.", underlying: "TSLA", symbol: "TSLABUSDT", price: 250.5, change: 1.2, volume: 1234567, high: 255, low: 248, ...o });
const ROWS: BStockRow[] = [
  row(),
  row({ code: "BRKBB", name: "Berkshire Hathaway Inc. Class B Common Stock Tokenized Representation Extra Long Name", underlying: "BRK.B", symbol: "BRKBBUSDT", price: 12345.67, change: -12.34, volume: 123456789012, high: 12999.99, low: 11111.11 }),
  row({ code: "NOPB", name: null, underlying: null, symbol: "NOPBUSDT", price: null, change: null, volume: null, high: null, low: null }),
  row({ code: "DEADB", name: "Dead Co", underlying: "DEAD", symbol: "DEADBUSDT", price: 1, change: 0, volume: 0, high: 1, low: 1 }),
];
const render = (lang: keyof typeof dicts, over: { rows?: BStockRow[]; stale?: boolean } = {}) =>
  renderToStaticMarkup(createElement(BStocksMobileList, {
    t: (k: string) => String(lookup({ bstocks: dicts[lang] } as unknown as Dict, k) ?? `MISSING:${k}`),
    rows: over.rows ?? ROWS, inactive: (r) => r.code === "DEADB", stale: over.stale ?? false,
  }));
const radar = readFileSync("components/radar/BStocksRadar.tsx", "utf8");
const listSrc = radar.slice(radar.indexOf("export function BStocksMobileList"), radar.indexOf("export default function BStocksRadar"));

describe("mobile list structure (same pattern as Crypto Radar)", () => {
  const h = render("en");
  it("is one rounded panel with divided rows, shown only below 768px", () => {
    expect(h).toMatch(/^<ul class="mt-4 panel overflow-hidden divide-y divide-line md:hidden/);
    expect((h.match(/data-bstock-row/g) ?? []).length).toBe(ROWS.length);
    expect(h).toContain("data-bstocks-cards");
  });
  it("shows company logos and keeps initials as the fallback", () => {
    expect(h).toContain("h-10 w-10");
    expect(h).toContain("https://logoapi.sh/ticker/TSLA.svg?fallback=none");
    expect(h).toMatch(/<img[^>]+logoapi\.sh\/ticker\/TSLA\.svg/);
    expect(h).toContain(">NOP<");
    expect(listSrc).not.toContain("CoinLogo");
  });
  it("shows line 1 (code, underlying, price), line 2 (company, change) and line 3 (volume, high, low)", () => {
    expect(h).toContain("TSLAB"); expect(h).toContain(">TSLA<"); expect(h).toContain("$250.50");
    expect(h).toContain("Tesla, Inc."); expect(h).toContain("+1.20%");
    expect(h).toContain("Vol"); expect(h).toContain("$1.23M"); expect(h).toContain("$255.00"); expect(h).toContain("$248.00");
    expect(h.indexOf("TSLAB")).toBeLessThan(h.indexOf("Tesla, Inc."));
    expect(h.indexOf("Tesla, Inc.")).toBeLessThan(h.indexOf("$1.23M"));
  });
  it("keeps long names inside the row (wrapped and clamped, never pushing the price)", () => {
    expect(h).toContain("Extra Long Name");
    expect(h).toMatch(/min-w-0 break-words text-sm text-text-muted line-clamp-2/);
    expect(h).toMatch(/shrink-0 font-data text-base font-medium/);
  });
  it("is not interactive and creates no horizontal scrolling", () => {
    expect(h).not.toMatch(/<button|<a |onclick|role="button"|tabindex/i); // no chartable prop: nothing is a link
    expect(listSrc).not.toMatch(/overflow-x|min-w-\[|[^-]w-\[|whitespace-nowrap/);
  });
});

describe("states", () => {
  it("missing price, company and underlying are handled safely and never guessed", () => {
    const h = render("en", { rows: [ROWS[2]] });
    expect(h).toContain("data-no-price"); expect(h).toContain("No live price");
    expect(h).toContain("NOPB"); expect(h).not.toContain("undefined"); expect(h).not.toContain("null"); expect(h).not.toContain("NaN");
    expect(h).toContain(">—<");
  });
  it("shows the no-trades note for inactive tokens only", () => {
    const h = render("en");
    expect((h.match(/data-inactive/g) ?? []).length).toBe(1);
    expect(h).toContain(String(lookup(bstocksEn, "status.inactive")));
  });
  it("dims and marks the whole list while the feed is not live, and not otherwise", () => {
    expect(render("en", { stale: true })).toMatch(/opacity-70[^>]*data-stale="true"/);
    const live = render("en");
    expect(live).not.toContain("data-stale"); expect(live).not.toContain("opacity-70");
  });
  it("renders an empty list without error", () => { expect(render("en", { rows: [] })).toContain("<ul"); });
});

describe("languages and RTL", () => {
  it("renders every label in EN, AR and FR with nothing missing", () => {
    for (const l of ["en", "ar", "fr"] as const) {
      const h = render(l, { stale: true });
      expect(h).not.toContain("MISSING:");
      for (const k of ["volume", "high", "low"]) expect(h).toContain(String(lookup(dicts[l], `colShort.${k}`)));
      expect(h).toContain(String(lookup(dicts[l], "noPrice")));
    }
  });
  it("has the compact labels with identical keys in all three languages, and keeps every existing key", () => {
    for (const l of ["ar", "fr"] as const) expect(Object.keys(dicts[l].colShort as object)).toEqual(Object.keys(bstocksEn.colShort as object));
    for (const l of ["en", "ar", "fr"] as const) for (const k of ["token", "company", "price", "change", "volume", "high", "low"]) expect(lookup(dicts[l], `col.${k}`)).toBeTruthy();
    expect(String(lookup(bstocksFr, "colShort.high")).length).toBeLessThan(String(lookup(bstocksFr, "col.high")).length);
  });
  it("uses logical spacing only, and keeps codes, tickers, prices and volumes left-to-right", () => {
    expect(listSrc).not.toMatch(/\b(?:ml|mr|pl|pr|left|right)-|text-left|text-right|ltr:/);
    expect((listSrc.match(/rtl:[\w-]+/g) ?? []).every((x) => x === "rtl:rotate-180")).toBe(true); // only the arrow flips
    const h = render("ar");
    expect((h.match(/dir="ltr"/g) ?? []).length).toBeGreaterThanOrEqual(ROWS.length * 5);
    expect(h).toContain('dir="auto"'); // company names follow their own script
  });
});

describe("desktop table and the rest of the page are unchanged", () => {
  it("keeps the seven-column table markup byte-for-byte; only the breakpoint that shows it is md", () => {
    const table = radar.slice(radar.indexOf("<table"), radar.indexOf("</table>") + 8);
    // Stage 2 made the Token cell a chart link and Stage 3 made the headers sort buttons: everything else in the table is pinned.
    const rest = table.replace(/<thead[\s\S]*?<\/thead>/, "<THEAD/>").replace(/<td className="mkt-td font-data font-semibold" dir="ltr">[\s\S]*?<\/td>/, "<TOKEN/>");
    expect(rest).toContain("<TOKEN/>");
    expect(createHash("sha256").update(rest).digest("hex")).toBe("b9ab7b2f648e78cadf908b17377362846766fe62cbfed54e6b2bfaf9d7401557");
    expect((table.match(/<th /g) ?? []).length).toBe(7);
    expect(radar).toMatch(/panel mt-4 hidden overflow-x-auto md:block/);
    expect(radar).toContain("data-bstocks-table");
    expect(radar).not.toMatch(/sm:hidden|sm:block/);
  });
  it("feeds table and phone list from the same searched and sorted rows", () => {
    expect(radar).toContain("<BStocksMobileList t={t} rows={shown} inactive={inactive} stale={feedStale} chartable={(r) => bstockChartable(r.symbol, spot)} />");
    expect(radar).toContain("sortBStocks(searchBStocks(applyBStockFilter(rows, filter, inactive, threshold), query), sortKey, sortDir)");
    const tickers = { NVDABUSDT: { symbol: "NVDABUSDT", lastPrice: "130", priceChangePercent: "1", highPrice: "131", lowPrice: "129", quoteVolume: "10" } };
    const rows = buildBStockRows([{ code: "NVDAB", name: "NVIDIA", underlying: "NVDA" }, { code: "TSLAB", name: "Tesla", underlying: "TSLA" }] as never, tickers as never);
    const found = sortBStocks(searchBStocks(rows, "nvda"), "price", "desc");
    expect(found.map((r) => r.code)).toEqual(["NVDAB"]);
    const h = render("en", { rows: found });
    expect(h).toContain("NVDAB"); expect(h).not.toContain("TSLAB");
  });
  it("leaves Crypto Radar, the stream and the hooks alone", () => {
    const page = readFileSync("app/radar/page.tsx", "utf8");
    expect(page).toContain('className="sm:hidden divide-y divide-line"');
    expect(page).toContain("CoinLogo base={base} size={40}");
    expect(radar).not.toMatch(/new WebSocket|WebSocket\(/);
    expect((readFileSync("lib/binanceStream.ts", "utf8").match(/new WebSocket\(/g) ?? []).length).toBe(1);
  });
});
