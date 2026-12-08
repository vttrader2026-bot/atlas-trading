import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import PageHeader from "@/components/ui/PageHeader";
import SectionHeading from "@/components/ui/SectionHeading";
import { headersEn } from "@/lib/i18n/parts/headers.en";
import { headersAr, headersArNav, headersArTerms } from "@/lib/i18n/parts/headers.ar";
import { headersFr } from "@/lib/i18n/parts/headers.fr";
import { loadDict, makeT, mergeDict, englishDict, getLoadedDict } from "@/lib/i18n/loader";
import { dictionaries } from "@/lib/i18nDictionaries";
import type { Dict } from "@/lib/i18n/types";

const read = (f: string) => readFileSync(f, "utf8");
const flat = (d: Dict, p = ""): Record<string, string> =>
  Object.entries(d).reduce<Record<string, string>>((o, [k, v]) => (typeof v === "string" ? { ...o, [p + k]: v } : { ...o, ...flat(v, `${p}${k}.`) }), {});
const ph = (s: string) => (s.match(/\{[a-zA-Z]+\}/g) ?? []).sort().join();

describe("PageHeader", () => {
  it("renders eyebrow, one h1, description, meta, actions and note in separate slots", () => {
    const h = renderToStaticMarkup(createElement(PageHeader, { eyebrow: "EYE", title: "Title", description: "Desc", meta: createElement("span", null, "META"), actions: createElement("button", null, "ACT"), note: "NOTE" }));
    expect(h.match(/<h1/g)).toHaveLength(1);
    expect(h).toContain("EYE"); expect(h).toContain("META"); expect(h).toContain("ACT");
    expect(h).toContain('role="note"');
    const order = ["EYE", "Title", "Desc", "ACT", "META", "NOTE"].map((s) => h.indexOf(s));
    expect(order).toEqual([...order].sort((a, b) => a - b));
    expect(h).not.toMatch(/<h1[^>]*>[^<]*(META|NOTE)/);
  });
  it("omits empty slots and supports a screen-reader-only header", () => {
    const h = renderToStaticMarkup(createElement(PageHeader, { title: "T" }));
    expect(h).not.toContain("role=\"note\""); expect(h).not.toContain("<p");
    expect(renderToStaticMarkup(createElement(PageHeader, { title: "T", srOnly: true }))).toContain("sr-only");
  });
  it("uses logical spacing only (RTL-safe) and one title size", () => {
    const src = read("components/ui/PageHeader.tsx");
    expect(src).not.toMatch(/\b(?:ml|mr|pl|pr|text-left|text-right|border-l|border-r|left|right)-/);
    expect(src).toContain("text-3xl"); expect(src).toContain("sm:text-4xl");
    expect(src).not.toMatch(/animate|transition|motion/);
  });
});

describe("SectionHeading (foundation only)", () => {
  it("renders an h2 by default, an h3 on request, with an optional description", () => {
    expect(renderToStaticMarkup(createElement(SectionHeading, { title: "A", description: "B" }))).toMatch(/<h2[^>]*>A<\/h2><p[^>]*>B<\/p>/);
    expect(renderToStaticMarkup(createElement(SectionHeading, { title: "A", as: "h3" }))).toContain("<h3");
  });
  it("is not used by any page yet (section migration is a later phase)", () => {
    for (const f of ["app/trade-plan/page.tsx", "app/analyzer/page.tsx", "app/journal/page.tsx", "app/radar/page.tsx", "app/account/page.tsx"]) expect(read(f)).not.toContain("SectionHeading");
  });
});

describe("pages use PageHeader", () => {
  const pages = [
    "app/ticker/page.tsx", "app/watchlist/page.tsx", "app/risk/page.tsx", "app/analyzer/page.tsx", "app/trade-plan/page.tsx", "app/journal/page.tsx",
    "app/radar/page.tsx", "app/investor/page.tsx", "app/trade-feed/page.tsx", "app/account/page.tsx", "components/performance/PerformanceView.tsx",
    "app/market-intelligence/page.tsx", "components/academy/AcademyIndex.tsx", "components/videos/VideoLibrary.tsx", "app/workflow/page.tsx",
    "components/academy/LessonView.tsx", "components/charts/ChartWorkspace.tsx", "components/admin/AdminDashboard.tsx", "app/share/page.tsx",
  ];
  for (const f of pages) it(`${f}: PageHeader, no hand-written h1`, () => {
    const s = read(f);
    expect(s).toContain("<PageHeader");
    expect(s).not.toMatch(/<h1[\s>]/);
  });
  it("Charts keeps its h1 for screen readers only", () => expect(read("components/charts/ChartWorkspace.tsx")).toMatch(/<PageHeader srOnly/));
  it("Home, ELITE and the video player page keep their specialised heroes (their copy is not changed here)", () => {
    for (const f of ["app/page.tsx", "app/elite/page.tsx", "components/videos/VideoWatch.tsx"]) expect(read(f)).toMatch(/<h1[\s>]/);
  });
  it("metadata, counters and disclaimers are not inside titles: ticker count, trade plan chips, analyzer limit pill sit in meta", () => {
    expect(read("app/ticker/page.tsx")).toMatch(/meta=\{<span>\{tickers\.length/);
    expect(read("app/trade-plan/page.tsx")).toMatch(/meta=\{[\s\S]*tradePlan\.draftChip/);
    expect(read("app/analyzer/page.tsx")).toMatch(/meta=\{[\s\S]*analyzer\.valueProp[\s\S]*note=\{t\("analyzer\.note"\)\}/);
    expect(read("app/investor/page.tsx")).toContain('note={t("investor.disclaimer")}');
    expect(read("components/performance/PerformanceView.tsx")).toContain('note={t("perf.scope")}');
    expect(read("app/market-intelligence/page.tsx")).toContain('note={tr("disclaimer")}');
  });
  it("Radar describes both markets", () => {
    const s = read("app/radar/page.tsx");
    expect(s).toContain('description={t("radar.subtitleBStocks")}'); expect(s).toContain('description={t("radar.subtitle")}');
  });
});

describe("header copy: EN / AR / FR", () => {
  const en = flat(headersEn), ar = flat(headersAr), fr = flat(headersFr);
  it("has the same keys with the same placeholders, every text non-empty", () => {
    expect(Object.keys(fr).sort()).toEqual(Object.keys(en).sort());
    const arPage = Object.keys(ar).filter((k) => k in en).sort();
    for (const k of Object.keys(en)) { if (k.startsWith("charts.")) continue; expect(ar[k], k).toBeTruthy(); expect(fr[k], k).toBeTruthy(); expect(ph(ar[k]), k).toBe(ph(en[k])); expect(ph(fr[k]), k).toBe(ph(en[k])); }
    expect(arPage.length).toBeGreaterThan(10);
  });
  it("descriptions are short (one or two sentences, under 175 characters)", () => {
    for (const [name, d] of [["en", en], ["ar", ar], ["fr", fr]] as const) for (const [k, v] of Object.entries(d)) if (k.endsWith(".subtitle")) expect(v.length, `${name} ${k}`).toBeLessThan(175);
  });
  it("Spot-only and not-financial-advice wording is kept", () => {
    expect(en["tradePlan.subtitle"]).toMatch(/Spot only/); expect(fr["tradePlan.subtitle"]).toMatch(/Spot uniquement/); expect(ar["tradePlan.subtitle"]).toContain("الفوري (Spot) فقط");
    expect(en["analyzer.note"]).toMatch(/not financial advice/); expect(fr["analyzer.note"]).toMatch(/pas un conseil financier/); expect(ar["analyzer.note"]).toContain("ليست نصيحة مالية");
    expect(en["tradeFeed.note"]).toMatch(/Not financial advice/); expect(fr["tradeFeed.note"]).toMatch(/Pas un conseil financier/); expect(ar["tradeFeed.note"]).toContain("ليست نصيحة مالية");
  });
  it("Arabic: 'التداول الفوري (Spot)' on first mention, 'فرص التداول' for trade setups, no transliterated 'سبوت' in headers", () => {
    expect(ar["analyzer.subtitle"]).toContain("الفوري (Spot)");
    expect(ar["radar.subtitle"]).toContain("الفوري (Spot)");
    expect(ar["tradeFeed.subtitle"]).toContain("فرص التداول");
    for (const v of Object.values(ar)) expect(v).not.toMatch(/سبوت|إعدادات صفقات|إعداد صفقة/);
    const terms = flat(headersArTerms);
    for (const v of Object.values(terms)) expect(v).not.toMatch(/إعداد/);
    expect(terms["account.cardTitle"]).toBe("لا تفوّت أي فرصة تداول");
    expect(flat(headersArNav)["nav.academy"]).toBe("الأكاديمية");
  });
  it("Academy keeps 'الأكاديمية' as its Arabic name on the page too", () => expect(read("components/academy/AcademyIndex.tsx")).toContain('ar: "الأكاديمية"'));
  it("navigation labels stay short and page titles are the descriptive names", () => {
    const e = flat(dictionaries.en);
    expect(e["nav.risk"]).toBe("Risk"); expect(en["risk.title"]).toBe("Risk Calculator");
    expect(e["nav.analyzer"]).toBe("Analyzer"); expect(en["analyzer.title"]).toBe("Chart Analyzer");
    expect(e["nav.journal"]).toBe("Journal"); expect(en["journal.title"]).toBe("Trading Journal");
  });
  it("makeT: overrides win, new keys exist, fallbacks still work, dictionaries are not modified", async () => {
    const t = makeT(englishDict, "en");
    expect(t("analyzer.title")).toBe("Chart Analyzer"); expect(t("tradeFeed.note")).toBe("Not financial advice."); expect(t("analyzer.valueProp")).toMatch(/AI analyses/);
    expect(t("no.such.key")).toBe("no.such.key");
    const ard = await loadDict("ar"); const frd = await loadDict("fr");
    expect(ard).toBe(dictionaries.ar); expect(getLoadedDict("fr")).toBe(frd);
    const tar = makeT(ard, "ar"), tfr = makeT(frd, "fr");
    expect(tar("tradeFeed.subtitle")).toContain("فرص التداول"); expect(tar("nav.academy")).toBe("الأكاديمية"); expect(tar("account.cardTitle")).toBe("لا تفوّت أي فرصة تداول");
    expect(tfr("risk.title")).toBe("Calculateur de risque"); expect(tfr("analyzer.note")).toMatch(/conseil financier/);
    expect(flat(dictionaries.ar)["nav.academy"]).toBe("تعلّم"); // the stored dictionary is untouched
    expect(mergeDict({ a: { b: "1", c: "2" } }, { a: { c: "3" } })).toEqual({ a: { b: "1", c: "3" } });
  });
});
