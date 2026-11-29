import type { KindDef } from "./types";
import { distToSegment, finitePt, shiftPt } from "./geometry";
import { formatPrice } from "@/lib/binance";

/** Retracement ratios drawn between the two anchors (0 at the second point, 1 at the first). */
export const FIB_LEVELS = [0, 0.236, 0.382, 0.5, 0.618, 0.786, 1] as const;

/** Price of one retracement level for anchors a (start) and b (end): 0 sits at b, 1 sits at a. */
export function fibPrice(a: number, b: number, ratio: number): number {
  return b + (a - b) * ratio;
}

/**
 * Fibonacci retracement: drag from a swing low to a swing high (the usual long setup) or back.
 * Level prices come from the two anchors only; nothing is predicted. Spot analysis tool, no direction implied.
 */
export const fib: KindDef<"fib"> = {
  kind: "fib",
  gesture: "two-point",
  validate: (d) => finitePt(d.a) && finitePt(d.b),
  project(d, xOf, yOf) {
    const x1 = xOf(d.a.time), x2 = xOf(d.b.time);
    if (x1 === null || x2 === null) return null;
    const levels: { r: number; y: number; price: number }[] = [];
    for (const r of FIB_LEVELS) {
      const price = fibPrice(d.a.price, d.b.price, r);
      const y = yOf(price);
      if (y === null) return null;
      levels.push({ r, y, price });
    }
    return { id: d.id ?? "", kind: "fib", x1, x2, y1: levels[levels.length - 1].y, y2: levels[0].y, levels };
  },
  hit(g, x, y) {
    const left = Math.min(g.x1, g.x2), right = Math.max(g.x1, g.x2);
    let best = Infinity;
    for (const l of g.levels) best = Math.min(best, distToSegment(x, y, left, l.y, right, l.y));
    return best;
  },
  inside: (g, x, y) => x >= Math.min(g.x1, g.x2) && x <= Math.max(g.x1, g.x2) && y >= Math.min(g.y1, g.y2) && y <= Math.max(g.y1, g.y2),
  handles: (g) => [
    { name: "a", x: g.x1, y: g.y1 },
    { name: "b", x: g.x2, y: g.y2 },
  ],
  move: (d, dLogical, dPrice, times) => ({ ...d, a: shiftPt(times, d.a, dLogical, dPrice), b: shiftPt(times, d.b, dLogical, dPrice) }),
  edit(d, handle, p) {
    if (handle === "a") return { ...d, a: p };
    if (handle === "b") return { ...d, b: p };
    return null;
  },
  /** Needs a different price and a different time; a flat or zero-width retracement is ignored. */
  isDegenerate: (d) => d.a.price === d.b.price || d.a.time === d.b.time,
  fromAnchors: (a, b) => ({ kind: "fib", a, b }),
  draftAnchor: (d) => d.a,
  paint(ctx, g, o, env) {
    const left = Math.min(g.x1, g.x2), right = Math.max(g.x1, g.x2);
    const w = right - left;
    // soft bands between neighbouring levels
    ctx.globalAlpha = o.selected ? 0.12 : 0.07;
    for (let i = 0; i < g.levels.length - 1; i += 2) {
      const top = Math.min(g.levels[i].y, g.levels[i + 1].y);
      ctx.fillRect(left, top, w, Math.abs(g.levels[i + 1].y - g.levels[i].y));
    }
    ctx.globalAlpha = 1;
    ctx.lineWidth = o.selected ? 1.75 : 1;
    for (const l of g.levels) {
      ctx.setLineDash(l.r === 0 || l.r === 1 ? [] : [4, 4]);
      ctx.beginPath();
      ctx.moveTo(left, l.y);
      ctx.lineTo(right, l.y);
      ctx.stroke();
    }
    // dotted guide between the two anchors
    ctx.setLineDash([2, 4]);
    ctx.globalAlpha = 0.6;
    ctx.beginPath();
    ctx.moveTo(g.x1, g.y1);
    ctx.lineTo(g.x2, g.y2);
    ctx.stroke();
    ctx.globalAlpha = 1;
    ctx.setLineDash([]);
    ctx.fillStyle = env.colors.text;
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textBaseline = "bottom";
    for (const l of g.levels) ctx.fillText(`${l.r} · ${formatPrice(l.price)}`, left + 4, l.y - 2);
    ctx.textBaseline = "middle";
    ctx.font = "13px Inter, system-ui, sans-serif";
  },
};
