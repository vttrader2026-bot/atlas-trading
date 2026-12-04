// ANNOUNCE-v1: the announcement list, kept in Redis as one small JSON value. Never touches the annual offer's keys.
//  - Key missing  -> the built-in Year-End offer (so it works on first deploy and the owner can edit or disable it).
//  - Key present  -> exactly what the owner saved (an empty list means "no announcements").
//  - Any read problem -> null (the public endpoint then shows nothing: fails closed).
import { getRedis } from "@/lib/redis";
import { defaultAnnouncements, validateList, type Announcement } from "@/lib/announcements";

export const ANNOUNCEMENTS_KEY = "announcements:v1";

export async function readAnnouncements(now: number = Date.now()): Promise<{ list: Announcement[]; stored: boolean } | null> {
  const redis = getRedis();
  if (!redis) return null;
  try {
    const raw = await redis.get<unknown>(ANNOUNCEMENTS_KEY);
    if (raw === null || raw === undefined) return { list: defaultAnnouncements(now), stored: false };
    const parsed = typeof raw === "string" ? JSON.parse(raw) : raw;
    const v = validateList(parsed, now);
    return v.ok ? { list: v.value, stored: true } : null;
  } catch (err) {
    console.error("announcements: could not read the list", err);
    return null;
  }
}

export async function writeAnnouncements(list: Announcement[]): Promise<boolean> {
  const redis = getRedis();
  if (!redis) return false;
  try {
    await redis.set(ANNOUNCEMENTS_KEY, JSON.stringify(list));
    return true;
  } catch (err) {
    console.error("announcements: could not save the list", err);
    return false;
  }
}
