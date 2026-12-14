// IN-FLIGHT-v1: push delivery safety against a function that is killed mid-send. The REAL lib/notificationCenterServer.ts state machine runs;
// only Redis, the entitlement lookup and the push sender are fakes. Nothing here touches a real service and nothing is actually sent.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  kv: {} as Record<string, unknown>,
  sets: {} as Record<string, Set<string>>,
  hashes: {} as Record<string, number>,
  sent: [] as string[],
  sendCalls: 0,
  mode: {} as Record<string, "zero" | "unknown" | "lateReject" | "lateOk" | "hang">,
  lateMs: 40,
  dead: false, // "the function was killed": every Redis call stops answering
  dieAfterSend: false, // flips `dead` right after a device accepts a push (before any marker is written)
  failOps: [] as string[], // e.g. "sadd:notif:pushinflight:" refuses that write
  failOnce: [] as string[], // like failOps but only the first matching call fails
  ttl: {} as Record<string, number>, // last expire() seconds per key
  hangExpire: false,
  refusePushedWrites: false, // UNCERTAIN-DURABLE-v1: refuse every NON-NX write of a notif:pushed:* guard ("done" / "uncertain")
}));

vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({ plan: "free", status: "verified" }) }));
vi.mock("@/lib/push", () => ({
  PUSH_USERS_KEY: "push:users",
  subsKey: (id: string) => `user:${id}:push`,
  vapidStatus: () => ({ ok: true }),
  sendToUserDetailed: async (userId: string) => {
    if (h.dead) return new Promise(() => undefined); // a killed function sends nothing more
    h.sendCalls++;
    const mode = h.mode[userId];
    if (mode === "hang") return new Promise(() => undefined);
    if (mode === "zero") return { devices: 1, delivered: 0, rejected: 1, unknown: 0 };
    if (mode === "unknown") return { devices: 1, delivered: 0, rejected: 0, unknown: 1 };
    if (mode === "lateReject") { await new Promise((r) => setTimeout(r, h.lateMs)); return { devices: 1, delivered: 0, rejected: 1, unknown: 0 }; }
    if (mode === "lateOk") { await new Promise((r) => setTimeout(r, h.lateMs)); h.sent.push(userId); return { devices: 1, delivered: 1, rejected: 0, unknown: 0 }; }
    h.sent.push(userId);
    if (h.dieAfterSend) h.dead = true;
    return { devices: 1, delivered: 1, rejected: 0, unknown: 0 };
  },
}));
const gate = <T,>(op: string, key: string, run: () => T): Promise<T> => {
  if (h.dead) return new Promise(() => undefined);
  const hit = h.failOps.some((f) => f === `${op}:${key.split(":").slice(0, 2).join(":")}:`) || h.failOnce.some((f) => f === `${op}:${key.split(":").slice(0, 2).join(":")}:`);
  if (hit) {
    const i = h.failOnce.findIndex((f) => f === `${op}:${key.split(":").slice(0, 2).join(":")}:`);
    if (i >= 0) h.failOnce.splice(i, 1);
    return Promise.reject(new Error("redis write refused"));
  }
  return Promise.resolve(run());
};
vi.mock("@upstash/redis", () => ({
  Redis: class {
    get(k: string) { return gate("get", k, () => structuredClone(h.kv[k] ?? null)); }
    mget(...ks: string[]) { return gate("mget", ks[0], () => ks.map((k) => structuredClone(h.kv[k] ?? null))); }
    set(k: string, v: unknown, o?: { nx?: boolean }) { if (h.refusePushedWrites && !o?.nx && k.startsWith("notif:pushed:")) return Promise.reject(new Error("redis write refused")); return gate("set", k, () => { if (o?.nx && k in h.kv) return null; h.kv[k] = structuredClone(v); return "OK"; }); }
    del(k: string) { return gate("del", k, () => { const had = k in h.kv; delete h.kv[k]; delete h.sets[k]; return had ? 1 : 0; }); }
    expire(k: string, sec: number) { if (h.hangExpire && k.startsWith("notif:pushuncertain:")) return new Promise(() => undefined); return gate("expire", "x:y", () => { h.ttl[k] = sec; return 1; }); }
    eval(_s: string, keys: string[], args: unknown[]) { return gate("eval", keys[0], () => { if (h.kv[keys[0]] === args[0]) { delete h.kv[keys[0]]; return 1; } return 0; }); }
    lpush() { return gate("lpush", "x:y", () => 1); }
    ltrim() { return gate("ltrim", "x:y", () => "OK"); }
    lrange() { return gate("lrange", "x:y", () => []); }
    sadd(k: string, ...ms: string[]) { return gate("sadd", k, () => { let n = 0; for (const m of ms) { const set = (h.sets[k] ??= new Set()); if (!set.has(m)) { set.add(m); n++; } } return n; }); }
    srem(k: string, ...ms: string[]) { return gate("srem", k, () => { let n = 0; for (const m of ms) if (h.sets[k]?.delete(m)) n++; return n; }); }
    smembers(k: string) { return gate("smembers", k, () => [...(h.sets[k] ?? [])]); }
    sismember(k: string, m: string) { return gate("sismember", k, () => (h.sets[k]?.has(m) ? 1 : 0)); }
    scard(k: string) { return gate("scard", k, () => (h.sets[k] ?? new Set()).size); }
    hincrby(k: string, f: string, by: number) { return gate("hincrby", k, () => { const hk = `${k}#${f}`; h.kv[hk] = (Number(h.kv[hk]) || 0) + by; return h.kv[hk]; }); }
    sscan(k: string, cursor: string | number) { return gate("sscan", k, () => { const all = [...(h.sets[k] ?? [])]; const at = Number(cursor) || 0; const page = all.slice(at, at + 1); return [String(at + 1 >= all.length ? 0 : at + 1), page]; }); }
  },
}));

import { Redis } from "@upstash/redis";
import { CAMPAIGN_TTL_SEC } from "@/lib/notificationCenter";
import { MAX_PUSH_ATTEMPTS, PUSH_LEASE_SEC, TIMING, createCampaign, deferredKey, failedKey, inflightKey, pushedKey, runLockKey, runPush, uncertainKey } from "@/lib/notificationCenterServer";
import { campaignKey, loadCampaign } from "@/lib/notificationInbox";
import type { NotificationDraft, StoredCampaign } from "@/lib/notificationCenter";

const redis = () => new (Redis as unknown as new (o: object) => import("@upstash/redis").Redis)({ url: "x", token: "y" });
const DEFAULT_TIMING = { ...TIMING };
const draft: NotificationDraft = { type: "update", audience: "all", channel: "push", url: "", promotional: false, title: { en: "T", ar: "ع", fr: "F" }, message: { en: "M", ar: "م", fr: "Mf" } };
let n = 0;
const create = async (d: NotificationDraft = draft): Promise<StoredCampaign> => {
  const r = await createCampaign(redis(), { ...d, message: { ...d.message, en: `M${++n}` } }, `send-id-${String(n).padStart(10, "0")}`, async () => true);
  if (!r.ok) throw new Error(r.error);
  return r.campaign;
};
const subscribe = (...ids: string[]) => { h.sets["push:users"] = new Set(ids); for (const u of ids) { h.hashes[`user:${u}:push`] = 1; h.kv[`user:${u}:prefs`] = { enabled: true }; } };
const stored = async (id: string) => (await loadCampaign(redis(), id))!;
/** "The platform killed the function": its lock and every lease on it eventually expire, and a fresh process starts. */
const afterKill = (id: string, opts: { leasesExpired: boolean }) => {
  h.dead = false; h.dieAfterSend = false;
  delete h.kv[runLockKey(id)];
  if (opts.leasesExpired) for (const k of Object.keys(h.kv)) if (k.startsWith(`notif:pushed:${id}:`) && h.kv[k] === "lease") delete h.kv[k];
};

beforeEach(() => {
  Object.assign(h, { kv: {}, sets: {}, hashes: {}, sent: [], sendCalls: 0, mode: {}, lateMs: 40, dead: false, dieAfterSend: false, failOps: [], failOnce: [], refusePushedWrites: false, ttl: {}, hangExpire: false });
  Object.assign(TIMING, DEFAULT_TIMING, { memberDeadlineMs: 80, recordTimeoutMs: 20, sendTimeoutMs: 60, chunkMarginMs: 100 });
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("the lease", () => {
  it("lasts about 15 minutes (was 2): long enough that a slow or killed run is never mistaken for a free member", () => {
    expect(PUSH_LEASE_SEC).toBe(15 * 60);
    expect(PUSH_LEASE_SEC).toBeGreaterThan(Math.ceil((TIMING.memberDeadlineMs + 2_000) / 1000)); // far longer than a member can be in flight
    const src = readFileSync("lib/notificationCenterServer.ts", "utf8");
    expect(src).toContain('{ nx: true, ex: PUSH_LEASE_SEC }');
  });
});

describe("function terminated after a push was accepted (before the completion marker)", () => {
  async function killedRun() {
    subscribe("m1", "m2");
    const c = await create();
    h.dieAfterSend = true; // m1's push is accepted, then the function dies: nothing else is ever written
    const run = runPush(redis(), c, 10_000);
    await new Promise((r) => setTimeout(r, 250)); // let the run reach the point where it is stuck
    void run.catch(() => undefined);
    return c;
  }
  it("the durable in-flight record and the lease are what the dead run left behind (and m1 WAS pushed)", async () => {
    const c = await killedRun();
    expect(h.sent).toEqual(["m1"]);
    expect(h.sets[inflightKey(c.id)]?.has("m1")).toBe(true);
    expect(h.kv[pushedKey(c.id, "m1")]).toBe("lease");
    expect(h.kv[pushedKey(c.id, "m1")]).not.toBe("done");
  });
  it("EXPIRED lease: the next run treats m1 as UNCERTAIN and does not push it again; m2 is delivered; the campaign finishes", async () => {
    const c = await killedRun();
    afterKill(c.id, { leasesExpired: true });
    const sentBefore = h.sent.length;
    const r = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sent.slice(sentBefore)).toEqual(["m2"]); // m1 NOT sent a second time
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(1);
    expect(h.sets[uncertainKey(c.id)]?.has("m1")).toBe(true);
    expect(h.kv[pushedKey(c.id, "m1")]).toBe("uncertain");
    expect(h.sets[inflightKey(c.id)]?.size ?? 0).toBe(0); // reconciled
    expect(r.campaign.pushUncertain).toBe(1);
    expect(r.campaign.status).toBe("sent"); // never a permanently stuck campaign
  });
  it("an uncertain member is never retried by later runs either", async () => {
    const c = await killedRun();
    afterKill(c.id, { leasesExpired: true });
    await runPush(redis(), await stored(c.id), 10_000);
    const calls = h.sendCalls;
    const again = await runPush(redis(), await stored(c.id), 10_000); // campaign is "sent": nothing more to do
    expect(h.sendCalls).toBe(calls);
    expect(again.campaign.pushUncertain).toBe(1);
  });
  it("LIVE lease (resumed right away): m1 is NOT pushed again, the campaign stays 'sending' (deferred), and a later run settles it as uncertain", async () => {
    const c = await killedRun();
    afterKill(c.id, { leasesExpired: false }); // the lease key is still alive
    const first = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(1);
    expect(h.sent).toContain("m2");
    expect(first.campaign.status).toBe("sending"); // m1 is waiting on its lease, not lost
    expect(h.sets[deferredKey(c.id)]?.has("m1")).toBe(true);
    expect(first.campaign.pushDeferred).toBe(1);
    // …and the owner presses Continue again after the lease has run out
    afterKill(c.id, { leasesExpired: true });
    const second = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(1);
    expect(second.campaign.status).toBe("sent");
    expect(second.campaign.pushUncertain).toBe(1);
    expect(h.sets[deferredKey(c.id)]?.size ?? 0).toBe(0);
    expect(h.sets[inflightKey(c.id)]?.size ?? 0).toBe(0);
  });
  it("a live-lease run is bounded: it neither loops on the waiting member nor hammers Redis", async () => {
    const c = await killedRun();
    afterKill(c.id, { leasesExpired: false });
    let calls = 0;
    const proto = Object.getPrototypeOf(redis());
    const orig = proto.get;
    proto.get = function (...a: unknown[]) { calls++; return orig.apply(this, a); };
    try { await runPush(redis(), await stored(c.id), 10_000); } finally { proto.get = orig; }
    expect(calls).toBeLessThan(20);
  });
});

describe("no duplicates across concurrent runs", () => {
  it("two overlapping runs on one campaign: one is refused as busy and each member is sent exactly once", async () => {
    subscribe("m1", "m2", "m3");
    const c = await create();
    const [a, b] = await Promise.all([runPush(redis(), c, 10_000), runPush(redis(), c, 10_000)]);
    expect([a.busy, b.busy].sort()).toEqual([false, true]);
    expect([...h.sent].sort()).toEqual(["m1", "m2", "m3"]);
  });
  it("even when the run lock expired and a SECOND process starts while the first is mid-send, nobody is pushed twice", async () => {
    subscribe("m1", "m2");
    const c = await create();
    h.mode.m1 = "lateOk"; h.lateMs = 120; // m1's send is slow, so the first run is still working
    TIMING.memberDeadlineMs = 400;
    const first = runPush(redis(), c, 10_000);
    await new Promise((r) => setTimeout(r, 30));
    delete h.kv[runLockKey(c.id)]; // the lock vanished (expired) while run 1 is still alive
    const second = await runPush(redis(), await stored(c.id), 10_000);
    await first;
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(1);
    expect(h.sent.filter((u) => u === "m2")).toHaveLength(1);
    expect(second.campaign.status === "sending" || second.campaign.status === "sent").toBe(true);
  });
});

describe("rejected sends remain safely retryable", () => {
  it("every device rejected: the in-flight record and the lease are released, the member is retried by the next run and delivered once", async () => {
    subscribe("m1", "m2");
    h.mode.m1 = "zero";
    const c = await create();
    const first = await runPush(redis(), c, 10_000);
    expect(h.sent).toEqual(["m2"]);
    expect(first.campaign.status).toBe("sending");
    expect(first.campaign.pushFailed).toBe(1);
    expect(h.sets[failedKey(c.id)]?.has("m1")).toBe(true);
    expect(h.sets[inflightKey(c.id)]?.has("m1") ?? false).toBe(false); // known outcome: record removed
    expect(pushedKey(c.id, "m1") in h.kv).toBe(false);                  // guard freed
    delete h.mode.m1; // the push service recovers
    const second = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(1);
    expect(second.campaign.status).toBe("sent");
    expect(second.campaign.pushUncertain).toBe(0);
  });
  it("a member that keeps being rejected is given up after the attempt limit (and does not block the campaign for ever)", async () => {
    subscribe("m1");
    h.mode.m1 = "zero";
    const c = await create();
    let last = await runPush(redis(), c, 10_000);
    for (let i = 1; i < MAX_PUSH_ATTEMPTS + 1; i++) last = await runPush(redis(), await stored(c.id), 10_000);
    expect(last.campaign.pushGivenUp).toBe(1);
    expect(last.campaign.status).toBe("sent");
  });
});

describe("uncertain sends are never retried", () => {
  it("a send that timed out / lost its connection is recorded uncertain and a resume does not send again", async () => {
    subscribe("m1", "m2");
    h.mode.m1 = "unknown";
    const c = await create();
    const first = await runPush(redis(), c, 10_000);
    expect(first.campaign.pushUncertain).toBe(1);
    expect(h.sets[uncertainKey(c.id)]?.has("m1")).toBe(true);
    expect(h.sets[inflightKey(c.id)]?.has("m1") ?? false).toBe(false);
    const calls = h.sendCalls;
    h.mode.m1 = undefined as never; delete h.mode.m1;
    await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sendCalls).toBe(calls);
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(0);
  });
});

describe("a late response after the member deadline", () => {
  it("a send that finally answers 'rejected' after the deadline cannot free the guard or schedule a retry", async () => {
    subscribe("m1", "m2");
    h.mode.m1 = "lateReject"; h.lateMs = 200; // deadline is 80 ms
    const c = await create();
    const run = await runPush(redis(), c, 10_000);
    expect(run.campaign.pushUncertain).toBe(1);
    await new Promise((r) => setTimeout(r, 300)); // the late answer arrives now
    expect(h.kv[pushedKey(c.id, "m1")]).toBe("uncertain"); // still held
    expect(h.sets[failedKey(c.id)]?.has("m1") ?? false).toBe(false);
    const calls = h.sendCalls;
    await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sendCalls).toBe(calls);
  });
  it("a late SUCCESS after the deadline also stays uncertain and is not pushed a second time", async () => {
    subscribe("m1");
    h.mode.m1 = "lateOk"; h.lateMs = 200;
    const c = await create();
    await runPush(redis(), c, 10_000);
    await new Promise((r) => setTimeout(r, 300));
    await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(1);
  });
  it("a late answer never releases ANOTHER process's lease on the same member", async () => {
    subscribe("m1");
    h.mode.m1 = "lateReject"; h.lateMs = 200;
    const c = await create();
    await runPush(redis(), c, 10_000);
    h.kv[pushedKey(c.id, "m1")] = "lease:other-process"; // someone else now holds the member
    await new Promise((r) => setTimeout(r, 300));
    expect(h.kv[pushedKey(c.id, "m1")]).toBe("lease:other-process");
  });
});

describe("Redis write failures", () => {
  it("the in-flight record cannot be written: NOTHING is sent to that member, its lease is freed, and it is retried later", async () => {
    subscribe("m1", "m2");
    h.failOnce = [`sadd:notif:pushinflight:`];
    const c = await create();
    const first = await runPush(redis(), c, 10_000);
    expect(h.sent).toEqual(["m2"]);
    expect(h.sets[failedKey(c.id)]?.has("m1")).toBe(true);
    expect(pushedKey(c.id, "m1") in h.kv).toBe(false);
    const second = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(1);
    expect(second.campaign.status).toBe("sent");
    expect(first.campaign.status).toBe("sending");
  });
  it("after a rejected send the in-flight record cannot be removed: the guard is KEPT, so the member can end up uncertain but is never sent twice", async () => {
    subscribe("m1");
    h.mode.m1 = "zero";
    h.failOps = [`srem:notif:pushinflight:`];
    const c = await create();
    await runPush(redis(), c, 10_000);
    expect(pushedKey(c.id, "m1") in h.kv).toBe(true); // not freed
    h.failOps = []; delete h.mode.m1;
    const calls = h.sendCalls;
    afterKill(c.id, { leasesExpired: false });
    const live = await runPush(redis(), await stored(c.id), 10_000); // lease still alive: waits, no send
    expect(h.sendCalls).toBe(calls);
    expect(live.campaign.status).toBe("sending");
    afterKill(c.id, { leasesExpired: true });
    const done = await runPush(redis(), await stored(c.id), 10_000); // lease gone: uncertain, still no send
    expect(h.sendCalls).toBe(calls);
    expect(done.campaign.pushUncertain).toBe(1);
    expect(done.campaign.status).toBe("sent");
  });
  it("accepted, but the 'done' marker AND the uncertain record cannot be written: the member is still never pushed again", async () => {
    subscribe("m1");
    const c = await create();
    h.failOps = [`sadd:notif:pushuncertain:`];
    // the lease itself is a NX set on the same key prefix: let it through, refuse only later writes
    const proto = Object.getPrototypeOf(redis());
    const origSet = proto.set;
    proto.set = function (k: string, v: unknown, o?: { nx?: boolean }) { return !o?.nx && k.startsWith("notif:pushed:") ? Promise.reject(new Error("redis write refused")) : origSet.call(this, k, v, o); };
    try { await runPush(redis(), c, 10_000); } finally { proto.set = origSet; h.failOps = []; }
    expect(h.sent).toEqual(["m1"]);
    afterKill(c.id, { leasesExpired: true });
    await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sent).toEqual(["m1"]);
  });
});

describe("resume and compatibility with campaigns created before this change", () => {
  it("a campaign stored by the previous version (no in-flight set, an old-style guard) resumes normally", async () => {
    subscribe("m1", "m2", "m3");
    const c = await create();
    // previous version's state: m1 already delivered ("done"), m2 mid-send under an old short lease, no in-flight set at all
    h.kv[pushedKey(c.id, "m1")] = "done";
    h.kv[pushedKey(c.id, "m2")] = "lease";
    const legacyRecord: Record<string, unknown> = { ...c }; // an older record: newer counters absent
    for (const k of ["pushUncertain", "pushUnverified", "pushDeferred", "pushGivenUp", "pushFailed"]) delete legacyRecord[k];
    h.kv[campaignKey(c.id)] = legacyRecord;
    const r = await runPush(redis(), (await stored(c.id)), 10_000);
    expect(h.sent).toEqual(["m3"]);                      // m1 done: skipped, m2 under a live lease: waits
    expect(r.campaign.status).toBe("sending");           // m2 is waiting, not lost
    expect(r.campaign.pushDeferred).toBe(1);
    delete h.kv[pushedKey(c.id, "m2")];                  // the old lease runs out; nothing was recorded about m2 (old version had no record)
    const next = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sent.filter((u) => u === "m2")).toHaveLength(1); // nothing says it was sent, so it is delivered normally
    expect(next.campaign.status).toBe("sent");
  });
  it("in-app-only and already finished campaigns are untouched by the new state", async () => {
    const c = await create({ ...draft, channel: "in_app" });
    expect(c.status).toBe("sent");
    const r = await runPush(redis(), c, 10_000);
    expect(r.campaign.status).toBe("sent");
    expect(h.sendCalls).toBe(0);
    expect(Object.keys(h.sets).filter((k) => k.startsWith("notif:pushinflight:"))).toEqual([]);
  });
  it("a normal run leaves no in-flight records behind", async () => {
    subscribe("m1", "m2", "m3", "m4");
    const c = await create();
    const r = await runPush(redis(), c, 10_000);
    expect(r.campaign.status).toBe("sent");
    expect([...h.sent].sort()).toEqual(["m1", "m2", "m3", "m4"]);
    expect(h.sets[inflightKey(c.id)]?.size ?? 0).toBe(0);
    for (const u of ["m1", "m2", "m3", "m4"]) expect(h.kv[pushedKey(c.id, u)]).toBe("done");
  });
});

// ---------------------------------------------------------------------------------------------------------------------------------
// UNCERTAIN-DURABLE-v1: the in-flight record is removed only when the uncertainty is durably protected (uncertain set OR guard).
// ---------------------------------------------------------------------------------------------------------------------------------
describe("both uncertainty writes fail: the member stays protected and unresolved", () => {
  /** m1 is accepted by a device, then EVERY write that could record the outcome is refused ("done", guard "uncertain", uncertain set). */
  async function acceptedThenRedisRefuses(members: string[] = ["m1", "m2", "m3"], opts: { first?: string } = {}) {
    subscribe(...members);
    const c = await create();
    h.refusePushedWrites = true;
    h.failOps = ["sadd:notif:pushuncertain:"];
    const first = await runPush(redis(), c, 10_000);
    void opts;
    return { c, first };
  }
  const recover = (id: string, leaseExpired = true) => {
    h.refusePushedWrites = false; h.failOps = []; h.failOnce = [];
    delete h.kv[runLockKey(id)];
    if (leaseExpired) for (const k of Object.keys(h.kv)) if (k.startsWith(`notif:pushed:${id}:`) && h.kv[k] === "lease") delete h.kv[k];
  };

  it("a push accepted before the failures: the in-flight record is KEPT, the member is unresolved, and the guard is not released", async () => {
    const { c, first } = await acceptedThenRedisRefuses(["m1"]);
    expect(h.sent).toEqual(["m1"]);
    expect(h.sets[inflightKey(c.id)]?.has("m1")).toBe(true); // still protected
    expect(h.kv[pushedKey(c.id, "m1")]).toBe("lease");        // not freed, not "done" (nothing durable could be written)
    expect(h.sets[uncertainKey(c.id)]?.has("m1") ?? false).toBe(false);
    expect(first.campaign).toMatchObject({ status: "sending", pushUnresolved: 1, pushUncertain: 0, pushFailed: 0 });
    expect(h.sets[failedKey(c.id)]?.size ?? 0).toBe(0);        // never queued for a retry
  });
  it("other recipients still get processed and delivered normally (the unresolved member does not block the run)", async () => {
    const { c, first } = await acceptedThenRedisRefuses(["m1", "m2", "m3"]);
    // all three were accepted; every guard write was refused, so all three are unresolved, none duplicated, none failed
    expect([...h.sent].sort()).toEqual(["m1", "m2", "m3"]);
    expect(first.campaign.pushUnresolved).toBe(3);
    expect(first.campaign.status).toBe("sending");
  });
  it("only the affected member is unresolved: members whose writes succeed finish normally in the same run", async () => {
    subscribe("m1", "m2", "m3");
    const c = await create();
    const proto = Object.getPrototypeOf(redis());
    const origSet = proto.set;
    proto.set = function (k: string, v: unknown, o?: { nx?: boolean }) { return !o?.nx && k === pushedKey(c.id, "m2") ? Promise.reject(new Error("redis write refused")) : origSet.call(this, k, v, o); };
    h.failOps = ["sadd:notif:pushuncertain:"];
    let first;
    try { first = await runPush(redis(), c, 10_000); } finally { proto.set = origSet; }
    expect([...h.sent].sort()).toEqual(["m1", "m2", "m3"]);
    expect(h.kv[pushedKey(c.id, "m1")]).toBe("done");
    expect(h.kv[pushedKey(c.id, "m3")]).toBe("done");
    expect(first.campaign).toMatchObject({ status: "sending", pushUsersReached: 2, pushUnresolved: 1, pushUncertain: 0 });
    expect(h.sets[inflightKey(c.id)]).toEqual(new Set(["m2"]));
  });
  it("a resume while Redis is STILL failing sends nothing, loses nobody, and keeps the campaign open (lease alive)", async () => {
    const { c } = await acceptedThenRedisRefuses(["m1", "m2"]);
    delete h.kv[runLockKey(c.id)];
    const calls = h.sendCalls;
    const again = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sendCalls).toBe(calls);
    expect(again.campaign.status).toBe("sending");
    expect(again.campaign.pushUnresolved).toBe(2);
    expect(h.sets[inflightKey(c.id)]?.size).toBe(2);
  });
  it("a resume AFTER the lease expired but while Redis still refuses the uncertainty writes: still protected, still not resent, still open", async () => {
    const { c } = await acceptedThenRedisRefuses(["m1"]);
    recover(c.id, true);
    h.refusePushedWrites = true; h.failOps = ["sadd:notif:pushuncertain:"]; // Redis still refusing
    const calls = h.sendCalls;
    const again = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sendCalls).toBe(calls);
    expect(h.sets[inflightKey(c.id)]?.has("m1")).toBe(true); // NOT removed: conversion to uncertain was not durable
    expect(again.campaign.status).toBe("sending");
    expect(again.campaign.pushUncertain).toBe(0);             // not counted until it is really recorded
  });
  it("a later resume after Redis RECOVERS turns the member uncertain (counted once), finishes the campaign, and never pushes again", async () => {
    const { c } = await acceptedThenRedisRefuses(["m1", "m2"]);
    recover(c.id, true);
    const calls = h.sendCalls;
    const done = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sendCalls).toBe(calls);                           // no duplicate push to the uncertain members
    expect([...h.sent].sort()).toEqual(["m1", "m2"]);
    expect(done.campaign).toMatchObject({ status: "sent", pushUncertain: 2, pushUnresolved: 0 });
    expect(h.sets[uncertainKey(c.id)]).toEqual(new Set(["m1", "m2"]));
    expect(h.sets[inflightKey(c.id)]?.size ?? 0).toBe(0);
    expect(h.kv[pushedKey(c.id, "m1")]).toBe("uncertain");
    // and once more: nothing changes, nothing is sent
    const final = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sendCalls).toBe(calls);
    expect(final.campaign.pushUncertain).toBe(2);
  });
  it("if only ONE of the two uncertainty writes lands, that is durable protection: the in-flight record may be removed and the campaign finishes", async () => {
    subscribe("m1");
    const c = await create();
    h.refusePushedWrites = true;               // the guard cannot be written ...
    // ... but the uncertain set can
    const first = await runPush(redis(), c, 10_000);
    expect(h.sets[uncertainKey(c.id)]?.has("m1")).toBe(true);
    expect(h.sets[inflightKey(c.id)]?.size ?? 0).toBe(0);
    expect(first.campaign).toMatchObject({ status: "sent", pushUncertain: 1, pushUnresolved: 0 });
    h.refusePushedWrites = false;
    delete h.kv[pushedKey(c.id, "m1")]; // even if the guard is gone, the uncertain set stops a resend
    const calls = h.sendCalls;
    await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sendCalls).toBe(calls);
  });
  it("a send that returns 'unknown' while both uncertainty writes fail is unresolved too, not failed and not retried", async () => {
    subscribe("m1", "m2");
    h.mode.m1 = "unknown";
    const c = await create();
    h.refusePushedWrites = true; h.failOps = ["sadd:notif:pushuncertain:"];
    const first = await runPush(redis(), c, 10_000);
    expect(h.sent).toEqual(["m2"]); // m1 is "unknown" (nothing accepted); m2 was accepted
    expect(first.campaign.pushFailed).toBe(0);
    expect(first.campaign.pushUnresolved).toBeGreaterThanOrEqual(1);
    expect(h.sets[inflightKey(c.id)]?.has("m1")).toBe(true);
    expect(h.sets[failedKey(c.id)]?.size ?? 0).toBe(0);
    recover(c.id, true);
    h.mode.m1 = undefined as never; delete h.mode.m1; // the push service is healthy again: m1 must STILL not be sent
    const calls = h.sendCalls;
    const done = await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(0);
    expect(h.sent.filter((u) => u === "m2")).toHaveLength(1);
    expect(h.sendCalls).toBe(calls); // nobody is sent anything on the later run
    expect(done.campaign.pushUncertain).toBe(2); // m1 (unknown send) and m2 (accepted, marker refused too) are both settled as uncertain, once each
    expect(done.campaign.status).toBe("sent");
  });
  it("the deadline path: writes refused at the member deadline keep the in-flight record; it is counted uncertain once, later, not twice", async () => {
    subscribe("m1");
    h.mode.m1 = "hang"; // never answers: the 80 ms member deadline resolves it
    const c = await create();
    h.refusePushedWrites = true; h.failOps = ["sadd:notif:pushuncertain:"];
    const first = await runPush(redis(), c, 10_000);
    expect(first.campaign).toMatchObject({ status: "sending", pushUncertain: 0, pushUnresolved: 1 });
    recover(c.id, true);
    const done = await runPush(redis(), await stored(c.id), 10_000);
    expect(done.campaign).toMatchObject({ status: "sent", pushUncertain: 1, pushUnresolved: 0 });
  });
  it("a campaign stored before this change (no pushUnresolved field) is read with 0 and runs normally", async () => {
    subscribe("m1");
    const c = await create();
    const legacy: Record<string, unknown> = { ...c };
    delete legacy.pushUnresolved;
    h.kv[campaignKey(c.id)] = legacy;
    expect((await stored(c.id)).pushUnresolved ?? 0).toBe(0);
    const r = await runPush(redis(), await stored(c.id), 10_000);
    expect(r.campaign).toMatchObject({ status: "sent", pushUnresolved: 0 });
  });
});

describe("reconcile restores an uncertain member with the uncertain set's expiry", () => {
  /** State left by a run that wrote the guard "uncertain" but lost the set entry (and so its TTL) before it died; m1 is still in-flight. */
  async function guardUncertainSetMissing() {
    subscribe("m1", "m2");
    const c = await create();
    h.kv[pushedKey(c.id, "m1")] = "uncertain";
    h.sets[inflightKey(c.id)] = new Set(["m1"]);
    return c;
  }
  it("restores the set entry, refreshes its TTL, clears the in-flight record, and never sends to the uncertain member", async () => {
    const c = await guardUncertainSetMissing();
    expect(h.ttl[uncertainKey(c.id)]).toBeUndefined(); // no TTL yet
    const r = await runPush(redis(), c, 10_000);
    expect(h.sets[uncertainKey(c.id)]?.has("m1")).toBe(true);
    expect(h.ttl[uncertainKey(c.id)]).toBe(CAMPAIGN_TTL_SEC);
    expect(h.sets[inflightKey(c.id)]?.size ?? 0).toBe(0);
    expect(h.sent).toEqual(["m2"]);                         // m1 is NOT retryable, m2 is delivered normally
    expect(h.kv[pushedKey(c.id, "m1")]).toBe("uncertain");
    expect(r.campaign.status).toBe("sent");
  });
  it("a hung expire cannot hold the run, and the member stays protected and unsent", async () => {
    const c = await guardUncertainSetMissing();
    TIMING.recordTimeoutMs = 20;
    h.hangExpire = true;
    const t0 = Date.now();
    await runPush(redis(), c, 10_000);
    expect(Date.now() - t0).toBeLessThan(2000);
    expect(h.sets[uncertainKey(c.id)]?.has("m1")).toBe(true);
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(0);
    expect(h.kv[pushedKey(c.id, "m1")]).toBe("uncertain");
  });
  it("a failed expire never weakens protection: the guard still says uncertain and the member is not resent on a later run", async () => {
    const c = await guardUncertainSetMissing();
    h.failOps = ["expire:x:y:"];
    await runPush(redis(), c, 10_000);
    h.failOps = [];
    delete h.kv[runLockKey(c.id)];
    const calls = h.sendCalls;
    await runPush(redis(), await stored(c.id), 10_000);
    expect(h.sendCalls).toBe(calls);
    expect(h.sent.filter((u) => u === "m1")).toHaveLength(0);
  });
});
