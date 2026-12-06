// BSTOCKS-STAGE2: remembers which Radar market tab was open (this browser tab only), so coming back from /charts restores bStocks.
// Crypto stays the default. Storage can be missing or throw (private mode, blocked): every call is guarded and falls back to Crypto.
import { BSTOCK_DEFAULT_SORT, BSTOCK_SORT_KEYS, type BStockSortDir, type BStockSortKey } from "@/lib/bstocks";
import { BSTOCK_DEFAULT_FILTER, isBStockFilter, type BStockFilter } from "@/lib/bstocksFilter";

export type RadarMarket = "crypto" | "bstocks";
export const RADAR_MARKET_KEY = "atlas.radar.market";
export type MarketStore = Pick<Storage, "getItem" | "setItem">;

export function sessionStore(): MarketStore | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}
export function readRadarMarket(store: MarketStore | null = sessionStore()): RadarMarket {
  try {
    return store?.getItem(RADAR_MARKET_KEY) === "bstocks" ? "bstocks" : "crypto";
  } catch {
    return "crypto";
  }
}
export function writeRadarMarket(market: RadarMarket, store: MarketStore | null = sessionStore()): void {
  try {
    store?.setItem(RADAR_MARKET_KEY, market);
  } catch {
    // storage unavailable: the tab simply is not remembered
  }
}

// BSTOCKS-STAGE3: the bStocks view (filter, search text, sort) is remembered the same way, so Back from /charts restores it.
export const BSTOCKS_VIEW_KEY = "atlas.radar.bstocks.view";
export type BStocksView = { filter: BStockFilter; query: string; sortKey: BStockSortKey; sortDir: BStockSortDir };
export const BSTOCKS_VIEW_DEFAULT: BStocksView = { filter: BSTOCK_DEFAULT_FILTER, query: "", sortKey: BSTOCK_DEFAULT_SORT.key, sortDir: BSTOCK_DEFAULT_SORT.dir };
export const BSTOCKS_QUERY_MAX = 60;

export const isDefaultBStocksView = (v: BStocksView): boolean =>
  v.filter === BSTOCKS_VIEW_DEFAULT.filter && v.query === "" && v.sortKey === BSTOCKS_VIEW_DEFAULT.sortKey && v.sortDir === BSTOCKS_VIEW_DEFAULT.sortDir;

/** The stored view, or null when nothing usable is stored. Every field is validated; one bad field rejects the whole record. */
export function readBStocksView(store: MarketStore | null = sessionStore()): BStocksView | null {
  try {
    const raw = store?.getItem(BSTOCKS_VIEW_KEY);
    if (!raw) return null;
    const o: unknown = JSON.parse(raw);
    if (typeof o !== "object" || o === null) return null;
    const v = o as Record<string, unknown>;
    if (!isBStockFilter(v.filter)) return null;
    if (typeof v.query !== "string" || v.query.length > BSTOCKS_QUERY_MAX) return null;
    if (typeof v.sortKey !== "string" || !(BSTOCK_SORT_KEYS as string[]).includes(v.sortKey)) return null;
    if (v.sortDir !== "asc" && v.sortDir !== "desc") return null;
    return { filter: v.filter, query: v.query, sortKey: v.sortKey as BStockSortKey, sortDir: v.sortDir };
  } catch {
    return null;
  }
}
export function writeBStocksView(view: BStocksView, store: MarketStore | null = sessionStore()): void {
  try {
    store?.setItem(BSTOCKS_VIEW_KEY, JSON.stringify(view));
  } catch {
    // storage unavailable: the view simply is not remembered
  }
}
