// DCA-DUE-v1: due DCA purchases show on the bell. Derived from the member's own plans (UTC), read-only, and it stays until the
// purchase is recorded. No push, no stored reminder state, no automatic purchase.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { NextResponse } from "next/server";

const dicts = vi.hoisted(() => ({ en: {} as Record<string, string>, ar: {} as Record<string, string>, fr: {} as Record<string, string> }));
const investorEnD = dicts.en, investorArD = dicts.ar, investorFrD = dicts.fr;
const h = vi.hoisted(() => ({
  user: null as string | null,
  lang: "en" as "en" | "ar" | "fr",
  store: new Map<string, unknown>(),
  writes: 0,
  fail: false,
}));
vi.mock("@/lib/userStore", () => ({
  requireUser: async () =>
    h.user
      ? {
          userId: h.user,
          redis: {
            get: async (k: string) => { if (h.fail) throw new Error("redis down"); return h.store.get(k) ?? null; },
            set: async () => { h.writes++; },
            eval: async () => { h.writes++; return 1; },
          },
        }
      : NextResponse.json({ error: "Unauthorized" }, { status: 401 }),
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/i18n", () => ({
  useLanguage: () => ({
    lang: h.lang,
    t: (k: string) => (k === "nav.notifications" ? "Notifications" : k.startsWith("investor.") ? ({ en: investorEnD, ar: investorArD, fr: investorFrD } as Record<string, Record<string, string>>)[h.lang][k.slice(9)] ?? k : k),
  }),
}));

import { GET } from "@/app/api/me/dca-due/route";
import { dueDcaDetails, dueDcaSlots, utcToday } from "@/lib/investor/dcaDue";
import { NotificationBellView } from "@/components/NotificationBell";
import { DcaDueBannerView } from "@/components/investor/DcaDueBanner";
import { investorEn } from "@/lib/i18n/parts/investor.en";
import { investorAr } from "@/lib/i18n/parts/investor.ar";
import { investorFr } from "@/lib/i18n/parts/investor.fr";
import type { DcaPlan, InvestorDoc, Purchase } from "@/lib/investor/model";

const plan = (o: Partial<DcaPlan> = {}): DcaPlan => ({
  id: "p1", name: "BTC plan", asset: "BTC", budget: 1000, initial: 0,
  recurring: { amount: 100, frequency: "weekly", startDate: "2026-11-25", count: 4 },
  dips: [], refPrice: 100000, createdAt: "2026-11-01T00:00:00.000Z", ...o,
});
const buy = (slot: string, planId = "p1"): Purchase => ({ id: `b-${planId}-${slot}`, asset: "BTC", date: "2026-11-25", qty: 0.001, price: 100000, fee: 0, planId, slot });
const doc = (plans: DcaPlan[], purchases: Purchase[] = []): InvestorDoc => ({ revision: 3, purchases, sales: [], cash: [], plans, manualPrices: {}, bnbDiscount: false });
const TODAY = "2026-12-02";

beforeEach(() => { vi.useFakeTimers(); vi.setSystemTime(new Date("2026-12-02T00:30:00Z")); h.user = "u1"; h.store.clear(); h.writes = 0; h.fail = false; h.lang = "en"; });
afterEach(() => vi.useRealTimers());

describe("dueDcaSlots (pure, UTC)", () => {
  it("lists recurring slots whose date has come and have no recorded purchase", () => {
    // weekly from 2025-11-25: r1 11-25, r2 12-02 (today), r3 12-09, r4 12-16
    expect(dueDcaSlots(doc([plan()]), TODAY)).toEqual([{ planId: "p1", slot: "r1" }, { planId: "p1", slot: "r2" }]);
  });
  it("a due slot stays due until THAT slot's purchase is recorded, then only that slot clears", () => {
    expect(dueDcaSlots(doc([plan()]), TODAY).map((s) => s.slot)).toEqual(["r1", "r2"]);
    expect(dueDcaSlots(doc([plan()]), TODAY).map((s) => s.slot)).toEqual(["r1", "r2"]); 
    expect(dueDcaSlots(doc([plan()], [buy("r1")]), TODAY).map((s) => s.slot)).toEqual(["r2"]);
    expect(dueDcaSlots(doc([plan()], [buy("r1"), buy("r2")]), TODAY)).toEqual([]);
  });
  it("a purchase recorded for another plan or a different slot does not clear it", () => {
    expect(dueDcaSlots(doc([plan()], [buy("r1", "other"), buy("r3")]), TODAY).map((s) => s.slot)).toEqual(["r1", "r2"]);
  });
  it("is per slot and per plan; initial buys count; dip levels are never due; future slots are not due", () => {
    const a = plan({ id: "a", initial: 50 });
    const b = plan({ id: "b", dips: [{ dropPct: 5, amount: 10 }], recurring: { amount: 10, frequency: "monthly", startDate: "2026-12-20", count: 2 } });
    expect(dueDcaSlots(doc([a, b]), TODAY).filter((s) => s.planId === "b")).toEqual([]);
    expect(dueDcaSlots(doc([a]), TODAY)[0]).toEqual({ planId: "a", slot: "initial" });
  });
  it("closed and completed plans are not due", () => {
    expect(dueDcaSlots(doc([plan({ closedAt: "2026-11-30T00:00:00.000Z" })]), TODAY)).toEqual([]);
    expect(dueDcaSlots(doc([plan({ recurring: { amount: 100, frequency: "weekly", startDate: "2026-11-25", count: 1 } })], [buy("r1")]), TODAY)).toEqual([]);
  });
  it("evaluates dates in UTC", () => {
    expect(utcToday(Date.parse("2026-12-02T23:59:59Z"))).toBe("2026-12-02");
    expect(utcToday(Date.parse("2026-12-03T00:00:00Z"))).toBe("2026-12-03");
    expect(dueDcaSlots(doc([plan()]), "2026-12-01").map((s) => s.slot)).toEqual(["r1"]);
  });
  it("does not modify the document it reads", () => {
    const d = doc([plan()]); const before = JSON.stringify(d);
    dueDcaSlots(d, TODAY);
    expect(JSON.stringify(d)).toBe(before);
  });
});

describe("GET /api/me/dca-due", () => {
  it("401 when logged out", async () => { h.user = null; expect((await GET()).status).toBe(401); });
  it("counts the member's own due slots, no-store, and writes nothing", async () => {
    h.store.set("user:u1:investor", doc([plan()]));
    h.store.set("user:u2:investor", doc([plan({ recurring: { amount: 1, frequency: "weekly", startDate: "2026-11-01", count: 9 } })]));
    const res = await GET();
    expect(res.headers.get("Cache-Control")).toBe("no-store");
    expect(await res.json()).toEqual({ count: 2, due: [
      { planId: "p1", slot: "r1", planName: "BTC plan", asset: "BTC", date: "2026-11-25", amount: 100 },
      { planId: "p1", slot: "r2", planName: "BTC plan", asset: "BTC", date: "2026-12-02", amount: 100 },
    ] });
    expect(h.writes).toBe(0);
    expect(JSON.stringify(h.store.get("user:u1:investor"))).toBe(JSON.stringify(doc([plan()]))); // plans and purchases untouched
  });
  it("stays active across repeated calls and clears only once the purchase is recorded", async () => {
    h.store.set("user:u1:investor", doc([plan()]));
    expect((await (await GET()).json()).count).toBe(2);
    expect((await (await GET()).json()).count).toBe(2); // opening /investor (or anything) does not clear it
    h.store.set("user:u1:investor", doc([plan()], [buy("r1")]));
    expect((await (await GET()).json()).count).toBe(1);
    h.store.set("user:u1:investor", doc([plan()], [buy("r1"), buy("r2")]));
    expect((await (await GET()).json()).count).toBe(0);
  });
  it("a new user, a corrupt document, or a Redis failure gives count 0 instead of an error", async () => {
    expect((await (await GET()).json()).count).toBe(0);
    h.store.set("user:u1:investor", { nonsense: true });
    expect((await (await GET()).json()).count).toBe(0);
    h.fail = true;
    expect((await (await GET()).json()).count).toBe(0);
  });
  it("has no POST (nothing to mark as seen) and no push", () => {
    const src = readFileSync("app/api/me/dca-due/route.ts", "utf8");
    expect(src).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
    expect(src).not.toMatch(/web-push|sendToUser|@\/lib\/push|redis\.(set|eval|del|hset)/);
  });
});

describe("the bell", () => {
  const bell = (count: number, latestId: string | null, dueCount?: number) => renderToStaticMarkup(createElement(NotificationBellView, { count, latestId, dueCount }));
  it("always opens the notification inbox; the video count and label are unchanged when nothing is due (NOTIFY-CENTER-v2)", () => {
    expect(bell(0, null)).toContain('href="/notifications"');
    expect(bell(1, "abcdefghijk")).toContain('href="/notifications"');
    expect(bell(1, "abcdefghijk")).toContain('data-new-videos="1"');
    expect(bell(3, "abcdefghijk")).toContain("3 new videos");
    expect(bell(3, "abcdefghijk", 0)).not.toContain("data-dca-due");
  });
  it("with only DCA purchases due: badge and label, opening the inbox (which lists the reminder and links to /investor)", () => {
    const one = bell(0, null, 1);
    expect(one).toContain('href="/notifications"'); expect(one).toContain('data-dca-due="1"'); expect(one).toContain('aria-label="1 DCA purchase due"'); expect(one).toContain(">1</span>");
    expect(bell(0, null, 4)).toContain("4 DCA purchases due");
  });
  it("with both videos and DCA due: one combined badge and label", () => {
    const m = bell(2, "abcdefghijk", 3);
    expect(m).toContain('href="/notifications"'); expect(m).toContain('data-new-videos="2"'); expect(m).toContain('data-dca-due="3"');
    expect(m).toContain("2 new videos · 3 DCA purchases due"); expect(m).toContain(">5</span>");
    expect(bell(8, null, 5)).toContain(">9+</span>");
  });
  it("is labelled in French and Arabic", () => {
    h.lang = "fr"; expect(bell(0, null, 2)).toContain("2 achats DCA à effectuer");
    h.lang = "ar"; expect(bell(0, null, 2)).toContain("2 عمليات شراء DCA مستحقة");
  });
  it("only reads: the bell gets the DCA count from the one /api/me/bell request and never writes or records a purchase", () => {
    const src = readFileSync("components/NotificationBell.tsx", "utf8");
    expect(readFileSync("lib/bellSummary.ts", "utf8")).toContain('fetch("/api/me/bell", { cache: "no-store" })');
    expect(src).not.toMatch(/api\/me\/(dca-due|investor)/);
    // the server side mirrors the dca-due route and only reads
    const data = readFileSync("lib/bellData.ts", "utf8");
    expect(data).toContain("dueDcaDetails(parsed.doc, utcToday())");
    expect(data).not.toMatch(/redis\.(set|del|hset|sadd|lpush|eval|expire)/);
    expect(readFileSync("app/api/me/bell/route.ts", "utf8")).not.toMatch(/export async function (POST|PUT|PATCH|DELETE)/);
  });
});

describe("the Investor banner (display only)", () => {
  Object.assign(dicts.en, investorEn); Object.assign(dicts.ar, investorAr); Object.assign(dicts.fr, investorFr);
  const row = (n: number, o: Partial<{ planName: string; amount: number }> = {}) => ({ planId: `p${n}`, slot: "r1", planName: o.planName ?? `Plan ${n}`, asset: "BTC", date: "2026-12-0" + n, amount: o.amount ?? 100 });
  const view = (due: ReturnType<typeof row>[]) => renderToStaticMarkup(createElement(DcaDueBannerView, { due, onOpen: () => undefined }));
  it("is hidden when nothing is due", () => { expect(view([])).toBe(""); });
  it("shows the count, plan name, scheduled date and amount for one due purchase", () => {
    const m = view([row(1, { planName: "Monthly BTC" })]);
    expect(m).toContain('data-dca-due-banner="1"'); expect(m).toContain("1 DCA purchase is due");
    expect(m).toContain("Monthly BTC"); expect(m).toContain("2026-12-01"); expect(m).toContain("$100.00"); expect(m).toContain('role="status"');
    expect(m).toContain("Atlas never buys for you");
  });
  it("lists at most three purchases and summarises the rest", () => {
    const m = view([1, 2, 3, 4, 5].map((n) => row(n)));
    expect(m).toContain("\u20665\u2069 DCA purchases are due"); expect(m).toContain("Plan 3"); expect(m).not.toContain("Plan 4"); expect(m).toContain("+ \u20662\u2069 more");
  });
  it("shows a dash when the amount is not available and escapes plan names", () => {
    const m = view([row(1, { amount: 0, planName: "<b>x</b>" })]);
    expect(m).toContain("—"); expect(m).not.toContain("<b>x</b>"); expect(m).toContain("&lt;b&gt;x&lt;/b&gt;");
  });
  it("is available in French and Arabic", () => {
    h.lang = "fr"; expect(view([row(1)])).toContain("1 achat DCA est à effectuer");
    h.lang = "ar"; const ar = view([row(1), row(2)]); expect(ar).toContain("عمليات شراء DCA مستحقة"); expect(ar).toContain("فتح خطط DCA");
  });
  it("has the same keys in en, ar and fr", () => {
    const keys = Object.keys(investorEn).filter((k) => k.startsWith("dcaDue")).sort();
    expect(keys.length).toBe(6);
    expect(Object.keys(investorAr).filter((k) => k.startsWith("dcaDue")).sort()).toEqual(keys);
    expect(Object.keys(investorFr).filter((k) => k.startsWith("dcaDue")).sort()).toEqual(keys);
  });
  it("is wired at the top of the page, refreshes on every save, and never writes", () => {
    const page = readFileSync("app/investor/page.tsx", "utf8");
    expect(page).toContain("<DcaDueBanner refreshKey={doc.revision}");
    const src = readFileSync("components/investor/DcaDueBanner.tsx", "utf8");
    expect(src).toContain('fetch("/api/me/dca-due", { cache: "no-store" })');
    expect(src).not.toMatch(/method:|commit\(|api\/me\/investor/);
  });
  it("dueDcaSlots and dueDcaDetails agree, oldest first", () => {
    const d = doc([plan()]);
    expect(dueDcaDetails(d, TODAY).map(({ planId, slot }) => ({ planId, slot }))).toEqual(dueDcaSlots(d, TODAY));
    expect(dueDcaDetails(d, TODAY)[0].date <= dueDcaDetails(d, TODAY)[1].date).toBe(true);
  });
});
