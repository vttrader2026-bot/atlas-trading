// NOTIFY-CENTER-v2: the REAL admin and member routes, rules and Redis key logic run; only Clerk, the entitlement lookup, web-push
// delivery, the video library and Redis are fakes (an in-memory Redis with the commands these files use).
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  userId: null as string | null,
  plans: {} as Record<string, { plan: "free" | "elite"; status: string }>,
  kv: {} as Record<string, unknown>,
  lists: {} as Record<string, unknown[]>,
  sets: {} as Record<string, Set<string>>,
  pageSize: 2,
  repeatFirstOnEveryPage: false,
  failAudit: false,
  noRedis: false,
  sent: [] as { userId: string; en: string; ar: string; fr: string; url: string; tag?: string }[],
  clerkCalls: 0,
  hashes: {} as Record<string, number>,
  sendMode: {} as Record<string, "throw" | "zero" | "unknown" | "hang" | "slow" | "lateReject">,
  slowMs: 30,
  vapid: { ok: true } as { ok: true } | { ok: false; reason: string },
  sendCalls: 0,
  entDelay: {} as Record<string, number>,
  gate: null as null | Promise<void>,
  failSet: [] as string[], // member ids whose permanent delivery marker (non-NX set of notif:pushed:*) is refused
  hangUncertainWrites: false, // Redis calls that record uncertainty never answer
  failUncertainSadd: false, // the uncertain-set write is refused too
  onLockRead: null as null | (() => void), // runs right after a GET of a run-lock key returns (simulates the expire-and-retake race)
  evalCalls: [] as { script: string; keys: string[]; args: unknown[] }[],
}));

vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: h.userId }) }));
vi.mock("@/lib/entitlements", () => ({
  getEntitlements: async (id: string) => { h.clerkCalls++; if (h.entDelay[id]) await new Promise((r) => setTimeout(r, h.entDelay[id])); return h.plans[id] ?? { plan: "free", status: "unverified" }; },
}));
vi.mock("@/lib/videoStore", () => ({ loadPublished: async () => [] }));
vi.mock("@/lib/push", () => ({
  PUSH_USERS_KEY: "push:users",
  subsKey: (id: string) => `user:${id}:push`,
  vapidStatus: () => h.vapid,
  sendToUserDetailed: async (userId: string, build: (l: "en" | "ar" | "fr") => { title: string; body: string; url: string; tag?: string }) => {
    h.sendCalls++;
    if (h.gate) await h.gate;
    const mode = h.sendMode[userId];
    const devices = h.hashes[`user:${userId}:push`] ?? 0;
    if (mode === "throw") throw new Error("push service down");
    if (mode === "hang") return new Promise(() => undefined); // a hung endpoint: never answers
    if (mode === "slow") await new Promise((r) => setTimeout(r, h.slowMs));
    if (mode === "lateReject") { await new Promise((r) => setTimeout(r, h.slowMs)); return { devices: 1, delivered: 0, rejected: 1, unknown: 0 }; } // answers AFTER the member deadline
    if (mode === "zero") return { devices, delivered: 0, rejected: devices, unknown: 0 };
    if (mode === "unknown") return { devices: 1, delivered: 0, rejected: 0, unknown: 1 };
    h.sent.push({ userId, en: build("en").title, ar: build("ar").title, fr: build("fr").title, url: build("en").url, tag: build("en").tag });
    return { devices: 1, delivered: 1, rejected: 0, unknown: 0 };
  },
}));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async get(k: string) {
      const v = structuredClone(h.kv[k] ?? null);
      if (k.startsWith("notif:runlock:") && h.onLockRead) { const f = h.onLockRead; h.onLockRead = null; f(); }
      return v;
    }
    async eval(script: string, keys: string[], args: unknown[]) {
      h.evalCalls.push({ script, keys, args });
      // atomic compare-and-delete (one step, nothing can run between the compare and the delete)
      if (script.includes('redis.call("get", KEYS[1]) == ARGV[1]')) { if (h.kv[keys[0]] === args[0]) { delete h.kv[keys[0]]; return 1; } return 0; }
      throw new Error("unexpected script");
    }
    async sismember(k: string, m: string) { return h.sets[k]?.has(m) ? 1 : 0; }
    async mget(...ks: string[]) { return ks.map((k) => structuredClone(h.kv[k] ?? null)); }
    async set(k: string, v: unknown, o?: { nx?: boolean }) { if (h.hangUncertainWrites && v === "uncertain") return new Promise(() => undefined); if (!o?.nx && k.startsWith("notif:pushed:") && h.failSet.some((m) => k.endsWith(`:${m}`))) throw new Error("redis write refused"); if (o?.nx && k in h.kv) return null; h.kv[k] = structuredClone(v); return "OK"; }
    async del(k: string) { const had = k in h.kv || k in h.sets; delete h.kv[k]; delete h.sets[k]; return had ? 1 : 0; }
    async expire() { return 1; }
    async lpush(k: string, v: unknown) {
      if (h.failAudit && k === "atlas:admin-audit") throw new Error("redis down");
      (h.lists[k] ??= []).unshift(structuredClone(v)); return h.lists[k].length;
    }
    async ltrim(k: string, a: number, b: number) { h.lists[k] = (h.lists[k] ?? []).slice(a, b + 1); return "OK"; }
    async lrange(k: string, a: number, b: number) { return (h.lists[k] ?? []).slice(a, b + 1); }
    async sadd(k: string, ...ms: string[]) {
      if (h.hangUncertainWrites && k.startsWith("notif:pushuncertain:")) return new Promise(() => undefined);
      if (h.failUncertainSadd && k.startsWith("notif:pushuncertain:")) throw new Error("redis write refused");
      for (const m of ms) (h.sets[k] ??= new Set()).add(m); return ms.length; }
    async smembers(k: string) { return [...(h.sets[k] ?? [])]; }
    async hlen(k: string) { return h.hashes[k] ?? 0; }
    async srem(k: string, ...ms: string[]) { let n = 0; for (const m of ms) if (h.sets[k]?.delete(m)) n++; return n; }
    async hincrby(k: string, f: string, by: number) { const hk = `${k}#${f}`; h.kv[hk] = (Number(h.kv[hk]) || 0) + by; return h.kv[hk]; }
    async scard(k: string) { return (h.sets[k] ?? new Set()).size; }
    async sscan(k: string, cursor: string | number, _o?: unknown) {
      const all = [...(h.sets[k] ?? [])];
      const at = Number(cursor) || 0;
      const page = all.slice(at, at + h.pageSize);
      if (h.repeatFirstOnEveryPage && all[0] && at > 0) page.unshift(all[0]); // SSCAN may return an element more than once
      const next = at + h.pageSize >= all.length ? 0 : at + h.pageSize;
      return [String(next), page];
    }
  },
}));
vi.mock("@/lib/redis", async () => {
  const { Redis } = await import("@upstash/redis");
  return { getRedis: () => (h.noRedis ? null : new Redis({ url: "x", token: "y" })) };
});

import { Redis as RedisCtor } from "@upstash/redis";
import { GET as adminGet, POST as adminPost } from "@/app/api/admin/notifications/route";
import { GET as meGet } from "@/app/api/me/notifications/route";
import { POST as readPost } from "@/app/api/me/notifications/read/route";
import { GET as bellGet } from "@/app/api/me/bell/route";
import { MAX_PUSH_ATTEMPTS, RELEASE_LOCK_SCRIPT, TIMING, createCampaign, deferredKey, failedKey, inflightKey, pushedKey, runLockKey, runPush, triesKey, uncertainKey, unverifiedKey } from "@/lib/notificationCenterServer";
import { loadCampaign } from "@/lib/notificationInbox";
import { validateNotification } from "@/lib/notificationCenter";

const OWNER = "owner1";
const ID1 = "00000000-0000-4000-8000-000000000001";
const DEFAULT_TIMING = { ...TIMING };
const draft = (o: Record<string, unknown> = {}) => ({
  type: "update", audience: "all", channel: "in_app", url: "/radar",
  title: { en: "Hello", ar: "مرحبا", fr: "Bonjour" }, message: { en: "Body", ar: "نص", fr: "Texte" }, promotional: false, ...o,
});
let n = 0;
const sendId = () => `send-id-${String(++n).padStart(8, "0")}`;
const post = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://x.test/api/admin/notifications", { method: "POST", headers: { host: "x.test", "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const send = (d: unknown, extra: Record<string, unknown> = {}) => adminPost(post({ notification: d, confirm: true, sendId: sendId(), ...extra }));
const memberPost = (body: unknown, headers: Record<string, string> = {}) =>
  new Request("http://x.test/api/me/notifications/read", { method: "POST", headers: { host: "x.test", "content-type": "application/json", ...headers }, body: JSON.stringify(body) });
const redisFor = () => new (RedisCtor as unknown as new (o: object) => import("@upstash/redis").Redis)({ url: "x", token: "y" });
const campaigns = () => Object.keys(h.kv).filter((k) => k.startsWith("notif:campaign:"));
const as = (id: string | null) => { h.userId = id; };
const inbox = async () => (await meGet()).json() as Promise<{ items: { id: string; read: boolean; title: Record<string, string> }[]; unread: number }>;
const subscribe = (...ids: string[]) => { h.sets["push:users"] = new Set(ids); };
const prefs = (id: string, p: Record<string, boolean>) => { h.kv[`user:${id}:prefs`] = { enabled: true, ...p }; };

beforeEach(() => {
  Object.assign(h, { userId: null, plans: {}, kv: {}, lists: {}, sets: {}, pageSize: 2, repeatFirstOnEveryPage: false, failAudit: false, noRedis: false, sent: [], clerkCalls: 0, hashes: {}, sendMode: {}, slowMs: 30, vapid: { ok: true }, sendCalls: 0, entDelay: {}, gate: null, failSet: [], hangUncertainWrites: false, failUncertainSadd: false, onLockRead: null, evalCalls: [] });
  Object.assign(TIMING, DEFAULT_TIMING);
  process.env.OWNER_CLERK_USER_ID = OWNER;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("admin API: access", () => {
  it("signed-out, and signed-in non-owners, get 404 on every method and nothing is stored", async () => {
    for (const who of [null, "member1"]) {
      as(who);
      expect((await adminGet(new Request("http://x.test/api/admin/notifications"))).status).toBe(404);
      expect((await send(draft())).status).toBe(404);
      expect((await adminPost(post({ action: "preview", notification: draft() }))).status).toBe(404);
    }
    expect(campaigns()).toHaveLength(0);
    expect(h.lists["atlas:admin-audit"]).toBeUndefined();
  });
  it("a cross-site Origin is refused for the owner", async () => {
    as(OWNER);
    const r = await adminPost(post({ notification: draft(), confirm: true, sendId: sendId() }, { origin: "https://evil.example" }));
    expect(r.status).toBe(403);
    expect(campaigns()).toHaveLength(0);
  });
  it("with OWNER_CLERK_USER_ID unset nobody is the owner", async () => {
    delete process.env.OWNER_CLERK_USER_ID;
    as(OWNER);
    expect((await send(draft())).status).toBe(404);
  });
  it("503 when Redis is not configured", async () => {
    as(OWNER); h.noRedis = true;
    expect((await send(draft())).status).toBe(503);
  });
});

describe("admin API: validation, preview, confirmation", () => {
  beforeEach(() => as(OWNER));
  it("preview stores and sends nothing and reports the subscriber count", async () => {
    subscribe("a", "b", "c");
    const r = await adminPost(post({ action: "preview", notification: draft({ channel: "both" }) }));
    expect(await r.json()).toMatchObject({ inApp: true, push: true, pushSubscribers: 3, retentionDays: 30 });
    expect(campaigns()).toHaveLength(0);
    expect(h.sent).toHaveLength(0);
  });
  it("send without confirm:true, without a sendId, or with invalid content is refused", async () => {
    expect((await adminPost(post({ notification: draft(), sendId: sendId() }))).status).toBe(400);
    expect((await adminPost(post({ notification: draft(), confirm: true }))).status).toBe(400);
    expect((await adminPost(post({ notification: draft(), confirm: true, sendId: "x" }))).status).toBe(400);
    expect((await send(draft({ url: "https://evil.com" }))).status).toBe(400);
    expect((await send(draft({ audience: "everyone" }))).status).toBe(400);
    expect(campaigns()).toHaveLength(0);
    expect(h.lists["atlas:admin-audit"]).toBeUndefined();
  });
  it("a valid in-app send stores ONE campaign, writes the audit entry and shows in history", async () => {
    const r = await send(draft());
    const j = await r.json();
    expect(r.status).toBe(200);
    expect(j.campaign).toMatchObject({ status: "sent", channel: "in_app" });
    expect(campaigns()).toHaveLength(1);
    expect(h.lists["atlas:admin-audit"]).toHaveLength(1);
    expect(h.lists["atlas:admin-audit"][0]).toMatchObject({ actor: OWNER, action: "notification.send", target: j.campaign.id });
    expect(h.sent).toHaveLength(0);
    const hist = await (await adminGet(new Request("http://x.test/api/admin/notifications"))).json();
    expect(hist.campaigns.map((c: { id: string }) => c.id)).toEqual([j.campaign.id]);
  });
});

describe("admin API: duplicate-send protection", () => {
  beforeEach(() => as(OWNER));
  it("the same sendId twice (double click, retry, second tab) creates one campaign and one audit entry", async () => {
    const id = sendId();
    const a = await adminPost(post({ notification: draft(), confirm: true, sendId: id }));
    const b = await adminPost(post({ notification: draft(), confirm: true, sendId: id }));
    expect(a.status).toBe(200);
    expect(b.status).toBe(409);
    expect(campaigns()).toHaveLength(1);
    expect(h.lists["atlas:admin-audit"]).toHaveLength(1);
  });
  it("two simultaneous requests with the same sendId: exactly one wins", async () => {
    const id = sendId();
    const rs = await Promise.all([1, 2, 3].map(() => adminPost(post({ notification: draft(), confirm: true, sendId: id }))));
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409, 409]);
    expect(campaigns()).toHaveLength(1);
  });
  it("identical content with a fresh sendId inside 10 minutes is refused; changed content is allowed", async () => {
    expect((await send(draft())).status).toBe(200);
    expect((await send(draft())).status).toBe(409);
    expect((await send(draft({ message: { en: "Other", ar: "نص", fr: "Texte" } }))).status).toBe(200);
    expect(campaigns()).toHaveLength(2);
  });
  it("if the audit entry cannot be written nothing is stored or sent, and a retry works afterwards", async () => {
    subscribe("a"); prefs("a", {});
    h.failAudit = true;
    const id = sendId();
    const r = await adminPost(post({ notification: draft({ channel: "both" }), confirm: true, sendId: id }));
    expect(r.status).toBe(503);
    expect(campaigns()).toHaveLength(0);
    expect(h.sent).toHaveLength(0);
    h.failAudit = false;
    expect((await adminPost(post({ notification: draft({ channel: "both" }), confirm: true, sendId: id }))).status).toBe(200);
    expect(campaigns()).toHaveLength(1);
    expect(h.sent).toHaveLength(1);
  });
});

describe("admin API: push targeting and consent", () => {
  beforeEach(() => {
    as(OWNER);
    h.plans = { free1: { plan: "free", status: "verified" }, elite1: { plan: "elite", status: "verified" }, unk1: { plan: "free", status: "unverified" } };
    for (const u of ["free1", "elite1", "unk1", "off1"]) prefs(u, {});
    h.kv["user:off1:prefs"] = { enabled: false };
    subscribe("free1", "elite1", "unk1", "off1");
  });
  const who = () => h.sent.map((s) => s.userId).sort();
  it("master switch off = no push; everyone else with push on gets it (audience all)", async () => {
    await send(draft({ channel: "push" }));
    expect(who()).toEqual(["elite1", "free1", "unk1"]);
  });
  it("audience free: only verified Free members (never ELITE, never an unverified member)", async () => {
    await send(draft({ channel: "push", audience: "free" }));
    expect(who()).toEqual(["free1"]);
  });
  it("audience elite: only ELITE", async () => {
    await send(draft({ channel: "push", audience: "elite" }));
    expect(who()).toEqual(["elite1"]);
  });
  it("beginner / trader audiences follow the stored profile", async () => {
    h.kv["user:free1:interest"] = { experience: "beginner" };
    h.kv["user:elite1:interest"] = { experience: "trader" };
    await send(draft({ channel: "push", audience: "beginner" }));
    expect(who()).toEqual(["free1"]);
    h.sent.length = 0;
    await send(draft({ channel: "push", audience: "trader", title: { en: "T2", ar: "ت", fr: "T" } }));
    expect(who()).toEqual(["elite1"]);
  });
  it("market needs the market switch, promotion the promotional switch", async () => {
    prefs("free1", { market: true }); prefs("elite1", { promotional: true });
    await send(draft({ channel: "push", type: "market" }));
    expect(who()).toEqual(["free1"]);
    h.sent.length = 0;
    await send(draft({ channel: "push", type: "promotion" }));
    expect(who()).toEqual(["elite1"]);
  });
  it("each member gets the text in their language builder, the campaign tag and a /notifications default url", async () => {
    await send(draft({ channel: "push", url: "" }));
    expect(h.sent[0]).toMatchObject({ en: "Hello", ar: "مرحبا", fr: "Bonjour", url: "/notifications" });
    expect(h.sent[0].tag).toMatch(/^campaign-/);
  });
  it("channel push only does not put it in anyone's inbox; both does", async () => {
    await send(draft({ channel: "push" }));
    as("free1"); h.plans.free1 = { plan: "free", status: "verified" };
    expect((await inbox()).items).toHaveLength(0);
    as(OWNER);
    await send(draft({ channel: "both", title: { en: "B", ar: "ب", fr: "B" } }));
    as("free1");
    expect((await inbox()).items).toHaveLength(1);
  });
  it("a campaign is pushed at most once per member even if the scan repeats members", async () => {
    h.repeatFirstOnEveryPage = true;
    const r = await send(draft({ channel: "push" }));
    expect((await r.json()).campaign.status).toBe("sent");
    expect(who()).toEqual(["elite1", "free1", "unk1"]);
  });
  it("resume: a half-finished push continues without re-sending to members already done", async () => {
    const r = await adminPost(post({ notification: draft({ channel: "push" }), confirm: true, sendId: sendId() }));
    const id = (await r.json()).campaign.id as string;
    // simulate an interrupted run: mark it "sending" from the first page with the first two members already pushed
    const c = h.kv[`notif:campaign:${id}`] as Record<string, unknown>;
    h.kv[`notif:campaign:${id}`] = { ...c, status: "sending", pushScanDone: false, pushCursor: "0", pushProcessed: 0, pushUsersReached: 0, pushDevices: 0 };
    h.sent.length = 0;
    const res = await adminPost(post({ action: "resume", campaignId: id, confirm: true }));
    expect(res.status).toBe(200);
    expect(h.sent).toHaveLength(0); // every member already has a once-only key
    expect((await res.json()).campaign.status).toBe("sent");
    expect(h.lists["atlas:admin-audit"].some((e) => (e as { action: string }).action === "notification.resume")).toBe(true);
  });
  it("resume needs confirmation, a real campaign id and an unfinished campaign", async () => {
    expect((await adminPost(post({ action: "resume", campaignId: "00000000-0000-4000-8000-000000000001" }))).status).toBe(400);
    expect((await adminPost(post({ action: "resume", campaignId: "../x", confirm: true }))).status).toBe(400);
    expect((await adminPost(post({ action: "resume", campaignId: "00000000-0000-4000-8000-000000000001", confirm: true }))).status).toBe(404);
    const done = await (await send(draft())).json();
    expect((await adminPost(post({ action: "resume", campaignId: done.campaign.id, confirm: true }))).status).toBe(404);
  });
  it("the once-only key is per campaign and member", () => {
    expect(pushedKey("c1", "u1")).not.toBe(pushedKey("c1", "u2"));
  });
});

describe("admin API: failed delivery is retried on resume, never duplicated", () => {
  const ids = ["m1", "m2", "m3", "m4", "m5"];
  const campaignOf = (id: string) => h.kv[`notif:campaign:${id}`] as { status: string; pushFailed: number; pushUsersReached: number; pushScanDone: boolean; pushSkipped: number };
  const resume = (id: string) => adminPost(post({ action: "resume", campaignId: id, confirm: true }));
  const who = () => h.sent.map((s) => s.userId).sort();
  beforeEach(() => {
    as(OWNER);
    for (const u of ids) { prefs(u, {}); h.hashes[`user:${u}:push`] = 1; }
    subscribe(...ids);
  });
  const start = async () => {
    const r = await send(draft({ channel: "push" }));
    return (await r.json()).campaign as { id: string; status: string; pushFailed: number; pushUsersReached: number };
  };

  it("a send that THROWS releases the guard: the member is retried on resume, everyone else is not sent twice", async () => {
    h.sendMode.m3 = "throw";
    const first = await start();
    expect(first).toMatchObject({ status: "sending", pushFailed: 1, pushUsersReached: 4 });
    expect(who()).toEqual(["m1", "m2", "m4", "m5"]);
    expect(h.kv[pushedKey(first.id, "m3")]).toBeUndefined(); // guard released
    expect(h.sets[failedKey(first.id)]).toEqual(new Set(["m3"]));
    delete h.sendMode.m3;
    const res = await resume(first.id);
    const c = (await res.json()).campaign;
    expect(c).toMatchObject({ status: "sent", pushFailed: 0, pushUsersReached: 5 });
    expect(who()).toEqual(["m1", "m2", "m3", "m4", "m5"]); // m3 delivered exactly once, the rest untouched
    expect(h.kv[pushedKey(first.id, "m3")]).toBe("done");
    expect(h.sets[failedKey(first.id)].size).toBe(0);
  });
  it("a member whose subscriptions all refuse (0 devices) counts as failed and is retried; one with NO subscription is simply skipped", async () => {
    h.sendMode.m2 = "zero"; h.sendMode.m4 = "zero"; h.hashes["user:m4:push"] = 0;
    const first = await start();
    expect(first).toMatchObject({ status: "sending", pushFailed: 1 });
    expect(campaignOf(first.id).pushSkipped).toBe(1); // m4
    delete h.sendMode.m2;
    expect((await (await resume(first.id)).json()).campaign).toMatchObject({ status: "sent", pushFailed: 0 });
    expect(who()).toEqual(["m1", "m2", "m3", "m5"]);
  });
  it("while the failure persists the campaign stays resumable (never silently 'sent'), and each resume retries only the failed member", async () => {
    h.sendMode.m3 = "throw";
    const first = await start();
    h.sent.length = 0;
    for (let i = 0; i < 2; i++) expect((await (await resume(first.id)).json()).campaign).toMatchObject({ status: "sending", pushFailed: 1 });
    expect(h.sent).toHaveLength(0); // nobody else was contacted again
    delete h.sendMode.m3;
    expect((await (await resume(first.id)).json()).campaign.status).toBe("sent");
    expect(who()).toEqual(["m3"]);
    expect((await resume(first.id)).status).toBe(404); // finished: nothing left to continue
  });
  it("a member who unsubscribes (switch off) after failing is dropped from the retry set instead of retried forever", async () => {
    h.sendMode.m3 = "throw";
    const first = await start();
    h.kv["user:m3:prefs"] = { enabled: false };
    expect((await (await resume(first.id)).json()).campaign).toMatchObject({ status: "sent", pushFailed: 0 });
    expect(who()).toEqual(["m1", "m2", "m4", "m5"]);
  });
  it("the in-flight lease blocks a concurrent sender to the same member", async () => {
    const first = await start();
    h.kv[pushedKey(first.id, "m9")] = "lease"; // another process is sending to m9 right now
    subscribe(...ids, "m9"); prefs("m9", {}); h.hashes["user:m9:push"] = 1;
    h.kv[`notif:campaign:${first.id}`] = { ...campaignOf(first.id), status: "sending", pushScanDone: false, pushCursor: "0", pushUsersReached: 0 };
    h.sent.length = 0;
    await resume(first.id);
    expect(who()).toEqual([]); // m1..m5 already "done", m9 leased by someone else
  });
});

describe("admin API: one run per campaign", () => {
  beforeEach(() => {
    as(OWNER);
    for (const u of ["m1", "m2", "m3", "m4"]) { prefs(u, {}); h.hashes[`user:${u}:push`] = 1; }
    subscribe("m1", "m2", "m3", "m4");
  });
  const pending = async () => {
    h.sendMode.m1 = "throw";
    const c = (await (await send(draft({ channel: "push" }))).json()).campaign as { id: string };
    delete h.sendMode.m1;
    h.sent.length = 0;
    return c.id;
  };
  const resume = (id: string) => adminPost(post({ action: "resume", campaignId: id, confirm: true }));

  it("two simultaneous resumes: one runs, the other gets 409 and changes nothing; m1 is delivered exactly once", async () => {
    const id = await pending();
    let open!: () => void;
    h.gate = new Promise<void>((r) => { open = r; });
    const a = resume(id), b = resume(id);
    await new Promise((r) => setTimeout(r, 20)); // both have reached the lock; only one is inside
    open();
    const rs = await Promise.all([a, b]);
    h.gate = null;
    expect(rs.map((r) => r.status).sort()).toEqual([200, 409]);
    expect(h.sent.map((s) => s.userId)).toEqual(["m1"]);
    expect((h.kv[`notif:campaign:${id}`] as { status: string }).status).toBe("sent");
    expect(h.kv[runLockKey(id)]).toBeUndefined(); // lock released
  });
  it("a second resume while a run holds the lock is refused with 409 and sends nothing", async () => {
    const id = await pending();
    h.kv[runLockKey(id)] = "someone-else";
    expect((await resume(id)).status).toBe(409);
    expect(h.sent).toHaveLength(0);
    expect(h.kv[runLockKey(id)]).toBe("someone-else"); // not released by the refused request
  });
  it("a stale copy of the campaign cannot rewind progress: after another run finished, a late run does nothing", async () => {
    const id = await pending();
    const stale = (await loadCampaign(redisFor(), id))!; // status "sending", m1 failed
    expect((await resume(id)).status).toBe(200); // finishes it
    h.sent.length = 0;
    const late = await runPush(redisFor(), stale);
    expect(late.busy).toBe(false);
    expect(late.campaign.status).toBe("sent");
    expect(h.sent).toHaveLength(0);
  });
  it("the lock is released even when the run throws", async () => {
    const id = await pending();
    const redis = redisFor();
    vi.spyOn(Object.getPrototypeOf(redis), "smembers").mockRejectedValueOnce(new Error("redis down")); // the retry phase reads the failed set
    const c = (await loadCampaign(redis, id))!;
    await expect(runPush(redis, c)).rejects.toThrow("redis down");
    expect(h.kv[runLockKey(id)]).toBeUndefined();
  });
});

describe("campaign lock release is atomic", () => {
  beforeEach(() => {
    as(OWNER);
    for (const u of ["m1", "m2"]) { prefs(u, {}); h.hashes[`user:${u}:push`] = 1; }
    subscribe("m1", "m2");
  });
  const pending = async () => {
    h.sendMode.m1 = "throw";
    const c = (await (await send(draft({ channel: "push" }))).json()).campaign as { id: string };
    delete h.sendMode.m1; h.sent.length = 0; h.evalCalls.length = 0;
    return c.id;
  };
  const resume = (id: string) => adminPost(post({ action: "resume", campaignId: id, confirm: true }));

  it("releases with ONE compare-and-delete script on the campaign lock, passing our own token (no separate GET then DEL)", async () => {
    const id = await pending();
    h.onLockRead = () => { h.kv[runLockKey(id)] = "other-run"; }; // would fire if the code ever read the lock with a plain GET
    expect((await resume(id)).status).toBe(200);
    expect(h.evalCalls).toHaveLength(1);
    expect(h.evalCalls[0].script).toBe(RELEASE_LOCK_SCRIPT);
    expect(h.evalCalls[0].keys).toEqual([runLockKey(id)]);
    expect(String(h.evalCalls[0].args[0])).toMatch(/^[0-9a-f-]{36}$/);
    expect(h.onLockRead).not.toBeNull(); // the lock was never read with GET
    expect(h.kv[runLockKey(id)]).toBeUndefined();
    expect(readFileSync("lib/notificationCenterServer.ts", "utf8")).not.toMatch(/redis\.get\(lock\)/);
  });
  it("if our lock expired and another run took it, the release leaves the other run's lock alone", async () => {
    const id = await pending();
    let open!: () => void;
    h.gate = new Promise<void>((r) => { open = r; });
    const run = resume(id);
    await new Promise((r) => setTimeout(r, 10));
    h.kv[runLockKey(id)] = "run-B-token"; // our lock expired, run B acquired it
    open();
    expect((await run).status).toBe(200);
    h.gate = null;
    expect(h.kv[runLockKey(id)]).toBe("run-B-token");
  });
  it("the compare-and-delete script itself only deletes on a matching token", () => {
    expect(RELEASE_LOCK_SCRIPT).toContain('redis.call("get", KEYS[1]) == ARGV[1]');
    expect(RELEASE_LOCK_SCRIPT).toContain('redis.call("del", KEYS[1])');
  });
  it("a failing release never breaks the run (the lock expires by itself)", async () => {
    const id = await pending();
    const { Redis } = await import("@upstash/redis");
    const spy = vi.spyOn(Redis.prototype, "eval").mockRejectedValueOnce(new Error("redis down"));
    const r = await resume(id);
    spy.mockRestore();
    expect(r.status).toBe(200);
    expect((await r.json()).campaign.status).toBe("sent");
  });
});

describe("delivery accepted but the 'done' marker cannot be saved (uncertain delivery)", () => {
  const ids = ["m1", "m2", "m3", "m4"];
  const stored = (id: string) => h.kv[`notif:campaign:${id}`] as { status: string; pushFailed: number; pushUncertain: number; pushUsersReached: number };
  const resume = (id: string) => adminPost(post({ action: "resume", campaignId: id, confirm: true }));
  const sentTo = () => h.sent.map((s) => s.userId).sort();
  beforeEach(() => {
    as(OWNER);
    for (const u of ids) { prefs(u, {}); h.hashes[`user:${u}:push`] = 1; }
    subscribe(...ids);
    vi.spyOn(console, "error").mockImplementation(() => {});
  });
  const start = async () => (await (await send(draft({ channel: "both" }))).json()).campaign as { id: string; status: string; pushFailed: number; pushUncertain: number; pushUsersReached: number };

  it("is recorded as UNCERTAIN, not as a failure: counted as reached, not queued for retry, guard NOT released, sent exactly once", async () => {
    h.failSet = ["m2"];
    const c = await start();
    expect(c).toMatchObject({ status: "sent", pushFailed: 0, pushUncertain: 1, pushUsersReached: 4 });
    expect(sentTo()).toEqual(["m1", "m2", "m3", "m4"]);
    expect(h.sets[uncertainKey(c.id)]).toEqual(new Set(["m2"]));
    expect(h.sets[failedKey(c.id)]?.size ?? 0).toBe(0);
    expect(h.kv[pushedKey(c.id, "m2")]).toBeDefined(); // the guard was kept
    expect(stored(c.id).pushUncertain).toBe(1);
    expect(h.lists["atlas:admin-audit"]).toHaveLength(1); // nothing extra was triggered
  });
  it("a resume cannot re-send it (the campaign is finished; nothing to continue)", async () => {
    h.failSet = ["m2"];
    const c = await start();
    h.sent.length = 0;
    expect((await resume(c.id)).status).toBe(404);
    expect(h.sent).toHaveLength(0);
  });
  it("even when the lease has expired and the scan runs again, the uncertain member is not sent to a second time", async () => {
    h.failSet = ["m2"];
    const c = await start();
    delete h.kv[pushedKey(c.id, "m2")]; // lease expired
    h.kv[`notif:campaign:${c.id}`] = { ...stored(c.id), status: "sending", pushScanDone: false, pushCursor: "0" }; // e.g. a crash lost scan progress
    h.sent.length = 0;
    const res = await resume(c.id);
    expect(res.status).toBe(200);
    expect(sentTo()).toEqual([]); // m1, m3, m4 are "done"; m2 is in the uncertain set
    expect((await res.json()).campaign.pushUncertain).toBe(1);
  });
  it("if the uncertain set cannot be written either, the member is still never retried and stays UNRESOLVED (in-flight record kept) until Redis recovers", async () => {
    // UNCERTAIN-DURABLE-v1 (replaces the earlier expectation that the campaign simply finished as "sent"): with neither the "done" mark nor any
    // uncertainty marker saved, removing the in-flight record would leave the member unprotected, so it is KEPT and the campaign stays open.
    h.failSet = ["m2"]; h.failUncertainSadd = true;
    const c = await start();
    expect(c).toMatchObject({ status: "sending", pushFailed: 0, pushUncertain: 0, pushUnresolved: 1 });
    expect(sentTo()).toEqual(["m1", "m2", "m3", "m4"]);
    expect(h.kv[pushedKey(c.id, "m2")]).toBeDefined();
    expect(h.sets[inflightKey(c.id)]).toEqual(new Set(["m2"]));
    h.sent.length = 0;
    expect((await resume(c.id)).status).toBe(200); // still failing: nothing is sent, nothing is lost
    expect(h.sent).toHaveLength(0);
    h.failSet = []; h.failUncertainSadd = false; delete h.kv[pushedKey(c.id, "m2")]; // Redis recovers and the lease runs out
    const done = (await (await resume(c.id)).json()).campaign;
    expect(done).toMatchObject({ status: "sent", pushUncertain: 1, pushUnresolved: 0 });
    expect(h.sent).toHaveLength(0);
    expect(h.sets[uncertainKey(c.id)]).toEqual(new Set(["m2"]));
  });
  it("a marker write that fails once but succeeds on the retry is a normal delivery (no uncertainty)", async () => {
    const { Redis } = await import("@upstash/redis");
    const real = Redis.prototype.set;
    let fails = 1;
    const spy = vi.spyOn(Redis.prototype, "set").mockImplementation(async function (this: unknown, k: string, v: unknown, o?: unknown) {
      if (v === "done" && String(k).endsWith(":m2") && fails-- > 0) throw new Error("blip");
      return (real as (...a: unknown[]) => Promise<unknown>).call(this, k, v, o);
    } as never);
    const c = await start();
    spy.mockRestore();
    expect(c).toMatchObject({ status: "sent", pushUncertain: 0, pushUsersReached: 4 });
    expect(h.kv[pushedKey(c.id, "m2")]).toBe("done");
  });
  it("a genuinely failed delivery is still released and retried (the previous behaviour is unchanged)", async () => {
    h.sendMode.m3 = "throw";
    const c = await start();
    expect(c).toMatchObject({ status: "sending", pushFailed: 1, pushUncertain: 0 });
    expect(h.kv[pushedKey(c.id, "m3")]).toBeUndefined();
  });
  it("the admin tab warns clearly and never suggests a blind resend", () => {
    const ui = readFileSync("components/admin/NotificationCenterTab.tsx", "utf8");
    expect(ui).toContain("data-uncertain-delivery");
    expect(ui).toContain("UNCERTAIN");
    expect(ui).toContain("Do not re-send this campaign");
    expect(ui).toContain("notif:pushuncertain:");
  });
});

// ======================= SECURITY AUDIT ROUND 1 =======================
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
type Camp = { id: string; status: string; pushFailed: number; pushUnverified: number; pushDeferred: number; pushGivenUp: number; pushUncertain: number; pushUsersReached: number; pushProcessed: number; pushSkipped: number; pushScanDone: boolean };
const storedCamp = (id: string) => h.kv[`notif:campaign:${id}`] as Camp;
const resumeCamp = (id: string) => adminPost(post({ action: "resume", campaignId: id, confirm: true }));
const setupMembers = (ids: string[]) => { for (const u of ids) { prefs(u, {}); h.hashes[`user:${u}:push`] = 1; } subscribe(...ids); };
const whoGot = () => h.sent.map((s) => s.userId).sort();

describe("M1: a hung or interrupted send cannot block or corrupt a campaign", () => {
  beforeEach(() => { as(OWNER); vi.spyOn(console, "error").mockImplementation(() => {}); });
  const start = async (extra: Record<string, unknown> = {}) => (await (await send(draft({ channel: "push", ...extra }))).json()).campaign as Camp;

  it("the production time budget is safe: the last chunk can start only with room left, and the worst case ends well inside the 60 s route limit", () => {
    expect(DEFAULT_TIMING.sendTimeoutMs).toBeLessThan(DEFAULT_TIMING.memberDeadlineMs);
    expect(DEFAULT_TIMING.chunkMarginMs).toBeGreaterThan(DEFAULT_TIMING.memberDeadlineMs);
    // latest chunk start = budget - margin; it lasts at most the member deadline
    expect(40_000 - DEFAULT_TIMING.chunkMarginMs + DEFAULT_TIMING.memberDeadlineMs).toBeLessThanOrEqual(40_000);
    expect(40_000).toBeLessThan(60_000 - 10_000);
    expect(readFileSync("app/api/admin/notifications/route.ts", "utf8")).toContain("export const maxDuration = 60;");
  });
  it("a hung endpoint is cut off at the member deadline: the rest of the campaign finishes, the hung member is UNCERTAIN (not failed) and is never retried", async () => {
    TIMING.memberDeadlineMs = 40;
    setupMembers(["m1", "m2", "m3", "m4"]);
    h.sendMode.m2 = "hang";
    const t0 = Date.now();
    const c = await start();
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(whoGot()).toEqual(["m1", "m3", "m4"]);
    expect(c).toMatchObject({ status: "sent", pushUsersReached: 3, pushUncertain: 1, pushFailed: 0, pushUnverified: 0, pushDeferred: 0 });
    expect(h.sets[uncertainKey(c.id)]).toEqual(new Set(["m2"]));
    expect(h.kv[pushedKey(c.id, "m2")]).toBe("uncertain"); // guard kept
    expect(h.sets[failedKey(c.id)]?.size ?? 0).toBe(0);
    const calls = h.sendCalls;
    expect((await resumeCamp(c.id)).status).toBe(404); // finished: no automatic retry
    expect(h.sendCalls).toBe(calls);
  });
  it("a send whose result is unknown (timeout / connection lost) is recorded UNCERTAIN, counted, and not retried even if the scan runs again", async () => {
    setupMembers(["m1", "m2"]);
    h.sendMode.m1 = "unknown";
    const c = await start();
    expect(c).toMatchObject({ status: "sent", pushUncertain: 1, pushFailed: 0, pushUsersReached: 1 });
    expect(h.sets[uncertainKey(c.id)]).toEqual(new Set(["m1"]));
    // a crash lost the scan progress and the lease expired: still never sent again
    delete h.kv[pushedKey(c.id, "m1")];
    h.kv[`notif:campaign:${c.id}`] = { ...storedCamp(c.id), status: "sending", pushScanDone: false, pushCursor: "0" };
    h.sendMode.m1 = undefined as never; h.sent.length = 0; const before = h.sendCalls;
    const r = await resumeCamp(c.id);
    expect(r.status).toBe(200);
    expect(h.sendCalls - before).toBe(0); // m1 is in the uncertain set, m2 is "done"
  });
  it("a hang BEFORE the send (a slow Clerk or Redis call) is cancelled: nothing is sent late, and the member is queued for retry", async () => {
    TIMING.memberDeadlineMs = 30;
    h.plans = { m1: { plan: "free", status: "verified" }, m2: { plan: "free", status: "verified" } };
    setupMembers(["m1", "m2"]);
    h.entDelay.m2 = 120; // the plan lookup outlives the member deadline
    const c = await start({ audience: "free" });
    expect(whoGot()).toEqual(["m1"]);
    expect(c).toMatchObject({ pushFailed: 1, status: "sending" });
    await sleep(200); // the slow lookup finally answers: the cancelled member must NOT be sent to now
    expect(whoGot()).toEqual(["m1"]);
    expect(h.kv[pushedKey(c.id, "m2")]).toBeUndefined();
    h.entDelay.m2 = 0;
    expect((await (await resumeCamp(c.id)).json()).campaign).toMatchObject({ status: "sent", pushFailed: 0 });
    expect(whoGot()).toEqual(["m1", "m2"]); // exactly once each
  });
  it("a batch is bounded by the remaining budget: members not reached are DEFERRED (persisted), counted, and handled first on the next run, each delivered once", async () => {
    TIMING.chunkMarginMs = 0;
    h.pageSize = 100;
    h.slowMs = 30;
    const ids = Array.from({ length: 50 }, (_, i) => `u${String(i).padStart(2, "0")}`);
    setupMembers(ids);
    for (const u of ids) h.sendMode[u] = "slow";
    const redis = redisFor();
    const parsed = validateNotification(draft({ channel: "push" }));
    if (!parsed.ok) throw new Error("fixture");
    const created = await createCampaign(redis, parsed.value, sendId(), async () => true);
    if (!created.ok) throw new Error("create failed");
    const id = created.campaign.id;
    const partial = await runPush(redis, created.campaign, 50); // far too little time for 3 chunks of 20 slow sends
    expect(partial.campaign.status).toBe("sending");
    expect(partial.campaign.pushDeferred).toBeGreaterThan(0);
    expect(partial.campaign.pushDeferred).toBeLessThan(50);
    expect(partial.campaign.pushScanDone).toBe(true); // the scan finished; the unreached rest is deferred, not lost
    expect(partial.campaign.pushProcessed + partial.campaign.pushDeferred).toBe(50); // "looked at" counts only members actually attempted; the rest is deferred
    expect(h.sets[deferredKey(id)].size).toBe(partial.campaign.pushDeferred);
    expect(whoGot().length + partial.campaign.pushDeferred).toBe(50);
    h.slowMs = 0;
    const done = await runPush(redis, (await loadCampaign(redis, id))!, 5_000);
    expect(done.campaign).toMatchObject({ status: "sent", pushDeferred: 0, pushUsersReached: 50, pushProcessed: 50 });
    expect(whoGot()).toHaveLength(50);
    expect(new Set(whoGot()).size).toBe(50); // nobody twice
    expect(h.sets[deferredKey(id)].size).toBe(0);
  });
  it("HARD DEADLINE: if the Redis writes that record the uncertainty hang, the member still resolves at the deadline, stays unresolved (protected) and is never retried", async () => {
    // UNCERTAIN-DURABLE-v1: was "campaign finishes as sent". The member is now kept as UNRESOLVED until an uncertainty marker can be saved.
    TIMING.memberDeadlineMs = 40;
    TIMING.recordTimeoutMs = 60;
    setupMembers(["m1", "m2", "m3"]);
    h.sendMode.m2 = "hang"; // the send never answers ...
    h.hangUncertainWrites = true; // ... AND the writes that would record it hang too
    const t0 = Date.now();
    const c = await start();
    expect(Date.now() - t0).toBeLessThan(1500); // resolved at the 40 ms deadline, not held by the hung writes
    expect(whoGot()).toEqual(["m1", "m3"]);
    expect(c).toMatchObject({ status: "sending", pushUncertain: 0, pushUnresolved: 1, pushUsersReached: 2, pushFailed: 0, pushUnverified: 0, pushDeferred: 0 });
    expect(h.sets[failedKey(c.id)]?.size ?? 0).toBe(0); // never queued for retry
    const calls = h.sendCalls;
    expect((await resumeCamp(c.id)).status).toBe(200); // writes still hang: protected, not retried
    expect(h.sendCalls).toBe(calls);
    h.hangUncertainWrites = false; delete h.kv[pushedKey(c.id, "m2")]; // Redis recovers, the lease runs out
    const done = (await (await resumeCamp(c.id)).json()).campaign;
    expect(done).toMatchObject({ status: "sent", pushUncertain: 1, pushUnresolved: 0 });
    expect(h.sendCalls).toBe(calls);
  });
  it("HARD DEADLINE: a send that returns 'unknown' while the uncertainty writes hang is released at the deadline, kept unresolved, and not counted as failed", async () => {
    TIMING.memberDeadlineMs = 40;
    TIMING.recordTimeoutMs = 60;
    setupMembers(["m1", "m2"]);
    h.sendMode.m1 = "unknown";
    h.hangUncertainWrites = true;
    const t0 = Date.now();
    const c = await start();
    expect(Date.now() - t0).toBeLessThan(1500);
    expect(c).toMatchObject({ status: "sending", pushUncertain: 0, pushUnresolved: 1, pushFailed: 0 });
    expect(whoGot()).toEqual(["m2"]);
    expect(h.sets[failedKey(c.id)]?.size ?? 0).toBe(0);
  });
  it("a late answer after the deadline can never release the guard or queue a retry: the member stays uncertain", async () => {
    TIMING.memberDeadlineMs = 30;
    h.slowMs = 120; // the push service answers "rejected" only after the deadline
    setupMembers(["m1", "m2"]);
    h.sendMode.m2 = "lateReject";
    const c = await start();
    expect(c).toMatchObject({ status: "sent", pushUncertain: 1, pushFailed: 0 });
    await sleep(250); // the late rejection arrives
    expect(h.kv[pushedKey(c.id, "m2")]).toBe("uncertain"); // the guard was NOT deleted
    expect(h.sets[failedKey(c.id)]?.size ?? 0).toBe(0);
    expect(h.sets[uncertainKey(c.id)]).toEqual(new Set(["m2"]));
    const calls = h.sendCalls;
    expect((await resumeCamp(c.id)).status).toBe(404);
    expect(h.sendCalls).toBe(calls);
  });
  it("the deadline path no longer awaits Redis before resolving (source check)", () => {
    const src = readFileSync("lib/notificationCenterServer.ts", "utf8");
    expect(src).toMatch(/void recordUncertain\([^;]*\.catch\(\(\) => undefined\);\s*resolve\(/);
    expect(src).not.toMatch(/setTimeout\(async/);
    expect(src).toContain("recordTimeoutMs");
  });
  it("incomplete states are reported, not hidden: the admin history shows deferred, rejected, unverified, given-up and uncertain members", () => {
    const ui = readFileSync("components/admin/NotificationCenterTab.tsx", "utf8");
    for (const needle of ["pushDeferred", "pushUnverified", "pushGivenUp", "pushFailed", "data-retry-state", "sent, with members not confirmed"]) expect(ui, needle).toContain(needle);
  });
  it("the push send itself has a timeout wired in (the campaign passes sendTimeoutMs to sendToUserDetailed)", () => {
    expect(readFileSync("lib/notificationCenterServer.ts", "utf8")).toMatch(/sendToUserDetailed\([\s\S]*?timeoutMs: TIMING\.sendTimeoutMs/);
  });
  it("the lease, the uncertain handling and the atomic lock release are all still in place", () => {
    const src = readFileSync("lib/notificationCenterServer.ts", "utf8");
    expect(src).toContain('{ nx: true, ex: PUSH_LEASE_SEC }');
    expect(src).toContain("recordUncertain(");
    expect(src).toContain("redis.eval(RELEASE_LOCK_SCRIPT");
  });
});

describe("M2: an unverified plan is retried, never silently skipped", () => {
  beforeEach(() => {
    as(OWNER);
    vi.spyOn(console, "error").mockImplementation(() => {});
    h.plans = { free1: { plan: "free", status: "verified" }, elite1: { plan: "elite", status: "verified" }, unk1: { plan: "free", status: "unverified" } };
    setupMembers(["free1", "elite1", "unk1"]);
  });
  const start = async (extra: Record<string, unknown> = {}) => (await (await send(draft({ channel: "push", audience: "free", ...extra }))).json()).campaign as Camp;

  it("confirmed mismatch = skipped; unverified = retry state with its own counter; verified members are delivered once", async () => {
    const c = await start();
    expect(whoGot()).toEqual(["free1"]);
    expect(c).toMatchObject({ status: "sending", pushUnverified: 1, pushSkipped: 1, pushFailed: 0 }); // elite1 = confirmed mismatch, unk1 = unverified
    expect(h.sets[unverifiedKey(c.id)]).toEqual(new Set(["unk1"]));
    expect(h.sets[failedKey(c.id)]?.size ?? 0).toBe(0);
    expect(h.kv[pushedKey(c.id, "unk1")]).toBeUndefined(); // nothing was sent, no guard
  });
  it("when the plan lookup recovers, the next 'Continue sending' delivers to the member (Free), skips a member who turns out to be ELITE, and sends nobody twice", async () => {
    h.plans.unk2 = { plan: "free", status: "unverified" };
    setupMembers(["free1", "elite1", "unk1", "unk2"]);
    const c = await start();
    expect(c.pushUnverified).toBe(2);
    h.plans.unk1 = { plan: "free", status: "verified" };
    h.plans.unk2 = { plan: "elite", status: "verified" };
    const r = (await (await resumeCamp(c.id)).json()).campaign as Camp;
    expect(r).toMatchObject({ status: "sent", pushUnverified: 0 });
    expect(whoGot()).toEqual(["free1", "unk1"]); // unk2 is ELITE: a confirmed mismatch, never sent a Free campaign
    expect((await resumeCamp(c.id)).status).toBe(404);
  });
  it("an ELITE campaign is never sent to an unverified member either, and the member is retried", async () => {
    const c = await start({ audience: "elite", title: { en: "E", ar: "ع", fr: "E" } });
    expect(whoGot()).toEqual(["elite1"]);
    expect(c.pushUnverified).toBe(1);
  });
  it("a member that stays unverifiable is retried up to the limit, then GIVEN UP and counted, so the campaign can finish honestly", async () => {
    const c = await start();
    for (let i = 1; i < MAX_PUSH_ATTEMPTS; i++) expect(storedCamp(c.id).status).toBe("sending"), await resumeCamp(c.id);
    const end = storedCamp(c.id);
    expect(end).toMatchObject({ status: "sent", pushUnverified: 0, pushGivenUp: 1 });
    expect(h.sets[unverifiedKey(c.id)]?.size ?? 0).toBe(0);
    expect(whoGot()).toEqual(["free1"]); // never delivered to a member whose plan was never confirmed
    expect(Number(h.kv[`${triesKey(c.id)}#unk1`])).toBe(MAX_PUSH_ATTEMPTS);
  });
  it("a Clerk outage is detected: after a streak of unverifiable plans the rest of the run does not call Clerk again", async () => {
    const ids = Array.from({ length: 40 }, (_, i) => `x${String(i).padStart(2, "0")}`);
    setupMembers(ids);
    h.plans = {}; // every lookup answers "unverified"
    const before = h.clerkCalls;
    const c = await start();
    expect(c).toMatchObject({ pushUnverified: 40, pushSkipped: 0, status: "sending" });
    expect(h.clerkCalls - before).toBeLessThan(40); // the second chunk reused the knowledge that Clerk is down
    expect(whoGot()).toEqual([]);
  });
  it("members are retried first-class: consent is re-checked on every retry (withdrawn consent is honoured)", async () => {
    const c = await start();
    h.plans.unk1 = { plan: "free", status: "verified" };
    h.kv["user:unk1:prefs"] = { enabled: false };
    const r = (await (await resumeCamp(c.id)).json()).campaign as Camp;
    expect(r.status).toBe("sent");
    expect(whoGot()).toEqual(["free1"]);
  });
});

describe("M3: promotional content requires the promotional preference", () => {
  beforeEach(() => { as(OWNER); vi.spyOn(console, "error").mockImplementation(() => {}); setupMembers(["a", "b", "c"]); h.kv["user:a:prefs"] = { enabled: true }; h.kv["user:b:prefs"] = { enabled: true, promotional: true }; h.kv["user:c:prefs"] = { enabled: false, promotional: true }; });
  it("a promotional campaign of ANY type reaches only members with the master AND promotional switches", async () => {
    for (const type of ["announcement", "update", "maintenance", "custom"]) {
      h.sent.length = 0;
      await send(draft({ channel: "push", type, promotional: true, title: { en: `P-${type}`, ar: "ع", fr: "P" } }));
      expect(whoGot(), type).toEqual(["b"]);
    }
  });
  it("the same message NOT designated promotional keeps the old rule: master switch only", async () => {
    await send(draft({ channel: "push", type: "update", promotional: false }));
    expect(whoGot()).toEqual(["a", "b"]);
  });
  it("type 'promotion' is always promotional, even if the request says it is not", async () => {
    const r = await (await send(draft({ channel: "push", type: "promotion", promotional: false }))).json();
    expect(r.campaign.promotional).toBe(true);
    expect(whoGot()).toEqual(["b"]);
  });
  it("market + promotional needs both category switches", async () => {
    h.kv["user:a:prefs"] = { enabled: true, market: true };
    h.kv["user:b:prefs"] = { enabled: true, market: true, promotional: true };
    await send(draft({ channel: "push", type: "market", promotional: true }));
    expect(whoGot()).toEqual(["b"]);
  });
  it("consent withdrawn between attempts is honoured on the retry", async () => {
    h.sendMode.b = "throw";
    const c = (await (await send(draft({ channel: "push", type: "update", promotional: true }))).json()).campaign as Camp;
    expect(c.pushFailed).toBe(1);
    delete h.sendMode.b;
    h.kv["user:b:prefs"] = { enabled: true, promotional: false }; // withdrew promotional consent
    await resumeCamp(c.id);
    expect(whoGot()).toEqual([]);
  });
  it("there is no safe default to guess: preview and send are refused unless the designation is explicit, and nothing is stored or sent", async () => {
    const { promotional: _p, ...without } = draft({ channel: "push" }) as Record<string, unknown>;
    void _p;
    expect((await adminPost(post({ action: "preview", notification: without }))).status).toBe(400);
    expect((await adminPost(post({ notification: without, confirm: true, sendId: sendId() }))).status).toBe(400);
    expect((await adminPost(post({ notification: { ...without, promotional: "no" }, confirm: true, sendId: sendId() }))).status).toBe(400);
    expect(campaigns()).toHaveLength(0);
    expect(h.sendCalls).toBe(0);
  });
  it("promotional is stored on the campaign and shown in the admin history; in-app delivery is not affected", async () => {
    const c = (await (await send(draft({ channel: "both", type: "update", promotional: true }))).json()).campaign as Camp & { promotional: boolean };
    expect(c.promotional).toBe(true);
    as("someone"); h.plans.someone = { plan: "free", status: "verified" };
    expect((await inbox()).items).toHaveLength(1); // inbox needs no push consent
  });
  it("the composer has an explicit promotional control that is locked on for type Promotion", () => {
    const ui = readFileSync("components/admin/NotificationCenterTab.tsx", "utf8");
    expect(ui).toContain("data-promotional-control");
    expect(ui).toContain('disabled={draft.type === "promotion"}');
    expect(ui).toContain("promotional: false,"); // explicit default in the blank draft
  });
});

describe("L4: mark all read marks exactly the ids the member is looking at (MARK-DISPLAYED-v2)", () => {
  const mk = (i: number, at: number, extra: Record<string, unknown> = {}) => ({
    id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, createdAt: at, type: "update", audience: "all", channel: "in_app", url: "", promotional: false,
    title: { en: `T${i}`, ar: "ع", fr: "T" }, message: { en: "m", ar: "م", fr: "m" }, status: "sent", pushCursor: "0", pushProcessed: 0, pushUsersReached: 0, pushDevices: 0, pushSkipped: 0, pushScanDone: true, pushFailed: 0, pushUncertain: 0, pushUnverified: 0, pushDeferred: 0, pushGivenUp: 0, ...extra,
  });
  const store = (list: ReturnType<typeof mk>[]) => {
    h.lists["notif:campaigns"] = [...list].sort((a, b) => b.createdAt - a.createdAt).map((c) => c.id);
    for (const c of list) h.kv[`notif:campaign:${c.id}`] = c;
  };
  const NOW = Date.now();
  const readIds = (u: string) => [...(h.sets[`user:${u}:notif-read`] ?? [])].sort();
  const shown = async () => (await inbox()).items.map((i) => i.id);
  const markAll = (ids: unknown, headers: Record<string, string> = {}) => readPost(memberPost({ all: true, ids }, headers));
  beforeEach(() => { h.plans = { free1: { plan: "free", status: "verified" }, elite1: { plan: "elite", status: "verified" } }; });

  it("REGRESSION: a notification that arrives after the page loaded with the SAME createdAt as a displayed one stays unread", async () => {
    const A = mk(1, NOW - 2000), B = mk(2, NOW - 1000);
    store([A, B]);
    as("free1");
    const onScreen = await shown(); // the page loaded: A and B
    expect(onScreen.sort()).toEqual([A.id, B.id].sort());
    const D = mk(3, B.createdAt); // arrives afterwards, identical timestamp to B (a timestamp boundary cannot tell them apart)
    store([A, B, D]);
    const r = await markAll(onScreen);
    expect((await r.json()).marked).toBe(2);
    expect(readIds("free1")).toEqual([A.id, B.id].sort());
    const after = await inbox();
    expect(after.unread).toBe(1);
    expect(after.items.find((i) => i.id === D.id)?.read).toBe(false);
  });
  it("a notification that arrived after the page loaded with a NEWER time also stays unread", async () => {
    const A = mk(1, NOW - 2000);
    store([A]);
    as("free1");
    const onScreen = await shown();
    store([A, mk(2, NOW + 500)]);
    expect((await (await markAll(onScreen)).json()).marked).toBe(1);
    expect((await inbox()).unread).toBe(1);
  });
  it("only the ids sent are marked: with more notifications than the inbox lists, the older hidden ones stay untouched", async () => {
    const list = Array.from({ length: 55 }, (_, i) => mk(i + 1, NOW - (i + 1) * 1000)); // 1 = newest
    store(list);
    as("free1");
    const ids = await shown();
    expect(ids).toHaveLength(50);
    await markAll(ids);
    const marked = readIds("free1");
    expect(marked).toHaveLength(50);
    for (const hidden of list.slice(50)) expect(marked).not.toContain(hidden.id);
  });
  it("each id is validated against the member's CURRENTLY visible inbox: invisible, unknown and expired ids are ignored and stored nowhere", async () => {
    const open = mk(1, NOW - 3000), eliteOnly = mk(2, NOW - 2000, { audience: "elite" }), old = mk(3, NOW - 31 * 86_400_000);
    store([open, eliteOnly, old]);
    as("free1");
    const unknown = "00000000-0000-4000-8000-0000000000ff";
    const r = await markAll([open.id, eliteOnly.id, old.id, unknown]);
    expect((await r.json()).marked).toBe(1);
    expect(readIds("free1")).toEqual([open.id]);
    as("elite1"); expect((await inbox()).unread).toBe(2); // untouched: another member's state, and the elite-only item still unread there
  });
  it("it never touches another member's read state, and already-read ids are not counted again", async () => {
    const A = mk(1, NOW - 1000);
    store([A]);
    as("free1");
    expect((await (await markAll([A.id])).json()).marked).toBe(1);
    expect((await (await markAll([A.id])).json()).marked).toBe(0);
    expect(h.sets["user:elite1:notif-read"]).toBeUndefined();
    as("elite1"); expect((await inbox()).unread).toBe(1);
  });
  it("the request must carry the exact ids: no ids, empty, malformed, too many, wrong types, or the old timestamp-only form are refused and store nothing", async () => {
    const A = mk(1, NOW - 1000);
    store([A]);
    as("free1");
    const tooMany = Array.from({ length: 51 }, (_, i) => `00000000-0000-4000-8000-${String(i + 100).padStart(12, "0")}`);
    for (const bad of [undefined, null, [], "all", [A.id, "../../x"], [123], tooMany, { 0: A.id }]) expect((await markAll(bad)).status, JSON.stringify(bad)?.slice(0, 40)).toBe(400);
    expect((await readPost(memberPost({ all: true, upTo: NOW + 1000 }))).status).toBe(400); // the old timestamp-only form no longer marks anything
    expect(readIds("free1")).toEqual([]);
  });
  it("the inbox page sends the exact displayed ids, never a timestamp; the server code has no timestamp boundary", () => {
    const ui = readFileSync("components/notifications/NotificationInbox.tsx", "utf8");
    expect(ui).toContain("const ids = load.items.map((i) => i.id)");
    expect(ui).toContain("post({ all: true, ids })");
    expect(ui).not.toMatch(/upTo/);
    const route = readFileSync("app/api/me/notifications/read/route.ts", "utf8");
    expect(route).not.toMatch(/upTo/);
    expect(readFileSync("lib/notificationInbox.ts", "utf8")).not.toMatch(/createdAt <= upTo|upTo/);
  });
});

describe("L11: invalid VAPID configuration stops a push campaign before any recipient is touched", () => {
  beforeEach(() => { as(OWNER); vi.spyOn(console, "error").mockImplementation(() => {}); setupMembers(["m1", "m2", "m3"]); h.vapid = { ok: false, reason: "Push is not configured: missing VAPID_PRIVATE_KEY." }; });

  it("preview and send of a push campaign fail clearly with 503, with no campaign, no audit entry, no recipient processed and no member marked failed", async () => {
    const pv = await adminPost(post({ action: "preview", notification: draft({ channel: "push" }) }));
    expect(pv.status).toBe(503);
    expect((await pv.json())).toMatchObject({ code: "push_not_configured", error: expect.stringContaining("VAPID_PRIVATE_KEY") });
    const id = sendId();
    const r = await adminPost(post({ notification: draft({ channel: "both" }), confirm: true, sendId: id }));
    expect(r.status).toBe(503);
    expect((await r.json()).code).toBe("push_not_configured");
    expect(campaigns()).toHaveLength(0);
    expect(h.lists["atlas:admin-audit"]).toBeUndefined();
    expect(h.sendCalls).toBe(0);
    expect(Object.keys(h.kv).filter((k) => k.startsWith("notif:pushed:") || k.startsWith("notif:pushtries:"))).toEqual([]);
    expect(Object.keys(h.sets).filter((k) => k.startsWith("notif:push") && k !== "push:users")).toEqual([]);
    // the same send token is still usable once the configuration is fixed (the failed attempt consumed nothing)
    h.vapid = { ok: true };
    expect((await adminPost(post({ notification: draft({ channel: "both" }), confirm: true, sendId: id }))).status).toBe(200);
    expect(whoGot()).toEqual(["m1", "m2", "m3"]);
  });
  it("in-app-only campaigns do not need push configuration", async () => {
    expect((await send(draft({ channel: "in_app" }))).status).toBe(200);
    expect(campaigns()).toHaveLength(1);
  });
  it("resume is refused with the same clear error, without an audit entry or any processing", async () => {
    h.vapid = { ok: true };
    h.sendMode.m1 = "throw";
    const c = (await (await send(draft({ channel: "push" }))).json()).campaign as Camp;
    delete h.sendMode.m1;
    const auditBefore = h.lists["atlas:admin-audit"].length, calls = h.sendCalls;
    h.vapid = { ok: false, reason: "Push is not configured correctly: the VAPID keys or VAPID_SUBJECT are invalid." };
    const r = await resumeCamp(c.id);
    expect(r.status).toBe(503);
    expect((await r.json()).code).toBe("push_not_configured");
    expect(h.lists["atlas:admin-audit"]).toHaveLength(auditBefore);
    expect(h.sendCalls).toBe(calls);
    expect(storedCamp(c.id).pushFailed).toBe(1); // unchanged: nobody was newly marked failed
  });
  it("runPush itself refuses to start: it returns the configuration error, takes no lock and processes nobody", async () => {
    h.vapid = { ok: true };
    const c = (await (await send(draft({ channel: "push" }))).json()).campaign as Camp;
    h.kv[`notif:campaign:${c.id}`] = { ...storedCamp(c.id), status: "sending", pushScanDone: false, pushCursor: "0" };
    h.sent.length = 0; const calls = h.sendCalls;
    h.vapid = { ok: false, reason: "Push is not configured: missing VAPID_SUBJECT." };
    const redis = redisFor();
    const res = await runPush(redis, (await loadCampaign(redis, c.id))!);
    expect(res.configError).toContain("VAPID_SUBJECT");
    expect(h.sendCalls).toBe(calls);
    expect(h.kv[runLockKey(c.id)]).toBeUndefined();
  });
});

describe("inbox limit is reported", () => {
  it("with more eligible campaigns than the inbox lists, the API says how many exist and the page says older ones are not listed", async () => {
    const mk = (i: number) => ({
      id: `00000000-0000-4000-8000-${String(i).padStart(12, "0")}`, createdAt: Date.now() - i * 1000, type: "update", audience: "all", channel: "in_app", url: "",
      title: { en: `T${i}`, ar: "ع", fr: "T" }, message: { en: "m", ar: "م", fr: "m" }, status: "sent", pushCursor: "0", pushProcessed: 0, pushUsersReached: 0, pushDevices: 0, pushSkipped: 0, pushScanDone: true, pushFailed: 0, pushUncertain: 0,
    });
    const list = Array.from({ length: 60 }, (_, i) => mk(i + 1));
    h.lists["notif:campaigns"] = list.map((c) => c.id);
    for (const c of list) h.kv[`notif:campaign:${c.id}`] = c;
    as("free1");
    const j = await (await meGet()).json();
    expect(j.items).toHaveLength(50);
    expect(j.total).toBe(60);
    expect(j.items[0].title.en).toBe("T1"); // newest first
    expect(readFileSync("components/notifications/NotificationInbox.tsx", "utf8")).toContain("load.total > load.items.length");
  });
});

describe("member inbox API", () => {
  const publish = async (d: Record<string, unknown>) => { as(OWNER); const r = await send(d); as(null); return (await r.json()).campaign.id as string; };
  beforeEach(() => { h.plans = { free1: { plan: "free", status: "verified" }, elite1: { plan: "elite", status: "verified" }, unk1: { plan: "free", status: "unverified" } }; });

  it("signed-out: 401 on inbox, read and bell", async () => {
    as(null);
    expect((await meGet()).status).toBe(401);
    expect((await readPost(memberPost({ all: true, ids: [ID1] }))).status).toBe(401);
    expect((await bellGet()).status).toBe(401);
  });
  it("shows only what the member's real plan and profile allow, newest first, localized texts included", async () => {
    await publish(draft({ audience: "all", title: { en: "All", ar: "ع", fr: "T" } }));
    await publish(draft({ audience: "free", title: { en: "Free only", ar: "م", fr: "G" } }));
    await publish(draft({ audience: "elite", title: { en: "Elite only", ar: "ن", fr: "É" } }));
    const titles = async (u: string) => { as(u); return (await inbox()).items.map((i) => i.title.en).sort(); };
    expect(await titles("free1")).toEqual(["All", "Free only"]);
    expect(await titles("elite1")).toEqual(["All", "Elite only"]);
    expect(await titles("unk1")).toEqual(["All"]); // an unconfirmed plan fails closed for tier audiences
    as("free1");
    const item = (await inbox()).items[0];
    expect(item.title).toMatchObject({ en: expect.any(String), ar: expect.any(String), fr: expect.any(String) });
  });
  it("does not ask Clerk at all when every campaign targets everyone", async () => {
    await publish(draft());
    as("free1");
    await inbox();
    expect(h.clerkCalls).toBe(0);
  });
  it("beginner audience needs the stored profile", async () => {
    await publish(draft({ audience: "beginner" }));
    as("free1"); expect((await inbox()).items).toHaveLength(0);
    h.kv["user:free1:interest"] = { experience: "beginner" };
    expect((await inbox()).items).toHaveLength(1);
  });
  it("only in-app campaigns inside the 30-day window are listed", async () => {
    const id = await publish(draft());
    as("free1"); expect((await inbox()).items).toHaveLength(1);
    const c = h.kv[`notif:campaign:${id}`] as { createdAt: number };
    h.kv[`notif:campaign:${id}`] = { ...c, createdAt: Date.now() - 31 * 86_400_000 };
    expect((await inbox()).items).toHaveLength(0);
  });
  it("mark one read, mark all read; unread count follows; other members are not affected", async () => {
    const a = await publish(draft({ title: { en: "A", ar: "ا", fr: "A" } }));
    await publish(draft({ title: { en: "B", ar: "ب", fr: "B" } }));
    as("free1");
    expect((await inbox()).unread).toBe(2);
    expect((await readPost(memberPost({ id: a }))).status).toBe(200);
    const after = await inbox();
    expect(after.unread).toBe(1);
    expect(after.items.find((i) => i.id === a)?.read).toBe(true);
    as("elite1");
    expect((await inbox()).unread).toBe(2);
    as("free1");
    const shownIds = (await inbox()).items.map((i) => i.id);
    expect((await readPost(memberPost({ all: true, ids: shownIds }))).status).toBe(200);
    expect((await inbox()).unread).toBe(0);
    await new Promise((r) => setTimeout(r, 5));
    await publish(draft({ title: { en: "C", ar: "ج", fr: "C" } })); // newer than read-all: unread again
    as("free1");
    expect((await inbox()).unread).toBe(1);
  });
  it("refuses bad ids (400), campaigns the member may not see (404, nothing stored), and cross-site writes (403)", async () => {
    const eliteOnly = await publish(draft({ audience: "elite" }));
    as("free1");
    expect((await readPost(memberPost({ id: "../../x" }))).status).toBe(400);
    expect((await readPost(memberPost({}))).status).toBe(400);
    expect((await readPost(memberPost({ id: eliteOnly }))).status).toBe(404);
    expect(h.sets["user:free1:notif-read"]).toBeUndefined();
    expect((await readPost(memberPost({ all: true, ids: [ID1] }, { origin: "https://evil.example" }))).status).toBe(403);
    expect(h.kv["user:free1:notif-read-all"]).toBeUndefined();
  });
  it("a push-only campaign id cannot be marked read", async () => {
    const id = await publish(draft({ channel: "push" }));
    as("free1");
    expect((await readPost(memberPost({ id }))).status).toBe(404);
  });
});

describe("/api/me/bell", () => {
  it("returns videos, DCA and unread in ONE response, and an unread failure does not hide the rest", async () => {
    as(OWNER); await send(draft()); as("free1");
    const j = await (await bellGet()).json();
    expect(j).toEqual({ videos: { count: 0, latestId: null }, dca: { count: 0 }, unread: 1 });
    expect((await bellGet()).headers.get("cache-control")).toBe("no-store");
  });
  it("a broken Redis read for notifications gives unread 0 instead of an error", async () => {
    as("free1");
    h.kv["notif:campaigns"] = "not-a-list"; // lrange on a non-list: our fake returns [] (no throw); simulate a throw below
    const { Redis } = await import("@upstash/redis");
    const spy = vi.spyOn(Redis.prototype, "lrange").mockRejectedValueOnce(new Error("redis down"));
    const r = await bellGet();
    expect(r.status).toBe(200);
    expect((await r.json()).unread).toBe(0);
    spy.mockRestore();
  });
});
