"use client";

// NOTIFY-CENTER-v2: the member's notification inbox (/notifications, signed-in only: lib/privateRoutes.ts + proxy.ts).
//  - The list comes from /api/me/notifications: the SERVER decides which campaigns this member may see; this component only displays them.
//  - Notification text is rendered as plain text (never HTML), in the site's language with English as the fallback.
//  - Reading state is saved per member. Opening a notification marks it read; "Mark all as read" clears the lot.
//  - New videos and due DCA purchases (the bell's older reminders) are listed first as reminders. They clear the way they always did:
//    videos when the video library is opened, DCA when the purchase is recorded. They share the bell's request (lib/bellSummary.ts).
//  - Layout uses logical spacing only, so it mirrors correctly in Arabic.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import PageHeader from "@/components/ui/PageHeader";
import { useLanguage } from "@/lib/i18n";
import { CHROME } from "@/components/videos/chrome";
import { announceNotificationsChanged, fetchBellSummary, type BellSummary } from "@/lib/bellSummary";
import { localize, type InboxItem } from "@/lib/notificationCenter";
import { NOTIF_TEXT, formatWhen, typeLabel } from "@/lib/notificationStrings";

type Load = { status: "loading" } | { status: "error" } | { status: "ready"; items: InboxItem[]; total: number };

async function post(body: unknown): Promise<boolean> {
  try {
    const res = await fetch("/api/me/notifications/read", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body), keepalive: true });
    return res.ok;
  } catch {
    return false;
  }
}

export default function NotificationInbox() {
  const { lang } = useLanguage();
  const [load, setLoad] = useState<Load>({ status: "loading" });
  const [summary, setSummary] = useState<BellSummary | null>(null);
  const [filter, setFilter] = useState<"all" | "unread">("all");

  const fetchItems = useCallback(async (): Promise<Load> => {
    try {
      const res = await fetch("/api/me/notifications", { cache: "no-store" });
      if (!res.ok) return { status: "error" };
      const d = (await res.json()) as { items?: unknown; total?: unknown };
      const items = Array.isArray(d.items) ? (d.items as InboxItem[]) : [];
      return { status: "ready", items, total: typeof d.total === "number" && d.total >= items.length ? d.total : items.length };
    } catch {
      return { status: "error" };
    }
  }, []);

  useEffect(() => {
    let off = false;
    void fetchItems().then((l) => { if (!off) setLoad(l); });
    void fetchBellSummary().then((s) => { if (!off && s) setSummary(s); }); // shares the bell's request when it is still in flight
    return () => { off = true; };
  }, [fetchItems]);

  const retry = () => {
    setLoad({ status: "loading" });
    void fetchItems().then(setLoad);
  };

  const items = load.status === "ready" ? load.items : [];
  const unread = items.filter((i) => !i.read).length;

  // Optimistic: show it read at once, tell the server, and let the bell refresh. If the server refuses, reload the real state.
  const markOne = (id: string) => {
    if (load.status !== "ready" || !load.items.some((i) => i.id === id && !i.read)) return;
    setLoad({ ...load, items: load.items.map((i) => (i.id === id ? { ...i, read: true } : i)) });
    void post({ id }).then((ok) => {
      if (ok) announceNotificationsChanged();
      else void fetchItems().then(setLoad);
    });
  };

  const markAll = () => {
    if (load.status !== "ready" || unread === 0) return;
    setLoad({ ...load, items: load.items.map((i) => ({ ...i, read: true })) });
    // Only what is on screen: the exact ids shown. The server re-checks each against the member's visible inbox; anything that arrived later is untouched.
    const ids = load.items.map((i) => i.id);
    void post({ all: true, ids }).then((ok) => {
      if (ok) announceNotificationsChanged();
      else void fetchItems().then(setLoad);
    });
  };

  const shown = filter === "unread" ? items.filter((i) => !i.read) : items;
  const videoCount = summary?.videos.count ?? 0;
  const videoHref = videoCount === 1 && summary?.videos.latestId ? `/videos/${summary.videos.latestId}` : "/videos";
  const dueCount = summary?.dca.count ?? 0;
  const reminders: { key: string; text: string; href: string }[] = [];
  if (videoCount > 0) reminders.push({ key: "videos", text: videoCount === 1 ? CHROME.bellOne[lang] : CHROME.bellMany[lang].replace("{n}", String(videoCount)), href: videoHref });
  if (dueCount > 0) reminders.push({ key: "dca", text: dueCount === 1 ? CHROME.bellDueOne[lang] : CHROME.bellDueMany[lang].replace("{n}", String(dueCount)), href: "/investor" });

  return (
    <div data-notification-inbox>
      <PageHeader
        eyebrow={NOTIF_TEXT.eyebrow[lang]}
        title={NOTIF_TEXT.title[lang]}
        description={NOTIF_TEXT.subtitle[lang]}
        actions={
          <>
            <Link href="/account#notifications" className="btn-secondary !py-1.5 text-sm">{NOTIF_TEXT.settings[lang]}</Link>
            <button type="button" onClick={markAll} disabled={unread === 0} className="btn-primary !py-1.5 text-sm disabled:opacity-50">{NOTIF_TEXT.markAll[lang]}</button>
          </>
        }
      />

      {reminders.length > 0 && (
        <section aria-label={NOTIF_TEXT.reminders[lang]} className="mt-6 space-y-2">
          {reminders.map((r) => (
            <Link key={r.key} href={r.href} data-reminder={r.key} className="card card-accent flex items-center justify-between gap-3 p-3 text-sm font-medium hover:border-gold/60">
              <span>{r.text}</span>
              <span className="shrink-0 text-gold">{NOTIF_TEXT.open[lang]}</span>
            </Link>
          ))}
        </section>
      )}

      <div role="group" aria-label={NOTIF_TEXT.filters[lang]} className="mt-6 flex gap-2">
        {(["all", "unread"] as const).map((f) => (
          <button
            key={f}
            type="button"
            aria-pressed={filter === f}
            onClick={() => setFilter(f)}
            className={`rounded-lg px-3 py-1.5 text-sm font-medium ${filter === f ? "bg-gold/15 text-gold" : "border border-line text-text-muted hover:text-text"}`}
          >
            {f === "all" ? NOTIF_TEXT.filterAll[lang] : NOTIF_TEXT.filterUnread[lang]}
            {f === "unread" && unread > 0 ? ` (${unread})` : ""}
          </button>
        ))}
      </div>

      <div className="mt-4" aria-live="polite">
        {load.status === "loading" && <p className="text-sm text-text-muted">{NOTIF_TEXT.loading[lang]}</p>}
        {load.status === "error" && (
          <div role="alert" className="card p-4 text-sm">
            <p>{NOTIF_TEXT.error[lang]}</p>
            <button type="button" onClick={retry} className="btn-secondary mt-3 !py-1.5 text-sm">{NOTIF_TEXT.retry[lang]}</button>
          </div>
        )}
        {load.status === "ready" && shown.length === 0 && (
          <div className="card p-6 text-center">
            <p className="font-semibold">{filter === "unread" && items.length > 0 ? NOTIF_TEXT.emptyUnread[lang] : NOTIF_TEXT.empty[lang]}</p>
            <p className="mt-1 text-sm text-text-muted">{NOTIF_TEXT.emptyBody[lang]}</p>
          </div>
        )}
        {load.status === "ready" && shown.length > 0 && (
          <ul className="space-y-3">
            {shown.map((n) => {
              const title = localize(n.title, lang);
              return (
                <li key={n.id} data-notification-id={n.id} data-read={n.read ? "1" : "0"} className={`card p-4 ${n.read ? "" : "border-gold/40"}`}>
                  <div className="flex items-start gap-3">
                    <span aria-hidden="true" className={`mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full ${n.read ? "bg-transparent" : "bg-gold"}`} />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-text-muted">
                        {typeLabel(n.type, lang)} · {formatWhen(n.createdAt, lang)}
                        {!n.read && <span className="ms-2 rounded bg-gold/15 px-1.5 py-0.5 text-[11px] font-semibold text-gold">{NOTIF_TEXT.newBadge[lang]}</span>}
                      </p>
                      <h2 className="mt-1 break-words text-base font-semibold">
                        {n.url ? <Link href={n.url} onClick={() => markOne(n.id)} className="hover:text-gold">{title}</Link> : title}
                      </h2>
                      <p className="mt-1 whitespace-pre-line break-words text-sm text-text-muted">{localize(n.message, lang)}</p>
                      <div className="mt-2 flex flex-wrap gap-3 text-sm">
                        {n.url && <Link href={n.url} onClick={() => markOne(n.id)} className="font-medium text-gold hover:underline">{NOTIF_TEXT.open[lang]}</Link>}
                        {!n.read && (
                          <button type="button" onClick={() => markOne(n.id)} className="text-text-muted hover:text-text">{NOTIF_TEXT.markRead[lang]}</button>
                        )}
                      </div>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {load.status === "ready" && load.total > load.items.length && (
        <p data-inbox-limit className="mt-6 text-xs text-text-muted">{NOTIF_TEXT.limitNote[lang].replace("{n}", String(load.items.length))}</p>
      )}
      {load.status === "ready" && <p className="mt-2 text-xs text-text-muted">{NOTIF_TEXT.retention[lang]}</p>}
    </div>
  );
}
