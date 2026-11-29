import { describe, expect, it } from "vitest";
import { levelLines, structureMarks, MAX_STRUCTURE_LABELS } from "@/lib/chartOverlays";
import type { Candle } from "@/lib/marketDataTypes";

function candle(i: number, high: number, low: number): Candle {
  const mid = (high + low) / 2;
  return { openTime: i * 3_600_000, closeTime: i * 3_600_000 + 3_599_999, open: mid, high, low, close: mid, volume: 1, quoteVolume: 1, status: "closed" };
}
/** A zig-zag: highs at 110, 120, 115 (HH then LH) and lows at 90, 95, 85 (HL then LL), each swing 11 candles apart. */
function zigzag(): Candle[] {
  const highs = [110, 120, 115], lows = [90, 95, 85];
  const out: Candle[] = [];
  let i = 0;
  for (let k = 0; k < 3; k++) {
    for (let j = 0; j < 5; j++) out.push(candle(i++, 100 + j, 98 + j - 1));
    out.push(candle(i++, highs[k], 100));
    for (let j = 0; j < 5; j++) out.push(candle(i++, 104 - j, 100 - j));
    out.push(candle(i++, 100, lows[k]));
  }
  for (let j = 0; j < 6; j++) out.push(candle(i++, 100 + j, 98 + j));
  return out;
}

describe("structureMarks", () => {
  it("labels swings against the previous swing of the same kind, oldest first", () => {
    const marks = structureMarks(zigzag(), 3);
    const labels = marks.map((m) => m.label);
    expect(labels).toContain("HH");
    expect(labels).toContain("LH");
    expect(labels).toContain("HL");
    expect(labels).toContain("LL");
    expect([...marks].sort((a, b) => a.time - b.time)).toEqual(marks);
  });
  it("returns nothing for too little history instead of guessing", () => {
    expect(structureMarks([], 5)).toEqual([]);
    expect(structureMarks(zigzag().slice(0, 8), 5)).toEqual([]);
  });
  it("caps how many labels are kept", () => {
    expect(structureMarks(zigzag(), 3).length).toBeLessThanOrEqual(MAX_STRUCTURE_LABELS);
  });
});

describe("levelLines", () => {
  it("puts support below and resistance above the last close, from real swings only", () => {
    const c = zigzag();
    const last = c[c.length - 1].close;
    const lines = levelLines(c, 3);
    expect(lines.length).toBeGreaterThan(0);
    for (const l of lines) expect(l.side === "support" ? l.price < last : l.price > last).toBe(true);
  });
  it("returns nothing for an empty chart", () => {
    expect(levelLines([])).toEqual([]);
  });
});

import { calcSMA } from "@/lib/indicators";
import { EMA_DEFS, DEFAULT_INDICATORS } from "@/lib/chartIndicators";

describe("calcSMA and the indicator registry", () => {
  const closes = [1, 2, 3, 4, 5, 6];
  const cs = closes.map((c, i) => ({ ...candle(i, c, c), close: c }));
  it("averages the last N closes and never pads a short history", () => {
    expect(calcSMA(cs, 3).map((p) => p.value)).toEqual([2, 3, 4, 5]);
    expect(calcSMA(cs, 3)[0].time).toBe(cs[2].openTime);
    expect(calcSMA(cs, 10)).toEqual([]);
    expect(calcSMA(cs, 0)).toEqual([]);
  });
  it("keeps the EMA overlays exactly as before (SMA is not mistaken for an EMA) and starts with the overlays off", () => {
    expect(EMA_DEFS.map((e) => e.period)).toEqual([20, 50, 200]);
    expect(DEFAULT_INDICATORS).toMatchObject({ sma: false, rsi: false, macd: false, structure: false, zones: false, ema20: true, ema50: true });
  });
});

import { paneStretch } from "@/lib/chartLayout";
describe("paneStretch", () => {
  it("keeps the desktop proportions", () => {
    expect(paneStretch(0, false)).toEqual([1]);
    expect(paneStretch(1, false)).toEqual([4, 1]);
    expect(paneStretch(2, false)).toEqual([3, 1, 1]);
    expect(paneStretch(3, false)).toEqual([3, 1, 1, 1]);
  });
  it("gives the price pane at least ~70% on phones when two or more lower panels are on", () => {
    expect(paneStretch(1, true)).toEqual([4, 1]);
    for (const n of [2, 3]) {
      const f = paneStretch(n, true);
      expect(f[0] / f.reduce((a, b) => a + b, 0)).toBeGreaterThanOrEqual(0.7);
      expect(f.slice(1).every((x) => x === 1)).toBe(true);
    }
  });
});
