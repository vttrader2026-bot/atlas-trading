// GLOBAL-ELITE-STATUS-v1: the header membership status. The REAL route, entitlement rules and badge mapping run; only Clerk and
// the entitlement cache storage are fakes. The hook's browser behaviour (focus, visibility, route changes) is checked separately in a browser.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Meta = Record<string, unknown>;
type Rec = { v: 1; plan: "free" | "elite"; eliteUntil: number | null; suspended: boolean; verifiedAt: number };
const h = vi.hoisted(() => ({
  userId: "u1" as string | null,
  meta: {} as Record<string, unknown>,
  clerkDown: false,
  lookups: 0,
  records: {} as Record<string, unknown>,
  lang: "en" as "en" | "ar" | "fr",
}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: h.userId }),
  clerkClient: async () => ({
    users: { getUser: async () => { h.lookups++; if (h.clerkDown) throw new Error("clerk down"); return { id: "u1", privateMetadata: h.meta }; } },
  }),
}));
vi.mock("@/lib/entitlementCache", () => ({
  readEntitlementRecord: async (id: string) => (h.records[id] as Rec | undefined) ?? null,
  writeVerifiedEntitlement: async (id: string, r: Rec) => { h.records[id] = r; },
  invalidateEntitlements: async () => { h.records = {}; },
}));
vi.mock("next/link", () => ({ default: (p: { href: string; children?: unknown } & Record<string, unknown>) => createElement("a", { ...p, href: p.href }, p.children as never) }));
vi.mock("next/navigation", () => ({ usePathname: () => "/radar" }));
vi.mock("@/lib/i18n", async () => {
  const { dictionaries } = await import("@/lib/i18nDictionaries");
  return {
    useLanguage: () => ({
      lang: h.lang,
      t: (k: string) => k.split(".").reduce<unknown>((o, p) => (o as Record<string, unknown> | undefined)?.[p], dictionaries[h.lang]) as string ?? k,
    }),
  };
});

import { GET } from "@/app/api/me/membership/route";
import { badgeFor, MIN_REFRESH_MS, RENEW_HREF, shouldRefresh } from "@/lib/membershipBadge";
import MembershipBadge from "@/components/MembershipBadge";
import { dictionaries } from "@/lib/i18nDictionaries";

const DAY = 86_400_000;
const get = async () => { const r = await GET(); return { status: r.status, cache: r.headers.get("cache-control"), body: await r.json() }; };

beforeEach(() => { Object.assign(h, { userId: "u1", meta: {}, clerkDown: false, lookups: 0, records: {}, lang: "en" }); });

describe("GET /api/me/membership", () => {
  it("needs a signed-in user, and is never cached", async () => {
    h.userId = null;
    const r = await get();
    expect(r.status).toBe(401);
    expect(r.cache).toBe("no-store");
    expect(h.lookups).toBe(0);
  });
  it("reports each membership state with the existing rules, and returns ONLY state, eliteUntil and status", async () => {
    const future = Date.now() + 30 * DAY, past = Date.now() - DAY;
    const cases: [Meta, string, number | null][] = [
      [{}, "free", null],
      [{ plan: "elite", eliteUntil: future }, "active", future],
      [{ plan: "elite" }, "unlimited", null],
      [{ plan: "elite", eliteUntil: past }, "expired", past],
      [{ plan: "elite", eliteUntil: future, suspended: true }, "suspended", future],
      [{ plan: "analyzer" }, "free", null],
    ];
    for (const [meta, state, until] of cases) {
      h.meta = { ...meta, secret: "do-not-leak" }; h.records = {};
      const r = await get();
      expect(r.status, state).toBe(200);
      expect(r.cache).toBe("no-store");
      expect(Object.keys(r.body).sort()).toEqual(["eliteUntil", "state", "status"]);
      expect(r.body).toMatchObject({ state, eliteUntil: until, status: "verified" });
      expect(JSON.stringify(r.body)).not.toMatch(/do-not-leak|u1|plan"/);
    }
  });
  it("shares the entitlement cache: a second call within 60 s does not look the member up again", async () => {
    h.meta = { plan: "elite" };
    expect((await get()).body.status).toBe("verified");
    expect((await get()).body).toMatchObject({ state: "unlimited", status: "cached" });
    expect(h.lookups).toBe(1);
  });
  it("says 'unverified' (not 'free' as a fact) when Clerk is down and nothing is cached", async () => {
    h.clerkDown = true;
    expect((await get()).body).toMatchObject({ status: "unverified" });
    expect(badgeFor((await get()).body)).toBeNull();
  });
  it("keeps a verified ELITE member as ELITE while Clerk is down (stale)", async () => {
    h.records.u1 = { v: 1, plan: "elite", eliteUntil: null, suspended: false, verifiedAt: Date.now() - 10 * 60_000 };
    h.clerkDown = true;
    const r = (await get()).body;
    expect(r).toMatchObject({ state: "unlimited", status: "stale" });
    expect(badgeFor(r)).toEqual({ kind: "elite", action: null });
  });
});

describe("state mapping", () => {
  const ok = (state: string, status = "verified") => ({ state, status, eliteUntil: null });
  it("free -> FREE PLAN + Upgrade to ELITE (/elite)", () => expect(badgeFor(ok("free"))).toEqual({ kind: "free", action: { href: "/elite", labelKey: "explore" } }));
  it("active and unlimited -> ELITE with no action", () => {
    expect(badgeFor(ok("active"))).toEqual({ kind: "elite", action: null });
    expect(badgeFor(ok("unlimited"))).toEqual({ kind: "elite", action: null });
  });
  it("expired -> EXPIRED + Renew (/elite#subscribe)", () => {
    expect(RENEW_HREF).toBe("/elite#subscribe");
    expect(badgeFor(ok("expired"))).toEqual({ kind: "expired", action: { href: "/elite#subscribe", labelKey: "renew" } });
  });
  it("suspended, unknown and malformed answers show nothing", () => {
    for (const bad of [ok("suspended"), ok("weird"), ok(""), null, undefined, "free", 5, [], {}, { state: "free" }, { status: "verified" }]) expect(badgeFor(bad), JSON.stringify(bad)).toBeNull();
  });
  it("only a confirmed answer counts: unverified and anonymous show nothing; cached and stale are fine", () => {
    expect(badgeFor(ok("free", "unverified"))).toBeNull();
    expect(badgeFor(ok("free", "anonymous"))).toBeNull();
    expect(badgeFor(ok("free", "cached"))).not.toBeNull();
    expect(badgeFor(ok("expired", "stale"))).not.toBeNull();
  });
  it("refreshes at most once a minute (the server cache lifetime), unless forced", () => {
    expect(MIN_REFRESH_MS).toBe(60_000);
    expect(shouldRefresh(1_000_000, 0)).toBe(true);
    expect(shouldRefresh(1_000_000, 1_000_000 - 59_999)).toBe(false);
    expect(shouldRefresh(1_000_000, 1_000_000 - 60_000)).toBe(true);
    expect(shouldRefresh(1_000_000, 1_000_000, true)).toBe(true);
  });
});

describe("<MembershipBadge/>", () => {
  const render = (data: unknown, variant: "nav" | "menu", lang: "en" | "ar" | "fr" = "en") => {
    h.lang = lang;
    return renderToStaticMarkup(createElement(MembershipBadge, { badge: badgeFor(data), variant }));
  };
  const link = (html: string) => html.match(/href="([^"]+)"/)?.[1] ?? null;
  const s = (state: string) => ({ state, status: "verified", eliteUntil: null });

  it("renders nothing without a badge", () => {
    expect(render(null, "nav")).toBe("");
    expect(render(s("suspended"), "menu")).toBe("");
    expect(render({ state: "free", status: "unverified" }, "menu")).toBe("");
  });
  it("FREE PLAN: the badge and an Upgrade to ELITE link to /elite (header and menu), as two separate elements", () => {
    for (const v of ["nav", "menu"] as const) {
      const html = render(s("free"), v);
      expect(html).toContain("FREE PLAN");
      expect(html).toContain("Upgrade to ELITE");
      expect(html).not.toMatch(/Explore/);
      expect(html).toMatch(/<span[^>]*>FREE PLAN<\/span>/);
      expect(link(html)).toBe("/elite");
    }
  });
  it("ELITE: ⚜ ELITE with no link, for active and unlimited members", () => {
    for (const state of ["active", "unlimited"]) for (const v of ["nav", "menu"] as const) {
      const html = render(s(state), v);
      expect(html).toContain("⚜");
      expect(html).toContain("ELITE");
      expect(html).not.toContain("<a");
      expect(html).not.toMatch(/Renew|Explore|Upgrade/);
    }
  });
  it("EXPIRED: the badge and a Renew link to /elite#subscribe", () => {
    for (const v of ["nav", "menu"] as const) {
      const html = render(s("expired"), v);
      expect(html).toContain("EXPIRED");
      expect(html).toContain("Renew");
      expect(link(html)).toBe("/elite#subscribe");
    }
  });
  it("is translated into Arabic and French", () => {
    expect(render(s("free"), "menu", "ar")).toContain("الخطة المجانية");
    expect(render(s("free"), "menu", "ar")).toContain("الترقية إلى إيليت");
    expect(render(s("expired"), "menu", "ar")).toContain("جدّد");
    expect(render(s("free"), "menu", "fr")).toContain("PLAN GRATUIT");
    expect(render(s("free"), "menu", "fr")).toContain("Passer à ELITE");
    expect(render(s("expired"), "menu", "fr")).toContain("Renouveler");
    expect(render(s("expired"), "menu", "fr")).toContain("EXPIRÉ");
  });
});

describe("translations", () => {
  type Dict = Record<string, string>;
  const g = (l: "en" | "ar" | "fr") => dictionaries[l].membershipBadge as unknown as Dict;
  it("EN, AR and FR have the same keys, all filled", () => {
    const keys = Object.keys(g("en")).sort();
    expect(keys).toEqual(["elite", "expired", "explore", "free", "renew"]);
    for (const l of ["ar", "fr"] as const) expect(Object.keys(g(l)).sort(), l).toEqual(keys);
    for (const l of ["en", "ar", "fr"] as const) for (const k of keys) expect(g(l)[k].trim().length, `${l}.${k}`).toBeGreaterThan(0);
  });
});

describe("navigation", () => {
  const nav = readFileSync("components/Nav.tsx", "utf8");
  const badge = readFileSync("components/MembershipBadge.tsx", "utf8");
  it("signed-out visitors (and while Clerk loads) keep the gold Elite pill; signed-in members get the real status", () => {
    expect(nav).toMatch(/const signedIn = isLoaded && !!isSignedIn;/);
    expect(nav).toMatch(/\{signedIn \? \(\s*<MembershipBadge badge=\{membership\} variant="nav"/);
    expect(nav).toMatch(/\) : \(\s*<Link href="\/elite" className=\{`\$\{elitePillClass\} ms-1/);
  });
  it("on phones the status and action live in the menu panel, not the header bar", () => {
    expect(nav.match(/<MembershipBadge /g)?.length).toBe(2);
    const menu = nav.slice(nav.indexOf("{open && ("));
    expect(menu).toMatch(/<MembershipBadge badge=\{membership\} variant="menu"/);
    expect(menu).toMatch(/membership && \(/); // no empty bordered row when there is no badge
    const bar = nav.slice(nav.indexOf('className="flex shrink-0 sm:hidden'), nav.indexOf("{open && ("));
    expect(bar).not.toContain("MembershipBadge");
  });
  it("only asks for the status when signed in, with the user id as the key", () => {
    expect(nav).toContain("useMembershipBadge(signedIn ? userId : null)");
    expect(badge).toContain('fetch("/api/me/membership", { cache: "no-store" })');
  });
  it("refreshes on mount, route changes, focus and visibility change, at most once a minute", () => {
    expect(badge).toContain("usePathname()");
    expect(badge).toMatch(/\[pathname, userId, load\]/);
    expect(badge).toContain('addEventListener("focus"');
    expect(badge).toContain('addEventListener("visibilitychange"');
    expect(badge).toContain('document.visibilityState === "visible"');
    expect(badge).toContain("shouldRefresh(Date.now(), lastFetchAt.current)");
  });
  it("changes no payment, approval or entitlement code (the badge only reads the status)", () => {
    for (const src of [badge, readFileSync("app/api/me/membership/route.ts", "utf8"), readFileSync("lib/membershipBadge.ts", "utf8")]) {
      expect(src).not.toMatch(/paymentApproval|paymentRequests|approvePayment|updateUserMetadata|planEliteApproval|\.set\(|hset|redis/i);
    }
  });
});
