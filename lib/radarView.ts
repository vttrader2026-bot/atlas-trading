// RADAR-VIEW-v1: pure helpers for the Radar page's category tabs, secondary filters and counts. No data is fetched and no
// screening rule changes here: this only decides WHICH of the rows Radar already has are shown.
import type { RadarRow, RadarTag } from "@/lib/radar";

export type RadarTab = "all" | "breakout" | "highVolume" | "pullback" | "unusual";
export type VsBtcFilter = "out" | "under" | null;
export type RadarFilters = { vsBtc: VsBtcFilter; nearLow: boolean };

export const TABS: { key: RadarTab; labelKey: string }[] = [
  { key: "all", labelKey: "radar.filterAll" },
  { key: "breakout", labelKey: "radar.filterBreakout" },
  { key: "highVolume", labelKey: "radar.filterVolume" },
  { key: "pullback", labelKey: "radar.filterPullback" },
  { key: "unusual", labelKey: "radarUi.unusual" },
];

/** Tags shown on a card, in priority order, at most two. */
export const CARD_TAG_ORDER: RadarTag[] = ["breakout", "pullback", "unusual", "highVolume"];
export function cardTags(row: Pick<RadarRow, "tags">, max = 2): RadarTag[] {
  return CARD_TAG_ORDER.filter((t) => row.tags.includes(t)).slice(0, max);
}

/** The secondary filters narrow a category; they never change which rows belong to it. */
export function passesFilters(row: RadarRow, f: RadarFilters): boolean {
  if (f.vsBtc === "out" && !row.tags.includes("outperformBtc")) return false;
  if (f.vsBtc === "under" && !row.tags.includes("underperformBtc")) return false;
  if (f.nearLow && !row.tags.includes("nearLow")) return false;
  return true;
}

export function inTab(row: RadarRow, tab: RadarTab): boolean {
  return tab === "all" ? true : row.tags.includes(tab);
}

/** Rows for a tab with the secondary filters applied (order untouched; sorting is done by the caller). */
export function applyView(rows: RadarRow[], tab: RadarTab, f: RadarFilters): RadarRow[] {
  return rows.filter((r) => inTab(r, tab) && passesFilters(r, f));
}

/** Count per tab, with the active secondary filters applied, so every number matches what the tab will show. */
export function tabCounts(rows: RadarRow[], f: RadarFilters): Record<RadarTab, number> {
  const out: Record<RadarTab, number> = { all: 0, breakout: 0, highVolume: 0, pullback: 0, unusual: 0 };
  for (const r of rows) {
    if (!passesFilters(r, f)) continue;
    out.all++;
    for (const t of TABS) if (t.key !== "all" && r.tags.includes(t.key)) out[t.key]++;
  }
  return out;
}

/** 1-based rank of each symbol by 24h quote volume (rank 1 = highest) among the rows given. */
export function volumeRanks(rows: RadarRow[]): Map<string, number> {
  const sorted = [...rows].sort((a, b) => b.volume - a.volume);
  const m = new Map<string, number>();
  sorted.forEach((r, i) => m.set(r.ticker.symbol, i + 1));
  return m;
}
