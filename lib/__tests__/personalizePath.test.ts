// PERSONALIZE-STAGE1-v1: what the final Personalize screen ACTUALLY shows, for every experience x interest x language.
// These tests render the real popup view and read the links and text out of the markup; the expected lists are written out by hand
// (not taken from the engine), so a change that makes Beginner and Trader look the same again fails here.
import { existsSync, readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { WelcomeView } from "../../components/WelcomePopup";
import { lessons } from "@/lib/academy-content";
import { WORKFLOW_STEPS } from "@/lib/atlasGuide";
import { EXPERIENCES, INTERESTS, type Experience, type Interest } from "@/lib/interest";
import { PATH_DESCRIPTION, PATH_HEADING, PATH_LABELS } from "@/lib/personalizeCopy";
import type { Video } from "@/lib/videos";

type Lang = "en" | "ar" | "fr";
const LANGS: Lang[] = ["en", "ar", "fr"];
const read = (p: string) => readFileSync(p, "utf8");
const show = (experience: Experience | null, interest: Interest, lang: Lang = "en", videos: Video[] = []) =>
  renderToStaticMarkup(createElement(WelcomeView, { lang, t: (k) => `«${k}»`, selected: interest, experience, step: "done", onChoose() {}, onLater() {}, onDone() {}, videos }));
const hrefs = (html: string) => [...html.matchAll(/href="([^"]+)"/g)].map((m) => m[1].replace(/&amp;/g, "&"));
const text = (html: string) => html.replace(/<[^>]+>/g, " ").replace(/&#x27;/g, "'").replace(/&amp;/g, "&").replace(/\s+/g, " ");
const SHOWN = (e: Experience, i: Interest) => hrefs(show(e, i));

// What a visitor must be offered, in the order it appears on screen (hand-written from the approved plan and the Academy data).
const EXPECTED: Record<Experience, Record<Interest, string[]>> = {
  beginner: {
    spot: ["/academy/what-is-crypto", "/academy/reading-candlesticks", "/academy/risk-percentage", "/radar", "/analyzer", "/trade-plan", "/workflow#step-discover"],
    invest: ["/academy/investing-vs-trading", "/academy/what-is-crypto", "/market-intelligence", "/investor", "/workflow#step-discover"],
    learn: ["/academy/what-is-crypto", "/academy/investing-vs-trading", "/academy/reading-candlesticks", "/academy/trend-direction", "/workflow#step-discover", "/academy", "/videos"],
    explore: ["/academy/what-is-crypto", "/workflow#step-discover", "/academy"],
  },
  trader: {
    spot: ["/analyzer", "/radar", "/trade-plan", "/risk", "/academy/breakout-retest", "/analyzer", "/academy/relative-strength-btc", "/radar", "/academy/position-sizing", "/risk", "/workflow#step-analyze"],
    // each advanced lesson is followed by the tool the Academy itself links it to (investing-vs-trading -> Journal, relative-strength-btc -> Radar)
    invest: ["/market-intelligence", "/investor", "/academy/investing-vs-trading", "/journal", "/academy/relative-strength-btc", "/radar", "/workflow#step-discover"],
    learn: ["/academy/breakout-retest", "/analyzer", "/academy/stop-loss", "/risk", "/academy/trade-plan-checklist", "/trade-plan", "/workflow#step-analyze", "/academy", "/videos"],
    explore: ["/radar", "/analyzer", "/workflow"],
  },
};

describe("what is displayed for every experience x interest", () => {
  for (const e of EXPERIENCES) for (const i of INTERESTS) {
    it(`${e} + ${i}: exactly the expected links, in order`, () => {
      expect(SHOWN(e, i)).toEqual(EXPECTED[e][i]);
    });
  }
  it("Beginner and Trader never look the same: for every interest the links, the heading and the description differ", () => {
    for (const i of INTERESTS) {
      expect(SHOWN("beginner", i), i).not.toEqual(SHOWN("trader", i));
      expect(show("beginner", i)).not.toEqual(show("trader", i));
      for (const lang of LANGS) {
        const b = text(show("beginner", i, lang)), t = text(show("trader", i, lang));
        expect(b).toContain(PATH_HEADING.beginner[lang]); expect(t).toContain(PATH_HEADING.trader[lang]);
        expect(b).toContain(PATH_DESCRIPTION.beginner[i][lang].replace(/'/g, "'")); expect(t).toContain(PATH_DESCRIPTION.trader[i][lang].replace(/'/g, "'"));
        expect(b).not.toContain(PATH_HEADING.trader[lang]); expect(t).not.toContain(PATH_HEADING.beginner[lang]);
      }
    }
  });
  it("beginners are led by foundational lessons and the guided steps; traders by tools and the direct Workflow", () => {
    for (const i of ["spot", "invest"] as const) {
      const b = show("beginner", i), t = show("trader", i);
      expect(b.indexOf('data-path-block="lessons"')).toBeGreaterThan(-1); expect(b.indexOf('data-path-block="lessons"')).toBeLessThan(b.indexOf('data-path-block="tools"'));
      expect(t.indexOf('data-path-block="tools"')).toBeGreaterThan(-1); expect(t.indexOf('data-path-block="tools"')).toBeLessThan(t.indexOf('data-path-block="lessons"'));
      expect(text(b)).toContain(PATH_LABELS.basics.en); expect(text(b)).toContain(PATH_LABELS.guided.en); expect(text(b)).not.toContain(PATH_LABELS.direct.en);
      expect(text(t)).toContain(PATH_LABELS.openTools.en); expect(text(t)).toContain(PATH_LABELS.sharpen.en); expect(text(t)).toContain(PATH_LABELS.direct.en); expect(text(t)).not.toContain(PATH_LABELS.guided.en);
    }
    // the highlighted "start here" card: a lesson for beginners, a tool for traders (Learning: a lesson for both)
    expect(show("beginner", "spot")).toMatch(/data-welcome-primary[^]*?\/academy\/what-is-crypto/);
    expect(show("trader", "spot")).toMatch(/data-welcome-primary[^]*?href="\/analyzer"/);
    expect(show("trader", "learn")).toMatch(/data-welcome-primary[^]*?\/academy\/breakout-retest/);
  });
  it("beginners get foundational lessons, traders the advanced ones, and a trader's lessons each point to their tool", () => {
    const basics = new Set(lessons.filter((l) => l.section === "basics").map((l) => l.slug));
    const shownLessons = (e: Experience, i: Interest) => SHOWN(e, i).filter((h) => h.startsWith("/academy/")).map((h) => h.slice("/academy/".length));
    for (const i of ["spot", "learn"] as const) {
      const b = shownLessons("beginner", i), t = shownLessons("trader", i);
      expect(b.some((s) => basics.has(s))).toBe(true); expect(t.some((s) => basics.has(s))).toBe(false);
      expect(t.every((s) => ["technical", "risk", "habits"].includes(lessons.find((l) => l.slug === s)!.section))).toBe(true);
    }
    for (const i of ["spot", "learn"] as const) expect((show("trader", i).match(/data-lesson-tool/g) ?? []).length).toBe(3);
    expect(show("beginner", "spot")).not.toContain("data-lesson-tool");
    expect((show("trader", "invest").match(/data-lesson-tool/g) ?? []).length).toBe(2);
  });
  it("Explore Everything keeps the normal experience with no tool pushed on beginners, and direct tools for traders", () => {
    expect(SHOWN("beginner", "explore").some((h) => ["/radar", "/analyzer", "/risk"].includes(h))).toBe(false);
    expect(SHOWN("trader", "explore").slice(0, 2)).toEqual(["/radar", "/analyzer"]);
  });
});

describe("only real content is ever linked", () => {
  const ROUTES = ["/radar", "/analyzer", "/trade-plan", "/risk", "/journal", "/market-intelligence", "/investor", "/academy", "/videos", "/workflow"];
  it("every link is a real page, a real ready Academy lesson, or a real Workflow step", () => {
    for (const e of EXPERIENCES) for (const i of INTERESTS) for (const h of SHOWN(e, i)) {
      if (h.startsWith("/academy/")) { const l = lessons.find((x) => x.slug === h.slice(9)); expect(l, h).toBeTruthy(); expect(l!.ready).toBe(true); continue; }
      const [path, hash] = h.split("#");
      expect(ROUTES, h).toContain(path); expect(existsSync(`app${path}/page.tsx`), h).toBe(true);
      if (hash) expect(WORKFLOW_STEPS.map((s) => `step-${s}`), h).toContain(hash);
    }
    // the Workflow page really has those anchors
    const page = read("app/workflow/page.tsx"); expect(page).toContain("id={`step-${s.key}`}");
  });
  it("every tool and lesson name shown is real text in the page's language (no raw keys, no placeholders)", () => {
    for (const lang of LANGS) for (const e of EXPERIENCES) for (const i of INTERESTS) {
      const out = text(show(e, i, lang));
      expect(out).not.toMatch(/undefined|\[object|\{n\}/);
      for (const l of lessons) if (SHOWN(e, i).includes(`/academy/${l.slug}`)) expect(out, `${lang}:${l.slug}`).toContain(l.title[lang].replace(/'/g, "'"));
    }
  });
});

describe("videos: only published ones, never invented", () => {
  const v = (id: string, o: Partial<Video> = {}): Video => ({ id, title: { en: `Title ${id}`, fr: `Titre ${id}` }, description: { en: "" }, category: null, date: null, publishedAt: 1, ...o });
  const lib: Video[] = [
    v("EDU00000001", { topic: "education", publishedAt: 10 }), v("EDU00000002", { topic: "education", publishedAt: 20 }),
    v("PLATRADAR01", { topic: "platform", tool: "radar", publishedAt: 5 }), v("PLATANALYZE", { topic: "platform", tool: "analyzer", publishedAt: 6 }),
    v("PLATJOURNAL", { topic: "platform", tool: "journal", publishedAt: 50 }),
  ];
  const shownVideo = (e: Experience, i: Interest, list: Video[], lang: Lang = "en") => (show(e, i, lang, list).match(/data-path-video="([^"]+)"/) ?? [])[1] ?? null;
  it("no video appears without a published list, and Explore never shows one", () => {
    for (const e of EXPERIENCES) for (const i of INTERESTS) expect(shownVideo(e, i, [])).toBeNull();
    for (const e of EXPERIENCES) expect(shownVideo(e, "explore", lib)).toBeNull();
  });
  it("beginners are offered crypto education first; traders the Atlas tutorial for their tools", () => {
    expect(shownVideo("beginner", "spot", lib)).toBe("EDU00000002");
    expect(shownVideo("beginner", "learn", lib)).toBe("EDU00000002");
    expect(shownVideo("trader", "spot", lib)).toBe("PLATANALYZE"); // the analyzer comes first in a trader's tool order
    expect(shownVideo("trader", "invest", lib)).toBeNull();        // no Atlas tutorial for Market Pulse / Investor in this list, and traders are not sent to basics
    expect(shownVideo("beginner", "spot", lib)).not.toBe(shownVideo("trader", "spot", lib));
  });
  it("the link is the real /videos/<id> page and the title is in the visitor's language (English fallback)", () => {
    const out = show("beginner", "spot", "en", lib); expect(hrefs(out)).toContain("/videos/EDU00000002"); expect(text(out)).toContain("Watch: Title EDU00000002");
    expect(text(show("beginner", "spot", "en", [])).includes("Watch:")).toBe(false);
    expect(text(show("beginner", "spot", "fr", lib))).toContain("Regarder: Titre EDU00000002");
  });
  it("a video not in the list (a draft, a made-up id) can never be shown", () => {
    const all = SHOWN("beginner", "spot").concat(hrefs(show("beginner", "spot", "en", lib)));
    for (const h of all) if (h.startsWith("/videos/")) expect(lib.map((x) => `/videos/${x.id}`)).toContain(h);
  });
});

describe("unchanged behaviour", () => {
  it("the old screen is kept when the experience is unknown (members who only chose an interest)", () => {
    const spot = show(null, "spot"); expect(spot).not.toContain("data-path=");
    for (const h of ["/analyzer", "/radar", "/trade-plan"]) expect(hrefs(spot)).toContain(h);
    expect(hrefs(show(null, "learn"))).toEqual(["/academy", "/videos"]);
    expect(hrefs(show(null, "explore"))).toEqual([]);
  });
  it("the step-1 and step-2 screens, Back, the language selector and the sign-up link behave as before", () => {
    const base = { lang: "en" as Lang, t: (k: string) => `«${k}»`, selected: null, onChoose() {}, onLater() {}, onDone() {} };
    const step = (o: object) => renderToStaticMarkup(createElement(WelcomeView, { ...base, ...o } as never));
    expect(step({ step: "experience" })).toContain('data-experience="beginner"');
    expect(step({ step: "choose", onPrev() {} })).toContain("data-welcome-prev");
    for (const i of ["Spot Trading", "Long-term Investment", "Learning", "Explore Everything"]) expect(step({ step: "choose" })).toContain(i);
    const done = step({ step: "done", selected: "spot", experience: "trader", onBack() {}, onLang() {}, showSignUp: true });
    for (const s of ["data-welcome-back", "data-welcome-lang", 'href="/sign-up"']) expect(done).toContain(s);
    expect(show("trader", "spot")).not.toContain('href="/sign-up"');
    expect(show("beginner", "spot", "ar")).toContain('dir="rtl"');
  });
  it("the popup loads the published videos only when the final screen opens, changes nothing else, and keeps storage, sync and reopening", () => {
    const c = read("components/WelcomePopup.tsx");
    expect(c).toContain('if (!open || step !== "done" || videosAsked.current) return;'); expect(c).toContain('fetch("/api/home-videos")');
    for (const s of ["saveProfile({ experience: x }", "saveProfile({ interest: i }", "await syncProfile(userId)", "INTEREST_EVENT", '"Escape"', "shouldAutoAsk(profile)"]) expect(c).toContain(s);
    expect(c).not.toMatch(/router\.(push|replace)|redirect\(|entitlement|PLAN_LIMITS|payment|announcement/i);
  });
  it("does not touch account rules, limits, pricing, announcements or the service worker", () => {
    for (const f of ["lib/personalizeCopy.ts", "lib/atlasGuide.ts"]) expect(read(f), f).not.toMatch(/entitlement|PLAN_LIMITS|ELITE_PRICE|payment|announcement|serviceWorker|sw\.js|fetch\(|localStorage/);
  });
});

describe("copy", () => {
  it("every heading, description and label exists, is non-empty, and Arabic and French are really translated", () => {
    for (const lang of LANGS) for (const e of EXPERIENCES) {
      expect(PATH_HEADING[e][lang].trim().length).toBeGreaterThan(3);
      for (const i of INTERESTS) { const d = PATH_DESCRIPTION[e][i][lang]; expect(d.trim().length).toBeGreaterThan(30); if (lang !== "en") expect(d).not.toBe(PATH_DESCRIPTION[e][i].en); }
    }
    for (const [k, l] of Object.entries(PATH_LABELS)) for (const lang of LANGS) { expect(l[lang].trim().length, `${k}:${lang}`).toBeGreaterThan(1); if (lang !== "en") expect(l[lang], k).not.toBe(l.en); }
    expect(/[؀-ۿ]/.test(PATH_HEADING.beginner.ar)).toBe(true);
    const seen = new Set<string>(); for (const e of EXPERIENCES) for (const i of INTERESTS) { const d = PATH_DESCRIPTION[e][i].en; expect(seen.has(d)).toBe(false); seen.add(d); }
  });
});
