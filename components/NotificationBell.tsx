"use client";

// Header bell. It always opens the notification inbox (/notifications). The badge is ONE number made of three things the member can act on:
//  - unread Notification Center messages (NOTIFY-CENTER-v2),
//  - videos published since the member last opened the video library (NEW-VIDEOS-v1; visiting any /videos page marks them seen),
//  - scheduled DCA purchases that are due (DCA-DUE-v1; they are NOT cleared by opening a page: a reminder stays until the purchase is
//    recorded, and the bell never records a purchase).
// All three come from ONE request, /api/me/bell, shared through lib/bellSummary.ts so the inbox page never asks twice. It refreshes on
// navigation, when the tab becomes visible again (reusing an answer that is under 10 seconds old) and after the inbox changes read state.
// There is no timer: nothing polls. The inbox lists the videos and DCA items too, so none of the old reminders is lost.
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/i18n";
import { CHROME } from "@/components/videos/chrome";
import { EMPTY_BELL, NOTIFICATIONS_CHANGED_EVENT, fetchBellSummary, type BellSummary } from "@/lib/bellSummary";
import { NOTIF_TEXT } from "@/lib/notificationStrings";

export const INBOX_HREF = "/notifications";
const FOCUS_REUSE_MS = 10_000;

export default function NotificationBell() {
  const pathname = usePathname() ?? "";
  const [summary, setSummary] = useState<BellSummary>(EMPTY_BELL);
  const inVideos = pathname === "/videos" || pathname.startsWith("/videos/");

  // On every navigation (and on first load): one request. Inside the video library the member's "seen" marker is set first.
  useEffect(() => {
    let off = false;
    (async () => {
      if (inVideos) {
        try {
          await fetch("/api/me/new-videos", { method: "POST" });
        } catch {
          /* the count is simply not cleared this time */
        }
      }
      const s = await fetchBellSummary({ fresh: inVideos });
      if (!off && s) setSummary(s);
    })();
    return () => { off = true; };
  }, [pathname, inVideos]);

  // Coming back to the tab, or the inbox changing read state: refresh once. Never on a timer.
  useEffect(() => {
    let off = false;
    const apply = (s: BellSummary | null) => { if (!off && s) setSummary(s); };
    const onVisible = () => { if (document.visibilityState === "visible") void fetchBellSummary({ maxAgeMs: FOCUS_REUSE_MS }).then(apply); };
    const onChanged = () => { void fetchBellSummary({ fresh: true }).then(apply); };
    window.addEventListener("focus", onVisible);
    document.addEventListener("visibilitychange", onVisible);
    window.addEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    return () => {
      off = true;
      window.removeEventListener("focus", onVisible);
      document.removeEventListener("visibilitychange", onVisible);
      window.removeEventListener(NOTIFICATIONS_CHANGED_EVENT, onChanged);
    };
  }, []);

  const videos = inVideos ? EMPTY_BELL.videos : summary.videos; // inside the library they count as seen
  return <NotificationBellView count={videos.count} latestId={videos.latestId} dueCount={summary.dca.count} unread={summary.unread} />;
}

/** The bell itself (separate from the fetching so it can be rendered and tested on its own). `count` = new videos. */
export function NotificationBellView({ count: n, dueCount = 0, unread = 0 }: { count: number; latestId?: string | null; dueCount?: number; unread?: number }) {
  const { t, lang } = useLanguage();
  const total = n + dueCount + unread;
  const unreadLabel = unread > 0 ? (unread === 1 ? NOTIF_TEXT.unreadOne[lang] : NOTIF_TEXT.unreadMany[lang].replace("{n}", String(unread))) : "";
  const videoLabel = n > 0 ? (n === 1 ? CHROME.bellOne[lang] : CHROME.bellMany[lang].replace("{n}", String(n))) : "";
  const dueLabel = dueCount > 0 ? (dueCount === 1 ? CHROME.bellDueOne[lang] : CHROME.bellDueMany[lang].replace("{n}", String(dueCount))) : "";
  const parts = [unreadLabel, videoLabel, dueLabel].filter(Boolean);
  const label = parts.length ? parts.join(" · ") : t("nav.notifications");
  return (
    <Link
      href={INBOX_HREF}
      aria-label={label}
      title={label}
      data-notification-bell
      data-new-videos={n > 0 ? n : undefined}
      data-dca-due={dueCount > 0 ? dueCount : undefined}
      data-unread-notifications={unread > 0 ? unread : undefined}
      className="relative flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border border-gold/40 bg-gold/15 text-gold transition-colors hover:border-gold hover:bg-gold/25 focus-visible:outline-2 focus-visible:outline-gold"
    >
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Z" />
        <path d="M10 19a2 2 0 0 0 4 0" />
      </svg>
      {total > 0 && (
        <span aria-hidden="true" className="absolute -end-1.5 -top-1.5 flex h-5 min-w-5 items-center justify-center rounded-full border-2 border-bg bg-bear px-1 text-[11px] font-bold leading-none text-white">
          {total > 9 ? "9+" : total}
        </span>
      )}
    </Link>
  );
}
