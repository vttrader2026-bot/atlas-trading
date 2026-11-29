// Live Binance verification of the chart indicators. Makes REAL network
// requests; excluded from `npm test` (vitest.config.mts excludes
// *.live.test.ts). Run explicitly:  npm run test:live -- chartIndicators.live
// Needs egress to data-api.binance.vision and stream.binance.com. The
// authoring sandbox could not reach Binance, so this file has NOT passed
// against real data there; when Binance is unreachable it fails with an
// explicit "NOT performed" message.
import { describe, it, expect } from "vitest";
import { checkIndicators } from "./indicatorChecks";
import { applyLiveKline } from "@/lib/chartLive";
import { parseKlineMessage, klineStreamUrl } from "@/lib/klineStream";
import { calcMACD, calcRSI, calcSMA } from "@/lib/indicators";
import type { Candle } from "@/lib/marketDataTypes";

const SYMBOL = "SOLUSDT";

async function history(): Promise<Candle[]> {
  let res: Response;
  try {
    res = await fetch(`https://data-api.binance.vision/api/v3/klines?symbol=${SYMBOL}&interval=1h&limit=500`);
  } catch (e) {
    // An unreachable network must never look like a pass.
    throw new Error(`Binance is unreachable from this machine: live verification NOT performed (${String(e)})`);
  }
  expect(res.ok).toBe(true);
  const rows = (await res.json()) as unknown[][];
  const now = Date.now();
  return rows.map((r) => ({
    openTime: Number(r[0]), open: Number(r[1]), high: Number(r[2]), low: Number(r[3]), close: Number(r[4]),
    volume: Number(r[5]), closeTime: Number(r[6]), quoteVolume: Number(r[7]),
    status: Number(r[6]) < now ? "closed" : "forming",
  })) as Candle[];
}

describe("live: indicators on real Binance candles", () => {
  it("history passes the same checks as synthetic data", async () => {
    checkIndicators(await history());
  }, 30_000);

  it("live kline updates keep indicators finite and in range", async () => {
    let candles = await history();
    const ws = new WebSocket(klineStreamUrl(SYMBOL, "1h"));
    let n = 0;
    await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => { ws.close(); if (n > 0) resolve(); else reject(new Error("no kline messages")); }, 15_000);
      ws.onmessage = (ev) => {
        const k = parseKlineMessage(String(ev.data), { symbol: SYMBOL, interval: "1h" });
        if (!k) return;
        const r = applyLiveKline(candles, k, "1h");
        if (r.kind === "update" || r.kind === "append") candles = r.candles;
        n++;
        const rsi = calcRSI(candles, 14), sma = calcSMA(candles, 100), m = calcMACD(candles);
        expect(Number.isFinite(rsi[rsi.length - 1].value)).toBe(true);
        expect(rsi[rsi.length - 1].value).toBeLessThanOrEqual(100);
        expect(Number.isFinite(sma[sma.length - 1].value)).toBe(true);
        expect(Number.isFinite(m.histogram[m.histogram.length - 1].value)).toBe(true);
        if (n >= 3) { clearTimeout(timer); ws.close(); resolve(); }
      };
      ws.onerror = () => { clearTimeout(timer); reject(new Error("ws error")); };
    });
    expect(n).toBeGreaterThan(0);
  }, 40_000);
});
