// BSTOCKS-STAGE3: filters, header sorting, reset and remembered view for the bStocks list.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BSTOCK_DEFAULT_SORT, BSTOCK_SORT_KEYS, searchBStocks, sortBStocks, type BStockRow } from "@/lib/bstocks";
import { inactiveReason } from "@/lib/bstocksFreshness";
import { BSTOCK_FILTERS, applyBStockFilter, bstockAriaSort, bstockFilterCounts, highVolumeThreshold, isBStockFilter, matchesBStockFilter, nextBStockSort } from "@/lib/bstocksFilter";
import { BSTOCKS_QUERY_MAX, BSTOCKS_VIEW_DEFAULT, BSTOCKS_VIEW_KEY, isDefaultBStocksView, readBStocksView, writeBStocksView, readRadarMarket, writeRadarMarket, type MarketStore } from "@/lib/radarMarketTab";
import { bstocksEn } from "@/lib/i18n/parts/bstocks.en";
import { bstocksAr } from "@/lib/i18n/parts/bstocks.ar";
import { bstocksFr } from "@/lib/i18n/parts/bstocks.fr";
import type { Dict } from "@/lib/i18n/types";

const r = (code: string, o: Partial<BStockRow> = {}): BStockRow => ({ code, name: `${code} Inc`, underlying: code.slice(0, -1), symbol: `${code}USDT`, price: 10, change: 1, volume: 100, high: 11, low: 9, ...o });
const none = () => false;
const codes = (rows: BStockRow[]) => rows.map((x) => x.code);

describe("gainers and losers", () => {
  const rows = [r("UPB", { change: 2.5 }), r("DNB", { change: -0.01 }), r("FLATB", { change: 0 }), r("UNKB", { change: null, price: null, volume: null })];
  it("gainers are strictly above 0, losers strictly below 0", () => {
    expect(codes(applyBStockFilter(rows, "gainers", none, null))).toEqual(["UPB"]);
    expect(codes(applyBStockFilter(rows, "losers", none, null))).toEqual(["DNB"]);
  });
  it("exactly 0% and an unknown change belong to neither", () => {
    for (const f of ["gainers", "losers"] as const) {
      expect(matchesBStockFilter(r("FLATB", { change: 0 }), f, none, null)).toBe(false);
      expect(matchesBStockFilter(r("UNKB", { change: null }), f, none, null)).toBe(false);
    }
  });
  it("-0 is flat too", () => expect(matchesBStockFilter(r("ZB", { change: -0 }), "losers", none, null)).toBe(false));
  it("All keeps every row in order and returns a copy", () => {
    const out = applyBStockFilter(rows, "all", none, null);
    expect(codes(out)).toEqual(codes(rows)); expect(out).not.toBe(rows);
  });
});

describe("high volume: top 25% of known positive volumes", () => {
  const withVols = (vols: (number | null)[]) => vols.map((v, i) => r(`T${i}B`, { volume: v }));
  it("is null with no known positive volume, and then nothing is high", () => {
    for (const rows of [[], withVols([null, null]), withVols([0, 0]), withVols([-5])]) {
      expect(highVolumeThreshold(rows)).toBeNull();
      expect(applyBStockFilter(rows, "volume", none, null)).toEqual([]);
    }
  });
  it("one known volume: that row is high", () => {
    const rows = withVols([null, 50]);
    expect(highVolumeThreshold(rows)).toBe(50);
    expect(codes(applyBStockFilter(rows, "volume", none, 50))).toEqual(["T1B"]);
  });
  it("percentile boundaries: k = max(1, ceil(n/4))", () => {
    const top = (n: number) => { const rows = withVols(Array.from({ length: n }, (_, i) => (i + 1) * 10)); return applyBStockFilter(rows, "volume", none, highVolumeThreshold(rows)).length; };
    expect([1, 2, 3, 4, 5, 8, 9, 12, 100].map(top)).toEqual([1, 1, 1, 1, 2, 2, 3, 3, 25]);
  });
  it("ties at the line are all included", () => {
    const rows = withVols([100, 100, 100, 5, 4, 3, 2, 1]); // n=8, k=2 -> line 100 -> three rows
    expect(applyBStockFilter(rows, "volume", none, highVolumeThreshold(rows))).toHaveLength(3);
  });
  it("ignores unknown and zero volumes when counting, and never lists them", () => {
    const rows = withVols([null, 0, 0, 40, 30, 20, 10]); // 4 positive -> k=1 -> 40
    expect(highVolumeThreshold(rows)).toBe(40);
    expect(codes(applyBStockFilter(rows, "volume", none, 40))).toEqual(["T3B"]);
  });
  it("uses the full list, so searching never moves the line", () => {
    const rows = withVols([400, 300, 200, 100]);
    const t = highVolumeThreshold(rows);
    const searched = searchBStocks(rows, "T3"); // only the smallest row
    expect(t).toBe(400);
    expect(applyBStockFilter(searched, "volume", none, t)).toEqual([]); // not promoted to "high" just because it is alone
    expect(highVolumeThreshold(searched)).toBe(100); // what a wrong (searched-list) calculation would have done
  });
});

describe("inactive: the same rule as the status indicator", () => {
  const isInactive = (row: BStockRow, trades?: number | null) => inactiveReason(row.volume, trades, row.price !== null) !== null;
  it("known zero volume or known zero trades only; unknown is never zero; no price is a different state", () => {
    expect(isInactive(r("AB", { volume: 0 }))).toBe(true);
    expect(isInactive(r("BB", { volume: 5 }), 0)).toBe(true);
    expect(isInactive(r("CB", { volume: null }), undefined)).toBe(false);
    expect(isInactive(r("DB", { volume: 5 }), 12)).toBe(false);
    expect(isInactive(r("EB", { volume: 0, price: null }))).toBe(false);
  });
  it("the filter and its count use the predicate they are given", () => {
    const rows = [r("AB", { volume: 0 }), r("BB"), r("CB", { volume: null })];
    const pred = (x: BStockRow) => isInactive(x);
    expect(codes(applyBStockFilter(rows, "inactive", pred, null))).toEqual(["AB"]);
    expect(bstockFilterCounts(rows, pred, null).inactive).toBe(1);
  });
});

describe("counts and the pipeline: rows -> filter -> search -> sort", () => {
  const rows = [r("NVDAB", { name: "NVIDIA", change: 3, volume: 900 }), r("TSLAB", { name: "Tesla", change: -2, volume: 800 }), r("AAPLB", { name: "Apple", change: 1, volume: 50 }), r("NOPB", { name: null, price: null, change: null, volume: null })];
  it("counts every filter over the rows it is given", () => {
    const t = highVolumeThreshold(rows);
    expect(bstockFilterCounts(rows, none, t)).toEqual({ all: 4, gainers: 2, losers: 1, volume: 1, inactive: 0 });
    expect(bstockFilterCounts(searchBStocks(rows, "tesla"), none, t)).toEqual({ all: 1, gainers: 0, losers: 1, volume: 0, inactive: 0 });
  });
  it("filter, search and sort work together, with unknown values last in both directions", () => {
    const t = highVolumeThreshold(rows);
    const run = (f: Parameters<typeof applyBStockFilter>[1], q: string, key: Parameters<typeof sortBStocks>[1], dir: "asc" | "desc") => codes(sortBStocks(searchBStocks(applyBStockFilter(rows, f, none, t), q), key, dir));
    expect(run("gainers", "", "volume", "desc")).toEqual(["NVDAB", "AAPLB"]);
    expect(run("gainers", "", "volume", "asc")).toEqual(["AAPLB", "NVDAB"]);
    expect(run("gainers", "nvda", "price", "desc")).toEqual(["NVDAB"]);
    expect(run("all", "", "change", "desc")).toEqual(["NVDAB", "AAPLB", "TSLAB", "NOPB"]);
    expect(run("all", "", "change", "asc")).toEqual(["TSLAB", "AAPLB", "NVDAB", "NOPB"]);
    expect(run("losers", "nvda", "volume", "desc")).toEqual([]);
    expect(run("all", "usdt", "name", "asc")).toEqual(codes(sortBStocks(rows, "name", "asc"))); // a bare "USDT" search keeps everything
  });
});

describe("header sorting", () => {
  it("clicking the active header flips direction; another header uses its own default direction", () => {
    expect(nextBStockSort("volume", "desc", "volume")).toEqual({ sortKey: "volume", sortDir: "asc" });
    expect(nextBStockSort("volume", "asc", "volume")).toEqual({ sortKey: "volume", sortDir: "desc" });
    expect(nextBStockSort("volume", "desc", "name")).toEqual({ sortKey: "name", sortDir: "asc" });
    expect(nextBStockSort("name", "asc", "symbol")).toEqual({ sortKey: "symbol", sortDir: "asc" });
    expect(nextBStockSort("name", "asc", "price")).toEqual({ sortKey: "price", sortDir: "desc" });
  });
  it("aria-sort follows the sort state", () => {
    expect(bstockAriaSort("volume", "volume", "desc")).toBe("descending");
    expect(bstockAriaSort("volume", "volume", "asc")).toBe("ascending");
    expect(bstockAriaSort("price", "volume", "desc")).toBe("none");
  });
  const src = readFileSync("components/radar/BStocksRadar.tsx", "utf8");
  const head = src.slice(src.indexOf("<thead"), src.indexOf("</thead>"));
  it("makes all seven headers keyboard-accessible buttons with aria-sort and a visible focus ring, in the old column order", () => {
    expect((head.match(/<th /g) ?? []).length).toBe(7);
    expect([...head.matchAll(/data-sort="(\w+)"/g)].map((m) => m[1])).toEqual(["symbol", "name", "price", "change", "volume", "high", "low"]);
    expect((head.match(/aria-sort=\{ariaSort\(/g) ?? []).length).toBe(7);
    expect((head.match(/<button type="button"/g) ?? []).length).toBe(7);
    expect((head.match(/focus-visible:outline-gold/g) ?? []).length).toBe(7);
    expect(head).toContain('(sortDir === "asc" ? "▲" : "▼")');
    for (const k of ["token", "company", "price", "change", "volume", "high", "low"]) expect(head).toContain(`t("bstocks.col.${k}")`);
    expect([...head.matchAll(/data-sort="(\w+)"/g)].every((m) => (BSTOCK_SORT_KEYS as string[]).includes(m[1]))).toBe(true);
  });
  it("shares one state with the mobile dropdowns, which are hidden from 768px up", () => {
    expect(src).toContain("const sortBy = (k: BStockSortKey) => update(nextBStockSort(sortKey, sortDir, k));");
    expect(src).toContain('id="bstocks-sort" value={sortKey}');
    expect(src).toContain('id="bstocks-sort-dir" value={sortDir}');
    expect((src.match(/sm:flex-none md:hidden/g) ?? []).length).toBe(2);
    expect(src).toContain("update({ sortKey: k, sortDir: bstockDefaultDir(k) })");
  });
});

describe("controls", () => {
  const src = readFileSync("components/radar/BStocksRadar.tsx", "utf8");
  it("renders one pressed-state chip per filter with a count, at least 44px high on phones, wrapping instead of scrolling", () => {
    expect(src).toContain("{BSTOCK_FILTERS.map((f) => (");
    expect(src).toContain("aria-pressed={filter === f}");
    expect(src).toMatch(/inline-flex min-h-11 items-center gap-1\.5 rounded-full border px-3 text-sm font-semibold[^`]*md:min-h-9/);
    expect(src).toContain('className="mt-3 flex flex-wrap items-center gap-2"');
    const group = src.slice(src.indexOf("data-bstocks-filters"), src.indexOf("data-bstocks-count"));
    expect(group).not.toMatch(/overflow-x|whitespace-nowrap|min-w-\[|[^-]w-\[/);
    expect(group).toContain('dir="ltr">{counts[f]}</span>');
  });
  it("shows Reset only when something differs from the defaults, and Reset restores every default", () => {
    expect(src).toContain("const canReset = !isDefaultBStocksView(view);");
    expect(src).toContain("const reset = () => update(BSTOCKS_VIEW_DEFAULT);");
    expect(isDefaultBStocksView(BSTOCKS_VIEW_DEFAULT)).toBe(true);
    for (const patch of [{ filter: "gainers" }, { query: "a" }, { sortKey: "price" }, { sortDir: "asc" }] as const) expect(isDefaultBStocksView({ ...BSTOCKS_VIEW_DEFAULT, ...patch } as never)).toBe(false);
    expect(BSTOCKS_VIEW_DEFAULT).toEqual({ filter: "all", query: "", sortKey: BSTOCK_DEFAULT_SORT.key, sortDir: BSTOCK_DEFAULT_SORT.dir });
  });
  it("shows a filtered count, a high-volume hint, and an empty state with a reset button", () => {
    expect(src).toContain('t("bstocks.countFiltered").replace("{n}", String(shown.length)).replace("{total}", String(rows.length))');
    expect(src).toContain('filter === "volume" && <p data-filter-hint');
    expect(src).toContain('{filtering ? t("bstocks.filterEmpty") : searching ? t("bstocks.searchEmpty") : t("bstocks.empty")}');
    expect(src).toContain("data-bstocks-empty");
  });
  it("leaves the seven-column table, chart links, status bar and mobile list in place", () => {
    expect(src).toContain("<BStocksMobileList t={t} rows={shown}");
    expect(src).toContain("data-chart-link");
    expect(src).toContain("<StatusBar");
    expect(src).not.toMatch(/new WebSocket|setInterval|\/trade-plan|\/risk|\/analyzer|\/journal|useWatchlist|StarButton/);
  });
});

describe("remembered view (sessionStorage)", () => {
  const store = (init: Record<string, string> = {}): MarketStore & { data: Record<string, string> } => ({ data: { ...init }, getItem(k) { return k in this.data ? this.data[k] : null; }, setItem(k, v) { this.data[k] = v; } });
  const view = { filter: "gainers", query: "nvda", sortKey: "price", sortDir: "asc" } as const;
  it("round-trips filter, search and sort", () => {
    const s = store(); writeBStocksView({ ...view }, s);
    expect(readBStocksView(s)).toEqual(view);
  });
  it("coexists with the remembered market tab", () => {
    const s = store(); writeRadarMarket("bstocks", s); writeBStocksView({ ...view }, s);
    expect(readRadarMarket(s)).toBe("bstocks"); expect(readBStocksView(s)).toEqual(view);
  });
  it("returns null for missing, malformed or invalid data", () => {
    const bad = ["", "not json", "null", "[]", "5", JSON.stringify({ ...view, filter: "bogus" }), JSON.stringify({ ...view, sortKey: "bogus" }), JSON.stringify({ ...view, sortDir: "up" }), JSON.stringify({ ...view, query: 5 }), JSON.stringify({ ...view, query: "x".repeat(BSTOCKS_QUERY_MAX + 1) }), JSON.stringify({ filter: "all" })];
    for (const b of bad) expect(readBStocksView(store({ [BSTOCKS_VIEW_KEY]: b }))).toBeNull();
    expect(readBStocksView(store())).toBeNull(); expect(readBStocksView(null)).toBeNull();
  });
  it("accepts every valid filter and sort key", () => {
    for (const f of BSTOCK_FILTERS) for (const k of BSTOCK_SORT_KEYS) expect(readBStocksView(store({ [BSTOCKS_VIEW_KEY]: JSON.stringify({ filter: f, query: "", sortKey: k, sortDir: "desc" }) }))).not.toBeNull();
    expect(isBStockFilter("gainers")).toBe(true); expect(isBStockFilter("x")).toBe(false); expect(isBStockFilter(undefined)).toBe(false);
  });
  it("never throws when storage throws", () => {
    const bad: MarketStore = { getItem() { throw new Error("blocked"); }, setItem() { throw new Error("blocked"); } };
    expect(readBStocksView(bad)).toBeNull();
    expect(() => writeBStocksView({ ...view }, bad)).not.toThrow();
  });
  it("is restored after mount and written only from the handlers", () => {
    const src = readFileSync("components/radar/BStocksRadar.tsx", "utf8");
    expect(src).toContain("const saved = readBStocksView();");
    expect(src).toContain("if (saved) setView(saved);");
    expect(src).toContain("setView(next); writeBStocksView(next);");
    expect((src.match(/writeBStocksView\(/g) ?? []).length).toBe(1);
    expect(src).not.toMatch(/URLSearchParams|router\.(push|replace)|history\.(push|replace)State|localStorage/);
  });
});

describe("languages", () => {
  const dicts = { en: bstocksEn, ar: bstocksAr, fr: bstocksFr } as const;
  const get = (d: Dict, p: string): unknown => p.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Dict)[k] : undefined), d);
  it("has identical filter keys and non-empty text in EN, AR and FR", () => {
    for (const l of ["en", "ar", "fr"] as const) {
      expect(Object.keys(dicts[l].filter as object)).toEqual(["label", "all", "gainers", "losers", "volume", "inactive", "hintVolume"]);
      for (const k of [...BSTOCK_FILTERS, "label", "hintVolume"]) expect(String(get(dicts[l], `filter.${k}`)).length).toBeGreaterThan(1);
      for (const k of ["reset", "countFiltered", "filterEmpty"]) expect(String(get(dicts[l], k)).length).toBeGreaterThan(3);
    }
  });
  it("keeps the {n} and {total} placeholders in the filtered count in every language", () => {
    for (const l of ["en", "ar", "fr"] as const) { const c = String(get(dicts[l], "countFiltered")); expect(c).toContain("{n}"); expect(c).toContain("{total}"); }
  });
  it("differs per language (nothing left in English)", () => {
    for (const k of ["filter.gainers", "filter.volume", "reset", "filterEmpty"]) { expect(get(bstocksAr, k)).not.toBe(get(bstocksEn, k)); expect(get(bstocksFr, k)).not.toBe(get(bstocksEn, k)); }
  });
  it("uses logical spacing in the new controls and keeps the filter counts left-to-right", () => {
    const src = readFileSync("components/radar/BStocksRadar.tsx", "utf8");
    const part = src.slice(src.indexOf("data-bstocks-filters"), src.indexOf("data-bstocks-count"));
    expect(part).not.toMatch(/\b(?:ml|mr|pl|pr|left|right)-|text-left|text-right/);
    expect(part).toContain('dir="ltr"');
  });
});
