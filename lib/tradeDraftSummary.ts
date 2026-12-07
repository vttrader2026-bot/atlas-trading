// TRADEPLAN-DRAFTS-COMPACT: display-only helpers for the saved Drafts list.
// Nothing here reads or writes draft storage and nothing changes a draft: it only turns an existing StoredDraft into the
// values a compact row shows. Risk comes from the same computePlan the plan form uses (same defaults), never from an estimate.
import { parseInput } from "@/lib/riskCalc";
import { computePlan } from "@/lib/planCalc";
import { DEFAULT_BALANCE, DEFAULT_RISK } from "@/lib/planBridge";
import type { StoredDraft } from "@/lib/tradeDrafts";

/** More drafts than this start collapsed (unless the user already chose). */
export const COLLAPSE_AFTER = 3;
/** The search box appears from this many drafts. */
export const SEARCH_MIN = 8;
export const PANEL_OPEN_KEY = "atlas.tradeplan.drafts.open";

export type DraftSummary = {
  /** Plan direction as the UI knows it: legacy "Short" reads as Wait, like normalizeDraft(). */
  direction: "Long" | "Wait";
  /** Parsed entry / stop, or null when empty or not a valid number. */
  entry: number | null;
  stop: number | null;
  /** Risk at the stop from computePlan, or null when the plan cannot be sized (incomplete or invalid inputs). */
  riskPct: number | null;
  riskUsd: number | null;
};

export function summarizeDraft(d: StoredDraft): DraftSummary {
  const p = d.plan;
  const entry = parseInput(p.entry);
  const stop = parseInput(p.invalidation);
  const balance = p.balance ?? DEFAULT_BALANCE;
  const riskPctInput = p.riskPct ?? DEFAULT_RISK;
  const mode = p.sizeMode ?? "risk";
  const r = computePlan({
    entry: p.entry, invalidation: p.invalidation, tp1: p.tp1, tp2: p.tp2, tp3: p.tp3,
    balance, riskPct: riskPctInput, sizeMode: mode, sizeValue: p.sizeValue ?? "",
  });
  let riskPct: number | null = null;
  let riskUsd: number | null = null;
  if (r.ok) {
    const v = r.value;
    const declared = parseInput(riskPctInput);
    if (mode === "risk" && !v.capped && declared !== null) {
      riskPct = declared;
      riskUsd = v.plannedLoss;
    } else {
      // Fixed-size plans (and plans capped to the balance): the real loss at the stop.
      riskPct = v.lossPctOfBalance;
      riskUsd = v.maxLoss;
    }
    if (!Number.isFinite(riskPct) || !Number.isFinite(riskUsd)) { riskPct = null; riskUsd = null; }
  }
  return { direction: p.direction === "Long" ? "Long" : "Wait", entry, stop, riskPct, riskUsd };
}

const alnum = (s: string) => s.toLowerCase().replace(/[^\p{L}\p{N}]/gu, "");

/** Search by custom name or trading pair ("btc", "BTC/USDT" and "btcusdt" all find BTC/USDT). Blank query = everything. */
export function filterDrafts<T extends StoredDraft>(drafts: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return [...drafts];
  const qa = alnum(q);
  return drafts.filter((d) => {
    if (d.name.toLowerCase().includes(q)) return true;
    const pair = d.plan.pair.toLowerCase();
    return pair.includes(q) || (qa !== "" && alnum(pair).includes(qa));
  });
}

/** Locale tags for Intl; Arabic keeps Latin digits like every other number on the site. */
export const intlLocale = (lang: string) => (lang === "ar" ? "ar-u-nu-latn" : lang === "fr" ? "fr" : "en");

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ["year", 365 * 86400], ["month", 30 * 86400], ["day", 86400], ["hour", 3600], ["minute", 60],
];

/** "2h ago" style text in the given locale. A time in the future (clock skew) reads as "now". */
export function relativeTime(then: number, now: number, locale: string): string {
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto", style: "short" });
  const secs = Math.max(0, Math.floor((now - then) / 1000));
  for (const [unit, size] of UNITS) {
    if (secs >= size) return rtf.format(-Math.floor(secs / size), unit);
  }
  return rtf.format(0, "second");
}

/** Whether the panel is open: the user's remembered choice, otherwise open only for a short list. */
export const defaultOpen = (count: number) => count <= COLLAPSE_AFTER;

type Store = Pick<Storage, "getItem" | "setItem">;
function session(): Store | null {
  try { return typeof window === "undefined" ? null : window.sessionStorage; } catch { return null; }
}
/** true / false = the user's manual choice in this browser tab; null = no choice (or storage unavailable). */
export function readPanelChoice(store: Store | null = session()): boolean | null {
  try {
    const v = store?.getItem(PANEL_OPEN_KEY);
    return v === "1" ? true : v === "0" ? false : null;
  } catch { return null; }
}
export function writePanelChoice(open: boolean, store: Store | null = session()): void {
  try { store?.setItem(PANEL_OPEN_KEY, open ? "1" : "0"); } catch { /* not remembered */ }
}
