import { describe, it } from "vitest";
import { checkIndicators } from "./indicatorChecks";
import type { Candle } from "@/lib/marketDataTypes";

/** Deterministic pseudo-random walk (no real market data). */
function walk(n: number): Candle[] {
  let seed = 7, p = 100;
  const rnd = () => ((seed = (seed * 1664525 + 1013904223) % 4294967296) / 4294967296);
  const out: Candle[] = [];
  for (let i = 0; i < n; i++) {
    const open = p;
    const close = Math.max(1, open + (rnd() - 0.5) * 4);
    const high = Math.max(open, close) + rnd();
    const low = Math.min(open, close) - rnd();
    out.push({ openTime: i * 3_600_000, closeTime: i * 3_600_000 + 3_599_999, open, high, low, close, volume: 10, quoteVolume: 1000, status: "closed" });
    p = close;
  }
  return out;
}

describe("chart indicators on synthetic candles", () => {
  it("SMA, RSI, MACD and overlays satisfy independent checks", () => {
    checkIndicators(walk(500));
  });
});
