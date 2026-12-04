// ANNOUNCE-v1: pure rules for the site announcement popup (no I/O, no React). Storage is lib/announcementStore.ts.
//  - Who sees it is decided on the SERVER (app/api/announcements/active): a signed-out visitor, or a member whose plan was verified as Free.
//  - An announcement linked to the annual ELITE offer is served only while that offer is really running (the Redis start time + 30 days,
//    read-only) and is never shown to ELITE members. Nothing here can start, move or end the offer.
import { ANNUAL_ORIGINAL_USD, PLAN_PRICES, annualPercentOff, annualSavingsUsd } from "@/lib/elitePricing";

export type Lang3 = "en" | "ar" | "fr";
export type L3 = { en: string; ar: string; fr: string };
export type Audience = "visitor" | "free" | "elite";
export const AUDIENCES: readonly Audience[] = ["visitor", "free", "elite"];

export type Announcement = {
  id: string;
  enabled: boolean;
  /** Who may see it. "Everyone" = all three. Expired, suspended and unverified members never match. */
  audience: Audience[];
  startsAt: number | null;
  endsAt: number | null;
  /** Option A: also requires the annual offer to be active right now, and never targets ELITE members. */
  linkedToAnnualPromo: boolean;
  title: L3;
  description: L3;
  ctaLabel: L3;
  ctaHref: string;
  imageUrl: string | null;
  updatedAt: number;
};

export const MAX_ANNOUNCEMENTS = 10;
export const LIMITS = { title: 80, description: 320, cta: 30, href: 300, image: 500 } as const;

const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;

// ---- text tokens: the prices come from lib/elitePricing.ts, never from typed numbers ----
export type TokenVars = { price: string; original: string; save: string; pct: string };
export function promoVars(): TokenVars {
  return { price: `$${PLAN_PRICES.year.usd}`, original: `$${ANNUAL_ORIGINAL_USD}`, save: `$${annualSavingsUsd().toFixed(2)}`, pct: `${annualPercentOff()}%` };
}
/** Replaces {price} {original} {save} {pct}. Numbers are wrapped in bidi isolates so they read correctly inside Arabic text. */
export function applyTokens(text: string, vars: TokenVars): string {
  return text.replace(/\{(price|original|save|pct)\}/g, (_m, k: keyof TokenVars) => `\u2066${vars[k]}\u2069`);
}
export const stripIsolates = (s: string): string => s.replace(/[\u2066-\u2069]/g, "");

// ---- links and images ----
/** A same-site path ("/elite", "/elite#subscribe") or an https URL. Nothing else (no javascript:, data:, //host, backslashes). */
export function parseHref(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const v = input.trim();
  if (!v || v.length > LIMITS.href || CONTROL.test(v) || /\s/.test(v) || v.includes("\\")) return null;
  if (v.startsWith("/")) return v.startsWith("//") ? null : v;
  try {
    const u = new URL(v);
    return u.protocol === "https:" && !!u.hostname && !u.username && !u.password ? u.toString() : null;
  } catch {
    return null;
  }
}
export const isInternalHref = (href: string): boolean => href.startsWith("/");
export function parseImage(input: unknown): string | null | undefined {
  if (input === null || input === undefined || (typeof input === "string" && input.trim() === "")) return null;
  if (typeof input !== "string" || input.length > LIMITS.image) return undefined;
  const v = input.trim();
  if (v.startsWith("/brand/") && !v.includes("..") && !CONTROL.test(v) && !/\s/.test(v)) return v;
  const h = parseHref(v);
  return h && !isInternalHref(h) ? h : undefined; // undefined = invalid
}

// ---- validation (same rules in the admin API and in tests) ----
type Res<T> = { ok: true; value: T } | { ok: false; error: string };
const text = (v: unknown, max: number): string | null => {
  if (typeof v !== "string") return null;
  const s = v.trim();
  return s.length <= max && !CONTROL.test(s) ? s : null;
};
function readL3(v: unknown, label: string, max: number): Res<L3> {
  const o = (typeof v === "object" && v !== null ? v : {}) as Record<string, unknown>;
  const out: Partial<L3> = {};
  for (const l of ["en", "ar", "fr"] as const) {
    const s = text(o[l] ?? "", max);
    if (s === null) return { ok: false, error: `${label} (${l.toUpperCase()}) is invalid or longer than ${max} characters.` };
    out[l] = s;
  }
  if (!out.en) return { ok: false, error: `${label} is required in English.` };
  return { ok: true, value: out as L3 };
}
const ms = (v: unknown): number | null | undefined => {
  if (v === null || v === undefined || v === "") return null;
  return typeof v === "number" && Number.isFinite(v) && v > 0 && v < 4_102_444_800_000 ? Math.round(v) : undefined;
};

export function validateAnnouncement(input: unknown, now: number = Date.now()): Res<Announcement> {
  if (typeof input !== "object" || input === null) return { ok: false, error: "Invalid announcement." };
  const o = input as Record<string, unknown>;
  const id = typeof o.id === "string" ? o.id.trim() : "";
  if (!ID_RE.test(id)) return { ok: false, error: "Each announcement needs an id (lowercase letters, digits and dashes)." };
  const title = readL3(o.title, "Title", LIMITS.title); if (!title.ok) return title;
  const description = readL3(o.description, "Description", LIMITS.description); if (!description.ok) return description;
  const ctaLabel = readL3(o.ctaLabel, "Button text", LIMITS.cta); if (!ctaLabel.ok) return ctaLabel;
  const ctaHref = parseHref(o.ctaHref);
  if (!ctaHref) return { ok: false, error: "Button link must be a path like /elite or an https:// address." };
  const imageUrl = parseImage(o.imageUrl);
  if (imageUrl === undefined) return { ok: false, error: "Image must be an https:// address or a /brand/ path." };
  const aud = Array.isArray(o.audience) ? o.audience : [];
  if (!aud.every((a): a is Audience => (AUDIENCES as readonly unknown[]).includes(a))) return { ok: false, error: "Unknown audience." };
  const audience = AUDIENCES.filter((a) => aud.includes(a));
  if (audience.length === 0) return { ok: false, error: "Choose at least one audience." };
  const linked = o.linkedToAnnualPromo === true;
  if (linked && audience.includes("elite")) return { ok: false, error: "An annual-offer announcement can never be shown to ELITE members." };
  const startsAt = ms(o.startsAt); const endsAt = ms(o.endsAt);
  if (startsAt === undefined || endsAt === undefined) return { ok: false, error: "Start and end must be valid dates." };
  if (startsAt !== null && endsAt !== null && endsAt <= startsAt) return { ok: false, error: "The end must be after the start." };
  return {
    ok: true,
    value: { id, enabled: o.enabled === true, audience, startsAt, endsAt, linkedToAnnualPromo: linked, title: title.value, description: description.value, ctaLabel: ctaLabel.value, ctaHref, imageUrl, updatedAt: typeof o.updatedAt === "number" && Number.isFinite(o.updatedAt) ? o.updatedAt : now },
  };
}

export function validateList(input: unknown, now: number = Date.now()): Res<Announcement[]> {
  if (!Array.isArray(input)) return { ok: false, error: "Invalid list." };
  if (input.length > MAX_ANNOUNCEMENTS) return { ok: false, error: `At most ${MAX_ANNOUNCEMENTS} announcements.` };
  const out: Announcement[] = []; const seen = new Set<string>();
  for (const item of input) {
    const r = validateAnnouncement(item, now);
    if (!r.ok) return r;
    if (seen.has(r.value.id)) return { ok: false, error: `Duplicate id "${r.value.id}".` };
    seen.add(r.value.id); out.push(r.value);
  }
  return { ok: true, value: out };
}

// ---- who sees what ----
/**
 * Maps the server's membership answer to an audience. null = show nothing (expired, suspended, or a plan that could not be confirmed:
 * "unverified" is NOT Free). Free needs a verified or freshly cached answer.
 */
export function viewerAudience(signedIn: boolean, state?: unknown, status?: unknown): Audience | null {
  if (!signedIn) return "visitor";
  if (state === "free") return status === "verified" || status === "cached" ? "free" : null;
  if (state === "active" || state === "unlimited") return status === "verified" || status === "cached" || status === "stale" ? "elite" : null;
  return null;
}

export type PromoView = { active: boolean; endsAt: number | null };
export function isEligible(a: Announcement, audience: Audience | null, now: number, promo: PromoView): boolean {
  if (!a.enabled || audience === null || !a.audience.includes(audience)) return false;
  if (a.startsAt !== null && now < a.startsAt) return false;
  if (a.endsAt !== null && now >= a.endsAt) return false;
  if (a.linkedToAnnualPromo) {
    if (audience === "elite") return false;
    if (!promo.active || promo.endsAt === null || now >= promo.endsAt) return false;
  }
  return true;
}
/** First eligible announcement in list order (the list order is the priority). */
export function selectAnnouncement(list: Announcement[], audience: Audience | null, now: number, promo: PromoView): Announcement | null {
  return list.find((a) => isEligible(a, audience, now, promo)) ?? null;
}

/** What the browser receives: only display fields, tokens already filled in. No audience rules, no schedule, no ids of other items. */
export type PublicAnnouncement = { id: string; updatedAt: number; title: L3; description: L3; ctaLabel: L3; ctaHref: string; imageUrl: string | null };
export function toPublic(a: Announcement, vars: TokenVars = promoVars()): PublicAnnouncement {
  const fill = (v: L3): L3 => ({ en: applyTokens(v.en, vars), ar: applyTokens(v.ar, vars), fr: applyTokens(v.fr, vars) });
  return { id: a.id, updatedAt: a.updatedAt, title: fill(a.title), description: fill(a.description), ctaLabel: fill(a.ctaLabel), ctaHref: a.ctaHref, imageUrl: a.imageUrl };
}

/** Pages where the popup never appears: the offer page itself, sign-in and sign-up, and the owner dashboard. */
export const HIDDEN_PATHS: readonly string[] = ["/elite", "/sign-in", "/sign-up", "/admin"];
export const isHiddenPath = (pathname: string | null | undefined): boolean =>
  !pathname || HIDDEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

/** Shown this long after the first page load of a visit. */
export const SHOW_DELAY_MS = 6000;
export const SEEN_PREFIX = "atlas.announce.seen.";

// ---- the first announcement ----
export const YEAR_END_ID = "year-end-elite-2026";
export function defaultAnnouncements(now: number = Date.now()): Announcement[] {
  return [{
    id: YEAR_END_ID,
    enabled: true,
    audience: ["visitor", "free"],
    startsAt: null,
    endsAt: null,
    linkedToAnnualPromo: true,
    title: { en: "Year-End ELITE offer", ar: "عرض نهاية العام على إيليت", fr: "Offre ELITE de fin d'année" },
    description: {
      en: "{price}/year instead of {original}. Save {save} ({pct}). 365 days of ELITE, no automatic renewal.",
      ar: "{price} في السنة بدلاً من {original}. وفّر {save} ({pct}). 365 يوماً من إيليت، دون تجديد تلقائي.",
      fr: "{price}/an au lieu de {original}. Économisez {save} ({pct}). 365 jours d'ELITE, sans renouvellement automatique.",
    },
    ctaLabel: { en: "Explore ELITE", ar: "اكتشف إيليت", fr: "Découvrir ELITE" },
    ctaHref: "/elite",
    imageUrl: null,
    updatedAt: now,
  }];
}
