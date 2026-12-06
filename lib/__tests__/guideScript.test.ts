// ATLAS-GUIDE-PKG2-v1: what the guide tells people, for every experience x interest, in three languages. Expected lists are written by hand.
import { describe, expect, it } from "vitest";
import { lessons } from "@/lib/academy-content";
import { buildGuide, tipFor } from "@/lib/atlasGuideScript";
import { GUIDE_UI, INTEREST_LABEL, TIPS } from "@/lib/guideCopy";
import { EXPERIENCES, INTERESTS, type Experience, type Interest } from "@/lib/interest";

const next = (experience: Experience | undefined, interest: Interest | null, pathname = "/radar-none", signedIn: boolean | null = true) =>
  buildGuide({ profile: { interest, dismissed: false, ...(experience ? { experience } : {}) }, pathname, signedIn }).next.map((l) => l.href);

const EXPECTED: Record<Experience, Record<Interest, string[]>> = {
  beginner: {
    spot: ["/academy/what-is-crypto", "/workflow#step-discover", "/academy/reading-candlesticks", "/academy/risk-percentage"],
    invest: ["/academy/investing-vs-trading", "/market-intelligence", "/workflow#step-discover", "/academy/what-is-crypto"],
    learn: ["/academy/what-is-crypto", "/workflow#step-discover", "/academy/investing-vs-trading", "/academy/reading-candlesticks"],
    explore: ["/academy/what-is-crypto", "/workflow#step-discover", "/academy"],
  },
  trader: {
    spot: [], invest: [], learn: [], explore: ["/radar", "/workflow", "/analyzer"],
  },
};

describe("guide script", () => {
  it("never links anything but real routes and real ready lessons", () => {
    const ready = new Set(lessons.filter((l) => l.ready).map((l) => `/academy/${l.slug}`));
    const fixed = new Set(["/radar", "/market-intelligence", "/analyzer", "/trade-plan", "/risk", "/journal", "/watchlist", "/trade-feed", "/investor", "/workflow", "/academy", "/videos", "/sign-up"]);
    for (const e of EXPERIENCES) for (const i of INTERESTS) for (const p of ["/", "/workflow", "/academy"]) {
      const m = buildGuide({ profile: { interest: i, dismissed: false, experience: e }, pathname: p, signedIn: false });
      expect(m.next.length).toBeGreaterThan(0);
      expect(m.next.length).toBeLessThanOrEqual(4);
      for (const h of next(e, i, p)) { const b = h.split("#")[0]; expect(fixed.has(b) || ready.has(b), h).toBe(true); }
    }
  });
  it("beginner explore and the beginner lists match the plan; traders lead with tools", () => {
    expect(next("beginner", "explore")).toEqual(EXPECTED.beginner.explore);
    expect(next("trader", "explore")).toEqual(EXPECTED.trader.explore);
    for (const i of INTERESTS) {
      if (i !== "explore") expect(next("beginner", i)[0]).toEqual(EXPECTED.beginner[i][0]);
      const b = next("beginner", i), t = next("trader", i);
      expect(b, i).not.toEqual(t);
      expect(b[0].startsWith("/academy/") || b[0] === "/academy", `beginner ${i} leads with a lesson`).toBe(true);
      expect(t.slice(0, 3), `trader ${i} skips the basics`).not.toContain("/academy/what-is-crypto");
    }
  });
  it("has three states and does not force Personalize on interest-only members", () => {
    const base = { dismissed: false } as const;
    expect(buildGuide({ profile: { interest: null, ...base }, pathname: "/", signedIn: null }).state).toBe("new");
    const io = buildGuide({ profile: { interest: "spot", ...base }, pathname: "/radar", signedIn: true });
    expect(io.state).toBe("interest-only");
    expect(io.next.length).toBeGreaterThan(0);
    expect(buildGuide({ profile: { interest: "spot", experience: "trader", ...base }, pathname: "/", signedIn: true }).state).toBe("full");
    expect(next(undefined, "spot")).toEqual(next("beginner", "spot")); // no experience reads as beginner steps
    expect(buildGuide({ profile: { interest: null, dismissed: true }, pathname: "/", signedIn: null }).next.map((l) => l.href)).toEqual(["/workflow", "/academy"]);
  });
  it("leaves out the page you are already on", () => {
    expect(next("trader", "spot", "/radar")).not.toContain("/radar");
    expect(next("beginner", "spot", "/academy/what-is-crypto")).not.toContain("/academy/what-is-crypto");
    expect(next("beginner", "explore", "/workflow")).not.toContain("/workflow#step-discover");
  });
  it("tips exist only for real routes and real lessons", () => {
    for (const k of Object.keys(TIPS)) expect(k === "/" || ["/workflow", "/academy", "/videos", "/radar", "/market-intelligence", "/analyzer", "/trade-plan", "/risk", "/watchlist", "/trade-feed", "/journal", "/investor"].includes(k), k).toBe(true);
    expect(tipFor("/nope")).toBeNull();
    expect(tipFor("/academy/not-a-lesson")).toBeNull();
    expect(tipFor("/radar?x=1")?.what.en).toMatch(/Radar/);
    const l = lessons.find((x) => x.slug === "position-sizing")!;
    expect(tipFor("/academy/position-sizing")).toMatchObject({ what: l.summary, action: { href: l.linkedTool!.href } });
    for (const x of lessons.filter((y) => y.ready)) expect(tipFor(`/academy/${x.slug}`)?.what.en, x.slug).toBeTruthy();
  });
  it("shows account notes only to signed-out visitors, and only where an action needs an account", () => {
    const m = (p: string, s: boolean | null) => buildGuide({ profile: { interest: "spot", experience: "trader", dismissed: false }, pathname: p, signedIn: s });
    for (const p of ["/analyzer", "/trade-plan", "/watchlist"]) {
      expect(m(p, false).tip?.account).toBeTruthy(); expect(m(p, false).signup?.href).toBe("/sign-up");
      expect(m(p, true).tip?.account).toBeUndefined(); expect(m(p, true).signup).toBeNull();
      expect(m(p, null).tip?.account).toBeUndefined();
    }
    for (const p of ["/radar", "/risk", "/market-intelligence", "/trade-feed", "/journal", "/investor", "/workflow", "/academy", "/videos", "/"]) expect(m(p, false).signup, p).toBeNull();
  });
  it("is complete in three languages and never mentions ELITE, prices or limits", () => {
    const all: { en: string; ar: string; fr: string }[] = [...Object.values(GUIDE_UI), ...Object.values(INTEREST_LABEL), ...Object.values(TIPS).flatMap((t) => [t.what, ...(t.account ? [t.account] : [])])];
    for (const c of all) for (const l of ["en", "ar", "fr"] as const) {
      expect(c[l].trim().length).toBeGreaterThan(0);
      expect(c[l]).not.toMatch(/elite|\$|usd|price|prix|سعر|upgrade|premium|limit/i);
    }
    for (const c of Object.values(TIPS).flatMap((t) => [t.what])) { expect(/[؀-ۿ]/.test(c.ar)).toBe(true); expect(c.fr).not.toBe(c.en); }
  });
});
