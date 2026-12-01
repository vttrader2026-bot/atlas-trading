import { NextResponse } from "next/server";
import { cdnCache } from "@/lib/publicCache";
import { getAllTickers24h, getKlines, type Kline, type Ticker24h } from "@/lib/binance";
import { ASSET_CATEGORY_MAP, BASELINE_DATE, CATEGORY_META, TRACKED_SYMBOLS } from "@/lib/marketIntelAssets";
import { computeAssetMetrics, rankAssets, type RankedAsset } from "@/lib/marketIntelCompute";
import { getBaselineSnapshot, getUniverseLog } from "@/lib/marketIntelSnapshots";
import { getRedis } from "@/lib/userStore";

export const maxDuration = 30;

const CACHE_KEY = "mi:cache:data";
const CACHE_TTL_SEC = 300; // refresh every 5 minutes
const CACHE_KEEP_SEC = 24 * 60 * 60; // keep a stale copy up to 24h as an outage fallback
const TICKER_TIMEOUT_MS = 8_000; // Binance ticker request: give up and use the cached copy
const BUILD_TIMEOUT_MS = 22_000; // whole rebuild, safely inside maxDuration (30s) so the route still answers in JSON

/** Rejects after `ms` (the underlying request is not aborted, only abandoned). */
function withTimeout<T>(p: Promise<T>, ms: number, label: string): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const limit = new Promise<never>((_, reject) => { timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms} ms`)), ms); });
  return Promise.race([p, limit]).finally(() => clearTimeout(timer));
}

type Dataset = {
  generatedAt: string;
  baselineDate: string;
  assets: RankedAsset[];
  sincePerf: Array<{ symbol: string; sincePct: number | null }>;
  btcSincePct: number | null;
  universeLog: Awaited<ReturnType<typeof getUniverseLog>>;
  categoryMeta: typeof CATEGORY_META;
};

async function buildDataset(): Promise<Dataset> {
  const tickers = await withTimeout(getAllTickers24h(), TICKER_TIMEOUT_MS, "ticker request");
  const tickerMap = new Map(tickers.map((t) => [t.symbol, t]));

  const symbols = Array.from(new Set(["BTC", ...TRACKED_SYMBOLS]));
  const klinesMap = new Map<string, Kline[]>();

  // Bounded concurrency so we don't fire 80+ requests at once or blow the
  // function's time budget.
  const concurrency = 8;
  let cursor = 0;
  async function worker() {
    while (cursor < symbols.length) {
      const i = cursor++;
      const sym = symbols[i];
      try {
        const k = await getKlines(`${sym}USDT`, "1d", 32);
        klinesMap.set(sym, k);
      } catch {
        klinesMap.set(sym, []);
      }
    }
  }
  await Promise.all(Array.from({ length: concurrency }, () => worker()));

  const now = Date.now();

  function metricsFor(sym: string) {
    const ticker: Ticker24h | undefined = tickerMap.get(`${sym}USDT`);
    if (!ticker) return null;
    const klines = klinesMap.get(sym) ?? [];
    return computeAssetMetrics(sym, klines, ticker, now);
  }

  const btcMetrics = metricsFor("BTC");
  const metricsList = TRACKED_SYMBOLS.map((sym) => metricsFor(sym)).filter(
    (m): m is NonNullable<typeof m> => m !== null,
  );

  const ranked = rankAssets(metricsList, ASSET_CATEGORY_MAP, btcMetrics);

  const baseline = await getBaselineSnapshot();
  const universeLog = await getUniverseLog();

  const sincePerf = ranked.map((r) => {
    const baselinePrice = baseline?.prices?.[r.symbol];
    const sincePct = baselinePrice ? ((r.price - baselinePrice) / baselinePrice) * 100 : null;
    return { symbol: r.symbol, sincePct };
  });

  const btcSincePct =
    baseline?.btcPrice && btcMetrics ? ((btcMetrics.price - baseline.btcPrice) / baseline.btcPrice) * 100 : null;

  return {
    generatedAt: new Date().toISOString(),
    baselineDate: baseline?.date ?? BASELINE_DATE,
    assets: ranked,
    sincePerf,
    btcSincePct,
    universeLog,
    categoryMeta: CATEGORY_META,
  };
}

const usable = (d: Dataset | null | undefined): d is Dataset => !!d && typeof d.generatedAt === "string" && Array.isArray(d.assets);

export async function GET() {
  const redis = getRedis();

  try {
    if (redis) {
      let cached: Dataset | null = null;
      try { cached = await redis.get<Dataset>(CACHE_KEY); } catch (err) { console.error("market-intel cache read failed", err); } // a Redis problem is a cache miss, not an outage
      if (usable(cached) && Date.now() - new Date(cached.generatedAt).getTime() < CACHE_TTL_SEC * 1000) {
        return NextResponse.json({ ...cached, cached: true }, { headers: cdnCache(60, 120) });
      }
    }

    const data = await withTimeout(buildDataset(), BUILD_TIMEOUT_MS, "dataset build");
    if (redis) {
      try { await redis.set(CACHE_KEY, data, { ex: CACHE_KEEP_SEC }); } catch (err) { console.error("market-intel cache write failed", err); } // fresh data is still returned
    }
    return NextResponse.json({ ...data, cached: false }, { headers: cdnCache(60, 120) });
  } catch (err) {
    console.error("market-intel data route failed", err);
    if (redis) {
      try {
        const stale = await redis.get<Dataset>(CACHE_KEY);
        if (usable(stale)) return NextResponse.json({ ...stale, cached: true, stale: true });
      } catch (e) {
        console.error("market-intel stale read failed", e);
      }
    }
    return NextResponse.json({ error: "market_data_unavailable" }, { status: 503 });
  }
}
