// NOTIFY-CENTER-v2: server side of the bell's single request. It reads the SAME sources as /api/me/new-videos and /api/me/dca-due
// (those routes are unchanged and still used by the video library marker and the Investor banner) and adds the unread Notification
// Center count. Read-only: it never marks anything seen, never records a DCA purchase, never sends anything.
// Each part fails soft on its own (count 0), exactly like the routes it mirrors, so one broken source never hides the others.
import type { Redis } from "@upstash/redis";
import { isNewVideo } from "@/lib/videos";
import { loadPublished } from "@/lib/videoStore";
import { investorKey } from "@/lib/investor/atomic";
import { parseDoc } from "@/lib/investor/model";
import { dueDcaDetails, utcToday } from "@/lib/investor/dcaDue";
import { getInbox } from "@/lib/notificationInbox";
import type { BellSummary } from "@/lib/bellSummary";

/** Same key app/api/me/new-videos/route.ts writes when a member opens the video library. */
export const videosSeenKey = (userId: string) => `user:${userId}:videos-seen`;

async function newVideos(redis: Redis, userId: string): Promise<BellSummary["videos"]> {
  try {
    const seen = Number(await redis.get(videosSeenKey(userId))) || 0;
    const fresh = (await loadPublished())
      .filter((v) => isNewVideo(v) && (v.publishedAt ?? 0) > seen)
      .sort((a, b) => (b.publishedAt ?? 0) - (a.publishedAt ?? 0));
    return { count: fresh.length, latestId: fresh[0]?.id ?? null };
  } catch (err) {
    console.error("bell: new videos failed", err);
    return { count: 0, latestId: null };
  }
}

async function dcaDue(redis: Redis, userId: string): Promise<number> {
  try {
    const stored = await redis.get<unknown>(investorKey(userId));
    const parsed = stored ? parseDoc(stored) : null;
    return parsed && parsed.ok ? dueDcaDetails(parsed.doc, utcToday()).length : 0;
  } catch (err) {
    console.error("bell: dca due failed", err);
    return 0;
  }
}

async function unread(redis: Redis, userId: string, now: number): Promise<number> {
  try {
    return (await getInbox(redis, userId, now)).unread;
  } catch (err) {
    console.error("bell: unread notifications failed", err);
    return 0;
  }
}

export async function getBellSummary(redis: Redis, userId: string, now: number = Date.now()): Promise<BellSummary> {
  const [videos, dca, unreadCount] = await Promise.all([newVideos(redis, userId), dcaDue(redis, userId), unread(redis, userId, now)]);
  return { videos, dca: { count: dca }, unread: unreadCount };
}
