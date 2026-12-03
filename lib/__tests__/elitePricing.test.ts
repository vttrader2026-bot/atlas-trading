// ELITE-ANNUAL-v1: plans and prices, the 30 x 24 hour annual offer (recorded once in Redis, fail closed), the payment API
// (server-side amount, customer details, deadline, unlimited members) and approval (365 days added to the current end date).
// The REAL routes and logic run; only Clerk, Upstash and Telegram are fakes.
import { readFileSync } from "fs";
import { join } from "path";
import { beforeEach, describe, expect, it, vi } from "vitest";

type Meta = Record<string, unknown>;
const h = vi.hoisted(() => ({
  userId: "u1" as string | null,
  users: {} as Record<string, { privateMetadata: Meta }>,
  hashes: {} as Record<string, Record<string, unknown>>,
  kv: {} as Record<string, unknown>,
  keys: new Set<string>(),
  sent: [] as string[],
  clerkDown: false,
  redisGetThrows: false,
  redisSetThrows: false,
  noRedis: false,
}));

vi.mock("@clerk/nextjs/server", () => ({
  auth: async () => ({ userId: h.userId }),
  clerkClient: async () => ({
    users: {
      getUser: async (id: string) => {
        if (h.clerkDown || !h.users[id]) throw new Error("clerk down");
        return { id, privateMetadata: h.users[id].privateMetadata };
      },
      updateUserMetadata: async (id: string, { privateMetadata }: { privateMetadata: Meta }) => {
        for (const [k, v] of Object.entries(privateMetadata)) { if (v === null) delete h.users[id].privateMetadata[k]; else h.users[id].privateMetadata[k] = v; }
        return { id };
      },
    },
  }),
}));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async get(k: string) { if (h.redisGetThrows) throw new Error("redis down"); return structuredClone(h.kv[k] ?? null); }
    async set(k: string, v: unknown, o?: { nx?: boolean; ex?: number }) {
      if (h.redisSetThrows) throw new Error("redis down");
      if (o?.nx && (k in h.kv || h.keys.has(k))) return null;
      if (o?.ex !== undefined) h.keys.add(k); else h.kv[k] = structuredClone(v);
      return "OK";
    }
    async del() { return 1; }
    async hget(k: string, f: string) { return structuredClone(h.hashes[k]?.[f] ?? null); }
    async hset(k: string, o: Record<string, unknown>) { h.hashes[k] = { ...(h.hashes[k] ?? {}), ...structuredClone(o) }; return 1; }
    async hgetall(k: string) { return structuredClone(h.hashes[k] ?? null); }
  },
}));
vi.mock("@/lib/redis", async () => {
  const { Redis } = await import("@upstash/redis");
  return { getRedis: () => (h.noRedis ? null : new Redis({ url: "x", token: "y" })) };
});
vi.mock("@/lib/telegram", () => ({ sendPaymentProofToAdmin: async (_p: string, caption: string) => { h.sent.push(caption); } }));

import { POST as paymentsPOST } from "@/app/api/payments/route";
import { GET as pricingGET } from "@/app/api/elite/pricing/route";
import { approvePayment } from "@/lib/paymentApproval";
import { PROMO_START_KEY, establishPromoStart, readPromoStart } from "@/lib/elitePromoStore";
import {
  ANNUAL_ORIGINAL_USD, PLAN_PRICES, PROMO_WINDOW_MS, annualPercentOff, annualSavingsUsd, daysFor, expectedAmount, formatMru,
  normalizeWhatsapp, promoState, validateContact,
} from "@/lib/elitePricing";
import { ELITE_PRICE } from "@/lib/entitlementConfig";
import { DAY_MS } from "@/lib/membership";
import { dictionaries } from "@/lib/i18nDictionaries";

const ROOT = join(__dirname, "..", "..");
const T0 = 1_800_000_000_000;
const PROOF = "data:image/png;base64,AA";
const body = (o: Record<string, unknown> = {}) => ({ plan: "elite", duration: "month", method: "usdt", proof: PROOF, fullName: "Aminata Test", whatsapp: "+222 33 84 83 96", ...o });
const submit = (o: Record<string, unknown> = {}) => paymentsPOST(new Request("http://x/api/payments", { method: "POST", body: JSON.stringify(body(o)) }) as never);
const stored = () => Object.values(h.hashes["payments:requests"] ?? {}) as Record<string, unknown>[];

beforeEach(() => {
  vi.useRealTimers();
  process.env.UPSTASH_REDIS_REST_URL = "https://fake";
  process.env.UPSTASH_REDIS_REST_TOKEN = "fake";
  Object.assign(h, { userId: "u1", users: { u1: { privateMetadata: {} } }, hashes: {}, kv: {}, sent: [], clerkDown: false, redisGetThrows: false, redisSetThrows: false, noRedis: false });
  h.keys = new Set();
});

describe("plans and prices", () => {
  it("monthly is the existing price; annual is 99.99 USDT / 4000 MRU / 365 days", () => {
    expect(PLAN_PRICES.month).toEqual({ usd: ELITE_PRICE.usdLabel, mru: String(ELITE_PRICE.mru) });
    expect(PLAN_PRICES.month).toEqual({ usd: "14.99", mru: "600" });
    expect(PLAN_PRICES.year).toEqual({ usd: "99.99", mru: "4000" });
    expect(daysFor("month")).toBe(30);
    expect(daysFor("year")).toBe(365);
    expect(daysFor(undefined)).toBe(30);
  });
  it("the crossed-out price is 180, the saving 80.01 and about 44%", () => {
    expect(ANNUAL_ORIGINAL_USD).toBe(180);
    expect(annualSavingsUsd()).toBe(80.01);
    expect(annualPercentOff()).toBe(44);
  });
  it("the exact amount depends on the plan and the method", () => {
    expect(expectedAmount("month", "usdt").text).toBe("14.99 USDT");
    expect(expectedAmount("year", "usdt").text).toBe("99.99 USDT");
    for (const m of ["bankily", "masrivi", "sedad"] as const) {
      expect(expectedAmount("month", m).text).toBe("600 MRU");
      expect(expectedAmount("year", m).text).toBe("4000 MRU");
    }
    expect(formatMru("4000")).toBe("4,000");
    expect(formatMru("600")).toBe("600");
  });
});

describe("the offer window", () => {
  it("lasts exactly 30 x 24 hours from the recorded start", () => {
    expect(PROMO_WINDOW_MS).toBe(30 * 24 * 60 * 60 * 1000);
    expect(promoState(T0, T0)).toMatchObject({ active: true, endsAt: T0 + PROMO_WINDOW_MS });
    expect(promoState(T0, T0 + PROMO_WINDOW_MS - 1).active).toBe(true);
    expect(promoState(T0, T0 + PROMO_WINDOW_MS).active).toBe(false);
    expect(promoState(T0, T0 + PROMO_WINDOW_MS + 1).active).toBe(false);
  });
  it("fails closed on a missing, invalid or implausible start time", () => {
    for (const bad of [null, undefined, "abc", NaN, Infinity, -5, 0, {}, T0 + 60 * 60 * 1000]) expect(promoState(bad, T0).active, String(bad)).toBe(false);
  });
});

describe("the start time in Redis", () => {
  it("is recorded once, persists, and later calls return the same value", async () => {
    expect(await readPromoStart()).toBeNull();
    expect(await establishPromoStart(T0)).toBe(T0);
    expect(await establishPromoStart(T0 + 5000)).toBe(T0);
    expect(await readPromoStart()).toBe(T0);
    expect(h.kv[PROMO_START_KEY]).toBe(T0);
  });
  it("concurrent first calls agree on one value", async () => {
    const r = await Promise.all([establishPromoStart(T0), establishPromoStart(T0 + 1), establishPromoStart(T0 + 2)]);
    expect(new Set(r).size).toBe(1);
    expect(r[0]).toBe(h.kv[PROMO_START_KEY]);
  });
  it("is unavailable (null) when Redis is missing, failing, or holds a bad value", async () => {
    h.noRedis = true;
    expect(await readPromoStart()).toBeNull();
    expect(await establishPromoStart(T0)).toBeNull();
    h.noRedis = false; h.redisGetThrows = true;
    expect(await readPromoStart()).toBeNull();
    expect(await establishPromoStart(T0)).toBeNull();
    h.redisGetThrows = false; h.kv = {}; h.redisSetThrows = true;
    expect(await establishPromoStart(T0)).toBeNull();
    h.redisSetThrows = false;
    for (const bad of ["garbage", -1, 0, {}, [] ]) { h.kv[PROMO_START_KEY] = bad; expect(await readPromoStart(), JSON.stringify(bad)).toBeNull(); }
  });
});

describe("GET /api/elite/pricing", () => {
  it("records the start on the first call, reports the end time and never caches", async () => {
    const res = await pricingGET();
    const j = await res.json();
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(j.annual.available).toBe(true);
    expect(j.annual.endsAt).toBe((h.kv[PROMO_START_KEY] as number) + PROMO_WINDOW_MS);
    const first = h.kv[PROMO_START_KEY];
    await pricingGET();
    expect(h.kv[PROMO_START_KEY]).toBe(first);
  });
  it("hides the offer after the window and when the time cannot be established", async () => {
    h.kv[PROMO_START_KEY] = Date.now() - PROMO_WINDOW_MS - 1000;
    expect((await (await pricingGET()).json()).annual).toEqual({ available: false, endsAt: null });
    h.kv = {}; h.noRedis = true;
    expect((await (await pricingGET()).json()).annual).toEqual({ available: false, endsAt: null });
  });
});

describe("POST /api/payments", () => {
  beforeEach(() => { h.kv[PROMO_START_KEY] = Date.now() - DAY_MS; });

  it("monthly: the server decides the amount (a client amount is ignored) and stores the customer details", async () => {
    const res = await submit({ amount: "0.01 USDT" });
    expect(res.status).toBe(200);
    expect(stored()[0]).toMatchObject({ plan: "elite", status: "pending", userId: "u1", duration: "month", amount: "14.99 USDT", method: "usdt", fullName: "Aminata Test", whatsapp: "+222338483 96".replace(" ", "") });
    expect(stored()[0].promo).toBeUndefined();
    expect((await submit({ method: "bankily" })).status).toBe(200);
    expect(stored().map((r) => r.amount).sort()).toEqual(["14.99 USDT", "600 MRU"]);
  });
  it("annual: 99.99 USDT or 4000 MRU, flagged as the offer with the recorded start time", async () => {
    expect((await submit({ duration: "year" })).status).toBe(200);
    expect((await submit({ duration: "year", method: "sedad", amount: "1" })).status).toBe(200);
    const rows = stored();
    expect(rows.map((r) => r.amount).sort()).toEqual(["4000 MRU", "99.99 USDT"]);
    for (const r of rows) expect(r).toMatchObject({ duration: "year", promo: true, promoStartedAt: h.kv[PROMO_START_KEY] });
  });
  it("annual is refused after the 30 days, and the same request is still fine as monthly", async () => {
    h.kv[PROMO_START_KEY] = Date.now() - PROMO_WINDOW_MS - 1;
    const res = await submit({ duration: "year" });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("promo_unavailable");
    expect(stored()).toEqual([]);
    expect((await submit({ duration: "month" })).status).toBe(200);
  });
  it("annual is refused (and nothing is started) when the start time cannot be read or established", async () => {
    for (const mode of ["missing", "noRedis", "throws", "garbage"]) {
      h.hashes = {}; h.kv = {}; h.noRedis = false; h.redisGetThrows = false;
      if (mode === "noRedis") h.noRedis = true;
      if (mode === "throws") h.redisGetThrows = true;
      if (mode === "garbage") h.kv[PROMO_START_KEY] = "soon";
      const res = await submit({ duration: "year" });
      expect(res.status, mode).toBe(409);
      expect(stored(), mode).toEqual([]);
    }
    h.noRedis = false; h.redisGetThrows = false; h.kv = {};
    await submit({ duration: "year" });
    expect(h.kv[PROMO_START_KEY]).toBeUndefined(); // a payment can never start the offer
  });
  it("annual is refused for ELITE members with no end date, and when the membership cannot be checked", async () => {
    h.users.u1.privateMetadata = { plan: "elite" };
    const res = await submit({ duration: "year" });
    expect(res.status).toBe(409);
    expect((await res.json()).code).toBe("unlimited_member");
    h.users.u1.privateMetadata = { plan: "elite", eliteUntil: Date.now() + 10 * DAY_MS };
    expect((await submit({ duration: "year" })).status).toBe(200);
    h.users.u1.privateMetadata = {};
    h.clerkDown = true;
    expect((await submit({ duration: "year" })).status).toBe(503);
    expect((await submit({ duration: "month" })).status).toBe(200); // monthly never needs the check
    expect(stored().length).toBe(2);
  });
  it("requires a full name and a WhatsApp number; Telegram is optional", async () => {
    for (const bad of [{ fullName: "" }, { fullName: "A" }, { fullName: undefined }, { whatsapp: "" }, { whatsapp: "abc" }, { whatsapp: "123" }, { whatsapp: "+1234567890123456" }, { whatsapp: undefined }]) {
      expect((await submit(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(stored()).toEqual([]);
    expect((await submit({ telegramUsername: undefined })).status).toBe(200);
    expect((await submit({ telegramUsername: "@aminata" })).status).toBe(200);
    expect(stored().find((r) => r.telegramUsername)).toMatchObject({ telegramUsername: "@aminata" });
  });
  it("rejects a missing/unknown duration or method, an old plan and a missing screenshot", async () => {
    for (const bad of [{ duration: undefined }, { duration: "week" }, { method: "paypal" }, { method: undefined }, { plan: "analyzer" }, { proof: "" }]) {
      expect((await submit(bad)).status, JSON.stringify(bad)).toBe(400);
    }
    expect(stored()).toEqual([]);
  });
  it("needs a signed-in user", async () => {
    h.userId = null;
    expect((await submit()).status).toBe(401);
  });
  it("the admin Telegram alert shows the plan and name but never the WhatsApp number", async () => {
    await submit({ duration: "year", fullName: "Aminata <b>" });
    expect(h.sent[0]).toContain("1 year (365 days)");
    expect(h.sent[0]).toContain("99.99 USDT");
    expect(h.sent[0]).toContain("Aminata &lt;b&gt;");
    expect(h.sent[0]).not.toMatch(/33848396|\+222|whatsapp/i);
  });
});

describe("customer details rules", () => {
  it("accepts the usual ways of typing a number and keeps only + and digits", () => {
    for (const [i, o] of [["+222 33 84 83 96", "+22233848396"], ["(222) 3384-8396", "2223384 8396".replace(" ", "")], ["00222 33848396", "0022233848396"], ["33848396", "33848396"]]) expect(normalizeWhatsapp(i)).toBe(o);
    for (const bad of ["", "12345", "++22233848396", "222-abc-3384", 5, null]) expect(normalizeWhatsapp(bad), String(bad)).toBeNull();
  });
  it("normalises names and rejects control characters", () => {
    expect(validateContact({ fullName: "  Aminata   Diallo ", whatsapp: "33848396" })).toEqual({ ok: true, value: { fullName: "Aminata Diallo", whatsapp: "33848396" } });
    expect(validateContact({ fullName: "A\u0000B", whatsapp: "33848396" })).toEqual({ ok: false, error: "name" });
    expect(validateContact({ fullName: "x".repeat(101), whatsapp: "33848396" })).toEqual({ ok: false, error: "name" });
    expect(validateContact({ fullName: "Ok Name", whatsapp: "x" })).toEqual({ ok: false, error: "whatsapp" });
  });
});

describe("approval", () => {
  const pending = (extra: Record<string, unknown> = {}) => {
    h.hashes["payments:requests"] = { p1: { id: "p1", userId: "u1", plan: "elite", amount: "99.99 USDT", method: "usdt", proof: PROOF, status: "pending", createdAt: 1, updatedAt: 1, ...extra } };
  };
  const meta = () => h.users.u1.privateMetadata;
  it("annual adds 365 days after the CURRENT end date while the membership is active", async () => {
    const end = T0 + 40 * DAY_MS;
    meta().plan = "elite"; meta().eliteUntil = end;
    pending({ duration: "year" });
    const r = await approvePayment("p1", "owner", T0);
    expect(r.ok && r.kind).toBe("extended");
    expect(meta().eliteUntil).toBe(end + 365 * DAY_MS);
  });
  it("annual from a free or expired member starts at the approval time", async () => {
    pending({ duration: "year" });
    await approvePayment("p1", "owner", T0);
    expect(meta()).toMatchObject({ plan: "elite", eliteUntil: T0 + 365 * DAY_MS });
    h.keys = new Set(); h.users.u1.privateMetadata = { plan: "elite", eliteUntil: T0 - 3 * DAY_MS };
    pending({ duration: "year" });
    await approvePayment("p1", "owner", T0);
    expect(meta().eliteUntil).toBe(T0 + 365 * DAY_MS);
  });
  it("monthly, and older requests with no duration, still give 30 days", async () => {
    pending({ duration: "month" });
    await approvePayment("p1", "owner", T0);
    expect(meta().eliteUntil).toBe(T0 + 30 * DAY_MS);
    h.keys = new Set(); h.users.u1.privateMetadata = {};
    pending();
    await approvePayment("p1", "owner", T0);
    expect(meta().eliteUntil).toBe(T0 + 30 * DAY_MS);
  });
  it("a request made before the deadline is still approved after it (approval never checks the offer)", async () => {
    h.kv[PROMO_START_KEY] = T0 - PROMO_WINDOW_MS - 10 * DAY_MS;
    pending({ duration: "year", promo: true, promoStartedAt: T0 - PROMO_WINDOW_MS - 10 * DAY_MS });
    const r = await approvePayment("p1", "owner", T0);
    expect(r.ok).toBe(true);
    expect(meta().eliteUntil).toBe(T0 + 365 * DAY_MS);
  });
  it("a member with no end date is left unchanged, and a request is decided once", async () => {
    meta().plan = "elite";
    pending({ duration: "year" });
    const r = await approvePayment("p1", "owner", T0);
    expect(r.ok && r.kind).toBe("unlimited");
    expect(meta().eliteUntil).toBeUndefined();
    expect((await approvePayment("p1", "owner", T0)).ok).toBe(false);
  });
});

describe("translations and the page", () => {
  type Dict = Record<string, string>;
  const group = (l: "en" | "ar" | "fr") => dictionaries[l].elitePay as unknown as Dict;
  const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(",");
  it("EN, AR and FR have exactly the same keys, all filled, with the same {placeholders}", () => {
    const keys = Object.keys(group("en")).sort();
    expect(keys.length).toBeGreaterThan(50);
    for (const l of ["ar", "fr"] as const) expect(Object.keys(group(l)).sort(), l).toEqual(keys);
    for (const l of ["en", "ar", "fr"] as const) for (const k of keys) {
      expect(group(l)[k].trim().length, `${l}.${k}`).toBeGreaterThan(0);
      expect(ph(group(l)[k]), `${l}.${k}`).toBe(ph(group("en")[k]));
    }
    for (const k of keys) if (!/^(whatsappPh|usdtTitle)$/.test(k)) { expect(group("ar")[k], `ar.${k}`).not.toBe(group("en")[k]); expect(group("fr")[k], `fr.${k}`).not.toBe(group("en")[k]); }
  });
  it("every elitePay key the page uses exists", () => {
    const page = readFileSync(join(ROOT, "app/elite/page.tsx"), "utf8");
    const used = new Set([...page.matchAll(/elitePay\.(\w+)/g)].map((m) => m[1]));
    expect(used.size).toBeGreaterThan(30);
    for (const k of used) expect(group("en")[k], k).toBeTruthy();
  });
  it("the page keeps the monthly price, sends no amount and no longer has English-only strings", () => {
    const page = readFileSync(join(ROOT, "app/elite/page.tsx"), "utf8");
    expect(page).toContain('{ usd: "14.99", mru: "600" }');
    expect(page).toContain('plan: "elite"');
    expect(page).toContain("/api/payments");
    expect(page).toContain("/api/elite/pricing");
    expect(page).not.toMatch(/JSON\.stringify\(\{[^}]*\bamount\b/);
    expect(page).not.toMatch(/\bisAr\b/);
    expect(page).toContain("<del");
  });
  it("the annual price is not advertised on any other page", () => {
    for (const f of ["app/page.tsx", "components/Footer.tsx", "app/analyzer/page.tsx", "lib/whatsappBot.ts", "lib/push.ts"]) expect(readFileSync(join(ROOT, f), "utf8"), f).not.toMatch(/99\.99|4,?000 MRU/);
  });
});
