import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { emptyDraft, type TradePlanDraft } from "@/lib/tradePlan";
import type { StoredDraft } from "@/lib/tradeDrafts";
import {
  COLLAPSE_AFTER, PANEL_OPEN_KEY, SEARCH_MIN, defaultOpen, filterDrafts, intlLocale, readPanelChoice, relativeTime, summarizeDraft, writePanelChoice,
} from "@/lib/tradeDraftSummary";

const mk = (over: Partial<TradePlanDraft> = {}, name = "", id = "a"): StoredDraft => ({
  id, name, createdAt: 1, updatedAt: 1, plan: { ...emptyDraft, ...over },
});
const mem = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
};

describe("summarizeDraft", () => {
  it("shows risk from computePlan: 1000 USDT, 1% risk -> 1.00% and 10 USDT", () => {
    const s = summarizeDraft(mk({ pair: "BTCUSDT", direction: "Long", entry: "100", invalidation: "95", balance: "1000", riskPct: "1" }));
    expect(s).toMatchObject({ direction: "Long", entry: 100, stop: 95, riskPct: 1, riskUsd: 10 });
  });
  it("uses the same defaults as the form when balance / risk % are absent (1000 and 1%)", () => {
    const s = summarizeDraft(mk({ entry: "50", invalidation: "40" }));
    expect(s.riskPct).toBe(1);
    expect(s.riskUsd).toBe(10);
  });
  it("fixed-USDT sizing reports the real loss at the stop", () => {
    const s = summarizeDraft(mk({ entry: "100", invalidation: "90", balance: "1000", sizeMode: "usdt", sizeValue: "200" }));
    expect(s.riskUsd).toBeCloseTo(20, 8);
    expect(s.riskPct).toBeCloseTo(2, 8);
  });
  it("a position capped to the balance reports the real (lower) loss, not the requested risk", () => {
    const s = summarizeDraft(mk({ entry: "100", invalidation: "99.9", balance: "1000", riskPct: "5" }));
    expect(s.riskUsd).not.toBe(50);
    expect(s.riskUsd).toBeCloseTo(1, 6);
    expect(s.riskPct).toBeCloseTo(0.1, 6);
  });
  it("never invents numbers: empty, invalid or stop above entry give nulls", () => {
    expect(summarizeDraft(mk())).toMatchObject({ entry: null, stop: null, riskPct: null, riskUsd: null });
    expect(summarizeDraft(mk({ entry: "abc", invalidation: "9" }))).toMatchObject({ entry: null, stop: 9, riskPct: null, riskUsd: null });
    expect(summarizeDraft(mk({ entry: "10", invalidation: "20" }))).toMatchObject({ riskPct: null, riskUsd: null });
    expect(summarizeDraft(mk({ entry: "10", invalidation: "5", balance: "x" })).riskUsd).toBeNull();
    expect(summarizeDraft(mk({ entry: "10", invalidation: "5", sizeMode: "usdt", sizeValue: "" })).riskUsd).toBeNull();
  });
  it("direction: Long stays Long, Wait and legacy Short read as Wait", () => {
    expect(summarizeDraft(mk({ direction: "Long" })).direction).toBe("Long");
    expect(summarizeDraft(mk({ direction: "Wait" })).direction).toBe("Wait");
    expect(summarizeDraft(mk({ direction: "Short" })).direction).toBe("Wait");
  });
  it("accepts Arabic-Indic digits like the form does", () => {
    expect(summarizeDraft(mk({ entry: "١٠٠", invalidation: "٩٥" }))).toMatchObject({ entry: 100, stop: 95 });
  });
  it("does not modify the draft", () => {
    const d = mk({ entry: "100", invalidation: "95" });
    const before = JSON.stringify(d);
    summarizeDraft(d);
    expect(JSON.stringify(d)).toBe(before);
  });
});

describe("filterDrafts", () => {
  const list = [
    mk({ pair: "BTC/USDT" }, "Swing plan", "1"),
    mk({ pair: "ETHUSDT" }, "", "2"),
    mk({ pair: "sol/usdt" }, "My Solana idea", "3"),
  ];
  it("blank query returns everything", () => expect(filterDrafts(list, "  ").map((d) => d.id)).toEqual(["1", "2", "3"]));
  it("matches the custom name, case-insensitively", () => expect(filterDrafts(list, "swing").map((d) => d.id)).toEqual(["1"]));
  it("matches the pair with or without the slash", () => {
    expect(filterDrafts(list, "btc").map((d) => d.id)).toEqual(["1"]);
    expect(filterDrafts(list, "BTC/USDT").map((d) => d.id)).toEqual(["1"]);
    expect(filterDrafts(list, "ethusdt").map((d) => d.id)).toEqual(["2"]);
    expect(filterDrafts(list, "usdt").map((d) => d.id)).toEqual(["1", "2", "3"]);
  });
  it("returns nothing for a miss and does not reorder", () => {
    expect(filterDrafts(list, "doge")).toEqual([]);
    expect(filterDrafts(list, "sol").map((d) => d.id)).toEqual(["3"]);
  });
});

describe("relativeTime", () => {
  const NOW = 1_700_000_000_000;
  it("English", () => {
    expect(relativeTime(NOW - 5_000, NOW, "en")).toBe("now");
    expect(relativeTime(NOW - 5 * 60_000, NOW, "en")).toMatch(/5 min/);
    expect(relativeTime(NOW - 2 * 3600_000, NOW, "en")).toMatch(/2 hr/);
    expect(relativeTime(NOW - 3 * 86400_000, NOW, "en")).toMatch(/3 days? ago/);
    expect(relativeTime(NOW - 400 * 86400_000, NOW, "en")).toMatch(/last yr|1 yr/);
  });
  it("future timestamps read as now", () => expect(relativeTime(NOW + 99_000, NOW, "en")).toBe("now"));
  it("French and Arabic (Latin digits)", () => {
    expect(relativeTime(NOW - 2 * 3600_000, NOW, intlLocale("fr"))).toMatch(/2\s?h/);
    const ar = relativeTime(NOW - 2 * 3600_000, NOW, intlLocale("ar"));
    expect(ar.length).toBeGreaterThan(0);
    expect(ar).not.toMatch(/[٠-٩]/);
  });
});

describe("panel open state", () => {
  it("collapsed above 3 drafts, expanded for 0-3", () => {
    expect(COLLAPSE_AFTER).toBe(3);
    for (const n of [0, 1, 3]) expect(defaultOpen(n)).toBe(true);
    for (const n of [4, 50]) expect(defaultOpen(n)).toBe(false);
  });
  it("search threshold is 8", () => expect(SEARCH_MIN).toBe(8));
  it("remembers the manual choice in sessionStorage, and tolerates missing or throwing storage", () => {
    const s = mem();
    expect(readPanelChoice(s)).toBeNull();
    writePanelChoice(true, s);
    expect(s.getItem(PANEL_OPEN_KEY)).toBe("1");
    expect(readPanelChoice(s)).toBe(true);
    writePanelChoice(false, s);
    expect(readPanelChoice(s)).toBe(false);
    s.setItem(PANEL_OPEN_KEY, "junk");
    expect(readPanelChoice(s)).toBeNull();
    const bad = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readPanelChoice(bad)).toBeNull();
    expect(() => writePanelChoice(true, bad)).not.toThrow();
    expect(readPanelChoice(null)).toBeNull();
  });
});

describe("i18n and wiring", () => {
  const keys = ["currentLabel", "entry", "stop", "risk", "more", "search", "noResults"];
  it("the new Drafts labels exist in English, Arabic and French with the same keys, all non-empty", () => {
    const en = readFileSync("lib/i18n/parts/tradeDrafts.en.ts", "utf8");
    for (const lang of ["en", "ar", "fr"]) {
      const src = readFileSync(`lib/i18n/parts/tradeDrafts.${lang}.ts`, "utf8");
      for (const k of keys) expect(src).toMatch(new RegExp(`\\b${k}: "[^"]+"`));
      expect([...src.matchAll(/^\s+(\w+): "/gm)].map((m) => m[1]).sort()).toEqual([...en.matchAll(/^\s+(\w+): "/gm)].map((m) => m[1]).sort());
    }
    expect(readFileSync("lib/i18n/parts/tradeDrafts.ar.ts", "utf8")).toMatch(/[\u0600-\u06FF]/);
    expect(readFileSync("lib/i18n/parts/tradeDrafts.fr.ts", "utf8")).toContain("Rechercher");
  });
  it("the main dictionaries still carry the older Drafts keys the panel uses", () => {
    for (const lang of ["en", "ar", "fr"]) {
      const src = readFileSync(`lib/i18n/${lang}.ts`, "utf8");
      const block = src.slice(src.indexOf("    drafts: {"), src.indexOf("...sigPlan"));
      for (const k of ["title", "new", "open", "rename", "delete", "confirmDelete", "errLimit", "current", "untitled"]) expect(block).toMatch(new RegExp(`\\b${k}:`));
    }
  });
  it("page props are unchanged and storage code is untouched by the panel", () => {
    const panel = readFileSync("components/tradeplan/DraftsPanel.tsx", "utf8");
    for (const p of ["onNew", "onOpen", "onRename", "onDelete", "onDismissError"]) expect(panel).toContain(p);
    expect(panel).not.toMatch(/localStorage|writeStore|readStore|saveActive/);
    expect(panel).toContain("window.confirm(t(\"tradePlan.drafts.confirmDelete\"))");
  });
});
