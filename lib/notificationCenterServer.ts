// NOTIFY-CENTER-v2: admin-side sending. Used only by app/api/admin/notifications (owner-gated there).
//  - createCampaign: idempotent. A client "send id" (one per Send click) and a hash of the content each take a once-only lock, so a
//    double click, a retry, a second tab or an identical resend can never create a second campaign.
//  - runPush: walks the existing `push:users` set (same source as every other broadcast) in resumable batches. A per-(campaign, member)
//    once-only key means a resume, an overlapping run or a Redis SSCAN repeat can never push the same member twice.
//  - Delivery guard (per campaign + member): a short LEASE is taken before sending (so two overlapping runs can never both send), and it
//    becomes a permanent "done" mark only once a device accepted the push. If sending throws, or the member has subscriptions but no
//    device accepted, the guard is released and the member goes into a retry set that every resume works through.
//  - IN-FLIGHT-v1 (termination safety): before anything is sent to a member, a durable "a send may be in progress" record is written
//    (`notif:pushinflight:{id}`), and it is removed only once the outcome is KNOWN (accepted -> "done", rejected -> guard freed, timed out ->
//    "uncertain"). A function that is killed after a device accepted the push but before "done" was saved leaves exactly this record behind.
//    When its lease later expires, the member is treated as UNCERTAIN (never retried), not as "free to send again". While the lease is still
//    alive the member is DEFERRED (the campaign stays "sending", so the owner can continue it and it can never get stuck: a lease lasts at most
//    PUSH_LEASE_SEC).
//  - One run at a time per campaign (a Redis lock), so concurrent resume requests cannot both update or push the same campaign.
//  - Time safety (PUSH-RELIABILITY-v1): every device send has a real timeout, every member has a hard deadline, and a chunk of members is only
//    started when enough of the run budget is left, so one hung endpoint can neither block the campaign nor push the request past maxDuration.
//    Members read from the scan but not reached in time are DEFERRED (persisted) and handled first on the next run. A send that timed out or
//    lost its connection may have been delivered: it is recorded as UNCERTAIN and never retried automatically.
//  - Unverified plans (Clerk unreachable) are not "skipped": the member goes to a retry set and is tried again on the next run.
//  - Push respects the member's own switches (lib/notificationCenter.ts pushAllowed) and the campaign audience (audienceMatches).
import { createHash } from "crypto";
import type { Redis } from "@upstash/redis";
import { normalizePrefs } from "@/lib/notificationPrefs";
import { PUSH_USERS_KEY, sendToUserDetailed, vapidStatus } from "@/lib/push";
import {
  CAMPAIGN_TTL_SEC, HISTORY_MAX, audienceDecision, contentFingerprint, isCampaignId, localize, needsEntitlements, pushAllowed, usesPush,
  type NotificationDraft, type StoredCampaign,
} from "@/lib/notificationCenter";
import { HISTORY_KEY, campaignKey, invalidateInboxCache, loadCampaign, resolveViewer } from "@/lib/notificationInbox";

export const sendLockKey = (sendId: string) => `notif:send:${sendId}`;
export const dupeLockKey = (hash: string) => `notif:dupe:${hash}`;
export const pushedKey = (campaignId: string, userId: string) => `notif:pushed:${campaignId}:${userId}`;
export const SEND_LOCK_TTL_SEC = 24 * 60 * 60;
export const DUPE_LOCK_TTL_SEC = 10 * 60;
export const PUSH_BUDGET_MS = 40_000;
/**
 * Time rules (milliseconds). A chunk of members is started only when more than `chunkMarginMs` of the run budget is left, and a chunk
 * can last at most `memberDeadlineMs` (+ a few Redis calls), so a run ends inside PUSH_BUDGET_MS and well inside the route's 60 s.
 * Exposed (mutable) only so tests can shrink them.
 */
export const TIMING = { sendTimeoutMs: 8_000, memberDeadlineMs: 12_000, chunkMarginMs: 14_000, recordTimeoutMs: 2_000 };
/** A member is tried at most this many times (failed or unverified), then given up and counted. */
export const MAX_PUSH_ATTEMPTS = 5;
/** After this many consecutive unverifiable plans without one verified answer, Clerk is treated as down for the rest of the run. */
export const CLERK_DOWN_STREAK = 8;
const CHUNK = 20;
/** How long a member's in-flight send is protected from a second sender (a crashed run frees it after this). */
export const PUSH_LEASE_SEC = 15 * 60;
/** Longest a single runPush may hold the campaign lock; it is released as soon as the run ends. */
export const RUN_LOCK_TTL_SEC = 90;
export const runLockKey = (campaignId: string) => `notif:runlock:${campaignId}`;
export const uncertainKey = (campaignId: string) => `notif:pushuncertain:${campaignId}`;
/** Members a send was STARTED for whose outcome is not yet known (see IN-FLIGHT-v1 above). Emptied as outcomes become known. */
export const inflightKey = (campaignId: string) => `notif:pushinflight:${campaignId}`;
/** At most this many in-flight records are reconciled at the start of one run (the rest wait for the next run). */
const RECONCILE_MAX = 200;
/** Atomic compare-and-delete: removes the lock only if it still holds OUR token (a lock that expired and was re-taken is never touched). */
export const RELEASE_LOCK_SCRIPT = 'if redis.call("get", KEYS[1]) == ARGV[1] then return redis.call("del", KEYS[1]) else return 0 end';
export const failedKey = (campaignId: string) => `notif:pushfail:${campaignId}`;
export const unverifiedKey = (campaignId: string) => `notif:pushunver:${campaignId}`;
export const deferredKey = (campaignId: string) => `notif:pushqueue:${campaignId}`;
export const triesKey = (campaignId: string) => `notif:pushtries:${campaignId}`;
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

export type CreateResult =
  | { ok: true; campaign: StoredCampaign }
  | { ok: false; status: 409 | 503; error: string; campaignId?: string };

/**
 * Creates the campaign exactly once. `audit` must return true only when the audit entry was written: without a record nothing is sent.
 * Locks are released again when nothing was stored, so a failed attempt can be retried; once the campaign exists they stay.
 */
export async function createCampaign(redis: Redis, draft: NotificationDraft, sendId: string, audit: (campaignId: string) => Promise<boolean>, now: number = Date.now()): Promise<CreateResult> {
  const sendLock = sendLockKey(sendId);
  if (!(await redis.set(sendLock, "pending", { nx: true, ex: SEND_LOCK_TTL_SEC }))) {
    const prior = await redis.get<string>(sendLock);
    return { ok: false, status: 409, error: "This notification was already sent. Check the history.", campaignId: isCampaignId(prior) ? prior : undefined };
  }
  const dupeLock = dupeLockKey(sha(contentFingerprint(draft)));
  const release = async () => { await Promise.allSettled([redis.del(sendLock), redis.del(dupeLock)]); };
  if (!(await redis.set(dupeLock, "pending", { nx: true, ex: DUPE_LOCK_TTL_SEC }))) {
    await Promise.allSettled([redis.del(sendLock)]);
    return { ok: false, status: 409, error: "An identical notification was sent in the last 10 minutes. Wait, or change the content." };
  }
  const id = crypto.randomUUID();
  try {
    if (!(await audit(id))) {
      await release();
      return { ok: false, status: 503, error: "Audit logging failed. Nothing was sent; please retry." };
    }
    const campaign: StoredCampaign = {
      ...draft, id, createdAt: now, status: usesPush(draft) ? "sending" : "sent",
      pushCursor: "0", pushProcessed: 0, pushUsersReached: 0, pushDevices: 0, pushSkipped: 0, pushScanDone: !usesPush(draft), pushFailed: 0, pushUncertain: 0, pushUnverified: 0, pushDeferred: 0, pushGivenUp: 0, pushUnresolved: 0,
    };
    await redis.set(campaignKey(id), campaign, { ex: CAMPAIGN_TTL_SEC });
    await redis.lpush(HISTORY_KEY, id);
    await redis.ltrim(HISTORY_KEY, 0, HISTORY_MAX - 1);
    invalidateInboxCache(); // INBOX-READS-v1: this instance's next inbox read sees the new campaign at once
    await Promise.allSettled([redis.set(sendLock, id, { ex: SEND_LOCK_TTL_SEC }), redis.set(dupeLock, id, { ex: DUPE_LOCK_TTL_SEC })]);
    return { ok: true, campaign };
  } catch (err) {
    await release();
    throw err;
  }
}

/** "inflight": another (possibly dead) run holds this member's lease and its outcome is unknown yet: not retried, not lost, handled again on a later run. */
type Outcome = "already" | "reached" | "skipped" | "failed" | "unverified" | "uncertain" | "inflight";
/** `uncertain` on "reached": a device accepted the push but the permanent marker could not be saved. kind "uncertain": the send may or may not have been delivered. */
type UserOutcome = { kind: Outcome; devices: number; uncertain?: boolean };
type RunCtx = { checkUncertain: boolean; unverifiedStreak: number; clerkDown: boolean; hasInflight: boolean; inflightSeen: Set<string>; pending: Promise<void>[]; undurable: number };
type Phase = "pre" | "send" | "post";
type MemberState = { phase: Phase; cancelled: boolean; timedOut: boolean; devices: number };

/** Resolves with the promise's value, or `undefined` if it fails or takes longer than `ms`: a hung Redis call can never hold the caller. */
const bounded = <T,>(p: Promise<T>, ms: number): Promise<T | undefined> =>
  new Promise((resolve) => {
    const t = setTimeout(() => resolve(undefined), ms);
    p.then((v) => { clearTimeout(t); resolve(v); }, () => { clearTimeout(t); resolve(undefined); });
  });

/**
 * Records that a member's delivery state is UNCERTAIN (the push may have been delivered, or was accepted but could not be marked).
 * The guard stays (never released) and the member goes into the uncertain set; they are never retried automatically. Never throws.
 * Returns true only when a DURABLE marker was saved (the uncertain set OR the guard set to "uncertain"). When it returns false neither write
 * landed, and the caller MUST keep the member's in-flight record: that record is then the only thing still protecting the member.
 */
async function recordUncertain(redis: Redis, campaignId: string, userId: string, guard: string, why: string, ctx?: RunCtx): Promise<boolean> {
  const ms = TIMING.recordTimeoutMs;
  // Background use (the member deadline): the run registers this write so it can wait for it (bounded) before it decides the campaign's status,
  // and the in-flight record is released here, but only once an uncertainty marker is really saved.
  let finished: () => void = () => undefined;
  if (ctx) ctx.pending.push(new Promise<void>((r) => { finished = r; }));
  try {
    return await recordUncertainWrites(redis, campaignId, userId, guard, why, ms, ctx);
  } finally {
    finished();
  }
}

async function recordUncertainWrites(redis: Redis, campaignId: string, userId: string, guard: string, why: string, ms: number, ctx?: RunCtx): Promise<boolean> {
  // Each write is individually bounded, so a hung Redis cannot keep this (or anything waiting for it) alive for more than `ms`.
  const [a, b] = await Promise.all([bounded(redis.sadd(uncertainKey(campaignId), userId), ms), bounded(redis.set(guard, "uncertain", { ex: CAMPAIGN_TTL_SEC }), ms)]);
  await bounded(redis.expire(uncertainKey(campaignId), CAMPAIGN_TTL_SEC), ms);
  console.error(
    `notifications: UNCERTAIN delivery for campaign ${campaignId}, member ${userId}: ${why} ` +
      `(uncertain set: ${a === undefined ? "not saved" : "saved"}, guard: ${b === undefined ? "not saved" : "saved"}). It will not be retried automatically.`,
  );
  const durable = a !== undefined || b !== undefined;
  if (ctx && durable) await bounded(redis.srem(inflightKey(campaignId), userId), ms);
  if (ctx && !durable) ctx.undurable++; // the deadline already counted this member as uncertain; it is counted when it is really recorded instead
  return durable;
}

/**
 * A device accepted the push, so from now on this member must NEVER be sent this campaign again. Try to save the permanent mark (twice).
 * If Redis keeps refusing, the delivery state is UNCERTAIN (see recordUncertain). Never throws.
 * Returns "done" (permanent mark saved), "uncertain" (a durable uncertainty marker saved instead) or "unprotected" (NOTHING durable could be
 * written: the caller must keep the in-flight record and must not treat the member as resolved).
 */
type Protection = "done" | "uncertain" | "unprotected";
async function recordDelivered(redis: Redis, campaignId: string, userId: string, guard: string): Promise<Protection> {
  for (let attempt = 0; attempt < 2; attempt++) {
    try {
      await redis.set(guard, "done", { ex: CAMPAIGN_TTL_SEC });
      return "done";
    } catch { /* try once more */ }
  }
  return (await recordUncertain(redis, campaignId, userId, guard, 'the push was accepted but the "done" marker could not be saved')) ? "uncertain" : "unprotected";
}

/**
 * Ends an attempt that is CONFIRMED to have delivered nothing (every device rejected it, or it was cancelled before sending): the in-flight
 * record is removed FIRST, then the member is freed for a retry. If the record cannot be removed the guard is deliberately kept, so the member
 * can only ever end up "uncertain" later, never sent twice. Never throws.
 */
async function freeMember(redis: Redis, campaignId: string, userId: string, guard: string): Promise<void> {
  let removed = false;
  for (let attempt = 0; attempt < 2 && !removed; attempt++) {
    try { await redis.srem(inflightKey(campaignId), userId); removed = true; } catch { /* try once more */ }
  }
  if (!removed) return;
  try { await redis.del(guard); } catch { /* the lease expires by itself and nothing was sent, so the member is retryable then */ }
}

/**
 * Marks a member whose lease expired while a send was in progress as UNCERTAIN. `durable` is true only when the uncertain set OR the guard was
 * really written; only then may the caller remove the in-flight record. `fresh` is true when this is the first record of it (so it is counted once).
 * Never throws.
 */
async function convertExpiredToUncertain(redis: Redis, campaignId: string, userId: string): Promise<{ durable: boolean; fresh: boolean }> {
  const ms = TIMING.recordTimeoutMs;
  const [added, guardSaved] = await Promise.all([
    bounded(redis.sadd(uncertainKey(campaignId), userId), ms),
    bounded(redis.set(pushedKey(campaignId, userId), "uncertain", { ex: CAMPAIGN_TTL_SEC }), ms),
  ]);
  await bounded(redis.expire(uncertainKey(campaignId), CAMPAIGN_TTL_SEC), ms);
  const durable = added !== undefined || guardSaved !== undefined;
  console.error(
    `notifications: UNCERTAIN delivery for campaign ${campaignId}, member ${userId}: an earlier run started sending and never reported back (it may have been killed after the push was accepted). ` +
      `${durable ? "It will not be retried automatically." : "NOTHING could be saved: the in-flight record is kept and this is tried again on the next run; the member is still protected from a second push."}`,
  );
  return { durable, fresh: durable && (added === undefined ? true : Number(added) === 1) };
}

/** Start of a run: every member whose in-flight lease has EXPIRED becomes uncertain (never retried); finished ones are tidied; live leases wait. Returns how many became uncertain. */
async function reconcileInflight(redis: Redis, campaignId: string): Promise<number> {
  let converted = 0;
  try {
    const key = inflightKey(campaignId);
    const ids = (await members(redis, key)).slice(0, RECONCILE_MAX);
    for (const u of ids) {
      const v = await redis.get<string>(pushedKey(campaignId, u));
      if (v === "done") await redis.srem(key, u);
      else if (v === "uncertain") {
        // The guard already protects the member. Restore the uncertain set entry AND its expiry (a set re-created here would otherwise have no TTL);
        // the expiry write is bounded, so a hung Redis cannot hold the run, and its failure never weakens the protection (the guard stays).
        await redis.sadd(uncertainKey(campaignId), u);
        await bounded(redis.expire(uncertainKey(campaignId), CAMPAIGN_TTL_SEC), TIMING.recordTimeoutMs);
        await redis.srem(key, u);
      }
      else if (v === null || v === undefined) {
        const r = await convertExpiredToUncertain(redis, campaignId, u);
        if (r.fresh) converted++;
        if (r.durable) await redis.srem(key, u); // never removed while the uncertainty is not durably protected: it stays unresolved (and visible)
      }
      // anything else ("lease"): a send is still within its lease; leave it for a later run
    }
  } catch (err) {
    console.error("notifications: could not reconcile in-flight sends", err);
  }
  return converted;
}

async function memberWork(redis: Redis, c: StoredCampaign, userId: string, ctx: RunCtx, state: MemberState): Promise<UserOutcome> {
  const guard = pushedKey(c.id, userId);
  let leased = false;
  try {
    const prefs = normalizePrefs(await redis.get(`user:${userId}:prefs`));
    if (!pushAllowed(c, prefs)) return { kind: "skipped", devices: 0 };
    if (c.audience !== "all") {
      // Clerk is treated as down after a streak of unverifiable plans: the rest of this run does not hammer it.
      if (ctx.clerkDown && needsEntitlements(c.audience)) return { kind: "unverified", devices: 0 };
      const decision = audienceDecision(c.audience, await resolveViewer(redis, userId, [c.audience]));
      if (needsEntitlements(c.audience)) {
        if (decision === "unverified") { if (++ctx.unverifiedStreak >= CLERK_DOWN_STREAK) ctx.clerkDown = true; } else ctx.unverifiedStreak = 0;
      }
      if (decision === "unverified") return { kind: "unverified", devices: 0 }; // plan UNKNOWN: retry later, never "skipped"
      if (decision === "mismatch") return { kind: "skipped", devices: 0 }; // CONFIRMED not in the audience
    }
    if (state.cancelled) return { kind: "failed", devices: 0 };
    // A member recorded as uncertain is never sent to again, even if the guard key itself could not be written.
    if (ctx.checkUncertain && Number(await redis.sismember(uncertainKey(c.id), userId)) === 1) return { kind: "already", devices: 0 };
    // A send was STARTED for this member by an earlier run that never reported back: finished -> nothing to do; lease expired -> UNCERTAIN
    // (it may have been accepted before that run died; never retried); lease still alive -> wait (deferred), never lost, never doubled.
    if (ctx.hasInflight && Number(await redis.sismember(inflightKey(c.id), userId)) === 1) {
      const v = await redis.get<string>(guard);
      if (v === "done" || v === "uncertain") return { kind: "already", devices: 0 };
      if (v === null || v === undefined) {
        const r = await convertExpiredToUncertain(redis, c.id, userId);
        if (!r.durable) return { kind: "inflight", devices: 0 }; // nothing durable yet: the in-flight record stays, the member is not retried and not lost
        await bounded(redis.srem(inflightKey(c.id), userId), TIMING.recordTimeoutMs);
        ctx.checkUncertain = true;
        return { kind: r.fresh ? "uncertain" : "already", devices: 0 }; // "already": it was recorded (and counted) as uncertain before
      }
      return { kind: "inflight", devices: 0 };
    }
    // Lease first (once-only NX): a concurrent sender, or a member already delivered ("done"), is refused here.
    if (!(await redis.set(guard, "lease", { nx: true, ex: PUSH_LEASE_SEC }))) {
      const v = await redis.get<string>(guard);
      return { kind: v === "done" || v === "uncertain" ? "already" : "inflight", devices: 0 }; // a live lease: its outcome is not known yet
    }
    leased = true;
    if (state.cancelled) { await Promise.allSettled([redis.del(guard)]); return { kind: "failed", devices: 0 }; } // the member deadline already passed: nothing was sent
    // The durable "a send may be in progress" record is written BEFORE anything is sent; if it cannot be written nothing is sent (see catch).
    await redis.sadd(inflightKey(c.id), userId);
    if (state.cancelled) { await freeMember(redis, c.id, userId, guard); leased = false; return { kind: "failed", devices: 0 }; } // deadline passed meanwhile: nothing was sent
    state.phase = "send";
    const sent = await sendToUserDetailed(
      userId,
      (lang) => ({ title: localize(c.title, lang), body: localize(c.message, lang), url: c.url || "/notifications", tag: `campaign-${c.id}` }),
      undefined,
      { timeoutMs: TIMING.sendTimeoutMs },
    );
    // The member deadline already fired while we waited: the outcome was reported as UNCERTAIN and nothing here may release the guard or retry.
    if (state.timedOut) return { kind: "uncertain", devices: 0 };
    if (sent.delivered > 0) {
      leased = false; // from here on the guard must NEVER be released, whatever happens next
      state.phase = "post";
      state.devices = sent.delivered;
      const protection = await recordDelivered(redis, c.id, userId, guard);
      if (protection === "unprotected") {
        // Accepted by a device, but neither "done" nor any uncertainty marker could be saved. The in-flight record is the only protection left:
        // KEEP it. The member is unresolved (never eligible for another push, never lost); the next run turns it into "uncertain" once Redis answers.
        ctx.hasInflight = true;
        return { kind: "inflight", devices: 0 };
      }
      if (protection === "uncertain") ctx.checkUncertain = true;
      await bounded(redis.srem(inflightKey(c.id), userId), TIMING.recordTimeoutMs); // a durable marker exists; if this fails the next run tidies it
      return { kind: "reached", devices: sent.delivered, uncertain: protection === "uncertain" };
    }
    if (sent.unknown > 0) {
      // A send timed out or lost its connection: it MAY have been delivered. Keep the guard, never retry.
      leased = false;
      const durable = await recordUncertain(redis, c.id, userId, guard, "a device send timed out or lost its connection, so it may have been delivered");
      if (!durable) { ctx.hasInflight = true; return { kind: "inflight", devices: 0 }; } // nothing saved: keep the in-flight record, resolve it on a later run
      await bounded(redis.srem(inflightKey(c.id), userId), TIMING.recordTimeoutMs);
      ctx.checkUncertain = true;
      return { kind: "uncertain", devices: 0 };
    }
    leased = false;
    await freeMember(redis, c.id, userId, guard); // every device answered with an error (or none exists): nothing was delivered, free the member for a retry
    return { kind: sent.devices > 0 ? "failed" : "skipped", devices: 0 };
  } catch (err) {
    console.error("notifications: push to one member failed", err);
    if (leased && state.phase !== "post" && !state.timedOut) await freeMember(redis, c.id, userId, guard); // threw before anything was sent: allow a retry
    return { kind: "failed", devices: 0 };
  }
}

/** One member with a hard deadline: whatever the member's work is doing (a hung Redis, Clerk or push call), the run is never held longer. */
async function pushToUser(redis: Redis, c: StoredCampaign, userId: string, ctx: RunCtx): Promise<UserOutcome> {
  const state: MemberState = { phase: "pre", cancelled: false, timedOut: false, devices: 0 };
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<UserOutcome>((resolve) => {
    timer = setTimeout(() => {
      if (state.phase === "pre") { state.cancelled = true; resolve({ kind: "failed", devices: 0 }); return; } // nothing was sent
      // A send was (or is being) made and we do not know the result: UNCERTAIN, never retried. The deadline resolves IMMEDIATELY; the
      // record of the uncertainty is written in the background (each write bounded), so a hung Redis cannot hold the member past the deadline.
      state.timedOut = true;
      ctx.checkUncertain = true;
      // The in-flight record is released inside recordUncertain, and only if the uncertainty was durably saved; otherwise it stays for the next run.
      void recordUncertain(redis, c.id, userId, pushedKey(c.id, userId), "the member's delivery did not finish before its deadline", ctx).catch(() => undefined);
      resolve(state.phase === "post" ? { kind: "reached", devices: state.devices, uncertain: true } : { kind: "uncertain", devices: 0 });
    }, TIMING.memberDeadlineMs);
  });
  try {
    return await Promise.race([memberWork(redis, c, userId, ctx, state), deadline]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

export type RunResult = { campaign: StoredCampaign; busy: boolean; /** Set when push is not configured: nothing was processed. */ configError?: string };

const members = async (redis: Redis, key: string): Promise<string[]> => ((await redis.smembers<string[]>(key)) ?? []).map(String);

/**
 * Runs (or continues) the push part of a campaign for at most `budgetMs`, saving progress after every batch.
 *  - Refuses to start (returns `configError`, touches no recipient) when VAPID is not configured.
 *  - Only ONE run per campaign can be active: a second caller gets `busy: true` and changes nothing. After the lock is taken the campaign
 *    is re-read, so a request holding an out-of-date copy never rewinds progress.
 *  - Order per run: members deferred by an earlier run, then the scan of `push:users`, then ONE retry pass over members whose delivery
 *    was rejected or whose plan could not be verified.
 *  - Members are processed in chunks, and a chunk starts only if enough budget is left; the rest of a scanned batch is persisted as DEFERRED.
 *  - Status becomes "sent" only when the scan is complete and nothing is deferred, failed or unverified. Uncertain and given-up members are
 *    reported in their own counters; they are never retried automatically.
 */
export async function runPush(redis: Redis, campaign: StoredCampaign, budgetMs: number = PUSH_BUDGET_MS): Promise<RunResult> {
  if (!usesPush(campaign)) return { campaign: campaign.status === "sent" ? campaign : { ...campaign, status: "sent" }, busy: false };
  const vapid = vapidStatus();
  if (!vapid.ok) return { campaign, busy: false, configError: vapid.reason };
  const lock = runLockKey(campaign.id);
  const token = crypto.randomUUID();
  if (!(await redis.set(lock, token, { nx: true, ex: RUN_LOCK_TTL_SEC }))) return { campaign, busy: true };
  try {
    let c = (await loadCampaign(redis, campaign.id)) ?? campaign;
    const started = Date.now();
    const remaining = () => budgetMs - (Date.now() - started);
    const fkey = failedKey(c.id), ukey = unverifiedKey(c.id), dkey = deferredKey(c.id), tkey = triesKey(c.id);
    // Sends an earlier run started but never finished: expired leases become UNCERTAIN now (counted, never retried); live ones wait.
    let inflightCount = Number(await redis.scard(inflightKey(c.id))) || 0; // normally 0: then there is nothing to reconcile and no extra read
    if (inflightCount > 0 && c.status === "sending") {
      const converted = await reconcileInflight(redis, c.id);
      if (converted > 0) {
        c = { ...c, pushUncertain: c.pushUncertain + converted };
        await redis.set(campaignKey(c.id), c, { ex: CAMPAIGN_TTL_SEC });
      }
      inflightCount = Number(await redis.scard(inflightKey(c.id))) || 0;
    }
    const ctx: RunCtx = {
      checkUncertain: (Number(await redis.scard(uncertainKey(c.id))) || 0) > 0, unverifiedStreak: 0, clerkDown: false,
      hasInflight: inflightCount > 0, inflightSeen: new Set<string>(), pending: [], undurable: 0,
    };

    let didWork = false; // the retry pass runs only when nothing else ran first, so a member is never attempted twice in one run
    while (c.status === "sending" && remaining() > TIMING.chunkMarginMs) {
      const deferred = (await members(redis, dkey)).filter((u) => !ctx.inflightSeen.has(u)); // members still waiting on a live lease are not re-tried within this run
      let source: "deferred" | "scan" | "retry";
      let ids: string[];
      let next = c.pushCursor;
      if (deferred.length) { source = "deferred"; ids = deferred.slice(0, 100); }
      else if (!c.pushScanDone) {
        source = "scan";
        const [n, scanned] = await redis.sscan(PUSH_USERS_KEY, c.pushCursor, { count: 100 });
        next = String(n);
        ids = [...new Set(scanned.map(String))];
      } else if (didWork) { break; }
      else { source = "retry"; ids = [...new Set([...(await members(redis, fkey)), ...(await members(redis, ukey))])]; }

      didWork = true;
      let processed = 0, reached = 0, devices = 0, skipped = 0, uncertain = 0, givenUp = 0;
      let done = 0;
      while (done < ids.length && remaining() > TIMING.chunkMarginMs) {
        const chunk = ids.slice(done, done + CHUNK);
        const outcomes = await Promise.all(chunk.map((u) => pushToUser(redis, c, u, ctx)));
        done += chunk.length;
        for (let k = 0; k < outcomes.length; k++) {
          const o = outcomes[k], u = chunk[k];
          if (o.kind === "inflight") {
            // Its lease is still alive (an earlier run may have sent to it): not counted, no attempt used, never lost. It stays DEFERRED, so the
            // campaign stays "sending" and a later run resolves it (accepted -> already, lease expired -> uncertain, freed -> sent normally).
            ctx.inflightSeen.add(u);
            if (source === "scan") await redis.sadd(dkey, u);
            continue;
          }
          if (source !== "retry") processed++; // looked at for the first time
          if (o.kind === "failed" || o.kind === "unverified") {
            const tries = Number(await redis.hincrby(tkey, u, 1)) || 1;
            if (tries >= MAX_PUSH_ATTEMPTS) { givenUp++; await redis.srem(fkey, u); await redis.srem(ukey, u); }
            else if (o.kind === "failed") { await redis.sadd(fkey, u); await redis.srem(ukey, u); }
            else { await redis.sadd(ukey, u); await redis.srem(fkey, u); }
          } else {
            // final for this member (reached, skipped, uncertain) or handled elsewhere (already): drop it from every pending set
            if (source === "retry") { await redis.srem(fkey, u); await redis.srem(ukey, u); }
            if (source === "deferred") await redis.srem(dkey, u);
            if (o.kind === "reached") { reached++; devices += o.devices; if (o.uncertain) uncertain++; }
            else if (o.kind === "uncertain") uncertain++;
            else if (o.kind === "skipped") skipped++;
            // "already": delivered (or in flight) by an earlier run: counted there
          }
          if (source === "deferred" && (o.kind === "failed" || o.kind === "unverified")) await redis.srem(dkey, u); // now tracked by its retry set
        }
      }
      await Promise.allSettled(ctx.pending); // background uncertainty writes (member deadlines) finish, each bounded, before the status is decided
      ctx.pending.length = 0;
      uncertain = Math.max(0, uncertain - ctx.undurable); // members counted at their deadline whose uncertainty could NOT be saved: counted later, once, when it is
      ctx.undurable = 0;
      // Not reached in time: keep them. From a scan they become DEFERRED (the scan cursor moves on); from the deferred/retry sets they simply stay.
      const leftover = ids.slice(done);
      if (source === "scan" && leftover.length) await redis.sadd(dkey, leftover[0], ...leftover.slice(1));
      const [failed, unverified, deferredLeft, unresolved] = await Promise.all([redis.scard(fkey), redis.scard(ukey), redis.scard(dkey), redis.scard(inflightKey(c.id))]).then((r) => r.map((n) => Number(n) || 0));
      await Promise.allSettled([redis.expire(fkey, CAMPAIGN_TTL_SEC), redis.expire(ukey, CAMPAIGN_TTL_SEC), redis.expire(dkey, CAMPAIGN_TTL_SEC), redis.expire(tkey, CAMPAIGN_TTL_SEC), redis.expire(inflightKey(c.id), CAMPAIGN_TTL_SEC)]);
      const scanDone = source === "scan" ? next === "0" : c.pushScanDone;
      c = {
        ...c,
        pushCursor: source === "scan" ? next : c.pushCursor,
        pushScanDone: scanDone,
        pushProcessed: c.pushProcessed + processed,
        pushUsersReached: c.pushUsersReached + reached,
        pushDevices: c.pushDevices + devices,
        pushSkipped: c.pushSkipped + skipped,
        pushFailed: failed,
        pushUnverified: unverified,
        pushDeferred: deferredLeft,
        pushUncertain: c.pushUncertain + uncertain,
        pushGivenUp: c.pushGivenUp + givenUp,
        pushUnresolved: unresolved,
        // A member whose send outcome is not yet durably recorded (or whose lease is still alive) keeps the campaign open: "Continue sending" resolves it.
        status: scanDone && failed === 0 && unverified === 0 && deferredLeft === 0 && unresolved === 0 ? "sent" : "sending",
      };
      await redis.set(campaignKey(c.id), c, { ex: CAMPAIGN_TTL_SEC });
      if (source === "retry") break; // retries happen once per run: failing or unverified members are tried again on the next "Continue sending"
    }
    return { campaign: c, busy: false };
  } finally {
    // Release only our own lock, in ONE atomic step (a lock that expired and was taken by a later run is never deleted).
    try { await redis.eval(RELEASE_LOCK_SCRIPT, [lock], [token]); } catch { /* the lock expires by itself after RUN_LOCK_TTL_SEC */ }
  }
}

/** Loads a campaign that is still "sending" so the owner can continue it. Null when it does not exist, expired, or is finished. */
export async function loadResumable(redis: Redis, id: string): Promise<StoredCampaign | null> {
  const c = await loadCampaign(redis, id);
  return c && c.status === "sending" ? c : null;
}

/** How many members have push subscriptions at all (an upper bound for who a push could reach). */
export async function pushSubscriberCount(redis: Redis): Promise<number> {
  return Number(await redis.scard(PUSH_USERS_KEY)) || 0;
}
