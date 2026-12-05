// ATLAS-GUIDE-v1: the recommendation engine. Every tool is a real route, every lesson a real ready Academy slug, every label a real
// translation key; videos come only from the list passed in; "learn crypto" and "learn Atlas" stay separate.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { ACADEMY_HREF, TOOLS, VIDEOS_HREF, WORKFLOW_STEPS, isAccountRequired, needsAccount, pickVideos, platformVideoFor, recommend, recommendedLessons, startHere, type Recommendation } from "@/lib/atlasGuide";
import { lessons } from "@/lib/academy-content";
import { EXPERIENCES, INTERESTS } from "@/lib/interest";
import { VIDEO_TOOLS, type Video } from "@/lib/videos";
import { en } from "@/lib/i18n/en";
import { ar } from "@/lib/i18n/ar";
import { fr } from "@/lib/i18n/fr";

const at = (d: unknown, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Record<string, unknown>)[k] : undefined), d);
const routeExists = (href: string) => existsSync(`app${href}/page.tsx`);
const combos = INTERESTS.flatMap((interest) => EXPERIENCES.map((experience) => ({ interest, experience })));

describe("tools", () => {
  it("are exactly the video tool keys, each a real page", () => {
    expect(Object.keys(TOOLS).sort()).toEqual([...VIDEO_TOOLS].sort());
    for (const t of Object.values(TOOLS)) { expect(t.href.startsWith("/")).toBe(true); expect(routeExists(t.href), t.href).toBe(true); }
    expect(routeExists(ACADEMY_HREF)).toBe(true); expect(routeExists(VIDEOS_HREF)).toBe(true);
  });
  it("labels are real translation keys in EN, AR and FR", () => {
    for (const t of Object.values(TOOLS)) for (const [name, d] of [["en", en], ["ar", ar], ["fr", fr]] as const) expect(typeof at(d, t.labelKey), `${name}:${t.labelKey}`).toBe("string");
  });
  it("account hints agree with the real access rules", () => {
    for (const k of VIDEO_TOOLS) { expect(isAccountRequired(k)).toBe(TOOLS[k].access === "account-required"); expect(needsAccount(k)).toBe(TOOLS[k].access !== "open"); }
    expect(TOOLS.radar.access).toBe("open"); expect(TOOLS.journal.access).toBe("account-required");
  });
});

describe("workflow steps", () => {
  it("are the six steps the Workflow page really has, in order", () => {
    const page = readFileSync("app/workflow/page.tsx", "utf8");
    const keys = [...page.matchAll(/^\s+key: "(\w+)",/gm)].map((m) => m[1]);
    expect(keys).toEqual([...WORKFLOW_STEPS]);
  });
});

describe("recommend", () => {
  it("every combination only uses real tools, real ready lessons and real steps", () => {
    for (const p of combos) {
      const r = recommend(p);
      for (const k of [...r.tools, ...r.videos.platformTools]) expect(VIDEO_TOOLS).toContain(k);
      for (const slug of r.lessons) { const l = lessons.find((x) => x.slug === slug); expect(l, `${p.interest}/${p.experience}:${slug}`).toBeTruthy(); expect(l!.ready).toBe(true); }
      for (const s of r.workflowSteps) expect(WORKFLOW_STEPS).toContain(s);
      expect(new Set(r.tools).size).toBe(r.tools.length); expect(new Set(r.lessons).size).toBe(r.lessons.length);
      expect(recommendedLessons(r).map((l) => l.slug)).toEqual(r.lessons);
    }
  });
  it("matches the approved table", () => {
    const tools = (i: typeof INTERESTS[number], e: typeof EXPERIENCES[number]) => recommend({ interest: i, experience: e }).tools;
    expect(tools("spot", "beginner")).toEqual(["radar", "analyzer", "trade-plan"]);
    expect(tools("spot", "trader")).toEqual(["analyzer", "radar", "trade-plan", "risk"]);
    expect(tools("invest", "beginner")).toEqual(["market-intelligence", "investor"]);
    expect(tools("invest", "trader")).toEqual(["market-intelligence", "investor"]);
    const L = (i: typeof INTERESTS[number], e: typeof EXPERIENCES[number]) => recommend({ interest: i, experience: e }).lessons;
    expect(L("spot", "beginner")).toEqual(["what-is-crypto", "reading-candlesticks", "risk-percentage"]);
    expect(L("spot", "trader")).toEqual(["breakout-retest", "relative-strength-btc", "position-sizing"]);
    expect(L("invest", "beginner")).toEqual(["investing-vs-trading", "what-is-crypto"]);
    expect(L("invest", "trader")).toEqual(["investing-vs-trading", "relative-strength-btc"]);
    expect(L("learn", "beginner")).toEqual(lessons.filter((l) => l.section === "basics" && l.ready).map((l) => l.slug));
    expect(L("learn", "trader")).toEqual(["breakout-retest", "stop-loss", "trade-plan-checklist"]);
    const steps = (i: typeof INTERESTS[number], e: typeof EXPERIENCES[number]) => recommend({ interest: i, experience: e }).workflowSteps;
    expect(steps("spot", "beginner")).toEqual(["discover", "analyze", "plan"]);
    expect(steps("spot", "trader")).toEqual(["analyze", "plan", "manage"]);
    expect(steps("invest", "beginner")).toEqual(["discover"]);
    expect(steps("learn", "trader")).toEqual(["analyze", "plan"]);
  });
  it("Explore Everything suggests nothing but keeps the full path; no interest suggests nothing", () => {
    for (const e of EXPERIENCES) { const r = recommend({ interest: "explore", experience: e }); expect(r.tools).toEqual([]); expect(r.lessons).toEqual([]); expect(r.destinations).toEqual([]); expect(r.workflowSteps).toEqual([...WORKFLOW_STEPS]); expect(r.videos).toEqual({ platform: false, platformTools: [], education: false }); }
    for (const p of [{ interest: null, experience: null }, { interest: undefined, experience: "trader" as const }]) { const r = recommend(p); expect(r.tools).toEqual([]); expect(r.lessons).toEqual([]); expect(r.workflowSteps).toEqual([]); expect(r.known.interest).toBe(false); }
  });
  it("an existing member with an interest but no experience still gets suggestions (beginner start) and is marked as not knowing the experience", () => {
    const r = recommend({ interest: "spot", experience: null });
    expect(r.tools).toEqual(recommend({ interest: "spot", experience: "beginner" }).tools);
    expect(r.known).toEqual({ experience: false, interest: true });
    expect(recommend({ interest: "spot", experience: "trader" }).known).toEqual({ experience: true, interest: true });
  });
  it("returns copies: callers cannot change the table", () => {
    const r = recommend({ interest: "spot", experience: "trader" }); r.tools.push("journal"); r.lessons.length = 0;
    expect(recommend({ interest: "spot", experience: "trader" }).tools).toEqual(["analyzer", "radar", "trade-plan", "risk"]);
    expect(recommend({ interest: "spot", experience: "trader" }).lessons.length).toBe(3);
  });
  it("separates learning crypto from learning Atlas", () => {
    expect(recommend({ interest: "learn", experience: "beginner" }).videos).toEqual({ platform: true, platformTools: [], education: true });
    expect(recommend({ interest: "spot", experience: "trader" }).videos.education).toBe(false); // an experienced trader gets Atlas tutorials, not "what is crypto"
    expect(recommend({ interest: "spot", experience: "beginner" }).videos.education).toBe(true);
  });
});

describe("startHere (the list after Personalize)", () => {
  it("Learning: Academy first as the primary action, then Videos; no tools", () => {
    const l = startHere({ interest: "learn", experience: "beginner" });
    expect(l.map((x) => x.href)).toEqual(["/academy", "/videos"]); expect(l[0].primary).toBe(true); expect(l[1].primary).toBeUndefined();
  });
  it("Spot / Investment list the tools in order; Explore lists nothing", () => {
    expect(startHere({ interest: "spot", experience: "trader" }).map((x) => x.href)).toEqual(["/analyzer", "/radar", "/trade-plan", "/risk"]);
    expect(startHere({ interest: "invest", experience: null }).map((x) => x.href)).toEqual(["/market-intelligence", "/investor"]);
    expect(startHere({ interest: "explore", experience: "beginner" })).toEqual([]);
    expect(startHere({ interest: null, experience: null })).toEqual([]);
  });
});

describe("videos", () => {
  const v = (id: string, o: Partial<Video> = {}): Video => ({ id, title: { en: id }, description: { en: "" }, category: null, date: null, publishedAt: 1, ...o });
  const lib: Video[] = [
    v("plat-radar", { topic: "platform", tool: "radar", publishedAt: 10 }),
    v("plat-analyzer-old", { topic: "platform", tool: "analyzer", publishedAt: 5 }),
    v("plat-analyzer-new", { topic: "platform", tool: "analyzer", publishedAt: 20 }),
    v("plat-general", { topic: "platform", tool: null, publishedAt: 30 }),
    v("plat-journal", { topic: "platform", tool: "journal", publishedAt: 40 }),
    v("edu-1", { topic: "education", publishedAt: 15 }),
    v("edu-2", { topic: "education", publishedAt: 25 }),
    v("legacy-tutorial", { category: "tutorials", publishedAt: 50 }),
    v("legacy-updates", { category: "updates", publishedAt: 60 }),
    v("legacy-academy", { category: "academy", publishedAt: 55 }),
  ];
  const rec = (i: Parameters<typeof recommend>[0]["interest"], e: Parameters<typeof recommend>[0]["experience"]): Recommendation => recommend({ interest: i, experience: e });
  it("Atlas tutorials: recommended tools first (in the recommended order), then general ones, newest first; unrelated tools excluded", () => {
    const p = pickVideos(rec("spot", "trader"), lib, 10).platform.map((x) => x.id);
    expect(p).toEqual(["plat-analyzer-new", "plat-analyzer-old", "plat-radar", "plat-general"]);
    expect(p).not.toContain("plat-journal");
  });
  it("crypto education: topic education only, newest first; never an Atlas tutorial", () => {
    const p = pickVideos(rec("learn", "beginner"), lib, 10);
    expect(p.education.map((x) => x.id)).toEqual(["edu-2", "edu-1"]);
    expect(p.education.every((x) => x.topic === "education")).toBe(true);
    expect(p.platform.map((x) => x.id)).toEqual(["plat-general"]); // Learning wants general Atlas tutorials only, not tool-specific ones
  });
  it("unclassified videos are only extra learning material (Academy / tutorials categories), only when education is short, never as an Atlas tutorial", () => {
    expect(pickVideos(rec("learn", "beginner"), lib, 3).other.map((x) => x.id)).toEqual(["legacy-academy"]); // 3 - 2 education = 1 slot
    expect(pickVideos(rec("learn", "beginner"), lib, 2).other).toEqual([]);
    const onlyLegacy = pickVideos(rec("learn", "beginner"), lib.filter((x) => !x.topic), 3);
    expect(onlyLegacy.other.map((x) => x.id)).toEqual(["legacy-academy", "legacy-tutorial"]);
    expect(onlyLegacy.platform).toEqual([]);
    expect(pickVideos(rec("spot", "trader"), lib, 10).other).toEqual([]);
  });
  it("Explore, no profile and an empty library give nothing; the limit is respected; the input is not changed", () => {
    for (const r of [rec("explore", "beginner"), rec(null, null)]) { const p = pickVideos(r, lib); expect(p).toEqual({ platform: [], education: [], other: [] }); }
    expect(pickVideos(rec("spot", "trader"), [])).toEqual({ platform: [], education: [], other: [] });
    expect(pickVideos(rec("spot", "trader"), lib, 2).platform.length).toBe(2);
    const copy = JSON.stringify(lib); pickVideos(rec("learn", "beginner"), lib); expect(JSON.stringify(lib)).toBe(copy);
  });
  it("never invents a video: every pick is an object from the list", () => {
    for (const p of combos) { const r = pickVideos(recommend(p), lib, 10); for (const x of [...r.platform, ...r.education, ...r.other]) expect(lib).toContain(x); }
  });
  it("platformVideoFor: the newest Atlas tutorial for that tool, or null", () => {
    expect(platformVideoFor("analyzer", lib)?.id).toBe("plat-analyzer-new");
    expect(platformVideoFor("risk", lib)).toBeNull();
    expect(platformVideoFor("analyzer", lib.filter((x) => x.topic !== "platform"))).toBeNull();
  });
});

describe("scope", () => {
  it("is pure: no network, storage, UI or service-worker code", () => {
    const src = readFileSync("lib/atlasGuide.ts", "utf8");
    expect(src).not.toMatch(/fetch\(|localStorage|document\.|window\.|serviceWorker|react/);
  });
});
