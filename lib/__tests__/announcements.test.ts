// ANNOUNCE-v1: announcement popup. The REAL rules, public route, admin route and annual-offer read run; only Clerk, the entitlement
// lookup and Redis are fakes. The popup's browser behaviour (6 s delay, once per visit, dialogs, hidden pages) is checked separately in a browser.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  userId: null as string | null,
  state: "free" as string,
  status: "verified" as string,
  kv: {} as Record<string, unknown>,
  writes: [] as string[],
  lists: [] as unknown[],
  noRedis: false,
  getThrows: false,
}));

vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: h.userId }) }));
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({ membership: { state: h.state, eliteUntil: null }, status: h.status }) }));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async get(k: string) { if (h.getThrows) throw new Error("redis down"); return structuredClone(h.kv[k] ?? null); }
    async set(k: string, v: unknown) { h.writes.push(k); h.kv[k] = structuredClone(v); return "OK"; }
    async lpush(_k: string, v: unknown) { h.lists.push(v); return 1; }
    async ltrim() { return 1; }
  },
}));
vi.mock("@/lib/redis", async () => {
  const { Redis } = await import("@upstash/redis");
  return { getRedis: () => (h.noRedis ? null : new Redis({ url: "x", token: "y" })) };
});

import { GET as publicGet } from "@/app/api/announcements/active/route";
import { GET as adminGet, PUT as adminPut } from "@/app/api/admin/announcements/route";
import { ANNOUNCEMENTS_KEY } from "@/lib/announcementStore";
import { PROMO_START_KEY } from "@/lib/elitePromoStore";
import { PROMO_WINDOW_MS } from "@/lib/elitePricing";
import {
  applyTokens, defaultAnnouncements, isEligible, isHiddenPath, parseHref, parseImage, promoVars, selectAnnouncement, stripIsolates,
  validateAnnouncement, validateList, viewerAudience, SHOW_DELAY_MS, type Announcement,
} from "@/lib/announcements";

const DAY = 86_400_000;
const live = () => ({ active: true, endsAt: Date.now() + 10 * DAY });
const off = { active: false, endsAt: null };
const base = (): Announcement => ({ ...defaultAnnouncements()[0] });
const startPromo = (ago = DAY) => { h.kv[PROMO_START_KEY] = Date.now() - ago; };
const pub = async () => { const r = await publicGet(); return { status: r.status, cache: r.headers.get("cache-control"), body: await r.json() }; };

beforeEach(() => {
  Object.assign(h, { userId: null, state: "free", status: "verified", kv: {}, writes: [], lists: [], noRedis: false, getThrows: false });
  process.env.OWNER_CLERK_USER_ID = "owner1";
});

describe("rules (lib/announcements.ts)", () => {
  it("the Year-End offer is built from the real annual prices", () => {
    const v = promoVars();
    expect(v).toEqual({ price: "$99.99", original: "$180", save: "$80.01", pct: "44%" });
    const d = defaultAnnouncements()[0];
    expect(d).toMatchObject({ enabled: true, audience: ["visitor", "free"], linkedToAnnualPromo: true, ctaHref: "/elite" });
    expect(d.ctaLabel.en).toBe("Explore ELITE");
    expect(stripIsolates(applyTokens(d.description.en, v))).toBe("$99.99/year instead of $180. Save $80.01 (44%). 365 days of ELITE, no automatic renewal.");
    expect(applyTokens(d.description.ar, v)).toContain("⁦$99.99⁩");
    expect(stripIsolates(applyTokens(d.description.fr, v))).toContain("99.99");
    expect(validateAnnouncement(d).ok).toBe(true);
  });
  it("audience: signed-out = visitor; Free only when verified or cached; unverified is never Free; expired and suspended get nothing", () => {
    expect(viewerAudience(false)).toBe("visitor");
    expect(viewerAudience(true, "free", "verified")).toBe("free");
    expect(viewerAudience(true, "free", "cached")).toBe("free");
    for (const s of ["unverified", "stale", "anonymous", undefined]) expect(viewerAudience(true, "free", s), String(s)).toBeNull();
    expect(viewerAudience(true, "active", "verified")).toBe("elite");
    expect(viewerAudience(true, "unlimited", "cached")).toBe("elite");
    expect(viewerAudience(true, "expired", "verified")).toBeNull();
    expect(viewerAudience(true, "suspended", "verified")).toBeNull();
  });
  it("eligibility: enabled, audience, schedule, and the annual offer window", () => {
    const now = Date.now(), a = base();
    expect(isEligible(a, "visitor", now, live())).toBe(true);
    expect(isEligible(a, "free", now, live())).toBe(true);
    expect(isEligible(a, "elite", now, live())).toBe(false);
    expect(isEligible(a, null, now, live())).toBe(false);
    expect(isEligible({ ...a, enabled: false }, "free", now, live())).toBe(false);
    expect(isEligible(a, "free", now, off)).toBe(false);
    expect(isEligible(a, "free", now, { active: true, endsAt: now })).toBe(false);
    expect(isEligible({ ...a, startsAt: now + 1000 }, "free", now, live())).toBe(false);
    expect(isEligible({ ...a, endsAt: now - 1 }, "free", now, live())).toBe(false);
    const plain = { ...a, linkedToAnnualPromo: false, audience: ["elite" as const] };
    expect(isEligible(plain, "elite", now, off)).toBe(true); // an unlinked announcement may target ELITE and ignores the offer
    expect(selectAnnouncement([{ ...a, id: "x", enabled: false }, a], "free", now, live())?.id).toBe(a.id);
  });
  it("validation rejects bad links, images, audiences, dates and an ELITE target on a linked announcement", () => {
    const a = base();
    const bad = (p: Partial<Announcement> | Record<string, unknown>) => validateAnnouncement({ ...a, ...p }).ok;
    expect(bad({})).toBe(true);
    for (const href of ["javascript:alert(1)", "data:text/html,x", "//evil.com", "http://insecure.com", "/a b", "/\\evil", "", "https://u:p@x.com"]) expect(bad({ ctaHref: href }), href).toBe(false);
    for (const href of ["/elite", "/elite#subscribe", "https://example.com/x"]) expect(bad({ ctaHref: href }), href).toBe(true);
    expect(parseHref("https://example.com/x")).toBe("https://example.com/x");
    expect(parseImage("/brand/og-200.png")).toBe("/brand/og-200.png");
    expect(parseImage("/brand/../secret")).toBeUndefined();
    expect(parseImage("http://x.com/a.png")).toBeUndefined();
    expect(parseImage("javascript:1")).toBeUndefined();
    expect(parseImage("")).toBeNull();
    expect(bad({ audience: [] })).toBe(false);
    expect(bad({ audience: ["visitor", "admin"] })).toBe(false);
    expect(bad({ audience: ["free", "elite"], linkedToAnnualPromo: true })).toBe(false);
    expect(bad({ audience: ["free", "elite"], linkedToAnnualPromo: false })).toBe(true);
    expect(bad({ startsAt: 2000, endsAt: 1000 })).toBe(false);
    expect(bad({ startsAt: "soon" })).toBe(false);
    expect(bad({ title: { en: "", ar: "x", fr: "" } })).toBe(false);
    expect(bad({ title: { en: "x".repeat(81), ar: "", fr: "" } })).toBe(false);
    expect(bad({ title: { en: "ok\u0000", ar: "", fr: "" } })).toBe(false);
    expect(bad({ id: "Bad Id" })).toBe(false);
    expect(validateList([a, a]).ok).toBe(false);
    expect(validateList(Array.from({ length: 11 }, (_, i) => ({ ...a, id: `a${i}` }))).ok).toBe(false);
  });
  it("never on /elite, sign-in, sign-up or the admin dashboard; 6 second delay", () => {
    for (const p of ["/elite", "/elite/", "/sign-in", "/sign-in/factor-one", "/sign-up", "/admin", "/admin/x", null]) expect(isHiddenPath(p), String(p)).toBe(true);
    for (const p of ["/", "/radar", "/elite-extra", "/workflow"]) expect(isHiddenPath(p), p).toBe(false);
    expect(SHOW_DELAY_MS).toBe(6000);
  });
});

describe("GET /api/announcements/active", () => {
  it("shows the Year-End offer to a signed-out visitor while the annual offer runs, with real prices, never cached", async () => {
    startPromo();
    const r = await pub();
    expect(r.status).toBe(200);
    expect(r.cache).toBe("no-store");
    expect(r.body.announcement).toMatchObject({ id: "year-end-elite-2026", ctaHref: "/elite" });
    expect(stripIsolates(r.body.announcement.description.en)).toContain("$99.99/year instead of $180. Save $80.01 (44%)");
    expect(Object.keys(r.body.announcement).sort()).toEqual(["ctaHref", "ctaLabel", "description", "id", "imageUrl", "title", "updatedAt"]);
  });
  it("shows it to a verified Free member, never to ELITE, expired, suspended or unverified members", async () => {
    startPromo(); h.userId = "u1";
    expect((await pub()).body.announcement?.id).toBe("year-end-elite-2026");
    for (const [state, status] of [["active", "verified"], ["unlimited", "verified"], ["active", "stale"], ["expired", "verified"], ["suspended", "verified"], ["free", "unverified"], ["free", "stale"]] as const) {
      Object.assign(h, { state, status });
      expect((await pub()).body.announcement, `${state}/${status}`).toBeNull();
    }
  });
  it("is not served when the annual offer is over, missing, unreadable, or its start time is implausible, and NEVER writes the offer's key", async () => {
    h.kv[PROMO_START_KEY] = Date.now() - PROMO_WINDOW_MS - 1000;
    expect((await pub()).body.announcement).toBeNull();
    h.kv = {};
    expect((await pub()).body.announcement).toBeNull(); // no start time recorded: unavailable
    expect(h.writes).not.toContain(PROMO_START_KEY);
    expect(PROMO_START_KEY in h.kv).toBe(false);
    h.kv[PROMO_START_KEY] = Date.now() + DAY; // in the future: fail closed
    expect((await pub()).body.announcement).toBeNull();
    startPromo(); h.getThrows = true;
    expect((await pub()).body.announcement).toBeNull();
    h.getThrows = false; h.noRedis = true;
    expect((await pub()).body.announcement).toBeNull();
    expect(h.writes).toEqual([]);
  });
  it("is gone the moment the offer's 30 days end", async () => {
    h.kv[PROMO_START_KEY] = Date.now() - PROMO_WINDOW_MS + 60_000;
    expect((await pub()).body.announcement).not.toBeNull();
    h.kv[PROMO_START_KEY] = Date.now() - PROMO_WINDOW_MS - 1;
    expect((await pub()).body.announcement).toBeNull();
  });
  it("uses the saved list once it exists: disabled, scheduled and plain announcements", async () => {
    const plain = { ...base(), id: "news", linkedToAnnualPromo: false, audience: ["visitor" as const], title: { en: "News", ar: "", fr: "" } };
    h.kv[ANNOUNCEMENTS_KEY] = JSON.stringify([{ ...plain, enabled: false }]);
    expect((await pub()).body.announcement).toBeNull();
    h.kv[ANNOUNCEMENTS_KEY] = JSON.stringify([plain]);
    expect((await pub()).body.announcement?.id).toBe("news"); // no annual offer needed
    h.kv[ANNOUNCEMENTS_KEY] = JSON.stringify([{ ...plain, startsAt: Date.now() + DAY }]);
    expect((await pub()).body.announcement).toBeNull();
    h.kv[ANNOUNCEMENTS_KEY] = JSON.stringify([]);
    expect((await pub()).body.announcement).toBeNull();
    h.kv[ANNOUNCEMENTS_KEY] = "{broken";
    expect((await pub()).body.announcement).toBeNull(); // unreadable list: nothing
  });
});

describe("/api/admin/announcements", () => {
  const put = (body: unknown, origin?: string) =>
    adminPut(new Request("http://localhost/api/admin/announcements", { method: "PUT", headers: { "Content-Type": "application/json", host: "localhost", ...(origin ? { origin } : {}) }, body: JSON.stringify(body) }));
  it("is owner only: strangers get 404 and nothing is read or written", async () => {
    for (const id of [null, "someone-else"]) {
      h.userId = id;
      expect((await adminGet()).status).toBe(404);
      expect((await put({ announcements: [] })).status).toBe(404);
    }
    expect(h.writes).toEqual([]);
  });
  it("owner: lists the built-in offer first, saves, rejects invalid data, refuses another site's origin", async () => {
    h.userId = "owner1"; startPromo();
    const g = await adminGet(); const gb = await g.json();
    expect(g.headers.get("cache-control")).toBe("no-store");
    expect(gb.stored).toBe(false);
    expect(gb.announcements[0].id).toBe("year-end-elite-2026");
    expect(gb.promo.active).toBe(true);
    expect(gb.vars.price).toBe("$99.99");

    const edited = { ...gb.announcements[0], enabled: false };
    expect((await put({ announcements: [edited] }, "https://evil.example")).status).toBe(403);
    expect(h.writes).toEqual([]);
    expect((await put({ announcements: [{ ...edited, ctaHref: "javascript:1" }] })).status).toBe(400);
    expect((await put({ announcements: [{ ...edited, audience: ["elite"] }] })).status).toBe(400);
    expect((await put({ announcements: "x" })).status).toBe(400);
    expect(h.writes).toEqual([]);

    const ok = await put({ announcements: [edited] }, "http://localhost");
    expect(ok.status).toBe(200);
    expect(h.writes).toEqual([ANNOUNCEMENTS_KEY]);
    expect(h.writes).not.toContain(PROMO_START_KEY);
    expect(h.lists.length).toBe(1);
    h.userId = null;
    expect((await pub()).body.announcement).toBeNull(); // disabled now
  });
  it("updatedAt changes only for an announcement whose content changed", async () => {
    h.userId = "owner1";
    const a = { ...base(), updatedAt: 1000 };
    h.kv[ANNOUNCEMENTS_KEY] = JSON.stringify([a]);
    const same = await (await put({ announcements: [a] })).json();
    expect(same.announcements[0].updatedAt).toBe(1000);
    const changed = await (await put({ announcements: [{ ...a, title: { ...a.title, en: "New title" } }] })).json();
    expect(changed.announcements[0].updatedAt).toBeGreaterThan(1000);
  });
});

describe("wiring (source checks)", () => {
  const read = (p: string) => readFileSync(p, "utf8");
  it("the public route only READS the annual offer and never imports the function that starts it", () => {
    const route = read("app/api/announcements/active/route.ts");
    expect(route).toMatch(/currentPromo/);
    expect(route).not.toMatch(/establishPromoStart|PROMO_START_KEY|\.set\(/);
    const store = read("lib/announcementStore.ts") + read("lib/announcements.ts") + read("app/api/admin/announcements/route.ts");
    expect(store).not.toMatch(/establishPromoStart|elite:annual-promo/);
  });
  it("popup: delay, once per visit, other dialogs, hidden pages, non-modal", () => {
    const src = read("components/AnnouncementPopup.tsx");
    expect(src).toMatch(/SHOW_DELAY_MS/);
    expect(src).toMatch(/sessionStorage/);
    expect(src).toMatch(/isHiddenPath\(pathname\)/);
    expect(src).toMatch(/otherDialogOpen/);
    expect(src).toMatch(/aria-modal=\{preview \? undefined : false\}/);
    expect(src).not.toMatch(/localStorage/);
  });
  it("mounted through LazyGlobals, and the Announcements tab exists in the admin dashboard and its URL whitelist", () => {
    expect(read("components/LazyGlobals.tsx")).toMatch(/<AnnouncementPopup \/>/);
    const dash = read("components/admin/AdminDashboard.tsx");
    expect(dash).toMatch(/"announcements"/);
    expect(dash).toMatch(/<AnnouncementsPanel \/>/);
    expect(read("app/admin/page.tsx")).toMatch(/"announcements"/);
  });
  it("pricing, payment and subscription code is untouched by this feature", () => {
    for (const f of ["lib/elitePricing.ts", "lib/elitePromoStore.ts", "app/api/elite/pricing/route.ts"]) expect(read(f)).not.toMatch(/announcement/i);
  });
});
