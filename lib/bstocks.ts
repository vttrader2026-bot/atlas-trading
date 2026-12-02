// BSTOCKS-v1: Binance bStocks (tokenized US securities) for the Radar "bStocks" tab. MARKET DATA ONLY.
// The symbol universe is Binance's OFFICIAL tokenized-assets list (GET /sapi/v1/equity/market/tokenized-assets, API key, no signature),
// loaded on the server by app/api/bstocks. Nothing here is a hard-coded list: a token is shown only if Binance lists it, and its live
// numbers come from the existing live ticker feed through the matching {assetCode}USDT pair. Pure functions, no I/O.
import type { Ticker24h } from "@/lib/binance";

export type BStockAsset = { code: string; name: string | null; underlying: string | null };

export type BStockRow = {
  code: string;
  name: string | null;
  underlying: string | null;
  /** The USDT pair the live numbers come from (always `${code}USDT`). */
  symbol: string;
  /** null = no usable live ticker for the pair (shown as "—", never guessed). */
  price: number | null;
  change: number | null;
  volume: number | null;
  high: number | null;
  low: number | null;
};

export const TOKENIZED_ASSETS_URL = "https://api.binance.com/sapi/v1/equity/market/tokenized-assets";
const CODE_RE = /^[A-Z0-9]{2,20}$/;
const text = (v: unknown, max = 80): string | null => (typeof v === "string" && v.trim() && v.trim().length <= max ? v.trim() : null);

/**
 * Validates Binance's tokenized-assets response ([{ assetCode, assetName, underlyingEquitySymbol, multiplier, multiplierValid }]).
 * Returns null when the response is not a usable list (so callers keep the last good one). Entries without a valid assetCode are
 * skipped, duplicates are dropped, and a missing name stays null: nothing is ever invented.
 */
export function parseTokenizedAssets(raw: unknown): BStockAsset[] | null {
  if (!Array.isArray(raw)) return null;
  const seen = new Set<string>();
  const out: BStockAsset[] = [];
  for (const x of raw) {
    if (typeof x !== "object" || x === null) continue;
    const o = x as Record<string, unknown>;
    const code = typeof o.assetCode === "string" ? o.assetCode.trim().toUpperCase() : "";
    if (!CODE_RE.test(code) || seen.has(code)) continue;
    seen.add(code);
    out.push({ code, name: text(o.assetName), underlying: text(o.underlyingEquitySymbol, 20) });
  }
  return out.length > 0 ? out : null;
}

export const bstockPair = (code: string): string => `${code}USDT`;

const num = (v: unknown): number | null => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isFinite(n) ? n : null;
};

/** One row per OFFICIAL asset. The live ticker of {code}USDT fills the numbers; a missing or unusable ticker leaves them null. */
export function buildBStockRows(assets: readonly BStockAsset[], tickers: Readonly<Record<string, Ticker24h | undefined>>): BStockRow[] {
  return assets.map((a) => {
    const symbol = bstockPair(a.code);
    const t = tickers[symbol];
    const price = t ? num(t.lastPrice) : null;
    const usable = price !== null && price > 0;
    return {
      code: a.code, name: a.name, underlying: a.underlying, symbol,
      price: usable ? price : null,
      change: usable && t ? num(t.priceChangePercent) : null,
      volume: usable && t ? num(t.quoteVolume) : null,
      high: usable && t ? num(t.highPrice) : null,
      low: usable && t ? num(t.lowPrice) : null,
    };
  });
}

const norm = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");

/** What the user typed: trimmed, upper-cased, separators and a trailing "USDT" removed. "" = no search. */
export function normalizeBStockQuery(q: string): string {
  return norm(q).replace(/USDT$/, "");
}

/** Rows whose token code, underlying ticker or company name contains the query. Exact code/ticker first, then prefixes, then name matches. */
export function searchBStocks(rows: readonly BStockRow[], query: string): BStockRow[] {
  const q = normalizeBStockQuery(query);
  if (!q) return [...rows];
  const scored: { row: BStockRow; rank: number }[] = [];
  for (const row of rows) {
    const code = norm(row.code), und = norm(row.underlying ?? ""), name = norm(row.name ?? "");
    let rank = -1;
    if (code === q || und === q) rank = 0;
    else if (code.startsWith(q) || und.startsWith(q)) rank = 1;
    else if (name.startsWith(q)) rank = 2;
    else if (code.includes(q) || und.includes(q) || name.includes(q)) rank = 3;
    if (rank >= 0) scored.push({ row, rank });
  }
  return scored.sort((a, b) => a.rank - b.rank).map((x) => x.row);
}

export type BStockSortKey = "volume" | "change" | "price" | "high" | "low" | "name" | "symbol";
export type BStockSortDir = "asc" | "desc";
export const BSTOCK_SORT_KEYS: BStockSortKey[] = ["volume", "change", "price", "high", "low", "name", "symbol"];
export const BSTOCK_DEFAULT_SORT: { key: BStockSortKey; dir: BStockSortDir } = { key: "volume", dir: "desc" };
export const bstockDefaultDir = (key: BStockSortKey): BStockSortDir => (key === "name" || key === "symbol" ? "asc" : "desc");

function sortValue(r: BStockRow, key: BStockSortKey): number | string | null {
  switch (key) {
    case "volume": return r.volume;
    case "change": return r.change;
    case "price": return r.price;
    case "high": return r.high;
    case "low": return r.low;
    case "name": return r.name ? r.name.toUpperCase() : null;
    case "symbol": return r.code;
  }
}

/** Sorted copy. Rows with no value for the key always go last, in both directions; ties keep the token-code order. */
export function sortBStocks(rows: readonly BStockRow[], key: BStockSortKey, dir: BStockSortDir): BStockRow[] {
  const sign = dir === "asc" ? 1 : -1;
  return [...rows].sort((a, b) => {
    const va = sortValue(a, key), vb = sortValue(b, key);
    if (va === null && vb === null) return a.code.localeCompare(b.code);
    if (va === null) return 1;
    if (vb === null) return -1;
    const c = typeof va === "number" && typeof vb === "number" ? va - vb : String(va).localeCompare(String(vb));
    return c !== 0 ? c * sign : a.code.localeCompare(b.code);
  });
}
