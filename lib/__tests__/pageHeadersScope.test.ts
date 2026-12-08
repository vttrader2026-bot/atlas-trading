// HEADERS-v2: Homepage hero text, Arabic/French terminology fixes, Analyzer limit wording, sign-in/up left to Clerk.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { loadDict, makeT, lookup } from "@/lib/i18n/loader";
import { headersExtraEn } from "@/lib/i18n/parts/headersExtra.en";
import { headersExtraAr } from "@/lib/i18n/parts/headersExtra.ar";
import { headersExtraFr } from "@/lib/i18n/parts/headersExtra.fr";
import { PLAN_LIMITS } from "@/lib/entitlementConfig";
import { DAILY_ANALYZE_LIMIT } from "@/lib/usageLimit";
import type { Dict } from "@/lib/i18n/types";

const read = (f: string) => readFileSync(f, "utf8");
const langs = ["en", "ar", "fr"] as const;
const extra = { en: headersExtraEn, ar: headersExtraAr, fr: headersExtraFr } as const;
const flat = (d: Dict, p = ""): string[] => Object.entries(d).flatMap(([k, v]) => (typeof v === "string" ? [p + k] : flat(v as Dict, `${p}${k}.`))).sort();
const ph = (s: unknown) => (String(s).match(/\{[a-z]+\}/g) ?? []).sort().join();
const tFor = async (l: (typeof langs)[number]) => makeT(await loadDict(l), l);

describe("the three languages carry the same keys and placeholders", () => {
  it("headersExtra: same keys, same placeholders as English where the key exists in English", () => {
    for (const k of flat(headersExtraEn)) { expect(lookup(headersExtraAr, k), k).toBeTruthy(); expect(lookup(headersExtraFr, k), k).toBeTruthy(); expect(ph(lookup(headersExtraAr, k)), k).toBe(ph(lookup(headersExtraEn, k))); expect(ph(lookup(headersExtraFr, k)), k).toBe(ph(lookup(headersExtraEn, k))); }
  });
});

describe("Homepage hero", () => {
  it("keeps its own layout: still a hand-written h1 with the three lines, only the description is rewritten", () => {
    const s = read("app/page.tsx");
    expect(s).toMatch(/<h1[\s\S]*home\.heroLine1[\s\S]*home\.heroLine2[\s\S]*home\.heroLine3[\s\S]*<\/h1>/);
    expect(s).not.toContain("PageHeader");
    expect(s).toContain("text-base sm:text-lg");
  });
  it("description is short, plain, Spot-only and invents nothing new, in every language", async () => {
    for (const l of langs) {
      const t = await tFor(l); const body = t("home.heroBody");
      expect(body.length, l).toBeLessThan(260);
      expect(body, l).not.toMatch(/guarantee|garanti|ضمان|profit|ربح/i);
    }
    expect((await tFor("en"))("home.heroBody")).toMatch(/Spot/); expect((await tFor("ar"))("home.heroBody")).toContain("التداول الفوري (Spot)"); expect((await tFor("fr"))("home.heroBody")).toMatch(/Spot/);
  });
  it("hero lines and the ELITE page are not edited by this package", () => {
    for (const l of langs) expect(lookup(extra[l], "home.heroLine1")).toBeUndefined();
    expect(JSON.stringify(headersExtraEn) + JSON.stringify(headersExtraAr) + JSON.stringify(headersExtraFr)).not.toMatch(/elite(Section|Page|Plans)|eliteMembership/);
  });
});

describe("Arabic and French terminology", () => {
  it("the homepage promo no longer says 'إعدادات سبوت'; it says trade opportunities and 'التداول الفوري (Spot)'", async () => {
    const t = await tFor("ar");
    const all = ["title", "body", "cta", "sampleTag"].map((k) => t(`home.spotPromo.${k}`)).join(" | ");
    expect(all).not.toMatch(/إعداد|سبوت/); expect(all).toContain("فرص"); expect(all).toContain("(Spot)");
  });
  it("Journal, Trade Plan and Radar placeholders use 'فرصة التداول', not 'الإعداد'", async () => {
    const t = await tFor("ar");
    for (const k of ["journal.phNotes", "journal.notesPlaceholder", "tradePlan.reasoningPlaceholder", "radar.setupHeader"]) { expect(t(k), k).not.toMatch(/الإعداد|إعداد/); expect(t(k), k).toContain("فرص"); }
  });
  it("no Arabic user-facing text in the new parts uses إعداد/إعدادات/سبوت for a trade", () => {
    expect(JSON.stringify(headersExtraAr)).not.toMatch(/إعداد|سبوت/);
  });
  it("French avoids 'configuration' for a trade idea in the new parts", () => {
    expect(JSON.stringify(headersExtraFr)).not.toMatch(/[Cc]onfiguration/);
  });
});

describe("Analyzer limit wording", () => {
  it("the numbers come from the entitlement configuration, not from text, and are correct today", () => {
    expect(PLAN_LIMITS.free.analyzerPerDay).toBe(3); expect(PLAN_LIMITS.elite.analyzerPerDay).toBe(20);
    expect(DAILY_ANALYZE_LIMIT).toBe(PLAN_LIMITS.free.analyzerPerDay);
    const s = read("app/analyzer/page.tsx"); expect(s).toContain("PLAN_LIMITS.free.analyzerPerDay"); expect(s).toContain("PLAN_LIMITS.elite.analyzerPerDay");
    expect(read("lib/usageLimit.ts")).not.toMatch(/DAILY_ANALYZE_LIMIT = \d/);
  });
  it("the three languages use {free} / {elite} placeholders and no typed-in number", () => {
    for (const l of langs) {
      expect(lookup(extra[l], "analyzer.valueProp"), l).toContain("{free}"); expect(lookup(extra[l], "analyzer.valueProp"), l).not.toMatch(/\d/);
      expect(lookup(extra[l], "analyzer.limitUpgradeBody"), l).toContain("{free}"); expect(lookup(extra[l], "analyzer.limitUpgradeBody"), l).toContain("{elite}");
      expect(lookup(extra[l], "analyzer.limitUpgradeBody"), l).not.toMatch(/\d/);
    }
  });
  it("limits, enforcement and plan logic are untouched: the config and plan files are not part of this package", () => {
    expect(read("lib/entitlementConfig.ts")).toContain("free: { analyzerPerDay: 3,"); expect(read("lib/plan.ts")).toContain("PLAN_LIMITS.free.analyzerPerDay");
  });
});

describe("authentication pages and the video watch page", () => {
  it("sign-in and sign-up still render only Clerk's own form (no auth behaviour changed)", () => {
    expect(read("app/sign-in/[[...sign-in]]/page.tsx")).toMatch(/<SignIn \/>/); expect(read("app/sign-up/[[...sign-up]]/page.tsx")).toMatch(/<SignUp \/>/);
  });
  it("the video watch page keeps its own h1 (the video's own title); it has no fixed header text", () => {
    const s = read("components/videos/VideoWatch.tsx"); expect(s).toMatch(/<h1[^>]*>\{title\}<\/h1>/); expect(s).not.toContain("PageHeader");
  });
});
