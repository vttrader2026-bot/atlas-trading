// ELITE-COMPARE-v1: the Free and ELITE cards on /elite, the corrected Analyzer wording, and the /elite links in the plan-limit messages.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { fr } from "@/lib/i18n/fr";
import { eliteCompareEn } from "@/lib/i18n/parts/eliteCompare.en";
import { eliteCompareAr } from "@/lib/i18n/parts/eliteCompare.ar";
import { eliteCompareFr } from "@/lib/i18n/parts/eliteCompare.fr";
import { PLAN_LIMITS } from "@/lib/entitlementConfig";
import UpgradeText from "@/components/UpgradeText";

const read = (p: string) => readFileSync(p, "utf8");
const page = read("app/elite/page.tsx");
const LANGS = { en: eliteCompareEn, ar: eliteCompareAr, fr: eliteCompareFr } as unknown as Record<"en" | "ar" | "fr", Record<string, string>>;
const EN = eliteCompareEn as unknown as Record<string, string>;
const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
const analyzerOf = (d: unknown) => (d as { analyzer: { limitReached: string } }).analyzer.limitReached;

describe("copy (EN / AR / FR)", () => {
  it("the three languages have the same keys and the same {placeholders}; nothing is empty", () => {
    const keys = Object.keys(eliteCompareEn).sort();
    expect(keys.length).toBeGreaterThanOrEqual(20);
    for (const [l, d] of Object.entries(LANGS)) {
      expect(Object.keys(d).sort(), l).toEqual(keys);
      for (const k of keys) {
        expect(typeof d[k] === "string" && d[k].trim().length > 0, `${l}.${k}`).toBe(true);
        expect(holes(d[k]), `${l}.${k} placeholders`).toBe(holes(EN[k]));
      }
    }
  });
  it("numbers are never typed into the copy: only the 00:00 UTC reset time contains digits", () => {
    for (const [l, d] of Object.entries(LANGS)) for (const [k, v] of Object.entries(d)) expect(v.replace(/00:00/g, ""), `${l}.${k}`).not.toMatch(/\d/);
  });
  it("registered in all three dictionaries", () => {
    for (const [l, dict] of Object.entries({ en, ar, fr })) expect((dict as Record<string, unknown>).eliteCompare, l).toBeTruthy();
  });
  it("says what is verified: previews, full access, alerts, Telegram, Institutional Radar needs an account", () => {
    const e = eliteCompareEn;
    expect(e.freeSignals).toMatch(/Free signals/); expect(e.freeSignals).toMatch(/locked previews of open ELITE signals/);
    // INVEST-HIDE-v1: the idea copy is kept in the dictionaries for a later restore, but the page no longer shows it (investmentHidden.test.ts).
    expect(e.freeIdeas).toMatch(/locked previews of ELITE ideas/);
    expect(e.spot).toMatch(/full access to open ELITE signals/); expect(e.ideas).toMatch(/full access to ELITE ideas/);
    expect(e.alerts).toMatch(/TP, SL and closure/); expect(e.alerts).toMatch(/Free signals/); expect(e.freeAlerts).toMatch(/Free signals/);
    expect(e.telegram).toMatch(/exclusive to ELITE/);
    for (const w of ["market analysis", "crypto news", "trading opportunities", "market developments", "Atlas updates", "private Telegram group"]) expect(e.updates).toContain(w);
    for (const k of ["plans", "confirm", "track", "manage"]) expect(e[k].length).toBeGreaterThan(10);
    expect(e.freeTools).toMatch(/Trading Journal, Risk Calculator and Market Radar/);
    expect(e.freeInstitutional).toMatch(/free account required/);
    // no futures or short-selling
    for (const d of Object.values(LANGS)) for (const v of Object.values(d)) expect(v).not.toMatch(/futures|short[- ]sell|leverage/i);
  });
});

describe("limits come from configuration", () => {
  it("the page fills every number from PLAN_LIMITS (Free and ELITE) and types none", () => {
    for (const p of ["free", "elite"] as const) for (const k of ["analyzerPerDay", "watchlistItems", "activeTradePlans", "activeDcaPlans"]) {
      expect(page, `${p}.${k}`).toContain(`PLAN_LIMITS.${p}.${k}`);
    }
    expect(page).not.toMatch(/\$14\.99|\$99\.99|\$180\b/);
    const cards = page.slice(page.indexOf('grid sm:grid-cols-[1fr_1.4fr]'), page.indexOf('max-w-2xl mx-auto'));
    expect(cards).not.toMatch(/>\s*\d+\s*</);
    expect(cards).not.toMatch(/"\d+"/);
  });
  it("the confirmed limits are unchanged (protected configuration)", () => {
    expect(PLAN_LIMITS.free).toEqual({ analyzerPerDay: 3, watchlistItems: 5, activeTradePlans: 5, activeDcaPlans: 2 });
    expect(PLAN_LIMITS.elite).toEqual({ analyzerPerDay: 20, watchlistItems: 50, activeTradePlans: 50, activeDcaPlans: 20 });
  });
  it("keeps the two-card layout, Elite Record, the phone demo and the subscribe/payment section", () => {
    expect(page).toMatch(/card card-accent p-5 text-start ring-1 ring-gold/);
    expect(page).toMatch(/<ElitePhone \/>/);
    expect(page).toMatch(/EliteRecord/);
    expect(page).toMatch(/id="subscribe"/);
    expect(page).toMatch(/elitePay\.chooseMembership/);
    expect(page).not.toMatch(/<table/);
    expect(page).not.toMatch(/sticky/);
  });
  it("RTL: card lists use logical padding (ps-5), not left padding", () => {
    const cards = page.slice(page.indexOf('grid sm:grid-cols-[1fr_1.4fr]'), page.indexOf('max-w-2xl mx-auto'));
    expect(cards).toMatch(/ps-5/); expect(cards).not.toMatch(/\bpl-|\bml-|text-right|list-inside/);
  });
});

describe("Analyzer wording", () => {
  it("no longer says the limit is per device; says per signed-in account and 00:00 UTC", () => {
    for (const [l, dict] of Object.entries({ en, ar, fr })) {
      const s = analyzerOf(dict);
      expect(s, l).not.toMatch(/on this device|sur cet appareil|على هذا الجهاز/);
      expect(s, l).toMatch(/00:00/);
      expect(s, l).not.toMatch(/\b3\b/); // the allowance is not typed here; the upgrade box beside it shows the numbers
    }
    expect(analyzerOf(en)).toMatch(/per signed-in account, not per device/);
    expect(analyzerOf(ar)).toMatch(/لكل حساب مسجَّل الدخول وليس لكل جهاز/);
    expect(analyzerOf(fr)).toMatch(/par compte connecté, et non par appareil/);
  });
});

describe("upgrade links on limit messages", () => {
  const html = (text: string, pitch: string) => renderToStaticMarkup(createElement(UpgradeText, { text, pitch }));
  it("turns the ELITE sentence into the gold underlined /elite link (the Watchlist style)", () => {
    const pitch = "ATLAS ELITE allows up to 50 active plans.";
    const out = html(`You have reached your limit of 5 active plans. ${pitch}`, pitch);
    expect(out).toContain('href="/elite"');
    expect(out).toContain('class="text-gold underline"');
    expect(out).toContain(`>${pitch}</a>`);
    expect(out.startsWith("You have reached your limit")).toBe(true);
  });
  it("shows plain text, no link, when there is no ELITE sentence (ELITE members, or already at the top limit)", () => {
    expect(html("You have reached your limit of 50 active plans.", "")).not.toContain("<a");
    expect(html("Some other message", "ATLAS ELITE allows up to 50 active plans.")).not.toContain("<a");
  });
  it("Trade Plan, Account and DCA limit messages use it with the existing ELITE sentences and limits from configuration", () => {
    const tp = read("app/trade-plan/page.tsx"), ac = read("app/account/page.tsx"), dca = read("components/investor/Dca.tsx");
    for (const src of [tp, ac, dca]) expect(src).toMatch(/import UpgradeText from "@\/components\/UpgradeText"/);
    expect(tp).toMatch(/<UpgradeText text=\{accountMsg\} pitch=\{t\("planLimits\.limitElite"\)[\s\S]*?PLAN_LIMITS\.elite\.activeTradePlans/);
    expect(ac).toMatch(/<UpgradeText text=\{limitText\(planLimit\)\} pitch=\{elitePitch\}/);
    expect(ac).toMatch(/<UpgradeText text=\{planMsg\} pitch=\{elitePitch\}/);
    expect(dca).toMatch(/<UpgradeText text=/);
    expect(dca).toMatch(/dcaLimits\.limitElite/);
  });
  it("each language already has the ELITE sentence the link uses", () => {
    for (const [l, d] of Object.entries({ en, ar, fr })) {
      expect((d as never as Record<string, Record<string, string>>).planLimits.limitElite, `${l} planLimits`).toContain("{n}");
      expect((d as never as Record<string, Record<string, string>>).dcaLimits.limitElite, `${l} dcaLimits`).toContain("{max}");
    }
  });
});

describe("protected systems are untouched by this feature", () => {
  it("no entitlement, payment, promo, announcement or membership-status file mentions the comparison", () => {
    for (const f of ["lib/entitlementConfig.ts", "lib/entitlementRules.ts", "lib/entitlements.ts", "lib/plan.ts", "lib/elitePricing.ts", "lib/elitePromoStore.ts", "app/api/payments/route.ts", "lib/announcements.ts", "components/MembershipBadge.tsx"]) {
      expect(read(f), f).not.toMatch(/eliteCompare|UpgradeText/);
    }
  });
});
