// NOTIFY-CENTER-v2: the bell's ONE request (/api/me/bell) and the helper every client component uses to read it, so the bell and the
// inbox page never ask twice for the same thing:
//  - a request already in flight is shared by everyone who asks (the bell and the inbox page mount on the same navigation),
//  - `maxAgeMs` lets a focus / tab-visible event reuse a very recent answer instead of asking again,
//  - after the member changes something (marks read) `fresh: true` waits for any older request and asks again,
//  - there is no timer anywhere: nothing polls.
export type BellSummary = {
  /** Published videos that went live since the member last opened the video library (NEW-VIDEOS-v1). */
  videos: { count: number; latestId: string | null };
  /** Scheduled DCA purchases that are due and not recorded yet (DCA-DUE-v1). */
  dca: { count: number };
  /** Unread Notification Center campaigns. */
  unread: number;
};

export const EMPTY_BELL: BellSummary = { videos: { count: 0, latestId: null }, dca: { count: 0 }, unread: 0 };
export const NOTIFICATIONS_CHANGED_EVENT = "atlas:notifications-changed";

const count = (v: unknown): number => (typeof v === "number" && Number.isFinite(v) && v > 0 ? Math.floor(v) : 0);

export function normalizeBellSummary(raw: unknown): BellSummary {
  const o = (raw && typeof raw === "object" ? raw : {}) as Record<string, unknown>;
  const v = (o.videos && typeof o.videos === "object" ? o.videos : {}) as Record<string, unknown>;
  const d = (o.dca && typeof o.dca === "object" ? o.dca : {}) as Record<string, unknown>;
  return { videos: { count: count(v.count), latestId: typeof v.latestId === "string" ? v.latestId : null }, dca: { count: count(d.count) }, unread: count(o.unread) };
}

let inflight: Promise<BellSummary | null> | null = null;
let cache: { at: number; value: BellSummary } | null = null;

async function load(): Promise<BellSummary | null> {
  try {
    const res = await fetch("/api/me/bell", { cache: "no-store" });
    if (!res.ok) return null;
    const value = normalizeBellSummary(await res.json());
    cache = { at: Date.now(), value };
    return value;
  } catch {
    return null; // the bell simply shows no indicator
  }
}

export async function fetchBellSummary(opts: { maxAgeMs?: number; fresh?: boolean } = {}): Promise<BellSummary | null> {
  if (opts.fresh) {
    if (inflight) await inflight.catch(() => null);
  } else {
    if (opts.maxAgeMs && cache && Date.now() - cache.at < opts.maxAgeMs) return cache.value;
    if (inflight) return inflight;
  }
  const p = load().finally(() => { if (inflight === p) inflight = null; });
  inflight = p;
  return p;
}

/** Called by the inbox after it changes read state: the bell refetches (once) and nothing else does. */
export function announceNotificationsChanged(): void {
  cache = null;
  if (typeof window !== "undefined") window.dispatchEvent(new Event(NOTIFICATIONS_CHANGED_EVENT));
}

/** Test helper: forget everything held in memory. */
export function resetBellSummaryForTests(): void {
  inflight = null;
  cache = null;
}
