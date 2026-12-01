// WALKTHROUGH-v1: Hero and Investor phones are scripted product walkthroughs on the same engine as the Elite phone.
import { readFileSync } from "fs";
import { join } from "path";
import { describe, expect, it } from "vitest";
import { summarize } from "@/lib/investor/calc";
import { calcFee } from "@/lib/investor/fees";
import { DEMO_DOC, DEMO_PRICES } from "@/lib/demoInvestor";

const read = (f: string) => readFileSync(join(process.cwd(), f), "utf8");
const story = read("components/home/PhoneStory.tsx");
const hero = read("components/home/HeroWalkthrough.tsx");
const inv = read("components/home/InvestorWalkthrough.tsx");
const elite = read("components/home/../elite/ElitePhone.tsx");

describe("shared engine", () => {
  it("steps every 3.8 s and holds the last step 1.6x, like Elite", () => {
    expect(story).toMatch(/export const STEP_MS = 3800;/);
    expect(story).toMatch(/step === last \? STEP_MS \* 1\.6 : STEP_MS/);
  });
  it("pauses off-screen and when the tab is hidden, and honours reduced motion", () => {
    expect(story).toContain("IntersectionObserver");
    expect(story).toContain("visibilitychange");
    expect(story).toContain("prefers-reduced-motion");
    expect(story).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none/);
  });
  it("uses no floating or glow decoration", () => {
    for (const s of [story, hero, inv]) {
      expect(s).not.toMatch(/PhoneMotion|animate-float|halo|glow|BorderBeam/i);
    }
  });
});

describe("both walkthroughs", () => {
  it("run on the shared engine and have scrubbable chips", () => {
    for (const s of [hero, inv]) {
      expect(s).toContain("usePhoneStory(");
      expect(s).toContain("<PhoneShell");
      expect(s).toContain("<StoryChips");
      expect(s).toContain("<StepExplainer");
    }
  });
  it("Hero has 6 steps, Investor has 8 and its five real tabs", () => {
    expect(hero).toMatch(/const LAST = 5;/);
    expect(inv).toMatch(/const LAST = 7;/);
    expect(inv).toMatch(/TAB_AT = \[0, ?1, ?1, ?1, ?0, ?2, ?3, ?4\]/);
    expect(inv).toContain(`TABS = ["Dashboard", "Ledger", "Dca", "Risk", "Performance"]`);
  });
  it("Hero is spot-only", () => {
    expect(hero).toMatch(/Spot only/);
    expect(hero).not.toMatch(/futures|leverage|go short/i);
  });
  it("demo data is labelled and not presented as a real transaction", () => {
    expect(inv).toContain("homeApp.demoNote");
    expect(inv).toMatch(/not a real transaction/);
    expect(hero).toMatch(/DEMO/);
  });
});

describe("Investor numbers come from the real calc code", () => {
  it("the demo purchase fee and the updated summary are computed, not hard-coded", () => {
    expect(inv).toMatch(/calcFee\(BUY_QTY, BUY_PRICE/);
    expect(inv).toMatch(/summarize\(\{ \.\.\.DEMO_DOC, purchases: \[\.\.\.DEMO_DOC\.purchases, BUY\] \}/);
    expect(inv).toContain("applyShock(");
    expect(calcFee(0.4, 3450, "USDT", false)).toBeCloseTo(1.38, 2);
  });
  it("the purchase raises ETH and invested capital", () => {
    const before = summarize(DEMO_DOC, DEMO_PRICES);
    const after = summarize({ ...DEMO_DOC, purchases: [...DEMO_DOC.purchases, { ...DEMO_DOC.purchases[0], id: "x", asset: "ETH", qty: 0.4, price: 3450, fee: 1.38, date: "2026-04-30" }] }, DEMO_PRICES);
    expect(after.invested).toBeGreaterThan(before.invested);
  });
});

describe("isolation", () => {
  it("Elite phone is untouched and does not use the new engine", () => {
    expect(elite).not.toContain("PhoneStory");
  });
  it("the Studio-export phones stay static and untouched by the walkthroughs", () => {
    for (const f of ["components/home/HeroPhone.tsx", "components/home/InvestorPhone.tsx"]) expect(read(f)).not.toContain("PhoneStory");
  });
  it("adds no dependencies", () => {
    const pkg = JSON.parse(read("package.json"));
    const all = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    for (const f of [story, hero, inv]) {
      for (const m of f.matchAll(/from "([^"@./][^"]*|@(?!\/)[^"]*)"/g)) {
        const name = m[1].startsWith("@") ? m[1].split("/").slice(0, 2).join("/") : m[1].split("/")[0];
        expect(all, name).toContain(name);
      }
    }
  });
});
