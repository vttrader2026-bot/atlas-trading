// NOTIFY-CENTER-v2: pure rules for the Notification Center (no I/O, no React, no server imports), so the admin API, the member
// inbox API, the bell and the tests all share ONE definition of who may see what.
//
// Design (decided with the owner):
//  - A campaign is stored ONCE. A member's inbox is computed when they read it (fan-out on read): the server checks the
//    audience against the member's real plan / profile at that moment, so nothing is ever copied to the wrong person and
//    there is no recipient cap for in-app notifications.
//  - Read state is per member: a set of read campaign ids plus a "read everything before" timestamp.
//  - Push is the only channel that has to enumerate people. It walks the existing `push:users` set in resumable batches,
//    with a per-(campaign, member) once-only guard (see lib/notificationCenterServer.ts).
import type { Lang } from "@/lib/push";

export const NOTIFICATION_TYPES = ["announcement", "update", "market", "promotion", "maintenance", "custom"] as const;
export type NotificationType = (typeof NOTIFICATION_TYPES)[number];
export const NOTIFICATION_AUDIENCES = ["all", "free", "elite", "beginner", "trader"] as const;
export type NotificationAudience = (typeof NOTIFICATION_AUDIENCES)[number];
export const NOTIFICATION_CHANNELS = ["in_app", "push", "both"] as const;
export type NotificationChannel = (typeof NOTIFICATION_CHANNELS)[number];
export type LocalizedText = Record<Lang, string>;

export type NotificationDraft = {
  type: NotificationType;
  audience: NotificationAudience;
  channel: NotificationChannel;
  title: LocalizedText;
  message: LocalizedText;
  url: string;
  /**
   * PROMO-CONSENT-v1: the owner's explicit "this is promotional content" designation (offers, discounts, upgrade prompts), whatever the
   * type. A promotional push is delivered ONLY to members who switched on promotional notifications. Type "promotion" is always promotional.
   */
  promotional: boolean;
};

export type CampaignStatus = "sending" | "sent";
export type StoredCampaign = NotificationDraft & {
  id: string;
  createdAt: number;
  /** "sending" only while a push run is unfinished (it can be resumed); in-app-only campaigns are "sent" at once. */
  status: CampaignStatus;
  /** SSCAN cursor over `push:users`. Only meaningful while status is "sending". */
  pushCursor: string;
  /** Members looked at by the push run (eligible or not). */
  pushProcessed: number;
  /** Members who had at least one device accept the push. */
  pushUsersReached: number;
  /** Devices that accepted the push. */
  pushDevices: number;
  /** Members skipped: preferences off, not in the audience, or no push subscription. */
  pushSkipped: number;
  /** True once the whole `push:users` set has been scanned. After that a resume only retries members whose delivery failed. */
  pushScanDone: boolean;
  /** Members who have push subscriptions but no device accepted the push (or sending threw). They are retried on every resume. */
  pushFailed: number;
  /**
   * Members whose push WAS accepted by a device but whose permanent "delivered" marker could not be saved. Their delivery state is
   * uncertain: they are counted as reached, are never retried automatically, and are listed in Redis set `notif:pushuncertain:{id}`.
   */
  pushUncertain: number;
  /** Members whose plan could not be confirmed (Clerk unreachable): NOT skipped, kept for retry. */
  pushUnverified: number;
  /** Members read from the scan but not yet attempted because the time budget ran out; they are processed first on the next run. */
  pushDeferred: number;
  /** Members dropped from the retry sets after MAX_PUSH_ATTEMPTS attempts (still failing or still unverifiable). */
  pushGivenUp: number;
  /**
   * Members whose send was started but whose outcome is not yet durably recorded (or whose lease is still alive). They are protected from a second
   * push by their in-flight record, are never retried, and keep the campaign "sending" until the next run turns them into "uncertain" (or "done").
   */
  pushUnresolved?: number;
};

// ---- limits ----
export const TITLE_MAX = 80;
export const MESSAGE_MAX = 500;
export const URL_MAX = 300;
/** The inbox shows campaigns from the last 30 days. */
export const RETENTION_MS = 30 * 24 * 60 * 60 * 1000;
export const RETENTION_DAYS = 30;
/** Campaign records expire after 90 days (the admin history keeps what is left). */
export const CAMPAIGN_TTL_SEC = 90 * 24 * 60 * 60;
/**
 * LIMITS, stated plainly:
 *  - HISTORY_MAX: the newest 100 campaigns are kept in the history list (admin history and the member inbox both read it). If more than
 *    100 campaigns are sent inside the 30-day retention window, the oldest ones leave the list (their records stay until the 90-day TTL).
 *  - INBOX_MAX: a member's inbox LISTS at most the newest 50 of their eligible campaigns. The inbox API also returns `total` (how many are
 *    eligible), and the page tells the member when older ones are not listed. The unread count is computed over the listed items.
 */
export const HISTORY_MAX = 100;
export const INBOX_MAX = 50;

// ---- validation ----
// Control characters (except a newline inside a message), line/paragraph separators and the bidi EMBEDDING/OVERRIDE marks
// (U+202A..U+202E, used to spoof text direction) are refused. Arabic marks such as U+200F stay allowed.
const CONTROL_ONE_LINE = /[\u0000-\u001f\u007f\u2028\u2029\u202a-\u202e]/;
const CONTROL_MULTI_LINE = /[\u0000-\u0009\u000b-\u001f\u007f\u2028\u2029\u202a-\u202e]/;

const LANGS: readonly Lang[] = ["en", "ar", "fr"];
const isOneOf = <T extends string>(list: readonly T[], v: unknown): v is T => typeof v === "string" && (list as readonly string[]).includes(v);

type Res<T> = { ok: true; value: T } | { ok: false; error: string };

function localized(value: unknown, max: number, multiline: boolean): LocalizedText | null {
  if (!value || typeof value !== "object") return null;
  const x = value as Record<string, unknown>;
  const out = {} as LocalizedText;
  for (const l of LANGS) {
    const v = x[l];
    if (typeof v !== "string") return null;
    const s = v.trim();
    if (!s || s.length > max || (multiline ? CONTROL_MULTI_LINE : CONTROL_ONE_LINE).test(s)) return null;
    out[l] = s;
  }
  return out;
}

/**
 * Internal Atlas path only: "/radar", "/academy#x", "/radar?x=1". No scheme, no "//host", no backslash, no whitespace/control, never an /api path.
 * URL-HARDEN-v1: the path is checked SEGMENT BY SEGMENT after percent-decoding (up to three layers, so "%252e" is caught too):
 *  - a "." or ".." segment is refused (traversal, plain or encoded: "/x/../api", "/./api", "/%2e%2e/api", "/%2E./api"),
 *  - an encoded slash or backslash inside a segment is refused ("%2f", "%5c"),
 *  - the FIRST decoded segment may never be "api" (any case, plain or encoded: "/%61pi/x"), so the /api block cannot be sidestepped,
 *  - malformed percent-encoding is refused rather than guessed at.
 * The query string and fragment are kept as written (they only have to be free of whitespace and control characters, checked above).
 */
export function parseInternalPath(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const v = input.trim();
  if (!v) return "";
  if (v.length > URL_MAX || !v.startsWith("/") || v.startsWith("//") || v.includes("\\") || /\s/.test(v) || CONTROL_ONE_LINE.test(v)) return null;
  const cut = v.search(/[?#]/);
  const segments = (cut === -1 ? v : v.slice(0, cut)).split("/").slice(1);
  for (let i = 0; i < segments.length; i++) {
    let seg = segments[i];
    for (let pass = 0; ; pass++) {
      if (pass === 3) return null; // still changing after three decodes: not a normal path
      let decoded: string;
      try { decoded = decodeURIComponent(seg); } catch { return null; }
      if (decoded === seg) break;
      seg = decoded;
    }
    if (seg === "." || seg === ".." || /[\\/]/.test(seg) || CONTROL_ONE_LINE.test(seg) || /\s/.test(seg)) return null;
    if (i === 0 && seg.toLowerCase() === "api") return null;
  }
  return v;
}

export function validateNotification(raw: unknown): Res<NotificationDraft> {
  if (!raw || typeof raw !== "object") return { ok: false, error: "Invalid notification." };
  const o = raw as Record<string, unknown>;
  if (!isOneOf(NOTIFICATION_TYPES, o.type)) return { ok: false, error: "Choose a valid notification type." };
  if (!isOneOf(NOTIFICATION_AUDIENCES, o.audience)) return { ok: false, error: "Choose a valid audience." };
  if (!isOneOf(NOTIFICATION_CHANNELS, o.channel)) return { ok: false, error: "Choose a valid delivery channel." };
  const title = localized(o.title, TITLE_MAX, false);
  const message = localized(o.message, MESSAGE_MAX, true);
  if (!title || !message) return { ok: false, error: `Provide a title (max ${TITLE_MAX}) and message (max ${MESSAGE_MAX}) in EN, AR and FR, without control characters.` };
  const url = o.url === undefined || o.url === null ? "" : parseInternalPath(o.url);
  if (url === null) return { ok: false, error: "Destination must be an internal Atlas path such as /radar." };
  // The designation must be chosen explicitly (never defaulted): a missing value could silently bypass the promotional preference.
  if (typeof o.promotional !== "boolean") return { ok: false, error: "Choose whether this is promotional content." };
  const promotional = o.type === "promotion" ? true : o.promotional;
  return { ok: true, value: { type: o.type, audience: o.audience, channel: o.channel, title, message, url, promotional } };
}

/** The client-chosen token that makes one admin "Send" click idempotent. */
export const isSendId = (v: unknown): v is string => typeof v === "string" && /^[A-Za-z0-9_-]{16,64}$/.test(v);
export const isCampaignId = (v: unknown): v is string => typeof v === "string" && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(v);

/** A stable text form of what a member would receive, hashed server-side to catch an identical resend. */
export function contentFingerprint(d: NotificationDraft): string {
  return JSON.stringify([d.type, d.audience, d.channel, d.title.en, d.title.ar, d.title.fr, d.message.en, d.message.ar, d.message.fr, d.url, d.promotional]);
}

// ---- stored campaigns ----
const num = (v: unknown, d = 0) => (typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : d);

/** Reads a campaign back from Redis defensively (and tolerates the earlier Phase 1 shape). Null when it is not a usable campaign. */
export function parseCampaign(raw: unknown): StoredCampaign | null {
  if (!raw || typeof raw !== "object") return null;
  const o = raw as Record<string, unknown>;
  if (!isCampaignId(o.id)) return null;
  const draft = validateNotification({ type: o.type, audience: o.audience, channel: o.channel, title: o.title, message: o.message, url: o.url ?? "", promotional: typeof o.promotional === "boolean" ? o.promotional : o.type === "promotion" });
  if (!draft.ok) return null;
  const legacy = o.status === undefined; // Phase 1 records: delivery had already finished
  return {
    ...draft.value,
    id: o.id,
    createdAt: num(o.createdAt),
    status: o.status === "sending" ? "sending" : "sent",
    pushCursor: typeof o.pushCursor === "string" && /^\d{1,20}$/.test(o.pushCursor) ? o.pushCursor : "0",
    pushProcessed: num(o.pushProcessed),
    pushUsersReached: num(o.pushUsersReached, legacy ? num(o.pushAccepted) : 0),
    pushDevices: num(o.pushDevices, legacy ? num(o.pushAccepted) : 0),
    pushSkipped: num(o.pushSkipped),
    pushScanDone: o.pushScanDone === true || o.status !== "sending",
    pushFailed: num(o.pushFailed),
    pushUncertain: num(o.pushUncertain),
    pushUnverified: num(o.pushUnverified),
    pushDeferred: num(o.pushDeferred),
    pushGivenUp: num(o.pushGivenUp),
    pushUnresolved: num(o.pushUnresolved),
  };
}

export const usesInApp = (c: Pick<NotificationDraft, "channel">) => c.channel === "in_app" || c.channel === "both";
export const usesPush = (c: Pick<NotificationDraft, "channel">) => c.channel === "push" || c.channel === "both";

// ---- who may see / receive it ----
export type Viewer = {
  /** Effective plan from lib/entitlements (expired or suspended ELITE is already "free"). */
  plan: "free" | "elite";
  /** How the plan was obtained: only a confirmed answer may target Free members; "unverified" means UNKNOWN, not Free. */
  status: string;
  experience: "beginner" | "trader" | null;
};

export const needsEntitlements = (a: NotificationAudience) => a === "free" || a === "elite";
export const needsExperience = (a: NotificationAudience) => a === "beginner" || a === "trader";

/**
 * The single audience rule (used by the inbox, the bell and push). It fails closed:
 *  - free   -> only a VERIFIED (or fresh-cached) Free member; a member whose plan could not be confirmed may be a paying subscriber.
 *  - elite  -> an ELITE member whose plan is known (a stale-but-verified ELITE kept during a Clerk outage still counts).
 *  - beginner / trader -> only members who said so in their profile.
 */
export type AudienceDecision = "match" | "mismatch" | "unverified";

/**
 * Three-way audience decision. "mismatch" is CONFIRMED (the plan / profile was read and does not fit); "unverified" means the plan could
 * not be confirmed (Clerk unreachable, nothing cached), so the member may or may not belong: callers must not treat it as a mismatch.
 */
export function audienceDecision(audience: NotificationAudience, v: Viewer): AudienceDecision {
  switch (audience) {
    case "all": return "match";
    case "free":
    case "elite": {
      if (v.status === "unverified" || v.status === "anonymous") return "unverified";
      if (audience === "free") return v.plan === "free" && (v.status === "verified" || v.status === "cached") ? "match" : "mismatch";
      return v.plan === "elite" ? "match" : "mismatch";
    }
    case "beginner": return v.experience === "beginner" ? "match" : "mismatch";
    case "trader": return v.experience === "trader" ? "match" : "mismatch";
    default: return "mismatch";
  }
}

/** Visible / deliverable only on a confirmed match (fails closed: "unverified" is never a match). */
export function audienceMatches(audience: NotificationAudience, v: Viewer): boolean {
  return audienceDecision(audience, v) === "match";
}

// ---- push consent ----
export type PushPrefsLike = { enabled: boolean; market: boolean; promotional: boolean };
export type PushPref = "market" | "promotional";
/** The category switches (besides the master switch) a campaign needs: market -> market; promotion OR promotional-designated -> promotional. */
export function requiredPushPrefs(c: { type: NotificationType; promotional?: boolean }): PushPref[] {
  const out: PushPref[] = [];
  if (c.type === "market") out.push("market");
  if (c.type === "promotion" || c.promotional === true) out.push("promotional");
  return out;
}
/** Browser push needs the master switch plus EVERY category switch the campaign requires. (In-app needs no push consent.) */
export function pushAllowed(c: { type: NotificationType; promotional?: boolean }, prefs: PushPrefsLike): boolean {
  if (!prefs.enabled) return false;
  return requiredPushPrefs(c).every((k) => prefs[k] === true);
}

// ---- inbox ----
export type InboxItem = {
  id: string;
  type: NotificationType;
  title: LocalizedText;
  message: LocalizedText;
  url: string;
  createdAt: number;
  read: boolean;
};

export const localize = (text: LocalizedText, lang: Lang): string => text[lang]?.trim() || text.en;

/** In the inbox at all: in-app channel, created within the retention window (and not in the future). */
export const isInboxCandidate = (c: StoredCampaign, now: number): boolean => usesInApp(c) && c.createdAt <= now + 60_000 && now - c.createdAt <= RETENTION_MS;

export type ReadState = { readIds: ReadonlySet<string>; readAllAt: number };

/** Newest first, at most INBOX_MAX. `campaigns` must already be filtered to what this member may see. */
export function buildInbox(campaigns: StoredCampaign[], state: ReadState): { items: InboxItem[]; unread: number; total: number } {
  const sorted = [...campaigns].sort((a, b) => b.createdAt - a.createdAt);
  const items = sorted
    .slice(0, INBOX_MAX)
    .map((c): InboxItem => ({
      id: c.id, type: c.type, title: c.title, message: c.message, url: c.url, createdAt: c.createdAt,
      read: c.createdAt <= state.readAllAt || state.readIds.has(c.id),
    }));
  return { items, unread: items.filter((i) => !i.read).length, total: sorted.length };
}
