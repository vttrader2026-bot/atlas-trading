// PUSH-RELIABILITY-v1 / VAPID-READY-v1: the REAL lib/push.ts send helper and VAPID check; only web-push and Redis are fakes.
import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it, vi } from "vitest";

const h = vi.hoisted(() => ({
  subs: {} as Record<string, unknown>,
  hdel: [] as string[],
  calls: [] as { options: Record<string, unknown> }[],
  impl: (async () => undefined) as (sub: { endpoint: string }) => Promise<unknown>,
  vapidThrows: false,
  vapidArgs: [] as unknown[],
}));

vi.mock("web-push", () => ({
  default: {
    setVapidDetails: (...a: unknown[]) => { h.vapidArgs = a; if (h.vapidThrows) throw new Error("Vapid public key must be URL safe Base 64: SECRET-KEY-VALUE"); },
    sendNotification: (sub: { endpoint: string }, _json: string, options: Record<string, unknown>) => { h.calls.push({ options }); return h.impl(sub); },
  },
}));
vi.mock("@/lib/userStore", () => ({
  getRedis: () => ({
    hgetall: async () => h.subs,
    hdel: async (_k: string, f: string) => { h.hdel.push(f); return 1; },
  }),
}));
vi.mock("@/lib/entitlements", () => ({ getEntitlements: async () => ({ plan: "free", status: "verified" }) }));

import { sendToUser, sendToUserDetailed, vapidStatus } from "@/lib/push";

const sub = (n: string) => ({ endpoint: `https://fcm.googleapis.com/send/${n}`, keys: { p256dh: "p", auth: "a" }, lang: "en", createdAt: 1 });
const payload = () => ({ title: "t", body: "b", url: "/notifications" });
const err = (o: Record<string, unknown>) => Object.assign(new Error("x"), o);

beforeEach(() => {
  h.subs = { d1: sub("d1") };
  h.hdel = []; h.calls = []; h.vapidThrows = false; h.vapidArgs = [];
  h.impl = async () => undefined;
  process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY = "pub"; process.env.VAPID_PRIVATE_KEY = "priv"; process.env.VAPID_SUBJECT = "mailto:a@b.co";
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("sendToUserDetailed: a real timeout around every device send", () => {
  it("a hung endpoint is cut off at the timeout and reported UNKNOWN (it may have been delivered), without blocking", async () => {
    h.impl = () => new Promise(() => undefined);
    const t0 = Date.now();
    const r = await sendToUserDetailed("u1", payload, undefined, { timeoutMs: 40 });
    expect(Date.now() - t0).toBeLessThan(1000);
    expect(r).toEqual({ devices: 1, delivered: 0, rejected: 0, unknown: 1 });
  });
  it("one hung device does not delay the user's other devices", async () => {
    h.subs = { d1: sub("hang"), d2: sub("ok") };
    h.impl = (s) => (s.endpoint.endsWith("hang") ? new Promise(() => undefined) : Promise.resolve());
    const r = await sendToUserDetailed("u1", payload, undefined, { timeoutMs: 40 });
    expect(r).toEqual({ devices: 2, delivered: 1, rejected: 0, unknown: 1 });
  });
  it("the timeout is also handed to web-push; without a timeout the call is exactly as before ({ TTL } only)", async () => {
    await sendToUserDetailed("u1", payload, 99, { timeoutMs: 1234 });
    expect(h.calls[0].options).toEqual({ TTL: 99, timeout: 1234 });
    h.calls = [];
    await sendToUserDetailed("u1", payload, 99);
    expect(h.calls[0].options).toEqual({ TTL: 99 });
  });
  it("a send that finishes (or fails) after the timeout never becomes an unhandled rejection", async () => {
    const unhandled = vi.fn();
    process.on("unhandledRejection", unhandled);
    h.impl = () => new Promise((_, rej) => setTimeout(() => rej(err({ statusCode: 500 })), 80));
    const r = await sendToUserDetailed("u1", payload, undefined, { timeoutMs: 20 });
    expect(r.unknown).toBe(1);
    await new Promise((res) => setTimeout(res, 150));
    process.off("unhandledRejection", unhandled);
    expect(unhandled).not.toHaveBeenCalled();
  });
  it("classifies results: answered with an error or never sent = rejected (safe to retry); connection lost mid-send = unknown (never retried)", async () => {
    const run = async (e: unknown) => { h.impl = async () => { throw e; }; return sendToUserDetailed("u1", payload, undefined, { timeoutMs: 500 }); };
    expect(await run(err({ statusCode: 500 }))).toMatchObject({ rejected: 1, unknown: 0 });
    expect(await run(err({ statusCode: 429 }))).toMatchObject({ rejected: 1, unknown: 0 });
    expect(await run(err({ code: "ENOTFOUND" }))).toMatchObject({ rejected: 1, unknown: 0 });
    expect(await run(err({ code: "ECONNREFUSED" }))).toMatchObject({ rejected: 1, unknown: 0 });
    expect(await run(err({ code: "ECONNRESET" }))).toMatchObject({ rejected: 0, unknown: 1 });
    expect(await run(err({ code: "ETIMEDOUT" }))).toMatchObject({ rejected: 0, unknown: 1 });
    expect(await run(new Error("no code at all"))).toMatchObject({ rejected: 0, unknown: 1 });
  });
  it("an expired subscription (404/410) is still removed, as before", async () => {
    h.impl = async () => { throw err({ statusCode: 410 }); };
    const r = await sendToUserDetailed("u1", payload, undefined, { timeoutMs: 500 });
    expect(r).toMatchObject({ delivered: 0, rejected: 1 });
    expect(h.hdel).toEqual(["d1"]);
  });
  it("sendToUser keeps its old contract: it returns the number of devices that accepted the push", async () => {
    h.subs = { d1: sub("a"), d2: sub("b") };
    expect(await sendToUser("u1", payload)).toBe(2);
    h.impl = async (s) => { if (s.endpoint.endsWith("b")) throw err({ statusCode: 500 }); };
    expect(await sendToUser("u1", payload)).toBe(1);
  });
  it("without VAPID configuration nothing is sent and nothing is reported as delivered", async () => {
    delete process.env.VAPID_PRIVATE_KEY;
    expect(await sendToUserDetailed("u1", payload, undefined, { timeoutMs: 50 })).toEqual({ devices: 0, delivered: 0, rejected: 0, unknown: 0 });
    expect(h.calls).toHaveLength(0);
  });
});

describe("vapidStatus: validated before a campaign touches any recipient", () => {
  it("ok when all three values are present and web-push accepts them", () => {
    expect(vapidStatus()).toEqual({ ok: true });
    expect(h.vapidArgs).toEqual(["mailto:a@b.co", "pub", "priv"]);
  });
  it("names exactly which variables are missing, without exposing any value", () => {
    for (const name of ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY", "VAPID_SUBJECT"]) {
      const saved = process.env[name];
      delete process.env[name];
      const v = vapidStatus();
      expect(v.ok).toBe(false);
      expect(!v.ok && v.reason).toContain(name);
      process.env[name] = saved;
    }
    delete process.env.VAPID_PRIVATE_KEY; delete process.env.VAPID_SUBJECT;
    const both = vapidStatus();
    expect(!both.ok && both.reason).toMatch(/VAPID_PRIVATE_KEY, VAPID_SUBJECT/);
  });
  it("invalid keys are reported with a clear message that does not leak the key material or the library's error text", () => {
    h.vapidThrows = true;
    const v = vapidStatus();
    expect(v.ok).toBe(false);
    expect(!v.ok && v.reason).toMatch(/invalid/i);
    expect(!v.ok && v.reason).not.toContain("SECRET-KEY-VALUE");
    expect(!v.ok && v.reason).not.toContain("priv");
  });
  it("lib/push.ts stays free of the video library (an existing rule)", () => {
    expect(readFileSync("lib/push.ts", "utf8")).not.toMatch(/video/i);
  });
});
