// ELITE-ANNUAL-v1: plans, prices and the annual-offer window in ONE place, shared by the /elite page and the payment API.
// Pure (no I/O). The monthly price is NOT defined here: it comes from lib/entitlementConfig.ts so it can never drift.
import { ELITE_PRICE } from "@/lib/entitlementConfig";

export type EliteDuration = "month" | "year";
export type PayMethod = "usdt" | "bankily" | "masrivi" | "sedad";
export const PAY_METHODS: readonly PayMethod[] = ["usdt", "bankily", "masrivi", "sedad"];
export const DURATIONS: readonly EliteDuration[] = ["month", "year"];

/** Days of ELITE one approved payment gives. A request with no duration (older requests) is monthly. */
export const MONTH_DAYS = 30;
export const YEAR_DAYS = 365;
export const daysFor = (duration: EliteDuration | undefined | null): number => (duration === "year" ? YEAR_DAYS : MONTH_DAYS);

export const PLAN_PRICES = {
  month: { usd: ELITE_PRICE.usdLabel, mru: String(ELITE_PRICE.mru) },
  year: { usd: "99.99", mru: "4000" },
} as const;

/** What the annual offer is compared with. Savings are computed, not typed, so they cannot disagree with the prices. */
export const ANNUAL_ORIGINAL_USD = 180;
export const annualSavingsUsd = (): number => Math.round((ANNUAL_ORIGINAL_USD - Number(PLAN_PRICES.year.usd)) * 100) / 100;
export const annualPercentOff = (): number => Math.round((annualSavingsUsd() / ANNUAL_ORIGINAL_USD) * 100);

/** The annual offer lasts exactly this long from the moment its first publication time was recorded in Redis. */
export const PROMO_WINDOW_MS = 30 * 24 * 60 * 60 * 1000;
/** A recorded start in the future by more than this is treated as unreliable (fail closed). Covers small clock differences between servers. */
export const PROMO_CLOCK_SKEW_MS = 5 * 60 * 1000;

export type PromoState = { active: boolean; startedAt: number | null; endsAt: number | null };

/** Fails closed: anything other than a finite, plausible start time means "not available". */
export function promoState(startedAt: unknown, now: number): PromoState {
  if (typeof startedAt !== "number" || !Number.isFinite(startedAt) || startedAt <= 0) return { active: false, startedAt: null, endsAt: null };
  if (startedAt > now + PROMO_CLOCK_SKEW_MS) return { active: false, startedAt: null, endsAt: null };
  const endsAt = startedAt + PROMO_WINDOW_MS;
  return { active: now < endsAt, startedAt, endsAt };
}

/** The exact amount to pay, computed from the plan and the method: USDT pays in dollars, everything else in MRU. */
export function expectedAmount(duration: EliteDuration, method: PayMethod): { value: string; currency: "USDT" | "MRU"; text: string } {
  const p = PLAN_PRICES[duration];
  return method === "usdt" ? { value: p.usd, currency: "USDT", text: `${p.usd} USDT` } : { value: p.mru, currency: "MRU", text: `${p.mru} MRU` };
}

/** Display form with a thousands separator (4,000 MRU). The stored amount string stays plain (4000 MRU). */
export const formatMru = (value: string): string => value.replace(/\B(?=(\d{3})+(?!\d))/g, ",");

export const isDuration = (v: unknown): v is EliteDuration => v === "month" || v === "year";
export const isPayMethod = (v: unknown): v is PayMethod => typeof v === "string" && (PAY_METHODS as readonly string[]).includes(v);

// ---- customer details (same rules on the page and in the API) ----
export type ContactError = "name" | "whatsapp";
export type Contact = { fullName: string; whatsapp: string };

const CONTROL = /[\u0000-\u001f\u007f\u2028\u2029]/;
/** Strips the separators people type; keeps an optional leading "+" and 8 to 15 digits (E.164 allows at most 15). */
export function normalizeWhatsapp(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const cleaned = input.trim().replace(/[\s\-().\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, "");
  return /^\+?\d{8,15}$/.test(cleaned) ? cleaned : null;
}
export function normalizeName(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const name = input.trim().replace(/\s+/g, " ");
  if (name.length < 2 || name.length > 100 || CONTROL.test(name)) return null;
  return name;
}
export function validateContact(input: { fullName?: unknown; whatsapp?: unknown }): { ok: true; value: Contact } | { ok: false; error: ContactError } {
  const fullName = normalizeName(input.fullName);
  if (!fullName) return { ok: false, error: "name" };
  const whatsapp = normalizeWhatsapp(input.whatsapp);
  if (!whatsapp) return { ok: false, error: "whatsapp" };
  return { ok: true, value: { fullName, whatsapp } };
}
export function normalizeTelegram(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const t = input.trim();
  if (!t || t.length > 64 || CONTROL.test(t)) return undefined;
  return t;
}
