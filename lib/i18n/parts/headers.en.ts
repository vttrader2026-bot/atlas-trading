// HEADERS-v1: page titles, descriptions and header notes. Merged over the main dictionary by lib/i18n/loader.ts, so these values win for
// the same key and new keys (analyzer.note, tradeFeed.note, radar.subtitleBStocks) are added. Keep the three languages in step (a test checks it).
// Navigation labels stay short (nav.*); the page title is the longer, descriptive name.
import type { Dict } from "@/lib/i18n/types";

export const headersEn: Dict = {
  analyzer: {
    title: "Chart Analyzer",
    subtitle: "Upload a chart screenshot and get a clear read of the trend, key levels and possible scenarios for spot trading.",
    note: "A structural read to check your own thinking, not financial advice.",
  },
  tradePlan: {
    subtitle: "Turn an idea into a plan: set your entry, stop and targets, size the position, then send it to your Journal. Spot only (Long or Wait).",
  },
  journal: {
    title: "Trading Journal",
    subtitle: "Record your spot trades, follow open and closed results, and learn from them. Saved on this device; sign in to sync across your devices.",
  },
  tradeFeed: {
    subtitle: "Trade setups published by Atlas, each with entry, stop and targets. Use them to check your own thinking.",
    note: "Not financial advice.",
  },
  radar: {
    subtitle: "Find spot coins worth watching. The Radar screens every Binance USDT pair with clear, published rules and no hidden scoring.",
    subtitleBStocks: "Browse bStocks, tokenized securities listed on Binance, with live prices, 24h change and volume. Market data only.",
  },
  ticker: {
    title: "Live Market",
    subtitle: "Prices and 24h moves for every Binance USDT pair, updating live.",
  },
  risk: {
    title: "Risk Calculator",
    subtitle: "Enter your balance, risk, entry and stop to see the position size to use and your maximum loss.",
  },
  watchlist: {
    subtitle: "Keep your coins in one place, with live price, 24h move and Radar status.",
  },
  perf: {
    subtitle: "See how your closed trades performed: net result after fees, in USDT.",
  },
};
