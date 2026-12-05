// ATLAS-GUIDE-v1: profile = interest + experience. Backward compatibility, API merge, account sync, two-step popup.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";

const h = vi.hoisted(() => ({ userId: "u1" as string | null, kv: {} as Record<string, unknown> }));
vi.mock("@clerk/nextjs/server", () => ({ auth: async () => ({ userId: h.userId }) }));
vi.mock("@upstash/redis", () => ({
  Redis: class {
    async get(k: string) { return structuredClone(h.kv[k] ?? null); }
    async set(k: string, v: unknown) { h.kv[k] = structuredClone(v); return "OK"; }
  },
}));

import { GET, PUT } from "../../app/api/me/interest/route";
import { EXPERIENCES, mergeProfile, normalizeInterest, parseProfilePatch, reconcileProfile, shouldAutoAsk, writeLocalInterest, readLocalInterest } from "../interest";
import { resetProfileSyncForTests, saveProfile, syncProfile } from "../profileSync";
import { WelcomeView } from "../../components/WelcomePopup";

const read = (p: string) => readFileSync(p, "utf8");
const put = (b: unknown) => new Request("http://localhost/api/me/interest", { method: "PUT", headers: { "content-type": "application/json" }, body: JSON.stringify(b) });
const j = async (r: Response) => (await r.json()) as Record<string, unknown>;
beforeEach(() => { h.userId = "u1"; h.kv = {}; process.env.UPSTASH_REDIS_REST_URL = "https://fake.upstash.io"; process.env.UPSTASH_REDIS_REST_TOKEN = "t"; });

describe("profile rules", () => {
  it("experience is beginner or trader; old records keep their exact old shape", () => {
    expect(EXPERIENCES).toEqual(["beginner", "trader"]);
    expect(normalizeInterest({ interest: "spot", dismissed: false })).toStrictEqual({ interest: "spot", dismissed: false });
    expect(normalizeInterest(null)).toStrictEqual({ interest: null, dismissed: false });
    expect(normalizeInterest({ interest: "spot", experience: "trader" })).toStrictEqual({ interest: "spot", dismissed: false, experience: "trader" });
    expect(normalizeInterest({ experience: "expert" })).toStrictEqual({ interest: null, dismissed: false });
    expect(normalizeInterest({ experience: "beginner", dismissed: true })).toStrictEqual({ interest: null, dismissed: true, experience: "beginner" });
  });
  it("parseProfilePatch accepts any valid subset and rejects invalid values", () => {
    expect(parseProfilePatch({ interest: "learn" })).toEqual({ interest: "learn" });
    expect(parseProfilePatch({ experience: "trader" })).toEqual({ experience: "trader" });
    expect(parseProfilePatch({ interest: "spot", experience: "beginner" })).toEqual({ interest: "spot", experience: "beginner" });
    expect(parseProfilePatch({ dismissed: true })).toEqual({ dismissed: true });
    for (const bad of [null, "x", {}, { interest: "nope" }, { experience: "pro" }, { dismissed: false }, { interest: "spot", experience: "pro" }, { unknown: 1 }]) expect(parseProfilePatch(bad)).toBeNull();
  });
  it("mergeProfile never loses a field the patch does not mention", () => {
    expect(mergeProfile({ interest: "spot", dismissed: false }, { experience: "trader" })).toStrictEqual({ interest: "spot", dismissed: false, experience: "trader" });
    expect(mergeProfile({ interest: "spot", experience: "trader", dismissed: false }, { interest: "learn" })).toStrictEqual({ interest: "learn", dismissed: false, experience: "trader" });
    expect(mergeProfile({ interest: "spot", experience: "trader", dismissed: false }, { dismissed: true })).toStrictEqual({ interest: "spot", dismissed: false, experience: "trader" }); // "maybe later" cannot erase a choice
    expect(mergeProfile(null, { experience: "beginner" })).toStrictEqual({ interest: null, dismissed: false, experience: "beginner" });
    expect(mergeProfile({ interest: null, dismissed: true }, { experience: "beginner" })).toStrictEqual({ interest: null, dismissed: true, experience: "beginner" });
  });
  it("shouldAutoAsk: only when nothing is chosen and not dismissed; an interest without experience is NOT asked again", () => {
    expect(shouldAutoAsk({ interest: null, dismissed: false })).toBe(true);
    expect(shouldAutoAsk({ interest: null, dismissed: false, experience: "beginner" })).toBe(true); // stopped after step 1 without closing: still asks
    expect(shouldAutoAsk({ interest: null, dismissed: true })).toBe(false);
    expect(shouldAutoAsk({ interest: "spot", dismissed: false })).toBe(false);
    expect(shouldAutoAsk({ interest: "spot", dismissed: false, experience: "trader" })).toBe(false);
  });
  it("reconcileProfile: the account wins per field, the device fills the gaps and reports what to save", () => {
    const empty = { interest: null, dismissed: false } as const;
    expect(reconcileProfile(empty, { interest: "spot", dismissed: false, experience: "trader" })).toEqual({ merged: { interest: "spot", dismissed: false, experience: "trader" }, push: { interest: "spot", experience: "trader" } });
    expect(reconcileProfile({ interest: "learn", dismissed: false }, { interest: "spot", dismissed: false, experience: "trader" })).toEqual({ merged: { interest: "learn", dismissed: false, experience: "trader" }, push: { experience: "trader" } });
    expect(reconcileProfile({ interest: "learn", dismissed: false, experience: "beginner" }, { interest: "spot", dismissed: false, experience: "trader" })).toEqual({ merged: { interest: "learn", dismissed: false, experience: "beginner" }, push: null });
    expect(reconcileProfile({ interest: "spot", dismissed: false }, empty)).toEqual({ merged: { interest: "spot", dismissed: false }, push: null });
    expect(reconcileProfile(empty, { interest: null, dismissed: true })).toEqual({ merged: { interest: null, dismissed: true }, push: { dismissed: true } });
    expect(reconcileProfile({ interest: "spot", dismissed: false }, { interest: null, dismissed: true }).merged.dismissed).toBe(false);
  });
});

describe("/api/me/interest (merge)", () => {
  it("saves experience and interest separately without erasing each other", async () => {
    expect((await PUT(put({ experience: "trader" }))).status).toBe(200);
    expect(await j(await GET())).toEqual({ interest: null, dismissed: false, experience: "trader" });
    expect((await PUT(put({ interest: "spot" }))).status).toBe(200);
    expect(await j(await GET())).toEqual({ interest: "spot", dismissed: false, experience: "trader" });
    expect((await PUT(put({ dismissed: true }))).status).toBe(200);
    expect(await j(await GET())).toEqual({ interest: "spot", dismissed: false, experience: "trader" });
    expect((await PUT(put({ experience: "beginner", interest: "learn" }))).status).toBe(200);
    expect(h.kv["user:u1:interest"]).toEqual({ interest: "learn", dismissed: false, experience: "beginner" });
  });
  it("an existing record without experience still reads and updates normally (old shape preserved until experience is given)", async () => {
    h.kv["user:u1:interest"] = { interest: "invest", dismissed: false };
    expect(await j(await GET())).toEqual({ interest: "invest", dismissed: false });
    await PUT(put({ interest: "learn" }));
    expect(h.kv["user:u1:interest"]).toEqual({ interest: "learn", dismissed: false });
  });
  it("rejects bad input and signed-out callers, and keeps members separate", async () => {
    for (const b of [{}, { interest: "nope" }, { experience: "pro" }, { dismissed: false }]) expect((await PUT(put(b))).status).toBe(400);
    expect((await PUT(new Request("http://localhost/x", { method: "PUT", body: "{" }))).status).toBe(400);
    await PUT(put({ experience: "trader" }));
    h.userId = "u2"; expect(await j(await GET())).toEqual({ interest: null, dismissed: false });
    h.userId = null; expect((await GET()).status).toBe(401); expect((await PUT(put({ interest: "spot" }))).status).toBe(401);
  });
});

describe("saving and account sync (lib/profileSync.ts)", () => {
  const store: Record<string, string> = {};
  const events: string[] = [];
  const calls: { method: string; body?: unknown }[] = [];
  let serverProfile: unknown = null, failGet = false;
  beforeEach(() => {
    for (const k of Object.keys(store)) delete store[k]; events.length = 0; calls.length = 0; serverProfile = null; failGet = false; resetProfileSyncForTests();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => store[k] ?? null, setItem: (k: string, v: string) => { store[k] = v; } }, dispatchEvent: (e: Event) => { events.push(e.type); return true; } });
    vi.stubGlobal("fetch", async (_u: string, init?: { method?: string; body?: string }) => {
      const method = init?.method ?? "GET";
      calls.push({ method, body: init?.body ? JSON.parse(init.body) : undefined });
      if (method === "GET") { if (failGet) throw new Error("offline"); return { ok: true, json: async () => serverProfile ?? { interest: null, dismissed: false } }; }
      serverProfile = mergeProfile(serverProfile, JSON.parse(init!.body!)); return { ok: true, json: async () => serverProfile };
    });
  });
  it("a visitor's choices stay on the device, merge, and announce the change; no account call", () => {
    saveProfile({ experience: "beginner" }, false);
    const p = saveProfile({ interest: "learn" }, false);
    expect(p).toEqual({ interest: "learn", dismissed: false, experience: "beginner" });
    expect(readLocalInterest()).toEqual(p); expect(events).toEqual(["atlas:profile", "atlas:profile"]); expect(calls).toEqual([]);
  });
  it("signed in: also saved to the account, in order", async () => {
    saveProfile({ experience: "trader" }, true); saveProfile({ interest: "spot" }, true);
    await new Promise((r) => setTimeout(r, 0));
    expect(calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ experience: "trader" }, { interest: "spot" }]);
    expect(serverProfile).toEqual({ interest: "spot", dismissed: false, experience: "trader" });
  });
  it("after registering: choices made as a visitor are attached to the account, on whatever page", async () => {
    writeLocalInterest({ interest: "spot", dismissed: false, experience: "trader" });
    const merged = await syncProfile("u1");
    expect(merged).toEqual({ interest: "spot", dismissed: false, experience: "trader" });
    expect(calls.filter((c) => c.method === "PUT").map((c) => c.body)).toEqual([{ interest: "spot", experience: "trader" }]);
    expect(serverProfile).toEqual({ interest: "spot", dismissed: false, experience: "trader" });
  });
  it("an account that already has a profile wins, and the device copy follows it; nothing is pushed", async () => {
    serverProfile = { interest: "learn", dismissed: false, experience: "beginner" };
    writeLocalInterest({ interest: "spot", dismissed: false, experience: "trader" });
    expect(await syncProfile("u1")).toEqual({ interest: "learn", dismissed: false, experience: "beginner" });
    expect(readLocalInterest()).toEqual({ interest: "learn", dismissed: false, experience: "beginner" });
    expect(calls.some((c) => c.method === "PUT")).toBe(false); expect(events).toContain("atlas:profile");
  });
  it("an existing member with an interest but no experience is not changed and not asked again", async () => {
    serverProfile = { interest: "invest", dismissed: false };
    const p = await syncProfile("u1");
    expect(p).toEqual({ interest: "invest", dismissed: false }); expect(shouldAutoAsk(p)).toBe(false); expect(calls.some((c) => c.method === "PUT")).toBe(false);
  });
  it("runs once per user per page load; a different user syncs again", async () => {
    await syncProfile("u1"); await syncProfile("u1"); expect(calls.filter((c) => c.method === "GET").length).toBe(1);
    await syncProfile("u2"); expect(calls.filter((c) => c.method === "GET").length).toBe(2);
  });
  it("if the account cannot be reached the device copy is used and nothing is lost", async () => {
    failGet = true; writeLocalInterest({ interest: "spot", dismissed: false, experience: "trader" });
    expect(await syncProfile("u1")).toEqual({ interest: "spot", dismissed: false, experience: "trader" });
    expect(calls.some((c) => c.method === "PUT")).toBe(false); expect(readLocalInterest().interest).toBe("spot");
  });
});

describe("WelcomeView two steps", () => {
  const html = (o: Partial<Parameters<typeof WelcomeView>[0]> = {}) => renderToStaticMarkup(createElement(WelcomeView, { lang: "en", t: (k) => `«${k}»`, selected: null, step: "experience", onChoose() {}, onLater() {}, onDone() {}, ...o }));
  it("step 1 asks the experience first, in EN/AR/FR, with Maybe later and no interest options", () => {
    const en = html();
    for (const s of ["Step 1 of 2", "I&#x27;m a Beginner", "I&#x27;m Already a Trader", "Maybe later", 'data-experience="beginner"', 'data-experience="trader"']) expect(en).toContain(s);
    expect(en).not.toContain("data-interest"); expect(en).toContain('role="dialog"'); expect(en).toContain('dir="ltr"');
    const ar = html({ lang: "ar" }); for (const s of ["أنا مبتدئ", "أنا متداول بالفعل", "الخطوة 1 من 2", "ربما لاحقاً"]) expect(ar).toContain(s); expect(ar).toContain('dir="rtl"');
    const fr = html({ lang: "fr" }); for (const s of ["Je suis débutant", "Je suis déjà trader", "Étape 1 sur 2", "Plus tard"]) expect(fr).toContain(s);
  });
  it("highlights the current experience and offers the language selector", () => {
    expect(html({ experience: "trader" })).toMatch(/aria-pressed="true"[^>]*data-experience="trader"/);
    expect(html({ onLang() {} })).toContain("data-welcome-lang");
  });
  it("step 2 shows the four interests with Back to step 1 and 'Step 2 of 2'; the old single-step view is unchanged without onPrev", () => {
    const s2 = html({ step: "choose", onPrev() {} });
    for (const s of ["data-welcome-prev", "Step 2 of 2", "Spot Trading", "Long-term Investment", "Learning", "Explore Everything"]) expect(s2).toContain(s);
    const plain = html({ step: "choose" }); expect(plain).not.toContain("data-welcome-prev"); expect(plain).not.toContain("Step 2 of 2");
    expect(html({ step: "choose", lang: "ar", onPrev() {} })).toContain("الخطوة 2 من 2");
  });
  it("final screen follows the recommendation engine (trader: tools first and Risk; beginner: radar first), Explore shows nothing", () => {
    const trader = html({ step: "done", selected: "spot", experience: "trader" });
    expect(trader.indexOf('href="/analyzer"')).toBeLessThan(trader.indexOf('href="/radar"')); expect(trader).toContain('href="/risk"');
    const beginner = html({ step: "done", selected: "spot", experience: "beginner" });
    expect(beginner.indexOf('href="/radar"')).toBeLessThan(beginner.indexOf('href="/analyzer"')); expect(beginner).not.toContain('href="/risk"');
    // Stage 1: Explore with a KNOWN experience now reads as a path too; with an unknown experience it still shows nothing.
    expect(html({ step: "done", selected: "explore", experience: "trader" })).toContain('data-path="trader"');
    expect(html({ step: "done", selected: "explore" })).not.toContain("href=");
  });
  it("the free-account link appears only when asked (visitors), on the final screen, in EN/AR/FR; it is optional", () => {
    expect(html({ step: "done", selected: "spot" })).not.toContain("data-welcome-signup");
    const v = html({ step: "done", selected: "explore", showSignUp: true }); expect(v).toContain('href="/sign-up"'); expect(v).toContain("Create a free account to keep these choices");
    expect(html({ step: "done", selected: "explore", showSignUp: true, lang: "ar" })).toContain("أنشئ حساباً مجانياً");
    expect(html({ step: "done", selected: "explore", showSignUp: true, lang: "fr" })).toContain("Créez un compte gratuit");
    expect(html({ showSignUp: true })).not.toContain("data-welcome-signup");
  });
});

describe("wiring", () => {
  const c = read("components/WelcomePopup.tsx");
  it("popup: starts at step 1, saves each answer, skipping is optional, reopening and Esc still work, existing members are not re-asked", () => {
    for (const s of ['useState<"experience" | "choose" | "done">("experience")', "saveProfile({ experience: x }", "saveProfile({ interest: i }", "shouldAutoAsk(profile)", "INTEREST_EVENT", '"Escape"', "WELCOME_PATHS", "await syncProfile(userId)", 'onPrev={() => setStep("experience")}']) expect(c).toContain(s);
    expect(c).not.toMatch(/router\.(push|replace)|redirect\(/);
    expect(read("components/Footer.tsx")).toContain("INTEREST_EVENT");
  });
  it("global sync is mounted on every page, renders nothing and has no redirects", () => {
    expect(read("components/LazyGlobals.tsx")).toContain("<ProfileSync />");
    const s = read("components/ProfileSync.tsx");
    expect(s).toContain("syncProfile"); expect(s).toContain("return null"); expect(s).not.toMatch(/router|redirect|pathname|WELCOME_PATHS/);
  });
  it("registration behaviour is untouched (Clerk still lands on /workflow)", () => {
    expect(read("app/layout.tsx")).toContain('signUpFallbackRedirectUrl="/workflow"');
  });
});
