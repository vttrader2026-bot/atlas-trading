// BSTOCKS-STAGE2: remembers which Radar market tab was open (this browser tab only), so coming back from /charts restores bStocks.
// Crypto stays the default. Storage can be missing or throw (private mode, blocked): every call is guarded and falls back to Crypto.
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
