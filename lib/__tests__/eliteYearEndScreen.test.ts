// ELITE-YEAR-v1: the ATLAS ELITE year-end offer template of the End Screen Creator (promotional artwork only).
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { ELITE_YEAR, END_TEMPLATES, cleanExpiry, formatExpiry, promoOf, sizeOf, templateOf, type EndSpec } from "@/lib/endScreen";
import type { Lang } from "@/lib/studio";
import { defaultEndState, restoreEnd } from "@/lib/studioRestore";
import { ANNUAL_ORIGINAL_USD, PLAN_PRICES, annualPercentOff, annualSavingsUsd } from "@/lib/elitePricing";
import EndScreenCanvas from "@/components/studio/EndScreenCanvas";

const read = (p: string) => readFileSync(p, "utf8");
const LANGS = ["en", "ar", "fr"] as const;
const strip = (s: string) => s.replace(/[⁦⁩]/g, "");
const t = templateOf("elite-year");
const specFor = (lang: Lang, o: Partial<EndSpec> = {}, expiry = "", w = 1080, h = 1920): EndSpec => ({
  w, h, lang, headline: t.headline[lang], subtitle: t.subtitle[lang], cta: t.cta[lang], url: "atlastrading.app", showLogo: true, showUrl: true,
  ...t.colors, align: "center", headScale: 100, subScale: 100, ctaScale: 100, promo: promoOf(lang, expiry), ...o,
});
const html = (s: EndSpec) => renderToStaticMarkup(createElement(EndScreenCanvas, { spec: s }));

describe("campaign figures", () => {
  it("are 99.99 instead of 180, save 80.01, 44% off, and equal the real annual pricing (so they cannot drift)", () => {
    expect(ELITE_YEAR).toEqual({ price: "99.99", was: "180", save: "80.01", pct: 44 });
    expect(ELITE_YEAR.price).toBe(PLAN_PRICES.year.usd);
    expect(Number(ELITE_YEAR.was)).toBe(ANNUAL_ORIGINAL_USD);
    expect(Number(ELITE_YEAR.save)).toBe(annualSavingsUsd());
    expect(ELITE_YEAR.pct).toBe(annualPercentOff());
  });
  it("the artwork code never touches pricing, payment or membership code", () => {
    for (const f of ["lib/endScreen.ts", "components/studio/EndScreenCanvas.tsx", "components/studio/EndScreenCreator.tsx"]) expect(read(f), f).not.toMatch(/from "[^"]*(elitePricing|payment|membership|elitePromo|entitlement|redis)[^"]*"|fetch\(|\/api\/(payments|elite)/i);
  });
});

describe("template", () => {
  it("is added with id elite-year in EN/AR/FR, the four existing templates stay in front, unchanged", () => {
    expect(END_TEMPLATES.map((x) => x.id)).toEqual(["watch", "visit", "follow", "join", "elite-year"]);
    for (const l of LANGS) for (const f of [t.name, t.headline, t.subtitle, t.cta]) expect(f[l].length).toBeGreaterThan(0);
    expect(t.cta.en).toBe("Subscribe now"); expect(t.headline.en).toBe("ATLAS ELITE Year-End Offer");
    expect(t.subtitle.en).toContain("12-month"); expect(t.subtitle.en).toContain("new and existing members");
    expect(t.colors).toEqual({ bg1: "#031433", bg2: "#0b2a5b", text: "#ffffff", accent: "#e3a23d", ctaText: "#0b0e11" });
    expect(templateOf("watch").colors).toEqual({ bg1: "#0a0d12", bg2: "#1b2431", text: "#f2f4f7", accent: "#e3a23d", ctaText: "#0b0e11" });
    expect(templateOf("visit").headline.en).toBe("Visit Atlas Trading");
  });
  it("badge shows 44% and the 80.01 saving in each language", () => {
    expect(strip(promoOf("en", "").badge)).toBe("44% OFF · Save $80.01");
    expect(strip(promoOf("fr", "").badge)).toContain("44 %"); expect(strip(promoOf("fr", "").badge)).toContain("$80.01");
    expect(strip(promoOf("ar", "").badge)).toContain("44%"); expect(strip(promoOf("ar", "").badge)).toContain("$80.01"); expect(promoOf("ar", "").badge).toMatch(/[؀-ۿ]/);
  });
  it("defaults to the vertical 9:16 canvas", () => {
    expect(defaultEndState().size).toBe("story"); expect(sizeOf(defaultEndState().size, { w: 0, h: 0 })).toEqual({ w: 1080, h: 1920 });
  });
});

describe("rendering", () => {
  for (const l of LANGS) {
    it(`${l}: shows 99.99 as the focus, 180 crossed out, the badge, the CTA and the URL at 1080x1920`, () => {
      const out = html(specFor(l));
      expect(out).toContain("width:1080px"); expect(out).toContain("height:1920px"); expect(out).toContain(`dir="${l === "ar" ? "rtl" : "ltr"}"`);
      expect(out).toMatch(/data-end-price[^>]*>\$99\.99</); expect(out).toMatch(/data-end-was[^>]*>\$180</); expect(out).toContain("line-through");
      const price = Number(out.match(/data-end-price[^>]*font-size:([\d.]+)px/)?.[1]), head = Number(out.match(/<h1[^>]*font-size:([\d.]+)px/)?.[1]);
      expect(price).toBeGreaterThan(head * 3); // the price is by far the largest element
      expect(out).toContain("data-end-badge"); expect(out).toContain(t.cta[l].replace("'", "&#x27;")); expect(out).toContain("atlastrading.app");
    });
  }
  it("keeps prices left-to-right inside the Arabic (RTL) layout", () => {
    const out = html(specFor("ar"));
    expect(out).toMatch(/dir="ltr" data-end-was/); expect(out).toMatch(/dir="ltr" data-end-price/);
    expect(out).toContain("⁦$80.01⁩"); expect(out).toContain("⁦4" + "4%⁩");
  });
  it("is still sized to fit on wide and square canvases (compact scale) and the price stays dominant", () => {
    for (const [w, h] of [[1920, 1080], [1080, 1080], [1080, 1350]] as const) {
      const out = html(specFor("en", {}, "", w, h)); expect(out).toContain(`width:${w}px`); expect(out).toContain("data-end-price");
    }
  });
});

describe("expiry date", () => {
  it("is optional: no line when empty, a line in each language when set, formatted in that language with Western digits", () => {
    expect(promoOf("en", "").expiryLine).toBe(""); expect(html(specFor("en"))).not.toContain("data-end-expiry");
    expect(strip(promoOf("en", "2027-01-15").expiryLine)).toBe("Offer ends: January 15, 2027");
    expect(strip(promoOf("fr", "2027-01-15").expiryLine)).toBe("Offre valable jusqu'au: 15 janvier 2027");
    const ar = strip(promoOf("ar", "2027-01-15").expiryLine); expect(ar).toMatch(/^ينتهي العرض في: /); expect(ar).toContain("2027"); expect(ar).toMatch(/15/);
    expect(html(specFor("en", {}, "2027-01-15"))).toContain("data-end-expiry");
  });
  it("is the exact calendar day, whatever the time zone, and only real dates are accepted", () => {
    expect(formatExpiry("2027-12-31", "en")).toBe("December 31, 2027"); expect(formatExpiry("2028-02-29", "en")).toBe("February 29, 2028");
    for (const bad of ["2027-02-30", "2027-13-01", "15/01/2027", "2027-1-5", "", null, 5, "<script>"]) expect(cleanExpiry(bad)).toBe("");
    expect(cleanExpiry("2027-01-15")).toBe("2027-01-15");
  });
  it("is an editable date field shown only for this template, exported with the project data, and changes no server or payment code", () => {
    const c = read("components/studio/EndScreenCreator.tsx");
    expect(c).toContain('type="date"'); expect(c).toContain('tpl === "elite-year"'); expect(c).toMatch(/getData: \(\) => \(\{[^}]*expiry/); expect(c).toContain("promoOf(lang, expiry)");
  });
});

describe("saving and restoring", () => {
  it("restores the new template with its colors, size and expiry", () => {
    const r = restoreEnd({ tpl: "elite-year", lang: "ar", size: "story", expiry: "2027-01-15", edits: { "elite-year:ar": { h: "عرض", c: "اشترك" } } });
    expect(r.tpl).toBe("elite-year"); expect(r.lang).toBe("ar"); expect(r.expiry).toBe("2027-01-15"); expect(r.colors).toEqual(t.colors); expect(r.size).toBe("story");
    expect(r.edits["elite-year:ar"]).toEqual({ h: "عرض", c: "اشترك" });
  });
  it("an old project (no expiry) still opens, a corrupt expiry is dropped, and the other templates are unaffected", () => {
    expect(restoreEnd({ tpl: "watch", lang: "fr" }).expiry).toBe(""); expect(restoreEnd({ tpl: "elite-year", expiry: "2027-99-99" }).expiry).toBe("");
    expect(restoreEnd({ tpl: "elite-year", expiry: { x: 1 } }).expiry).toBe(""); expect(restoreEnd({ tpl: "bogus" }).tpl).toBe("watch");
    expect(restoreEnd({ tpl: "join" }).colors).toEqual(templateOf("join").colors);
    expect(defaultEndState()).toMatchObject({ tpl: "watch", lang: "en", size: "story", url: "atlastrading.app", expiry: "" });
  });
});

describe("existing end-screen templates are unchanged", () => {
  for (const id of ["watch", "visit", "follow", "join"] as const) {
    it(`${id}: no price block, no expiry line, the original 96px headline`, () => {
      const tt = templateOf(id);
      const out = html({ w: 1080, h: 1920, lang: "en", headline: tt.headline.en, subtitle: tt.subtitle.en, cta: tt.cta.en, url: "atlastrading.app", showLogo: true, showUrl: true, ...tt.colors, align: "center", headScale: 100, subScale: 100, ctaScale: 100 });
      expect(out).not.toMatch(/data-end-(promo|price|was|badge|expiry)/); expect(out).toMatch(/<h1[^>]*font-size:96px/); expect(out).toMatch(/gap:28px/);
      expect(out).toContain(tt.cta.en.replace("'", "&#x27;"));
    });
  }
  it("the Studio page and the saved-project types are unchanged", () => {
    const p = read("app/share/page.tsx"); expect(p).toContain("<EndScreenCreator"); expect(p).toContain("<YtThumbCreator"); expect(p).toContain("<StudioCanvas");
    expect(read("lib/studioProjects.ts")).toContain('PROJECT_TYPES: ProjectType[] = ["phone", "end", "thumb"]');
  });
});
