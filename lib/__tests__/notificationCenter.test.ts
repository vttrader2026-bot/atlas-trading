import { describe, expect, it } from "vitest";
import { NOTIFICATION_TYPES, validateNotification } from "@/lib/notificationCenter";

const valid = {
  type: "announcement", audience: "all", channel: "in_app", url: "/radar",
  title: { en: "Update", ar: "تحديث", fr: "Mise à jour" },
  message: { en: "New feature", ar: "ميزة جديدة", fr: "Nouvelle fonctionnalité" },
  promotional: false,
};

describe("notification validation", () => {
  it("accepts a complete multilingual notification with an internal path", () => {
    expect(validateNotification(valid).ok).toBe(true);
  });
  it("requires all three languages", () => {
    const result = validateNotification({ ...valid, message: { en: "Only English" } });
    expect(result.ok).toBe(false);
  });
  it("rejects external and protocol-relative destinations", () => {
    expect(validateNotification({ ...valid, url: "https://example.com" }).ok).toBe(false);
    expect(validateNotification({ ...valid, url: "//example.com" }).ok).toBe(false);
  });
  it("enforces title and message limits", () => {
    expect(validateNotification({ ...valid, title: { en: "x".repeat(81), ar: "x", fr: "x" } }).ok).toBe(false);
    expect(validateNotification({ ...valid, message: { en: "x".repeat(501), ar: "x", fr: "x" } }).ok).toBe(false);
  });
});

// ---- NOTIFY-CENTER-v2: pure rules ----
import { readFileSync } from "node:fs";
import {
  audienceMatches, buildInbox, contentFingerprint, isCampaignId, isSendId, isInboxCandidate, localize, parseCampaign,
  parseInternalPath, HISTORY_MAX, pushAllowed, requiredPushPrefs, audienceDecision, RETENTION_MS, INBOX_MAX, type StoredCampaign, type Viewer,
} from "@/lib/notificationCenter";
import { NOTIF_TEXT, NOTIF_TYPE_LABELS, typeLabel, formatWhen } from "@/lib/notificationStrings";
import { isPrivatePath } from "@/lib/privateRoutes";

const ID = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const base = (() => { const r = validateNotification({ ...valid, channel: "in_app" }); if (!r.ok) throw new Error("bad fixture"); return r.value; })();
const camp = (n: number, over: Partial<StoredCampaign> = {}, at = 1_000_000): StoredCampaign => ({
  ...base,
  id: ID(n), createdAt: at, status: "sent", pushCursor: "0", pushProcessed: 0, pushUsersReached: 0, pushDevices: 0, pushSkipped: 0, pushScanDone: true, pushFailed: 0, pushUncertain: 0, pushUnverified: 0, pushDeferred: 0, pushGivenUp: 0, ...over,
});

describe("validation hardening", () => {
  it("trims before measuring and rejects blank text", () => {
    const r = validateNotification({ ...valid, title: { en: "  Hi  ", ar: "a", fr: "b" } });
    expect(r.ok && r.value.title.en).toBe("Hi");
    expect(validateNotification({ ...valid, title: { en: "   ", ar: "a", fr: "b" } }).ok).toBe(false);
  });
  it("rejects control characters and bidi overrides, allows a newline in the message only", () => {
    expect(validateNotification({ ...valid, title: { en: "a‮b", ar: "a", fr: "b" } }).ok).toBe(false);
    expect(validateNotification({ ...valid, title: { en: "a\nb", ar: "a", fr: "b" } }).ok).toBe(false);
    expect(validateNotification({ ...valid, message: { en: "a\nb", ar: "a", fr: "b" } }).ok).toBe(true);
    expect(validateNotification({ ...valid, message: { en: "a\u0000b", ar: "a", fr: "b" } }).ok).toBe(false);
  });
  it("only accepts internal, non-API paths", () => {
    for (const bad of ["https://x.com", "//x.com", "/\\x.com", "radar", "/a b", "/api/admin/x", "/api", "javascript:alert(1)"]) expect(parseInternalPath(bad)).toBeNull();
    expect(parseInternalPath("/academy#x")).toBe("/academy#x");
    expect(parseInternalPath("  ")).toBe("");
    expect(validateNotification({ ...valid, url: undefined }).ok).toBe(true);
  });
  it("rejects unknown type, audience and channel", () => {
    for (const k of [{ type: "x" }, { audience: "vip" }, { channel: "sms" }]) expect(validateNotification({ ...valid, ...k }).ok).toBe(false);
  });
  it("ids and fingerprints", () => {
    expect(isCampaignId(ID(1))).toBe(true);
    expect(isCampaignId("../../x")).toBe(false);
    expect(isSendId("abcdefghijklmnop")).toBe(true);
    expect(isSendId("short")).toBe(false);
    const a = base;
    const b = { ...base, audience: "free" as const };
    expect(contentFingerprint(a)).toBe(contentFingerprint(a));
    expect(contentFingerprint(a)).not.toBe(contentFingerprint(b));
  });
});

describe("audienceMatches (fails closed)", () => {
  const v = (plan: Viewer["plan"], status: string, experience: Viewer["experience"] = null): Viewer => ({ plan, status, experience });
  it("all reaches everyone, even an unverified member", () => expect(audienceMatches("all", v("free", "unverified"))).toBe(true));
  it("free: verified/cached Free only; unverified (could be a paying member) and ELITE never", () => {
    expect(audienceMatches("free", v("free", "verified"))).toBe(true);
    expect(audienceMatches("free", v("free", "cached"))).toBe(true);
    expect(audienceMatches("free", v("free", "unverified"))).toBe(false);
    expect(audienceMatches("free", v("free", "stale"))).toBe(false);
    expect(audienceMatches("free", v("elite", "verified"))).toBe(false);
  });
  it("elite: known ELITE only, including stale grace; never unverified or Free", () => {
    expect(audienceMatches("elite", v("elite", "verified"))).toBe(true);
    expect(audienceMatches("elite", v("elite", "stale"))).toBe(true);
    expect(audienceMatches("elite", v("elite", "unverified"))).toBe(false);
    expect(audienceMatches("elite", v("free", "verified"))).toBe(false);
  });
  it("beginner / trader follow the profile only", () => {
    expect(audienceMatches("beginner", v("free", "verified", "beginner"))).toBe(true);
    expect(audienceMatches("beginner", v("free", "verified", "trader"))).toBe(false);
    expect(audienceMatches("trader", v("elite", "verified", null))).toBe(false);
    expect(audienceMatches("trader", v("elite", "verified", "trader"))).toBe(true);
  });
});

describe("push consent (PROMO-CONSENT-v1)", () => {
  const p = (o: Partial<{ enabled: boolean; market: boolean; promotional: boolean }>) => ({ enabled: false, market: false, promotional: false, ...o });
  const t = (type: (typeof NOTIFICATION_TYPES)[number], promotional = false) => ({ type, promotional });
  it("always needs the master switch", () => {
    for (const ty of NOTIFICATION_TYPES) expect(pushAllowed(t(ty), p({ market: true, promotional: true })), ty).toBe(false);
    expect(pushAllowed(t("update"), p({ enabled: true }))).toBe(true);
  });
  it("market needs the market switch; promotion needs the promotional switch", () => {
    expect(requiredPushPrefs(t("market"))).toEqual(["market"]);
    expect(requiredPushPrefs(t("promotion"))).toEqual(["promotional"]);
    expect(requiredPushPrefs(t("update"))).toEqual([]);
    expect(pushAllowed(t("market"), p({ enabled: true }))).toBe(false);
    expect(pushAllowed(t("market"), p({ enabled: true, market: true }))).toBe(true);
    expect(pushAllowed(t("promotion"), p({ enabled: true, market: true }))).toBe(false);
    expect(pushAllowed(t("promotion"), p({ enabled: true, promotional: true }))).toBe(true);
  });
  it("a promotional designation requires the promotional switch for EVERY type (it cannot be bypassed by choosing a different type)", () => {
    for (const ty of NOTIFICATION_TYPES) {
      expect(pushAllowed(t(ty, true), p({ enabled: true })), `${ty} without the switch`).toBe(false);
      expect(pushAllowed(t(ty, true), p({ enabled: true, promotional: true, market: ty === "market" })), `${ty} with the switch`).toBe(true);
    }
    // market + promotional needs both category switches
    expect(requiredPushPrefs(t("market", true))).toEqual(["market", "promotional"]);
    expect(pushAllowed(t("market", true), p({ enabled: true, market: true }))).toBe(false);
    expect(pushAllowed(t("market", true), p({ enabled: true, promotional: true }))).toBe(false);
  });
  it("a non-promotional update still only needs the master switch (existing behaviour kept)", () => {
    expect(pushAllowed(t("announcement", false), p({ enabled: true }))).toBe(true);
  });
  it("validation: the designation must be chosen explicitly (a missing or non-boolean value is refused, never defaulted)", () => {
    const { promotional: _omit, ...without } = valid;
    void _omit;
    expect(validateNotification(without).ok).toBe(false);
    expect(validateNotification({ ...valid, promotional: "yes" }).ok).toBe(false);
    expect(validateNotification({ ...valid, promotional: null }).ok).toBe(false);
    const r = validateNotification({ ...valid, promotional: true });
    expect(r.ok && r.value.promotional).toBe(true);
  });
  it("validation: type promotion is ALWAYS promotional, even if the request says false", () => {
    const r = validateNotification({ ...valid, type: "promotion", promotional: false });
    expect(r.ok && r.value.promotional).toBe(true);
  });
  it("the promotional flag is part of the duplicate fingerprint", () => {
    const a = validateNotification({ ...valid, promotional: false });
    const b = validateNotification({ ...valid, promotional: true });
    expect(a.ok && b.ok && contentFingerprint(a.value) !== contentFingerprint(b.value)).toBe(true);
  });
  it("stored campaigns from before this change: promotion type stays promotional, others are not", () => {
    const legacy = { id: ID(7), createdAt: 5, type: "promotion", audience: "all", channel: "push", title: valid.title, message: valid.message, url: "", status: "sent" };
    expect(parseCampaign(legacy)).toMatchObject({ promotional: true });
    expect(parseCampaign({ ...legacy, type: "update" })).toMatchObject({ promotional: false });
    expect(parseCampaign({ ...legacy, type: "update", promotional: true })).toMatchObject({ promotional: true });
  });
});

describe("audienceDecision (M2: confirmed mismatch vs unverified)", () => {
  const v = (plan: Viewer["plan"], status: string, experience: Viewer["experience"] = null): Viewer => ({ plan, status, experience });
  it("unverified is never a mismatch and never a match for plan audiences", () => {
    expect(audienceDecision("free", v("free", "unverified"))).toBe("unverified");
    expect(audienceDecision("elite", v("free", "unverified"))).toBe("unverified");
    expect(audienceMatches("free", v("free", "unverified"))).toBe(false);
  });
  it("a confirmed answer is a definite match or mismatch", () => {
    expect(audienceDecision("free", v("free", "verified"))).toBe("match");
    expect(audienceDecision("free", v("free", "cached"))).toBe("match");
    expect(audienceDecision("free", v("elite", "verified"))).toBe("mismatch");
    expect(audienceDecision("elite", v("elite", "stale"))).toBe("match");
    expect(audienceDecision("elite", v("free", "verified"))).toBe("mismatch");
  });
  it("beginner / trader / all do not depend on the plan lookup", () => {
    expect(audienceDecision("beginner", v("free", "unverified", "beginner"))).toBe("match");
    expect(audienceDecision("trader", v("free", "unverified", null))).toBe("mismatch");
    expect(audienceDecision("all", v("free", "unverified"))).toBe("match");
  });
});

describe("inbox rules", () => {
  const now = 100 * 86_400_000;
  it("keeps only in-app campaigns inside 30 days", () => {
    expect(isInboxCandidate(camp(1, {}, now - 1000), now)).toBe(true);
    expect(isInboxCandidate(camp(2, {}, now - RETENTION_MS - 1), now)).toBe(false);
    expect(isInboxCandidate(camp(3, { channel: "push" }, now - 1000), now)).toBe(false);
    expect(isInboxCandidate(camp(4, { channel: "both" }, now - 1000), now)).toBe(true);
    expect(isInboxCandidate(camp(5, {}, now + 10 * 60_000), now)).toBe(false);
  });
  it("newest first, read by id or by read-all time, unread counted", () => {
    const list = [camp(1, {}, 10), camp(2, {}, 30), camp(3, {}, 20)];
    const r = buildInbox(list, { readIds: new Set([ID(3)]), readAllAt: 10 });
    expect(r.items.map((i) => i.id)).toEqual([ID(2), ID(3), ID(1)]);
    expect(r.items.map((i) => i.read)).toEqual([false, true, true]);
    expect(r.unread).toBe(1);
  });
  it("lists at most INBOX_MAX (the newest) and reports the real total so the page can say older ones are not listed", () => {
    const many = Array.from({ length: INBOX_MAX + 5 }, (_, i) => camp(i + 1, {}, i + 1));
    const r = buildInbox(many, { readIds: new Set(), readAllAt: 0 });
    expect(r.items).toHaveLength(INBOX_MAX);
    expect(r.total).toBe(INBOX_MAX + 5);
    expect(r.items[0].id).toBe(ID(INBOX_MAX + 5));
    expect(HISTORY_MAX).toBe(100);
  });
  it("localize falls back to English", () => {
    expect(localize({ en: "E", ar: " ", fr: "F" }, "ar")).toBe("E");
    expect(localize({ en: "E", ar: "A", fr: "F" }, "fr")).toBe("F");
  });
});

describe("parseCampaign", () => {
  it("reads a Phase 1 record (no status) as finished, rejects junk", () => {
    const legacy = { id: ID(9), createdAt: 5, type: "update", audience: "all", channel: "both", title: valid.title, message: valid.message, url: "", pushAccepted: 7 };
    expect(parseCampaign(legacy)).toMatchObject({ status: "sent", pushUsersReached: 7, pushDevices: 7, pushScanDone: true, pushFailed: 0 });
    expect(parseCampaign({ ...legacy, id: "nope" })).toBeNull();
    expect(parseCampaign({ ...legacy, url: "https://evil.com" })).toBeNull();
    expect(parseCampaign(null)).toBeNull();
    expect(parseCampaign({ ...legacy, status: "sending", pushCursor: "12" })).toMatchObject({ status: "sending", pushCursor: "12" });
    expect(parseCampaign({ ...legacy, status: "sending", pushCursor: "x;drop" })?.pushCursor).toBe("0");
  });
});

describe("strings and routing", () => {
  it("every string has EN, AR and FR, non-empty, with the same {placeholders}", () => {
    const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
    const walk = (node: unknown, path: string) => {
      const o = node as Record<string, unknown>;
      if (typeof o.en === "string") {
        expect(Object.keys(o).sort(), path).toEqual(["ar", "en", "fr"]);
        for (const l of ["en", "ar", "fr"] as const) { expect((o[l] as string).trim(), `${path}.${l}`).not.toBe(""); expect(ph(o[l] as string), `${path}.${l}`).toBe(ph(o.en as string)); }
      } else for (const k of Object.keys(o)) walk(o[k], `${path}.${k}`);
    };
    walk(NOTIF_TEXT, "NOTIF_TEXT");
    expect(Object.keys(NOTIF_TEXT).length).toBeGreaterThan(15);
  });
  it("every type has a label in all languages", () => {
    for (const ty of NOTIFICATION_TYPES) for (const l of ["en", "ar", "fr"] as const) expect(typeLabel(ty, l).trim()).not.toBe("");
    expect(Object.keys(NOTIF_TYPE_LABELS).sort()).toEqual([...NOTIFICATION_TYPES].sort());
    expect(formatWhen(Date.UTC(2026, 0, 5), "ar")).toMatch(/2026/); // Latin digits in Arabic too
  });
  it("/notifications is a private page (signed-out visitors are redirected to sign in)", () => {
    expect(isPrivatePath("/notifications")).toBe(true);
    expect(isPrivatePath("/notifications/")).toBe(true);
    expect(isPrivatePath("/notificationsx")).toBe(false);
    expect(readFileSync("app/notifications/page.tsx", "utf8")).toMatch(/noindex|index:\s*false/);
  });
  it("the inbox renders text only (no raw HTML)", () => {
    expect(readFileSync("components/notifications/NotificationInbox.tsx", "utf8")).not.toMatch(/dangerouslySetInnerHTML|innerHTML/);
  });
});
