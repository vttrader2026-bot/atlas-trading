// NOTIFY-CENTER-v2: server-side reads for the member inbox and the bell. Deliberately light: no web-push, no radar, no Binance.
// Everything about WHO may see a campaign is decided here on the server from the member's real plan / profile
// (lib/notificationCenter.ts audienceMatches). Nothing the browser sends is ever used to decide it.
import type { Redis } from "@upstash/redis";
import { getEntitlements } from "@/lib/entitlements";
import { normalizeInterest } from "@/lib/interest";
import {
  HISTORY_MAX, RETENTION_MS, audienceMatches, buildInbox, isCampaignId, isInboxCandidate, needsEntitlements, needsExperience, parseCampaign,
  type NotificationAudience, type ReadState, type StoredCampaign, type Viewer,
} from "@/lib/notificationCenter";

export const HISTORY_KEY = "notif:campaigns";
export const campaignKey = (id: string) => `notif:campaign:${id}`;
export const readSetKey = (userId: string) => `user:${userId}:notif-read`;
export const readAllKey = (userId: string) => `user:${userId}:notif-read-all`;
export const interestKey = (userId: string) => `user:${userId}:interest`;
const READ_SET_TTL_SEC = 120 * 24 * 60 * 60;

/** The newest campaigns (newest first). Expired or unreadable records are skipped. */
export async function loadCampaigns(redis: Redis, limit: number = HISTORY_MAX): Promise<StoredCampaign[]> {
  const ids = ((await redis.lrange<string>(HISTORY_KEY, 0, limit - 1)) ?? []).filter(isCampaignId);
  if (!ids.length) return [];
  const raw = (await redis.mget<unknown[]>(...ids.map(campaignKey))) ?? [];
  return raw.map(parseCampaign).filter((c): c is StoredCampaign => c !== null);
}

export async function loadCampaign(redis: Redis, id: string): Promise<StoredCampaign | null> {
  if (!isCampaignId(id)) return null;
  return parseCampaign(await redis.get(campaignKey(id)));
}

/**
 * The member's plan and profile, looking up only what the given audiences need (Clerk is not asked for a campaign that targets
 * everyone). Anything that cannot be confirmed stays "unverified" / no experience, so tier audiences fail closed.
 */
export async function resolveViewer(redis: Redis, userId: string, audiences: Iterable<NotificationAudience>): Promise<Viewer> {
  const list = [...audiences];
  const [ent, interest] = await Promise.all([
    list.some(needsEntitlements) ? getEntitlements(userId) : null,
    list.some(needsExperience) ? redis.get<unknown>(interestKey(userId)) : null,
  ]);
  return {
    plan: ent && ent.plan === "elite" ? "elite" : "free",
    status: ent ? ent.status : "unverified",
    experience: normalizeInterest(interest).experience ?? null,
  };
}

// ---- INBOX-READS-v1: cheaper reads ----------------------------------------------------------------------------------------------
// Before: every bell / inbox / mark-read request fetched the full record of up to HISTORY_MAX (100) campaigns, however old.
// Now:
//  1. The history list is newest-first, so records are fetched in small pages and the walk STOPS at the first record that is already
//     outside the 30-day retention window (every record after it is older still). Only the ids (a few bytes each) are read for the rest.
//  2. The list of retained campaigns is the same for EVERY member (nothing about a member is in it), so it is kept for a few seconds in this
//     server instance and shared by concurrent requests. What is personal (audience check against the member's plan/profile, read state,
//     unread count) is always computed per request AFTER this step and is never cached.
// What is unchanged: the 100-campaign history limit, the 30-day retention, the 50-item inbox limit, the audience / consent rules, read state.
// A new campaign can take up to INBOX_CACHE_TTL_MS to show up on an instance that cached the list earlier (the instance that created it
// refreshes at once); the admin history never uses this cache.
export const INBOX_CACHE_TTL_MS = 20_000;
export const INBOX_PAGE = 25;
let cacheTtlMs = process.env.VITEST ? 0 : INBOX_CACHE_TTL_MS; // tests opt in explicitly (setInboxCacheTtlForTests) so they never share state
let cache: { at: number; list: Promise<StoredCampaign[]> } | null = null;

/** Called after a campaign is created on this instance so the next read here sees it at once. */
export function invalidateInboxCache(): void {
  cache = null;
}
/** Test helper: change the cache lifetime (0 turns it off) and forget what is held. */
export function setInboxCacheTtlForTests(ms: number): void {
  cacheTtlMs = ms;
  cache = null;
}

/** Campaigns still inside the retention window, newest first (global: identical for every member). Reads as few records as it can. */
async function loadRetained(redis: Redis, now: number): Promise<StoredCampaign[]> {
  const ids = ((await redis.lrange<string>(HISTORY_KEY, 0, HISTORY_MAX - 1)) ?? []).filter(isCampaignId);
  const out: StoredCampaign[] = [];
  for (let i = 0; i < ids.length; i += INBOX_PAGE) {
    const raw = (await redis.mget<unknown[]>(...ids.slice(i, i + INBOX_PAGE).map(campaignKey))) ?? [];
    let reachedExpired = false;
    for (const r of raw) {
      const c = parseCampaign(r);
      if (!c) continue; // expired record, unreadable record: skipped, exactly as before
      if (now - c.createdAt > RETENTION_MS) { reachedExpired = true; continue; }
      out.push(c);
    }
    if (reachedExpired) break; // the list is newest-first: everything after this is older still
  }
  return out;
}

async function retained(redis: Redis, now: number): Promise<StoredCampaign[]> {
  if (cacheTtlMs <= 0) return loadRetained(redis, now);
  const t = Date.now();
  if (!cache || t - cache.at >= cacheTtlMs) {
    const list = loadRetained(redis, now);
    const mine = { at: t, list };
    cache = mine;
    list.catch(() => { if (cache === mine) cache = null; }); // a failed read is never remembered
  }
  return [...(await cache.list)];
}

/** Campaigns this member may see right now (in-app, inside the 30-day window, audience matches). */
export async function visibleCampaigns(redis: Redis, userId: string, now: number = Date.now()): Promise<StoredCampaign[]> {
  const candidates = (await retained(redis, now)).filter((c) => isInboxCandidate(c, now));
  if (!candidates.length) return [];
  const viewer = await resolveViewer(redis, userId, candidates.map((c) => c.audience));
  return candidates.filter((c) => audienceMatches(c.audience, viewer));
}

export async function readState(redis: Redis, userId: string): Promise<ReadState> {
  const [ids, at] = await Promise.all([redis.smembers<string[]>(readSetKey(userId)), redis.get<unknown>(readAllKey(userId))]);
  const readAllAt = typeof at === "number" ? at : Number(at) || 0;
  return { readIds: new Set((ids ?? []).map(String)), readAllAt: Number.isFinite(readAllAt) ? readAllAt : 0 };
}

export async function getInbox(redis: Redis, userId: string, now: number = Date.now()) {
  const [campaigns, state] = await Promise.all([visibleCampaigns(redis, userId, now), readState(redis, userId)]);
  return buildInbox(campaigns, state);
}

/** Marks one campaign read. False when it is not one of the campaigns this member may see (nothing is stored then). */
export async function markRead(redis: Redis, userId: string, id: string, now: number = Date.now()): Promise<boolean> {
  if (!isCampaignId(id)) return false;
  const visible = await visibleCampaigns(redis, userId, now);
  if (!visible.some((c) => c.id === id)) return false;
  await redis.sadd(readSetKey(userId), id);
  await redis.expire(readSetKey(userId), READ_SET_TTL_SEC);
  return true;
}

/**
 * "Mark all as read" (MARK-DISPLAYED-v2): marks EXACTLY the notifications whose ids the page sends (the ones on the member's screen), and only
 * those that are in this member's CURRENTLY visible inbox (audience, channel and retention checked again here, on the server). An id that is
 * not visible to this member is ignored and stores nothing; a notification that arrived after the page loaded is never in the list, so it stays
 * unread even if it shares the same timestamp as a displayed one. Returns how many were marked. Only this member's own read set changes.
 */
export async function markAllRead(redis: Redis, userId: string, ids: readonly string[], now: number = Date.now()): Promise<number> {
  const wanted = new Set(ids.filter(isCampaignId));
  if (!wanted.size) return 0;
  const [visible, state] = await Promise.all([visibleCampaigns(redis, userId, now), readState(redis, userId)]);
  const targets = visible.filter((c) => wanted.has(c.id) && !state.readIds.has(c.id) && c.createdAt > state.readAllAt).map((c) => c.id);
  if (!targets.length) return 0;
  await redis.sadd(readSetKey(userId), targets[0], ...targets.slice(1));
  await redis.expire(readSetKey(userId), READ_SET_TTL_SEC);
  return targets.length;
}
