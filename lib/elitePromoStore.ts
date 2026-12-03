// ELITE-ANNUAL-v1: the annual offer's start time, kept in Redis so it survives restarts and redeployments.
//  - establishPromoStart(): called ONLY by the public pricing endpoint. Records "now" once (SET NX, no expiry), then reads
//    the stored value back, so every instance agrees on the same start time.
//  - readPromoStart(): used by the payment API. It never writes: a payment can never start (or restart) the offer.
// Both fail closed: any problem returns null and the offer is treated as unavailable. There is no manual date anywhere.
import { getRedis } from "@/lib/userStore";
import { promoState, type PromoState } from "@/lib/elitePricing";

export const PROMO_START_KEY = "elite:annual-promo:startedAt";

export async function readPromoStart(): Promise<number | null> {
  const redis = getRedis();
  if (!redis) return null;
  try {
    const raw = await redis.get<unknown>(PROMO_START_KEY);
    const n = typeof raw === "number" ? raw : typeof raw === "string" && /^\d+$/.test(raw) ? Number(raw) : NaN;
    return Number.isFinite(n) && n > 0 ? n : null;
  } catch (err) {
    console.error("elite promo: could not read the start time", err);
    return null;
  }
}

export async function establishPromoStart(now: number = Date.now()): Promise<number | null> {
  const existing = await readPromoStart();
  if (existing !== null) return existing;
  const redis = getRedis();
  if (!redis) return null;
  try {
    const created = await redis.set(PROMO_START_KEY, now, { nx: true });
    // Loud on purpose: this should happen exactly once in the life of the campaign. A second line means the key was lost.
    if (created) console.warn(`elite promo: start time recorded (${new Date(now).toISOString()})`);
  } catch (err) {
    console.error("elite promo: could not record the start time", err);
    return null;
  }
  return readPromoStart();
}

/** Current state of the offer as the payment API sees it (read only). */
export async function currentPromo(now: number = Date.now()): Promise<PromoState> {
  return promoState(await readPromoStart(), now);
}
