// BSTOCKS-FRESHNESS-v1: pure rules for the bStocks status bar. Four separate questions, never mixed:
//   1. connection health  (is the shared live socket delivering?)
//   2. price freshness    (when did prices last arrive?)
//   3. list freshness     (how old is the official bStocks list?)
//   4. inactive tokens    (Binance's own 24h statistics show no trades)
// plus an APPROXIMATE US regular-session clock. A quiet or closed market is never a connection failure, and nothing here claims to
// know whether the US market (or Binance's bStocks trading) is open: it is a hint, with its limits stated in the copy.
import type { StreamStatus } from "@/lib/binanceStream";

export type ConnectionState = "live" | "reconnecting" | "no-updates" | "offline";

/** A socket that says "open" but sends nothing for this long is treated as reconnecting (Binance pushes about once a second). */
export const SILENT_MS = 10_000;
/** No data of any kind for this long, or this many failed reconnects, means offline. */
export const OFFLINE_AFTER_MS = 60_000;
export const OFFLINE_ATTEMPTS = 5;
/** An official list older than this (without the server saying "stale") is shown as old. The server refreshes hourly. */
export const LIST_OLD_MS = 2 * 60 * 60 * 1000;

export const lastPriceAt = (s: Pick<StreamStatus, "lastMessageAt" | "lastRestAt">): number | null => {
  const t = Math.max(s.lastMessageAt, s.lastRestAt);
  return t > 0 ? t : null;
};

export function connectionState(s: StreamStatus, now: number, online = true): ConnectionState {
  if (!online) return "offline";
  const last = lastPriceAt(s);
  const sinceAny = last === null ? 0 : now - last; // no data yet is "not heard yet", not "silent for a long time"
  const longSilence = last !== null && sinceAny > OFFLINE_AFTER_MS;
  if (s.socket === "open") {
    if (s.lastMessageAt > 0 && now - s.lastMessageAt <= SILENT_MS) return "live";
    if (longSilence) return "offline";
    // Open but silent: the stream watchdog will replace the socket. Until the first frame has had SILENT_MS to arrive it is still connecting;
    // after that, say plainly that the connection is up but no ticker updates are coming (never "live").
    const quietFor = s.openedAt > 0 ? now - Math.max(s.openedAt, s.lastMessageAt) : 0;
    return quietFor > SILENT_MS ? "no-updates" : "reconnecting";
  }
  if (s.attempt >= OFFLINE_ATTEMPTS || longSilence) return "offline";
  // First connect, nothing has failed yet: prices fresh from REST count as live, otherwise we are still connecting.
  if (!s.everOpened && s.attempt === 0 && last !== null && sinceAny <= SILENT_MS) return "live";
  return "reconnecting";
}

export type AgeUnit = "now" | "sec" | "min" | "hour" | "day";
export function ageParts(ms: number): { unit: AgeUnit; n: number } {
  const s = Math.max(0, Math.floor(ms / 1000));
  if (s < 5) return { unit: "now", n: 0 };
  if (s < 60) return { unit: "sec", n: s };
  if (s < 3600) return { unit: "min", n: Math.floor(s / 60) };
  if (s < 86_400) return { unit: "hour", n: Math.floor(s / 3600) };
  return { unit: "day", n: Math.floor(s / 86_400) };
}

export type PriceFreshness = { at: number | null; level: "unknown" | "fresh" | "delayed" };
/** "delayed" is about the price feed only. It says nothing about the list or about quiet markets. */
export function priceFreshness(s: Pick<StreamStatus, "lastMessageAt" | "lastRestAt">, now: number): PriceFreshness {
  const at = lastPriceAt(s);
  if (at === null) return { at, level: "unknown" };
  return { at, level: now - at > SILENT_MS ? "delayed" : "fresh" };
}

export type ListFreshness = { at: number | null; level: "unknown" | "fresh" | "old" | "stale" };
/** "stale" = the server could not reach Binance and served its last good list. "old" = merely a long time since it was updated. */
export function listFreshness(updatedAt: number | null | undefined, stale: boolean, now: number): ListFreshness {
  const at = typeof updatedAt === "number" && Number.isFinite(updatedAt) && updatedAt > 0 ? updatedAt : null;
  if (stale) return { at, level: "stale" };
  if (at === null) return { at, level: "unknown" };
  return { at, level: now - at > LIST_OLD_MS ? "old" : "fresh" };
}

export type InactiveReason = "no-volume" | "no-trades";
/**
 * From Binance's own 24h statistics only: a zero 24h volume or a zero 24h trade count. Unknown values are never treated as zero, and a
 * token with no price at all is a different state ("No live price"), not an inactive one.
 */
export function inactiveReason(volume: number | null, trades: number | null | undefined, hasPrice: boolean): InactiveReason | null {
  if (!hasPrice) return null;
  if (typeof volume === "number" && Number.isFinite(volume) && volume === 0) return "no-volume";
  if (typeof trades === "number" && Number.isFinite(trades) && trades === 0) return "no-trades";
  return null;
}

export const SESSION_OPEN_MIN = 9 * 60 + 30;
export const SESSION_CLOSE_MIN = 16 * 60;
export type UsSession = {
  /** Inside Mon-Fri 09:30-16:00 America/New_York. Approximate: holidays and early closes are NOT considered. */
  inRegularHours: boolean;
  weekend: boolean;
  /** "HH:MM" in New York time. */
  etTime: string;
};

/** Approximate US regular-session clock. Uses Intl with the America/New_York zone, so daylight saving is handled by the platform. */
export function usSession(now: number): UsSession {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: "America/New_York", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(new Date(now));
  const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "";
  const weekday = get("weekday");
  const hour = Number(get("hour")) % 24;
  const minute = Number(get("minute"));
  const minutes = hour * 60 + minute;
  const weekend = weekday === "Sat" || weekday === "Sun";
  return {
    inRegularHours: !weekend && minutes >= SESSION_OPEN_MIN && minutes < SESSION_CLOSE_MIN,
    weekend,
    etTime: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}
