import type { KindDef } from "./types";
import { distToSegment, shiftTime, validPrice } from "./geometry";
import { formatPrice } from "@/lib/binance";

/** Default risk-reward when the stop is derived from a drag: reward is this many times the risk. */
export const LONG_DEFAULT_RR = 2;

/** Reward %, risk % and reward:risk of a long, from entry, stop and target prices (all positive, stop < entry < target). */
export function longStats(entry: number, stop: number, target: number): { rewardPct: number; riskPct: number; rr: number } {
  const reward = target - entry, risk = entry - stop;
  return { rewardPct: (reward / entry) * 100, riskPct: (risk / entry) * 100, rr: risk > 0 ? reward / risk : 0 };
}

const ordered = (d: { entry: number; stop: number; target: number }) => d.stop < d.entry && d.entry < d.target;

/**
 * Spot long position: a visual plan on the chart, entry with a stop below and a target above (a box between two times).
 * It is a drawing only: it places no order and saves nothing. Spot buys only, so stop < entry < target always holds.
 */
export const long: KindDef<"long"> = {
  kind: "long",
  gesture: "two-point",
  validate: (d) => Number.isFinite(d.t1) && Number.isFinite(d.t2) && validPrice(d.entry) && validPrice(d.stop) && validPrice(d.target) && ordered(d),
  project(d, xOf, yOf) {
    const x1 = xOf(d.t1), x2 = xOf(d.t2), yEntry = yOf(d.entry), yStop = yOf(d.stop), yTarget = yOf(d.target);
    if (x1 === null || x2 === null || yEntry === null || yStop === null || yTarget === null) return null;
    return { id: d.id ?? "", kind: "long", x1, x2, yEntry, yStop, yTarget, entry: d.entry, stop: d.stop, target: d.target };
  },
  hit(g, x, y) {
    const l = Math.min(g.x1, g.x2), r = Math.max(g.x1, g.x2);
    let best = Infinity;
    for (const yy of [g.yEntry, g.yStop, g.yTarget]) best = Math.min(best, distToSegment(x, y, l, yy, r, yy));
    best = Math.min(best, distToSegment(x, y, l, g.yTarget, l, g.yStop), distToSegment(x, y, r, g.yTarget, r, g.yStop));
    return best;
  },
  inside: (g, x, y) => x >= Math.min(g.x1, g.x2) && x <= Math.max(g.x1, g.x2) && y >= Math.min(g.yTarget, g.yStop) && y <= Math.max(g.yTarget, g.yStop),
  handles: (g) => {
    const mid = (g.x1 + g.x2) / 2;
    return [
      { name: "target", x: mid, y: g.yTarget },
      { name: "stop", x: mid, y: g.yStop },
      { name: "entry", x: Math.min(g.x1, g.x2), y: g.yEntry },
      { name: "end", x: Math.max(g.x1, g.x2), y: g.yEntry },
    ];
  },
  move: (d, dLogical, dPrice, times) => ({
    ...d,
    t1: shiftTime(times, d.t1, dLogical),
    t2: shiftTime(times, d.t2, dLogical),
    entry: d.entry + dPrice,
    stop: d.stop + dPrice,
    target: d.target + dPrice,
  }),
  edit(d, handle, p) {
    if (handle === "target") return { ...d, target: p.price };
    if (handle === "stop") return { ...d, stop: p.price };
    if (handle === "entry") return { ...d, entry: p.price };
    if (handle === "end") return { ...d, t2: p.time };
    return null;
  },
  /** A zero-width box, or an entry dragged straight across (no price distance), is ignored. */
  isDegenerate: (d) => d.t1 === d.t2 || d.entry === d.target,
  /**
   * Drag from the entry: up sets the target (stop = entry − reward / 2); down sets the stop (target = entry + 2 × risk).
   * A level that is not above/below the entry yields a draft that fails validation and is dropped.
   */
  fromAnchors(a, b) {
    const entry = a.price;
    if (b.price >= entry) return { kind: "long", t1: a.time, t2: b.time, entry, target: b.price, stop: entry - (b.price - entry) / LONG_DEFAULT_RR };
    return { kind: "long", t1: a.time, t2: b.time, entry, stop: b.price, target: entry + (entry - b.price) * LONG_DEFAULT_RR };
  },
  draftAnchor: (d) => ({ time: d.t1, price: d.entry }),
  paint(ctx, g, o, env) {
    const c = env.colors;
    const l = Math.min(g.x1, g.x2), r = Math.max(g.x1, g.x2), w = r - l;
    const st = longStats(g.entry, g.stop, g.target);
    // profit and loss zones
    ctx.globalAlpha = o.selected ? 0.24 : 0.16;
    ctx.fillStyle = c.bull;
    ctx.fillRect(l, Math.min(g.yTarget, g.yEntry), w, Math.abs(g.yEntry - g.yTarget));
    ctx.fillStyle = c.bear;
    ctx.fillRect(l, Math.min(g.yStop, g.yEntry), w, Math.abs(g.yStop - g.yEntry));
    ctx.globalAlpha = 1;
    // level lines
    ctx.lineWidth = o.selected ? 2 : 1.25;
    const line = (y: number, color: string, dash: number[]) => {
      ctx.strokeStyle = color;
      ctx.setLineDash(dash);
      ctx.beginPath();
      ctx.moveTo(l, y);
      ctx.lineTo(r, y);
      ctx.stroke();
    };
    line(g.yTarget, c.bull, []);
    line(g.yStop, c.bear, []);
    line(g.yEntry, c.accent, [5, 4]);
    ctx.setLineDash([]);
    // labels (language-neutral trading abbreviations; drawn inside the box, kept readable on narrow boxes)
    ctx.font = "11px Inter, system-ui, sans-serif";
    ctx.textBaseline = "middle";
    const label = (text: string, y: number, color: string, above: boolean) => {
      const tw = ctx.measureText(text).width + 10;
      const bx = l + 4, by = above ? y + 3 : y - 17;
      ctx.fillStyle = c.surface;
      ctx.globalAlpha = 0.88;
      ctx.fillRect(bx, by, tw, 14);
      ctx.globalAlpha = 1;
      ctx.fillStyle = color;
      ctx.fillText(text, bx + 5, by + 7);
    };
    label(`TP  +${st.rewardPct.toFixed(2)}%  ${formatPrice(g.target)}`, g.yTarget, c.bull, true);
    label(`SL  −${st.riskPct.toFixed(2)}%  ${formatPrice(g.stop)}`, g.yStop, c.bear, false);
    label(`Entry  ${formatPrice(g.entry)}  ·  R:R ${st.rr.toFixed(2)}`, g.yEntry, c.text, g.yEntry - g.yTarget <= 24); // entry label sits above its line when the green zone has room, else below
    ctx.font = "13px Inter, system-ui, sans-serif";
    ctx.fillStyle = c.accent;
    ctx.strokeStyle = c.accent;
  },
};
