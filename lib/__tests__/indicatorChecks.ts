// Shared assertions for the chart indicators. Used by the always-on synthetic
// test and by the opt-in live Binance test, so both apply identical checks.
import { expect } from "vitest";
import { calcMACD, calcRSI, calcSMA } from "@/lib/indicators";
import { levelLines, structureMarks } from "@/lib/chartOverlays";
import { RSI_PERIOD, SMA_PERIOD } from "@/lib/chartIndicators";
import type { Candle } from "@/lib/marketDataTypes";

/** Independent Wilder RSI, written separately from lib/indicators. */
export function referenceRsi(closes: number[], period: number): number | null {
  if (closes.length <= period) return null;
  let gain = 0, loss = 0;
  for (let i = 1; i <= period; i++) {
    const d = closes[i] - closes[i - 1];
    if (d >= 0) gain += d; else loss -= d;
  }
  gain /= period; loss /= period;
  for (let i = period + 1; i < closes.length; i++) {
    const d = closes[i] - closes[i - 1];
    gain = (gain * (period - 1) + Math.max(d, 0)) / period;
    loss = (loss * (period - 1) + Math.max(-d, 0)) / period;
  }
  return loss === 0 ? 100 : 100 - 100 / (1 + gain / loss);
}

export function checkIndicators(candles: Candle[]): void {
  const closes = candles.map((c) => c.close);
  expect(candles.length).toBeGreaterThan(SMA_PERIOD + 50);

  const sma = calcSMA(candles, SMA_PERIOD);
  const tail = closes.slice(-SMA_PERIOD);
  const mean = tail.reduce((a, b) => a + b, 0) / SMA_PERIOD;
  expect(sma[sma.length - 1].value).toBeCloseTo(mean, 6);
  expect(sma).toHaveLength(candles.length - SMA_PERIOD + 1);

  const rsi = calcRSI(candles, RSI_PERIOD);
  expect(rsi.length).toBeGreaterThan(0);
  for (const p of rsi) {
    expect(Number.isFinite(p.value)).toBe(true);
    expect(p.value).toBeGreaterThanOrEqual(0);
    expect(p.value).toBeLessThanOrEqual(100);
  }
  const ref = referenceRsi(closes, RSI_PERIOD);
  expect(ref).not.toBeNull();
  expect(rsi[rsi.length - 1].value).toBeCloseTo(ref as number, 4);

  const m = calcMACD(candles);
  expect(m.macd.length).toBeGreaterThan(0);
  expect(m.signal.length).toBeGreaterThan(0);
  const sigByTime = new Map(m.signal.map((p) => [p.time, p.value]));
  const macdByTime = new Map(m.macd.map((p) => [p.time, p.value]));
  for (const h of m.histogram) {
    expect(Number.isFinite(h.value)).toBe(true);
    expect(h.value).toBeCloseTo((macdByTime.get(h.time) as number) - (sigByTime.get(h.time) as number), 8);
  }

  const lo = Math.min(...candles.map((c) => c.low));
  const hi = Math.max(...candles.map((c) => c.high));
  for (const s of structureMarks(candles)) {
    expect(s.price).toBeGreaterThanOrEqual(lo);
    expect(s.price).toBeLessThanOrEqual(hi);
  }
  for (const l of levelLines(candles)) {
    expect(l.price).toBeGreaterThanOrEqual(lo);
    expect(l.price).toBeLessThanOrEqual(hi);
  }
}
