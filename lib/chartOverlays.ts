// ATLAS CHARTS: pure helpers behind the "Swing structure" and "Auto support / resistance" overlays. They reuse the Analyzer's
// own swing and zone maths (lib/chartStructure.ts), so the chart and the Analyzer always agree. Nothing is predicted: a swing is
// drawn only once `lookback` candles on each side confirm it, and a level only where price has actually reacted before.

import type { Candle } from "@/lib/marketDataTypes";
import { SWING_EQUALITY_PCT, findSwings, findZones, type StructureLabel } from "@/lib/chartStructure";

export const OVERLAY_LOOKBACK = 5;
/** Most recent labelled swings shown, so a long history never turns into a wall of labels. */
export const MAX_STRUCTURE_LABELS = 40;
export const LEVELS_PER_SIDE = 2;

export type StructureMark = { time: number; price: number; label: StructureLabel };
export type LevelLine = { price: number; side: "support" | "resistance"; touches: number };

const same = (a: number, b: number) => Math.abs(b - a) <= (Math.abs(a) * SWING_EQUALITY_PCT) / 100;

/** HH / HL / LH / LL against the previous swing of the same kind (equal swings get no label), oldest first, last N only. */
export function structureMarks(candles: Candle[], lookback = OVERLAY_LOOKBACK): StructureMark[] {
  const swings = findSwings(candles, lookback);
  const out: StructureMark[] = [];
  for (const kind of ["high", "low"] as const) {
    const ofKind = swings.filter((s) => s.kind === kind);
    for (let i = 1; i < ofKind.length; i++) {
      const prev = ofKind[i - 1].price, cur = ofKind[i].price;
      if (same(prev, cur)) continue;
      const up = cur > prev;
      out.push({ time: ofKind[i].time, price: cur, label: kind === "high" ? (up ? "HH" : "LH") : up ? "HL" : "LL" });
    }
  }
  out.sort((a, b) => a.time - b.time);
  return out.slice(-MAX_STRUCTURE_LABELS);
}

/** The nearest reacted-at zones below and above the last close, as single lines at each zone's midpoint. */
export function levelLines(candles: Candle[], lookback = OVERLAY_LOOKBACK): LevelLine[] {
  if (candles.length === 0) return [];
  const last = candles[candles.length - 1].close;
  const { support, resistance } = findZones(findSwings(candles, lookback), last, 0.6, LEVELS_PER_SIDE);
  return [
    ...support.map((z) => ({ price: z.mid, side: "support" as const, touches: z.touches })),
    ...resistance.map((z) => ({ price: z.mid, side: "resistance" as const, touches: z.touches })),
  ];
}
