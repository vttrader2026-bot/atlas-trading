// Thin client for Binance's public REST endpoints. No API key required —
// these are the same public endpoints powering the price ticker.

import { setOfficialBStockCodes } from "@/lib/radarUniverse";

export type Ticker24h = {
  symbol: string;
  lastPrice: string;
  priceChangePercent: string;
  highPrice: string;
  lowPrice: string;
  quoteVolume: string;
  closeTime?: number;
};

export type Kline = {
  openTime: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  closeTime: number;
  quoteVolume: number;
};

const BASE = "https://data-api.binance.vision/api/v3";

/** All USDT-quoted symbols, e.g. ["BTCUSDT", "ETHUSDT", ...] */
export async function getUsdtSymbols(): Promise<string[]> {
  const res = await fetch(`${BASE}/exchangeInfo`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load symbol list");
  const data = await res.json();
  return (data.symbols as Array<{ symbol: string; quoteAsset: string; status: string }>)
    .filter((s) => s.quoteAsset === "USDT" && s.status === "TRADING")
    .map((s) => s.symbol)
    .sort();
}

/** The official bStocks list from our own /api/bstocks (cached on the server). Failures are ignored: the static fallback still applies. */
async function loadOfficialBStockCodes(): Promise<void> {
  try {
    const res = await fetch("/api/bstocks", { cache: "no-store", signal: AbortSignal.timeout(6000) });
    if (!res.ok) return;
    const data = (await res.json()) as { assets?: { code?: unknown }[] };
    if (Array.isArray(data.assets)) setOfficialBStockCodes(data.assets.map((a) => (typeof a?.code === "string" ? a.code : "")));
  } catch {
    /* keep the static fallback */
  }
}

type ExchangeSymbol = { symbol: string; quoteAsset: string; status: string; isSpotTradingAllowed?: boolean };

let spotCache: { at: number; set: Set<string> } | null = null;
let spotInflight: Promise<Set<string> | null> | null = null;
const SPOT_TTL_MS = 10 * 60 * 1000;

/**
 * Symbols that are actually tradable on Binance spot right now (USDT quote,
 * status TRADING, spot trading allowed). The 24h ticker feed also carries
 * delisted / halted pairs (CREAM, KDA, ADADOWN ...) that do not show on
 * TradingView's BINANCE spot, so Radar uses this as the source of truth.
 * Returns null when it cannot be loaded (callers then fall back to the
 * built-in filters). Cached for 10 minutes, one request shared by all callers.
 */
export async function getSpotTradingSymbols(): Promise<Set<string> | null> {
  if (spotCache && Date.now() - spotCache.at < SPOT_TTL_MS) return spotCache.set;
  if (spotInflight) return spotInflight;
  spotInflight = (async () => {
    // BSTOCKS-CLASSIFY-v1: refresh the official bStock codes alongside the spot list (browser only; push.ts does it on the server).
    // Registration only: the returned set is unchanged, so the Analyzer pair picker and Binance links behave exactly as before.
    const official = typeof window !== "undefined" ? loadOfficialBStockCodes() : Promise.resolve();
    try {
      const res = await fetch(`${BASE}/exchangeInfo?symbolStatus=TRADING`, {
        cache: "no-store",
        signal: AbortSignal.timeout(10000),
      });
      if (!res.ok) return spotCache?.set ?? null;
      const data = (await res.json()) as { symbols?: ExchangeSymbol[] };
      if (!Array.isArray(data.symbols)) return spotCache?.set ?? null;
      const set = new Set(
        data.symbols
          .filter((s) => s.quoteAsset === "USDT" && s.status === "TRADING" && s.isSpotTradingAllowed !== false)
          .map((s) => s.symbol)
      );
      if (set.size < 50) return spotCache?.set ?? null; // implausibly small: don't trust it
      await official; // the Crypto lists are built only after the official bStock codes are in (or failed quietly)
      spotCache = { at: Date.now(), set };
      return set;
    } catch {
      return spotCache?.set ?? null;
    } finally {
      spotInflight = null;
    }
  })();
  return spotInflight;
}

/** 24h ticker stats for every USDT pair in one call. */
export async function getAllTickers24h(): Promise<Ticker24h[]> {
  const res = await fetch(`${BASE}/ticker/24hr`, { cache: "no-store" });
  if (!res.ok) throw new Error("Failed to load ticker data");
  const data = (await res.json()) as Ticker24h[];
  return data.filter((t) => t.symbol.endsWith("USDT"));
}

/** 24h ticker stats for a single symbol, e.g. "BTCUSDT". */
export async function getTicker24h(symbol: string): Promise<Ticker24h> {
  const res = await fetch(`${BASE}/ticker/24hr?symbol=${symbol}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load ${symbol}`);
  return res.json();
}

/**
 * Daily (or other interval) candles for a symbol, oldest first, most recent
 * (possibly still-forming) candle last. Used for real historical performance
 * and volatility math — never estimated visually or guessed.
 */
export async function getKlines(symbol: string, interval: string, limit: number): Promise<Kline[]> {
  const res = await fetch(`${BASE}/klines?symbol=${symbol}&interval=${interval}&limit=${limit}`, {
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Failed to load klines for ${symbol}`);
  const raw = (await res.json()) as unknown[];
  return (raw as Array<Array<string | number>>).map((k) => ({
    openTime: Number(k[0]),
    open: parseFloat(String(k[1])),
    high: parseFloat(String(k[2])),
    low: parseFloat(String(k[3])),
    close: parseFloat(String(k[4])),
    volume: parseFloat(String(k[5])),
    closeTime: Number(k[6]),
    quoteVolume: parseFloat(String(k[7])),
  }));
}

/** Candles starting at `startTime` (ms), oldest first. Used by the Journal's automatic stop-loss check. */
export async function getKlinesFrom(symbol: string, interval: string, startTime: number, limit = 1000): Promise<Kline[]> {
  const res = await fetch(`${BASE}/klines?symbol=${symbol}&interval=${interval}&startTime=${Math.floor(startTime)}&limit=${limit}`, { cache: "no-store" });
  if (!res.ok) throw new Error(`Failed to load klines for ${symbol}`);
  const raw = (await res.json()) as Array<Array<string | number>>;
  return raw.map((k) => ({
    openTime: Number(k[0]), open: parseFloat(String(k[1])), high: parseFloat(String(k[2])), low: parseFloat(String(k[3])),
    close: parseFloat(String(k[4])), volume: parseFloat(String(k[5])), closeTime: Number(k[6]), quoteVolume: parseFloat(String(k[7])),
  }));
}

/**
 * Decimals needed to show a price faithfully. Micro-priced coins (PEPE ~0.000007) used to be cut to a fixed
 * 6 decimals, which hid every move and made them impossible to compare with a stop loss. Below $0.01 we keep
 * about 4 significant digits (capped at 10 decimals); everything else keeps the previous output.
 */
export function priceDecimals(n: number, digits = 2): number {
  if (n < 0.01) return Math.min(10, Math.max(6, Math.ceil(-Math.log10(n)) + 3));
  return n < 1 ? 6 : n < 100 ? 4 : digits;
}

export function formatPrice(value: string | number, digits = 2): string {
  const n = typeof value === "string" ? parseFloat(value) : value;
  // A genuine $0 price on a live USDT pair never happens — a literal 0 here
  // always means missing/invalid upstream data (a transient empty ticker
  // field, a reconnect gap, a delisted symbol still momentarily present),
  // never a real price. Show the same "unavailable" marker as NaN rather
  // than a misleading "$0.00".
  if (Number.isNaN(n) || n <= 0) return "—";
  const decimals = priceDecimals(n, digits);
  return n.toLocaleString("en-US", { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
}

export function formatCompact(value: string | number): string {
  const n = typeof value === "string" ? parseFloat(value) : value;
  if (Number.isNaN(n)) return "—";
  return new Intl.NumberFormat("en-US", { notation: "compact", maximumFractionDigits: 2 }).format(n);
}
