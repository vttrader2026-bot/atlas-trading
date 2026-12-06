// BSTOCKS-STAGE2: where a bStocks row's chart link goes, and whether the pair may be offered.
// The chart page itself validates the pair on the server; this only avoids offering a link we already know is unsupported.
import { baseOfUsdtSymbol } from "@/lib/chartLive";

export const BSTOCK_CHART_TF = "1h";

/** "/charts?symbol=TSLABUSDT&tf=1h", or null when the symbol is not a plain USDT symbol the chart page accepts. */
export function bstockChartHref(symbol: string): string | null {
  if (!baseOfUsdtSymbol(symbol)) return null;
  return `/charts?symbol=${encodeURIComponent(symbol)}&tf=${BSTOCK_CHART_TF}`;
}

/**
 * spot = Binance Spot USDT symbols that are trading, or null while loading / when that list could not be loaded.
 * Only a LOADED list that lacks the pair disables the link. Unknown (null) keeps it enabled: the chart page validates for real.
 * A missing live price never matters here.
 */
export function bstockChartable(symbol: string, spot: ReadonlySet<string> | null | undefined): boolean {
  if (!bstockChartHref(symbol)) return false;
  if (!spot) return true;
  return spot.has(symbol);
}
