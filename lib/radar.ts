import { Ticker24h } from "@/lib/binance";
import { isRadarEligible } from "@/lib/radarUniverse";

export type RadarTag =
  | "breakout"
  | "pullback"
  | "highVolume"
  | "nearHigh"
  | "nearLow"
  | "outperformBtc"
  | "underperformBtc"
  | "unusual";

export type MarketCondition = "bullish" | "bearish" | "range";
export type Setup =
  | "breakout"
  | "pullback"
  | "breakoutWatch"
  | "atSupport"
  | "relativeStrength"
  | "relativeWeakness"
  | "watching";

export type RadarRow = {
  ticker: Ticker24h;
  change: number;
  volume: number;
  distFromHighPct: number; // how far below the 24h high, in %
  distFromLowPct: number; // how far above the 24h low, in %
  vsBtcPct: number; // this pair's 24h change minus BTC's 24h change, in pp
  tags: RadarTag[];
  condition: MarketCondition;
  setup: Setup;
};

// Thresholds are deliberately simple and disclosed in the UI — this is a
// transparent screen, not a black-box "score".
const BREAKOUT_NEAR_HIGH_PCT = 1; // within 1% of the 24h high
const PULLBACK_MIN_CHANGE_PCT = 3; // up at least 3% over 24h...
const PULLBACK_MIN_DIP_FROM_HIGH_PCT = 3; // ...but at least 3% off that high
const NEAR_LOW_PCT = 1; // within 1% of the 24h low
const VS_BTC_THRESHOLD_PP = 2; // at least 2 percentage points apart from BTC
const HIGH_VOLUME_TOP_N = 40; // top 40 pairs by quote volume get the tag
const RANGE_MAX_CHANGE_PCT = 1; // within ±1% counts as "Range" rather than trending

// RADAR-UNUSUAL-v1 (PROVISIONAL thresholds). "Unusual 24h move" uses ONLY the 24h ticker: price change and the 24h high-low
// range, compared with the median of all eligible pairs. It is NOT a volume spike (no volume history is available here).
export const UNUSUAL_RANGE_MULT = 2; // 24h range at least 2x the market median range...
export const UNUSUAL_RANGE_MIN_PCT = 6; // ...and at least this many %
export const UNUSUAL_CHANGE_MULT = 3; // or 24h |change| at least 3x the market median |change|...
export const UNUSUAL_CHANGE_MIN_PCT = 8; // ...and at least this many %

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const a = [...values].sort((x, y) => x - y);
  const m = Math.floor(a.length / 2);
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}

/** 24h high-low range as a % of the low, or null when the ticker has no usable range. */
export function rangePctOf(t: Pick<Ticker24h, "highPrice" | "lowPrice">): number | null {
  const high = parseFloat(t.highPrice);
  const low = parseFloat(t.lowPrice);
  return low > 0 && high >= low ? ((high - low) / low) * 100 : null;
}

/**
 * `spot` = symbols currently TRADING on Binance spot (getSpotTradingSymbols).
 * When given, anything outside it is dropped; when null/undefined only the
 * built-in universe rules apply.
 */
export function buildRadarRows(
  tickers: Ticker24h[],
  btcChangePct: number,
  spot?: ReadonlySet<string> | null
): RadarRow[] {
  const now = Date.now();
  const realTickers = tickers.filter((t) => isRadarEligible(t, now) && (!spot || spot.has(t.symbol)));

  const withVolume = realTickers
    .map((t) => ({ t, volume: parseFloat(t.quoteVolume) }))
    .sort((a, b) => b.volume - a.volume);

  const highVolumeSymbols = new Set(
    withVolume.slice(0, HIGH_VOLUME_TOP_N).map((x) => x.t.symbol)
  );

  // Market-wide medians for the "unusual 24h move" rule (same eligible pairs the screen shows).
  const medianRange = median(realTickers.map((t) => rangePctOf(t)).filter((v): v is number => v !== null));
  const medianChange = median(
    realTickers.map((t) => Math.abs(parseFloat(t.priceChangePercent))).filter((v) => Number.isFinite(v))
  );

  return realTickers.map((ticker) => {
    const change = parseFloat(ticker.priceChangePercent);
    const last = parseFloat(ticker.lastPrice);
    const high = parseFloat(ticker.highPrice);
    const low = parseFloat(ticker.lowPrice);
    const volume = parseFloat(ticker.quoteVolume);

    const distFromHighPct = high > 0 ? ((high - last) / high) * 100 : 0;
    const distFromLowPct = low > 0 ? ((last - low) / low) * 100 : 0;
    const vsBtcPct = change - btcChangePct;

    const tags: RadarTag[] = [];
    if (distFromHighPct <= BREAKOUT_NEAR_HIGH_PCT && change > 0) tags.push("breakout");
    if (change >= PULLBACK_MIN_CHANGE_PCT && distFromHighPct >= PULLBACK_MIN_DIP_FROM_HIGH_PCT)
      tags.push("pullback");
    if (highVolumeSymbols.has(ticker.symbol)) tags.push("highVolume");
    if (distFromHighPct <= BREAKOUT_NEAR_HIGH_PCT) tags.push("nearHigh");
    if (distFromLowPct <= NEAR_LOW_PCT) tags.push("nearLow");
    if (vsBtcPct >= VS_BTC_THRESHOLD_PP) tags.push("outperformBtc");
    if (vsBtcPct <= -VS_BTC_THRESHOLD_PP) tags.push("underperformBtc");
    const rangePct = rangePctOf(ticker);
    const wideRange = rangePct !== null && rangePct >= Math.max(UNUSUAL_RANGE_MULT * medianRange, UNUSUAL_RANGE_MIN_PCT);
    const bigMove = Math.abs(change) >= Math.max(UNUSUAL_CHANGE_MULT * medianChange, UNUSUAL_CHANGE_MIN_PCT);
    if (wideRange || bigMove) tags.push("unusual"); // does not change `setup`, so Watchlist statuses are unaffected

    // Single-word market condition, matching the brief's table format.
    const condition: MarketCondition =
      Math.abs(change) <= RANGE_MAX_CHANGE_PCT ? "range" : change > 0 ? "bullish" : "bearish";

    // Single setup label, priority-ordered by how actionable it is.
    let setup: Setup = "watching";
    if (tags.includes("breakout")) setup = "breakout";
    else if (tags.includes("pullback")) setup = "pullback";
    else if (tags.includes("nearHigh")) setup = "breakoutWatch";
    else if (tags.includes("nearLow")) setup = "atSupport";
    else if (tags.includes("outperformBtc")) setup = "relativeStrength";
    else if (tags.includes("underperformBtc")) setup = "relativeWeakness";

    return {
      ticker,
      change,
      volume,
      distFromHighPct,
      distFromLowPct,
      vsBtcPct,
      tags,
      condition,
      setup,
    };
  });
}

// RADAR-UNIVERSE-0300
