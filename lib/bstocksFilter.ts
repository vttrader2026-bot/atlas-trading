// BSTOCKS-STAGE3: filters for the bStocks list. Pure functions over the rows the page already has: nothing is fetched or invented.
// Unknown values (null) are never treated as zero: an unknown change is neither a gainer nor a loser, unknown volume is never "high".
import { bstockDefaultDir, type BStockRow, type BStockSortDir, type BStockSortKey } from "@/lib/bstocks";

export type BStockFilter = "all" | "gainers" | "losers" | "volume" | "inactive";
export const BSTOCK_FILTERS: readonly BStockFilter[] = ["all", "gainers", "losers", "volume", "inactive"];
export const BSTOCK_DEFAULT_FILTER: BStockFilter = "all";
export const isBStockFilter = (v: unknown): v is BStockFilter => typeof v === "string" && (BSTOCK_FILTERS as readonly string[]).includes(v);

/** "High volume" = the top share of the rows that have a known, positive 24h volume. */
export const HIGH_VOLUME_SHARE = 0.25;

/**
 * Smallest volume that still counts as "high": the k-th largest known positive volume, with k = max(1, ceil(share * n)).
 * So with one known volume that row is high, with 4 the top one is, with 5 the top two. Ties at the line are all included.
 * null when no row has a known positive volume (nothing is high, and no threshold is invented).
 * Always computed from the FULL list, so typing in the search box does not move the line.
 */
export function highVolumeThreshold(rows: readonly BStockRow[]): number | null {
  const vols = rows.map((r) => r.volume).filter((v): v is number => typeof v === "number" && Number.isFinite(v) && v > 0).sort((a, b) => b - a);
  if (vols.length === 0) return null;
  const k = Math.max(1, Math.ceil(vols.length * HIGH_VOLUME_SHARE));
  return vols[k - 1];
}

export function matchesBStockFilter(r: BStockRow, filter: BStockFilter, isInactive: (r: BStockRow) => boolean, threshold: number | null): boolean {
  switch (filter) {
    case "all": return true;
    case "gainers": return r.change !== null && r.change > 0;
    case "losers": return r.change !== null && r.change < 0;
    case "volume": return threshold !== null && r.volume !== null && r.volume > 0 && r.volume >= threshold;
    case "inactive": return isInactive(r);
  }
}

/** Rows that pass the filter, in their original order. */
export function applyBStockFilter(rows: readonly BStockRow[], filter: BStockFilter, isInactive: (r: BStockRow) => boolean, threshold: number | null): BStockRow[] {
  return filter === "all" ? [...rows] : rows.filter((r) => matchesBStockFilter(r, filter, isInactive, threshold));
}

/** How many of `rows` each filter would show (pass the searched rows so a chip never promises what search removes). */
export function bstockFilterCounts(rows: readonly BStockRow[], isInactive: (r: BStockRow) => boolean, threshold: number | null): Record<BStockFilter, number> {
  const out = { all: rows.length, gainers: 0, losers: 0, volume: 0, inactive: 0 };
  for (const r of rows) for (const f of BSTOCK_FILTERS) if (f !== "all" && matchesBStockFilter(r, f, isInactive, threshold)) out[f] += 1;
  return out;
}

/** A click on a column header: the active column flips direction, any other column starts at its own default direction. */
export function nextBStockSort(sortKey: BStockSortKey, sortDir: BStockSortDir, clicked: BStockSortKey): { sortKey: BStockSortKey; sortDir: BStockSortDir } {
  return clicked === sortKey ? { sortKey, sortDir: sortDir === "asc" ? "desc" : "asc" } : { sortKey: clicked, sortDir: bstockDefaultDir(clicked) };
}

export function bstockAriaSort(column: BStockSortKey, sortKey: BStockSortKey, sortDir: BStockSortDir): "ascending" | "descending" | "none" {
  return column === sortKey ? (sortDir === "asc" ? "ascending" : "descending") : "none";
}
