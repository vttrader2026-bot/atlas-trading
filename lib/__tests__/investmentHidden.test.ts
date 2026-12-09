// INVEST-HIDE-v1: Investment Signals are hidden from members and the UI, while every stored record and the backend stay untouched.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { readFileSync } from "node:fs";

const h = vi.hoisted(() => ({
  userId: "owner-1" as string | null,
  calls: [] as string[],
  lists: { "atlas:investment-signals": [{ id: "i1", createdAt: 1, updatedAt: 1, tier: "free", asset: "BTC", pair: "BTC/USDT", thesis: "t", horizonMonths: 12, strategy: "s", zone: "", risks: "r", notes: "", status: "active" }] } as Record<string, unknown[]>,
}));
vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: h.userId }),
  clerkClient: async () => ({ users: { getUser: async () => ({ privateMetadata: {} }) } }),
}));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async lrange(k: string) { h.calls.push("lrange:" + k); return structuredClone(h.lists[k] ?? []); }
    async lpush(k: string) { h.calls.push("lpush:" + k); return 1; }
    async ltrim(k: string) { h.calls.push("ltrim:" + k); return "OK"; }
    async lset(k: string) { h.calls.push("lset:" + k); return "OK"; }
    async lrem(k: string) { h.calls.push("lrem:" + k); return 1; }
    async hget() { h.calls.push("hget"); return null; }
    async hset() { h.calls.push("hset"); return 1; }
    async get() { h.calls.push("get"); return null; }
    async set() { h.calls.push("set"); return "OK"; }
  },
}));

import { GET as LIST } from "@/app/api/investment-signals/route";
import { POST as PUBLISH } from "@/app/api/admin/investment-signals/route";
import { INVESTMENT_KEY, INVESTMENT_SIGNALS_VISIBLE } from "@/lib/investmentSignal";

const read = (f: string) => readFileSync(f, "utf8");
const GOOD = { confirm: true, tier: "free", asset: "BTC", thesis: "x", horizonMonths: 24, strategy: "y", zone: "", risks: "z", notes: "" };
const post = () => new Request("http://x/api/admin/investment-signals", { method: "POST", body: JSON.stringify(GOOD), headers: { host: "x" } });

beforeEach(() => {
  process.env.OWNER_CLERK_USER_ID = "owner-1";
  process.env.UPSTASH_REDIS_REST_URL = "https://fake"; process.env.UPSTASH_REDIS_REST_TOKEN = "fake";
  h.userId = "owner-1"; h.calls = [];
});

describe("switch", () => {
  it("is off", () => { expect(INVESTMENT_SIGNALS_VISIBLE).toBe(false); });
  it("the record key and schema are unchanged", () => {
    expect(INVESTMENT_KEY).toBe("atlas:investment-signals");
    const l = read("lib/investmentSignal.ts");
    for (const k of ["export type InvestmentSignal", "thesis: string", "horizonMonths: number", 'INVESTMENT_STATUSES = ["active", "review", "completed", "cancelled"]', "INVESTMENT_MAX = 50"]) expect(l).toContain(k);
  });
});

describe("member GET", () => {
  it("returns empty lists in the audited shape and never touches Redis, even for a free member, ELITE member or the owner", async () => {
    for (const id of ["m-1", "owner-1"]) {
      h.userId = id;
      const r = await LIST();
      expect(r.status).toBe(200);
      expect(await r.json()).toEqual({ investments: [], locked: [] });
    }
    expect(h.calls).toEqual([]);
  });
  it("a signed-out request is still refused", async () => { h.userId = null; expect((await LIST()).status).toBe(401); expect(h.calls).toEqual([]); });
  it("the stored record is still there afterwards", () => { expect(h.lists[INVESTMENT_KEY]).toHaveLength(1); });
});

describe("owner publish POST", () => {
  it("returns 404 for the owner and for everyone else, and writes and reads nothing", async () => {
    for (const id of ["owner-1", "m-1", null]) {
      h.userId = id as string | null;
      const r = await PUBLISH(post());
      expect(r.status).toBe(404);
    }
    expect(h.calls).toEqual([]);
    expect(h.lists[INVESTMENT_KEY]).toHaveLength(1);
  });
});

describe("backend kept (only the two entry routes changed)", () => {
  it("status and delete routes are untouched; no route was removed", () => {
    for (const f of ["app/api/admin/investment-signals/[id]/route.ts", "app/api/admin/investment-signals/[id]/status/route.ts"]) {
      const s = read(f); expect(s).not.toContain("INVESTMENT_SIGNALS_VISIBLE"); expect(s).toContain("requireOwner");
    }
    expect(read("app/api/investment-signals/route.ts")).toContain("investmentsForViewer");
    expect(read("app/api/admin/investment-signals/route.ts")).toContain("lpush");
  });
  it("no code path deletes the whole key or flushes data", () => {
    for (const f of ["app/api/investment-signals/route.ts", "app/api/admin/investment-signals/route.ts"]) expect(read(f)).not.toMatch(/\.del\(|flushdb|flushall|rename\(|lrem|lset/);
  });
  it("copy is kept for a later restore, in all three languages", () => {
    for (const l of ["en", "fr", "ar"]) { const s = read(`lib/i18n/parts/investSignals.${l}.ts`); expect(s).toContain("sectionInvest"); expect(s).toContain("shareToFeed"); expect(s).toContain("createPlan:"); }
  });
});

describe("UI entry points are not exposed", () => {
  it("Trade Feed: owner button, fetch, section, heading and dialog all sit behind the switch", () => {
    const p = read("app/trade-feed/page.tsx");
    expect(p).toMatch(/INVESTMENT_SIGNALS_VISIBLE && isOwner && <button[^>]*data-new-investment-signal/);
    expect(p).toMatch(/if \(!INVESTMENT_SIGNALS_VISIBLE \|\| !isLoaded \|\| !isSignedIn\) return;/);
    expect(p).toMatch(/INVESTMENT_SIGNALS_VISIBLE && \(investments\.length > 0 \|\| investLocked\.length > 0\) && \(\s*<section/);
    expect(p).toMatch(/INVESTMENT_SIGNALS_VISIBLE && \(investments\.length > 0 \|\| investLocked\.length > 0\) && trades/);
    expect(p).toContain("INVESTMENT_SIGNALS_VISIBLE && shareOpen");
  });
  it("Trade Feed keeps the Spot Swing feed, locked cards, My Journal and the owner Spot Swing controls", () => {
    const p = read("app/trade-feed/page.tsx");
    for (const k of ["<SignalCard", "LockedSignalCard", "SignalActions", "OwnerSignalControls", 'href="/journal"', "/api/trade-feed"]) expect(p, k).toContain(k);
  });
  it("Investor: the Share to Trade Feed button and dialog are hidden; DCA itself is untouched", () => {
    const p = read("app/investor/page.tsx");
    expect(p).toContain("onShare={INVESTMENT_SIGNALS_VISIBLE && isOwner ?");
    expect(p).toContain("INVESTMENT_SIGNALS_VISIBLE && share && <ShareInvestmentDialog");
    expect(p).toContain("<Dca doc={doc}"); expect(p).toContain("<Ledger"); expect(p).toContain("<Dashboard");
    const d = read("components/investor/Dca.tsx");
    expect(d).toContain("{onShare && <button"); // renders nothing when onShare is not passed
  });
  it("navigation, footer and quick-nav never had an Investment Signals entry", () => {
    for (const f of ["components/Nav.tsx", "components/Footer.tsx", "lib/quickNav.ts"]) expect(read(f)).not.toMatch(/investment-signals|investSignal|InvestmentSignal/);
  });
  it("Trade Plan, Journal, Radar, Analyzer and Market Intelligence pages do not reference Investment Signals", () => {
    for (const f of ["app/trade-plan/page.tsx", "app/journal/page.tsx", "app/radar/page.tsx", "app/analyzer/page.tsx", "app/market-intelligence/page.tsx"]) {
      try { expect(read(f), f).not.toMatch(/investment-signals|investSignal|InvestmentSignal/); } catch (e) { if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e; }
    }
  });
});

describe("plan comparisons", () => {
  it("neither the Free nor the ELITE list renders the Investment Ideas lines; other lines remain", () => {
    const p = read("app/elite/page.tsx");
    expect(p).not.toMatch(/eliteCompare\.(freeIdeas|ideas)\b/);
    for (const k of ["eliteCompare.freeSignals", "eliteCompare.freeAlerts", "eliteCompare.freeAnalyzer", "eliteCompare.freeWatchlist", "eliteCompare.spot", "eliteCompare.confirm", "eliteCompare.everythingFree"]) expect(p, k).toContain(k);
    expect(p).toContain('["eliteSection.g1", [t("eliteCompare.spot")]]');
  });
  it("the dictionary keys stay (restore), in all three languages", () => {
    for (const l of ["en", "fr", "ar"]) { const s = read(`lib/i18n/parts/eliteCompare.${l}.ts`); expect(s).toContain("freeIdeas"); expect(s).toContain("ideas:"); }
  });
});
