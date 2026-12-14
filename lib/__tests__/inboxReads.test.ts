// INBOX-READS-v1: the REAL inbox read path (lib/notificationInbox.ts) with an in-memory Redis that COUNTS what is read.
// Fakes: Redis and the entitlement lookup only. Nothing here touches a real service.
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  kv: {} as Record<string, unknown>,
  lists: {} as Record<string, string[]>,
  sets: {} as Record<string, Set<string>>,
  mgetKeys: [] as string[],
  mgetCalls: 0,
  lrangeCalls: 0,
  plans: {} as Record<string, { plan: "free" | "elite"; status: string }>,
  clerkCalls: 0,
  failNextLrange: false,
}));

vi.mock("@/lib/entitlements", () => ({ getEntitlements: async (id: string) => { h.clerkCalls++; return h.plans[id] ?? { plan: "free", status: "verified" }; } }));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async get(k: string) { return structuredClone(h.kv[k] ?? null); }
    async mget(...ks: string[]) { h.mgetCalls++; h.mgetKeys.push(...ks); return ks.map((k) => structuredClone(h.kv[k] ?? null)); }
    async lrange(k: string, a: number, b: number) { h.lrangeCalls++; if (h.failNextLrange) { h.failNextLrange = false; throw new Error("redis down"); } return (h.lists[k] ?? []).slice(a, b + 1); }
    async smembers(k: string) { return [...(h.sets[k] ?? [])]; }
    async sadd(k: string, ...ms: string[]) { for (const m of ms) (h.sets[k] ??= new Set()).add(m); return ms.length; }
    async expire() { return 1; }
  },
}));

import { Redis } from "@upstash/redis";
import { INBOX_PAGE, getInbox, invalidateInboxCache, markAllRead, markRead, setInboxCacheTtlForTests, visibleCampaigns } from "@/lib/notificationInbox";
import { HISTORY_MAX, INBOX_MAX, RETENTION_MS } from "@/lib/notificationCenter";

const redis = () => new (Redis as unknown as new (o: object) => import("@upstash/redis").Redis)({ url: "x", token: "y" });
const NOW = 1_800_000_000_000;
const DAY = 24 * 60 * 60 * 1000;
let seq = 0;
const cid = () => `00000000-0000-4000-8000-${String(++seq).padStart(12, "0")}`;
/** Adds a campaign the way createCampaign stores it: record + newest-first list entry. Returns its id. */
function add(o: { ageDays?: number; channel?: string; audience?: string; type?: string; promotional?: boolean; title?: string; legacy?: boolean } = {}) {
  const id = cid();
  const rec: Record<string, unknown> = {
    id, type: o.type ?? "update", audience: o.audience ?? "all", channel: o.channel ?? "in_app", url: "/radar", promotional: o.promotional ?? false,
    title: { en: o.title ?? "T", ar: "ع", fr: "F" }, message: { en: "M", ar: "م", fr: "Mf" },
    createdAt: NOW - (o.ageDays ?? 0) * DAY, status: "sent", pushCursor: "0",
  };
  if (o.legacy) { delete rec.status; delete rec.pushCursor; delete rec.promotional; } // an older (Phase 1) record
  h.kv[`notif:campaign:${id}`] = rec;
  (h.lists["notif:campaigns"] ??= []).unshift(id); // newest first
  return id;
}
const ids = async (user = "u1", now = NOW) => (await visibleCampaigns(redis(), user, now)).map((c) => c.id);

beforeEach(() => {
  Object.assign(h, { kv: {}, lists: {}, sets: {}, mgetKeys: [], mgetCalls: 0, lrangeCalls: 0, plans: {}, clerkCalls: 0, failNextLrange: false });
  setInboxCacheTtlForTests(0);
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("what is read from Redis", () => {
  it("an empty history costs one list read and no record reads", async () => {
    expect(await ids()).toEqual([]);
    expect(h.lrangeCalls).toBe(1);
    expect(h.mgetCalls).toBe(0);
  });
  it("a large history (100 campaigns, 90 of them older than 30 days) fetches only the retained page(s), not all 100 records", async () => {
    for (let i = 0; i < 90; i++) add({ ageDays: 31 + (89 - i) * 0.01 + 5 }); // oldest first, so the newest of these is added last of the old ones
    const recent: string[] = [];
    for (let i = 0; i < 10; i++) recent.push(add({ ageDays: 9 - i * 0.5 }));
    expect(h.lists["notif:campaigns"]).toHaveLength(100);
    const out = await ids();
    expect(out).toHaveLength(10);
    expect(new Set(out)).toEqual(new Set(recent));
    // the 10 recent ones sit in the first page, and the first expired record stops the walk: one page, not four
    expect(h.mgetKeys.length).toBeLessThanOrEqual(INBOX_PAGE);
    expect(h.mgetKeys.length).toBeLessThan(HISTORY_MAX);
  });
  it("when everything is recent the whole history is still read (same result as before, in pages)", async () => {
    for (let i = 0; i < HISTORY_MAX; i++) add({ ageDays: 29 - i * 0.2 });
    expect(await ids()).toHaveLength(HISTORY_MAX);
    expect(h.mgetKeys).toHaveLength(HISTORY_MAX);
    expect(h.mgetCalls).toBe(Math.ceil(HISTORY_MAX / INBOX_PAGE));
  });
  it("the retention boundary is exact: 30 days is kept, one millisecond more is not", async () => {
    const keep = add({ ageDays: 0 });
    h.kv[`notif:campaign:${keep}`] = { ...(h.kv[`notif:campaign:${keep}`] as object), createdAt: NOW - RETENTION_MS };
    const drop = add({ ageDays: 0 });
    h.kv[`notif:campaign:${drop}`] = { ...(h.kv[`notif:campaign:${drop}`] as object), createdAt: NOW - RETENTION_MS - 1 };
    h.lists["notif:campaigns"] = [keep, drop].reverse().reverse(); // keep (newer) first
    expect(await ids()).toEqual([keep]);
  });
});

describe("what a member may see (unchanged rules)", () => {
  it("expired campaigns never appear, even when they are still in the list", async () => {
    const live = add({ ageDays: 3 });
    add({ ageDays: 45 });
    add({ ageDays: 400 });
    expect(await ids()).toEqual([live]);
  });
  it("a record that expired in Redis (list entry without a record) or is unreadable is skipped without hiding the others", async () => {
    const a = add({ ageDays: 1 });
    const gone = add({ ageDays: 2 });
    delete h.kv[`notif:campaign:${gone}`];
    const junk = add({ ageDays: 3 });
    h.kv[`notif:campaign:${junk}`] = { nonsense: true };
    const b = add({ ageDays: 4 });
    expect((await ids()).sort()).toEqual([a, b].sort());
  });
  it("in-app and both are listed; push-only never is", async () => {
    const inApp = add({ channel: "in_app" });
    const both = add({ channel: "both" });
    add({ channel: "push" });
    expect((await ids()).sort()).toEqual([inApp, both].sort());
  });
  it("audience: free / elite / all follow the member's VERIFIED plan; an unverifiable plan sees neither tier campaign", async () => {
    const all = add({ audience: "all" }), free = add({ audience: "free" }), elite = add({ audience: "elite" });
    h.plans = { f: { plan: "free", status: "verified" }, e: { plan: "elite", status: "verified" }, x: { plan: "free", status: "unverified" } };
    expect((await ids("f")).sort()).toEqual([all, free].sort());
    expect((await ids("e")).sort()).toEqual([all, elite].sort());
    expect(await ids("x")).toEqual([all]);
  });
  it("audience: beginner / trader come from the member's own profile", async () => {
    const b = add({ audience: "beginner" }), t = add({ audience: "trader" });
    h.kv["user:u-b:interest"] = { experience: "beginner" };
    h.kv["user:u-t:interest"] = { experience: "trader" };
    expect(await ids("u-b")).toEqual([b]);
    expect(await ids("u-t")).toEqual([t]);
    expect(await ids("u-none")).toEqual([]);
  });
  it("promotional designation does not hide an in-app notice (consent applies to push, not to the member's own inbox)", async () => {
    const promo = add({ type: "promotion", promotional: true, channel: "both" });
    expect(await ids("opted-out")).toEqual([promo]);
  });
  it("an older (Phase 1) record without status / promotional fields is still shown", async () => {
    const old = add({ legacy: true, ageDays: 5 });
    expect(await ids()).toEqual([old]);
  });
  it("what the member receives contains no campaign metadata", async () => {
    add({ audience: "elite", channel: "both", promotional: true, type: "promotion" });
    h.plans = { e: { plan: "elite", status: "verified" } };
    const inbox = await getInbox(redis(), "e", NOW);
    expect(Object.keys(inbox.items[0]).sort()).toEqual(["createdAt", "id", "message", "read", "title", "type", "url"]);
    expect(JSON.stringify(inbox)).not.toMatch(/audience|promotional|channel|push|status|cursor/i);
  });
});

describe("read state, unread count and the 50-item limit", () => {
  it("unread counts, mark-one and mark-all behave as before", async () => {
    const a = add({ ageDays: 1 }), b = add({ ageDays: 2 }), c = add({ ageDays: 3 });
    expect((await getInbox(redis(), "u1", NOW)).unread).toBe(3);
    expect(await markRead(redis(), "u1", b, NOW)).toBe(true);
    let box = await getInbox(redis(), "u1", NOW);
    expect(box.unread).toBe(2);
    expect(box.items.find((i) => i.id === b)?.read).toBe(true);
    expect(await markAllRead(redis(), "u1", [a, b, c], NOW)).toBe(2); // b was already read
    box = await getInbox(redis(), "u1", NOW);
    expect(box.unread).toBe(0);
  });
  it("read state is per member", async () => {
    const a = add();
    await markRead(redis(), "u1", a, NOW);
    expect((await getInbox(redis(), "u1", NOW)).unread).toBe(0);
    expect((await getInbox(redis(), "u2", NOW)).unread).toBe(1);
  });
  it("a member can mark only what they can see (a push-only, expired or other-tier id is refused and stores nothing)", async () => {
    const pushOnly = add({ channel: "push" }), old = add({ ageDays: 40 }), elite = add({ audience: "elite" });
    h.plans = { f: { plan: "free", status: "verified" } };
    for (const id of [pushOnly, old, elite]) expect(await markRead(redis(), "f", id, NOW)).toBe(false);
    expect(await markAllRead(redis(), "f", [pushOnly, old, elite], NOW)).toBe(0);
    expect(h.sets["user:f:notif-read"]).toBeUndefined();
  });
  it("the inbox lists at most 50 (newest first), reports the real total and counts unread over what is listed", async () => {
    for (let i = 0; i < 70; i++) add({ ageDays: 29 - i * 0.4 });
    const box = await getInbox(redis(), "u1", NOW);
    expect(box.items).toHaveLength(INBOX_MAX);
    expect(box.total).toBe(70);
    expect(box.unread).toBe(INBOX_MAX);
    expect(box.items[0].createdAt).toBeGreaterThan(box.items[INBOX_MAX - 1].createdAt);
  });
});

describe("the short-lived shared cache", () => {
  beforeEach(() => setInboxCacheTtlForTests(60_000));

  it("repeated requests inside the lifetime reuse ONE read of the campaign list", async () => {
    add(); add();
    await ids("a"); await ids("b"); await ids("a");
    expect(h.lrangeCalls).toBe(1);
    expect(h.mgetCalls).toBe(1);
  });
  it("concurrent requests share one in-flight read", async () => {
    add(); add();
    await Promise.all([ids("a"), ids("b"), ids("c"), ids("d")]);
    expect(h.lrangeCalls).toBe(1);
  });
  it("ISOLATION: the cache holds only the global campaign list; each member still gets their own audience, plan check and read state", async () => {
    const all = add({ audience: "all" }), free = add({ audience: "free" }), elite = add({ audience: "elite" });
    h.plans = { f: { plan: "free", status: "verified" }, e: { plan: "elite", status: "verified" } };
    const fBox = await getInbox(redis(), "f", NOW);       // fills the cache
    await markRead(redis(), "f", all, NOW);                // f's read state changes...
    const eBox = await getInbox(redis(), "e", NOW);       // ...e is served from the same cache
    const fAgain = await getInbox(redis(), "f", NOW);
    expect(h.lrangeCalls).toBe(1);                          // everything above used one cached list
    expect(fBox.items.map((i) => i.id).sort()).toEqual([all, free].sort());
    expect(eBox.items.map((i) => i.id).sort()).toEqual([all, elite].sort());
    expect(eBox.items.find((i) => i.id === all)?.read).toBe(false); // f marking it read did not touch e
    expect(fAgain.items.find((i) => i.id === all)?.read).toBe(true);
    expect(JSON.stringify(eBox)).not.toContain(free);       // e never sees f's tier campaign
    expect(JSON.stringify(fBox)).not.toContain(elite);
  });
  it("a caller cannot change what the next caller gets (the shared list is copied per request)", async () => {
    add(); add();
    const first = await visibleCampaigns(redis(), "u1", NOW);
    first.length = 0;
    expect(await ids("u2")).toHaveLength(2);
  });
  it("retention is re-checked on every request even when the list is cached", async () => {
    const a = add({ ageDays: 29.9 });
    expect(await ids("u1", NOW)).toEqual([a]);
    expect(await ids("u1", NOW + 2 * DAY)).toEqual([]); // 31.9 days old by then
    expect(h.lrangeCalls).toBe(1);
  });
  it("it refreshes after the lifetime and right away on the instance that created a campaign", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    try {
      vi.setSystemTime(1_000_000);
      add();
      expect(await ids()).toHaveLength(1);
      add();
      expect(await ids()).toHaveLength(1);              // still the cached list
      invalidateInboxCache();                             // what createCampaign does
      expect(await ids()).toHaveLength(2);
      add();
      vi.setSystemTime(1_000_000 + 60_001);
      expect(await ids()).toHaveLength(3);              // lifetime over
    } finally { vi.useRealTimers(); }
  });
  it("a failed read is not remembered: the next request tries again", async () => {
    add();
    h.failNextLrange = true;
    await expect(visibleCampaigns(redis(), "u1", NOW)).rejects.toThrow("redis down");
    expect(await ids()).toHaveLength(1);
    expect(h.lrangeCalls).toBe(2);
  });
});
