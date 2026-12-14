"use client";

// NOTIFY-CENTER-v2: owner dashboard tab. The page is gated on the server (app/admin/layout.tsx) and every call below is gated again
// by requireOwner in /api/admin/notifications. Nothing here grants access or chooses recipients.
//  - "Send" carries a one-time send token created in this tab, so a double click or retry cannot send twice (the server enforces it).
//  - Preview shows exactly what members will read in English, Arabic (right-to-left) and French.
//  - A push run that did not finish inside one request shows "Continue sending"; members already pushed are never pushed again; members whose delivery failed are retried.
import { useCallback, useEffect, useState } from "react";
import { adminApi, fmtDateTime } from "@/components/admin/adminApi";
import { MESSAGE_MAX, RETENTION_DAYS, TITLE_MAX, type NotificationDraft, type StoredCampaign } from "@/lib/notificationCenter";

type Lang = "en" | "ar" | "fr";
const LANGS: Lang[] = ["en", "ar", "fr"];
const TYPES: [NotificationDraft["type"], string][] = [
  ["announcement", "Announcement"],
  ["update", "Platform update"],
  ["market", "Market alert"],
  ["promotion", "Promotion"],
  ["maintenance", "Maintenance"],
  ["custom", "Custom"],
];
const AUDIENCES: [NotificationDraft["audience"], string][] = [
  ["all", "All members"],
  ["free", "Free members"],
  ["elite", "ELITE members"],
  ["beginner", "Beginners"],
  ["trader", "Traders"],
];
const CHANNELS: [NotificationDraft["channel"], string][] = [
  ["in_app", "In-app only"],
  ["push", "Push only"],
  ["both", "In-app + push"],
];
const label = (list: [string, string][], v: string) => list.find(([k]) => k === v)?.[1] ?? v;

const blank = (): NotificationDraft => ({
  type: "announcement",
  audience: "all",
  channel: "in_app",
  title: { en: "", ar: "", fr: "" },
  message: { en: "", ar: "", fr: "" },
  url: "",
  promotional: false,
});
const input = "w-full rounded-lg border border-line bg-bg px-3 py-2 text-sm text-text";

/** One token per Send click; the server accepts it once. */
function makeSendId(): string {
  try {
    return crypto.randomUUID();
  } catch {
    return Array.from({ length: 4 }, () => Math.random().toString(36).slice(2, 10)).join("");
  }
}

/** Plain-language status of the push part of a campaign (nothing here is hidden: retryable, unverified, given-up and uncertain members all show). */
const pushStatusText = (c: StoredCampaign): string => {
  if (c.status === "sending") return !c.pushScanDone || c.pushDeferred > 0 ? "push in progress" : "push needs retry";
  return c.pushGivenUp > 0 || c.pushUncertain > 0 ? "sent, with members not confirmed" : "sent";
};
const retryNote = (c: StoredCampaign): string[] =>
  [
    c.pushUnverified > 0 ? `${c.pushUnverified} member(s) could not be verified yet (plan lookup unavailable): NOT skipped, they will be retried on "Continue sending"` : "",
    c.pushFailed > 0 ? `${c.pushFailed} member(s) rejected the push and will be retried` : "",
    c.pushDeferred > 0 ? `${c.pushDeferred} member(s) not reached yet (time budget): they go first on "Continue sending"` : "",
    (c.pushUnresolved ?? 0) > 0 ? `${c.pushUnresolved} member(s) have an unconfirmed send (their push may already have been accepted): they are protected from a second push and are settled on "Continue sending"` : "",
    c.pushGivenUp > 0 ? `${c.pushGivenUp} member(s) were given up after repeated attempts (still failing or still unverifiable); they will not be retried` : "",
  ].filter(Boolean);

type PreviewInfo = { inApp: boolean; retentionDays: number; push: boolean; pushSubscribers: number };

/** Shown when a push was accepted by a device but the "delivered" marker could not be saved: never advise a blind resend. */
const uncertainText = (n: number) =>
  `${n} member(s): delivery is UNCERTAIN. The push was accepted but the system could not record it. They were NOT retried, so nobody gets it twice. ` +
  `Do not re-send this campaign to the audience. Treat those members as delivered (campaigns sent to "both" are also in their inbox). ` +
  `Their ids are in the Redis set notif:pushuncertain:<campaign id>.`;

export function NotificationCenterTab() {
  const [draft, setDraft] = useState<NotificationDraft>(blank);
  const [lang, setLang] = useState<Lang>("en");
  const [info, setInfo] = useState<PreviewInfo | null>(null);
  const [sendId, setSendId] = useState<string>(makeSendId);
  const [history, setHistory] = useState<StoredCampaign[]>([]);
  const [historyLoading, setHistoryLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");

  const fetchHistory = useCallback(() => adminApi<{ campaigns: StoredCampaign[] }>("/api/admin/notifications"), []);

  const loadHistory = useCallback(async () => {
    const r = await fetchHistory();
    if (r.ok) setHistory(r.data.campaigns ?? []);
    else setMessage(r.error);
    setHistoryLoading(false);
  }, [fetchHistory]);

  useEffect(() => {
    let active = true;
    void (async () => {
      const r = await fetchHistory();
      if (!active) return;
      if (r.ok) setHistory(r.data.campaigns ?? []);
      else setMessage(r.error);
      setHistoryLoading(false);
    })();
    return () => {
      active = false;
    };
  }, [fetchHistory]);

  const update = (patch: Partial<NotificationDraft>) => {
    setDraft((d) => ({ ...d, ...patch }));
    setInfo(null); // any change needs a fresh preview before it can be sent
  };

  const preview = async () => {
    setBusy(true);
    setMessage("");
    const r = await adminApi<PreviewInfo>("/api/admin/notifications", "POST", { action: "preview", notification: draft });
    setBusy(false);
    if (r.ok) setInfo(r.data);
    else setMessage(r.error);
  };

  const send = async () => {
    if (!info) {
      setMessage("Preview the notification before sending.");
      return;
    }
    const where = [
      info.inApp ? `the in-app inbox of every ${label(AUDIENCES, draft.audience).toLowerCase()} member (kept ${info.retentionDays} days)` : "",
      info.push ? `browser push to up to ${info.pushSubscribers} subscribed members who allow it${draft.promotional ? " (promotional: only members who enabled promotional notifications)" : ""}` : "",
    ].filter(Boolean);
    if (!window.confirm(`Send "${draft.title.en}" to ${where.join(" and ")}? This cannot be undone.`)) return;
    setBusy(true);
    setMessage("");
    const r = await adminApi<{ campaign: StoredCampaign }>("/api/admin/notifications", "POST", { notification: draft, sendId, confirm: true });
    setBusy(false);
    if (r.ok) {
      const c = r.data.campaign;
      setMessage(
        c.pushUncertain > 0
          ? uncertainText(c.pushUncertain)
          : c.status === "sending"
          ? `Sent in-app. Push is partly delivered (${c.pushUsersReached} members so far). ${retryNote(c).join("; ") || "Not finished yet"}. Use "Continue sending" in the history below.`
          : `Sent.${c.channel !== "in_app" ? ` Push reached ${c.pushUsersReached} members on ${c.pushDevices} devices.` : ""}`,
      );
      setDraft(blank());
      setInfo(null);
      setSendId(makeSendId());
      await loadHistory();
    } else {
      setMessage(r.error);
      // A 409 means it already went out (or an identical one did): start a new token. Other failures keep the token so a retry stays safe.
      if (/already sent|identical/i.test(r.error)) {
        setSendId(makeSendId());
        await loadHistory();
      }
    }
  };

  const resume = async (id: string) => {
    if (!window.confirm("Continue sending this push notification? Members already pushed are skipped; members whose delivery failed are retried.")) return;
    setBusy(true);
    setMessage("");
    const r = await adminApi<{ campaign: StoredCampaign }>("/api/admin/notifications", "POST", { action: "resume", campaignId: id, confirm: true });
    setBusy(false);
    if (r.ok) setMessage(
      r.data.campaign.status === "sent"
        ? "Push delivery finished."
        : r.data.campaign.pushFailed > 0
          ? `${r.data.campaign.pushFailed + r.data.campaign.pushUnverified} member(s) could not be reached or verified yet. Continue again later to retry only those.`
          : "Push delivery is still in progress. Continue again.",
    );
    else setMessage(r.error);
    await loadHistory();
  };

  const canPreview = !busy && LANGS.every((l) => draft.title[l].trim() && draft.message[l].trim());

  return (
    <section className="space-y-6">
      <div>
        <h2 className="text-lg font-semibold">Notification Center</h2>
        <p className="mt-1 text-sm text-text-muted">
          In-app notifications reach every matching member (shown for {RETENTION_DAYS} days). Push goes only to members who turned it on for this type of notification.
        </p>
      </div>

      <div className="space-y-4 rounded-xl border border-line p-4">
        <div className="grid gap-3 sm:grid-cols-3">
          <label className="text-sm">
            Type
            <select className={`${input} mt-1`} value={draft.type} onChange={(e) => update({ type: e.target.value as NotificationDraft["type"], ...(e.target.value === "promotion" ? { promotional: true } : {}) })}>
              {TYPES.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Audience
            <select className={`${input} mt-1`} value={draft.audience} onChange={(e) => update({ audience: e.target.value as NotificationDraft["audience"] })}>
              {AUDIENCES.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
          <label className="text-sm">
            Delivery
            <select className={`${input} mt-1`} value={draft.channel} onChange={(e) => update({ channel: e.target.value as NotificationDraft["channel"] })}>
              {CHANNELS.map(([v, l]) => (
                <option key={v} value={v}>{l}</option>
              ))}
            </select>
          </label>
        </div>

        <label className="flex items-start gap-2 text-sm" data-promotional-control>
          <input
            type="checkbox"
            className="mt-1"
            checked={draft.type === "promotion" ? true : draft.promotional}
            disabled={draft.type === "promotion"}
            onChange={(e) => update({ promotional: e.target.checked })}
          />
          <span>
            <strong>Promotional content</strong> (offers, discounts, upgrade prompts, anything that sells)
            <span className="block text-xs text-text-muted">
              Promotional push is sent only to members who turned on promotional notifications, whatever the type. Type &quot;Promotion&quot; is always promotional. Tick this
              for any other type that contains promotion. In-app delivery is not affected.
            </span>
          </span>
        </label>

        <div className="flex gap-2" role="group" aria-label="Content language">
          {LANGS.map((l) => (
            <button
              key={l}
              type="button"
              aria-pressed={lang === l}
              onClick={() => setLang(l)}
              className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${lang === l ? "bg-gold/15 text-gold" : "border border-line text-text-muted"}`}
            >
              {l.toUpperCase()}
              {draft.title[l].trim() && draft.message[l].trim() ? " ✓" : ""}
            </button>
          ))}
        </div>

        <label className="block text-sm">
          Title ({lang.toUpperCase()}) <span className="text-text-muted">{draft.title[lang].length}/{TITLE_MAX}</span>
          <input
            className={`${input} mt-1`}
            dir={lang === "ar" ? "rtl" : "ltr"}
            maxLength={TITLE_MAX}
            value={draft.title[lang]}
            onChange={(e) => update({ title: { ...draft.title, [lang]: e.target.value } })}
          />
        </label>

        <label className="block text-sm">
          Message ({lang.toUpperCase()}) <span className="text-text-muted">{draft.message[lang].length}/{MESSAGE_MAX}</span>
          <textarea
            className={`${input} mt-1`}
            dir={lang === "ar" ? "rtl" : "ltr"}
            rows={3}
            maxLength={MESSAGE_MAX}
            value={draft.message[lang]}
            onChange={(e) => update({ message: { ...draft.message, [lang]: e.target.value } })}
          />
        </label>

        <label className="block text-sm">
          Destination path (optional)
          <input className={`${input} mt-1`} dir="ltr" placeholder="/radar" value={draft.url} onChange={(e) => update({ url: e.target.value })} />
        </label>

        <p className="text-xs text-text-muted">
          All three languages are required. Push needs the member&apos;s master switch, plus &ldquo;Market&rdquo; for market alerts or &ldquo;Promotional&rdquo; for promotions.
          Other types need only the master switch. In-app notifications need no push permission.
        </p>

        {message && (
          <p role="status" className="text-sm text-text-muted">
            {message}
          </p>
        )}

        {info && (
          <div className="space-y-3 rounded-lg border border-gold/30 bg-gold/5 p-3" aria-label="Preview">
            <p className="text-sm font-semibold">Preview: what members will read</p>
            <div className="grid gap-3 md:grid-cols-3">
              {LANGS.map((l) => (
                <article key={l} dir={l === "ar" ? "rtl" : "ltr"} lang={l} className="rounded-lg border border-line bg-bg p-3">
                  <p className="text-[11px] font-semibold uppercase text-text-muted">{l}</p>
                  <p className="mt-1 break-words text-sm font-semibold">{draft.title[l]}</p>
                  <p className="mt-1 whitespace-pre-line break-words text-sm text-text-muted">{draft.message[l]}</p>
                </article>
              ))}
            </div>
            <ul className="space-y-1 text-xs text-text-muted">
              <li>
                Type: {label(TYPES, draft.type)} · Audience: {label(AUDIENCES, draft.audience)} · Opens: {draft.url || "the notification inbox"}
              </li>
              {info.inApp && <li>In-app: visible to every matching member for {info.retentionDays} days. Members whose plan cannot be confirmed are never treated as Free.</li>}
              {info.push && <li>Push: up to {info.pushSubscribers} members have push set up; only those allowing this type receive it, once each.</li>}
            </ul>
          </div>
        )}

        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-secondary" disabled={!canPreview} onClick={() => void preview()}>
            {busy ? "Working…" : "Preview"}
          </button>
          <button type="button" className="btn-primary" disabled={busy || !info} onClick={() => void send()}>
            Confirm and send
          </button>
        </div>
      </div>

      <div className="space-y-3">
        <h3 className="font-semibold">Recent notifications</h3>
        {historyLoading ? (
          <p className="text-sm text-text-muted">Loading notifications...</p>
        ) : history.length === 0 ? (
          <p className="text-sm text-text-muted">No notifications sent yet.</p>
        ) : (
          history.map((c) => (
            <article key={c.id} className="rounded-xl border border-line p-3">
              <div className="flex flex-wrap justify-between gap-2">
                <strong className="text-sm">{c.title.en}</strong>
                <span className="text-xs text-text-muted">{fmtDateTime(c.createdAt)}</span>
              </div>
              <p className="mt-1 text-sm text-text-muted">
                {label(TYPES, c.type)} · {label(AUDIENCES, c.audience)} · {label(CHANNELS, c.channel)} ·{" "}
                <span className={c.status === "sending" ? "font-semibold text-gold" : ""}>{pushStatusText(c)}</span>{c.promotional ? " · promotional" : ""}
              </p>
              {c.channel !== "in_app" && (
                <p className="mt-1 text-xs text-text-muted">
                  Push: reached {c.pushUsersReached} members on {c.pushDevices} devices · skipped {c.pushSkipped}{c.pushFailed > 0 ? ` · rejected, will retry ${c.pushFailed}` : ""}{c.pushUnverified > 0 ? ` · unverified, will retry ${c.pushUnverified}` : ""}{c.pushDeferred > 0 ? ` · deferred ${c.pushDeferred}` : ""}{c.pushGivenUp > 0 ? ` · given up ${c.pushGivenUp}` : ""} · looked at {c.pushProcessed}
                </p>
              )}
              {c.channel !== "in_app" && retryNote(c).length > 0 && (
                <p className="mt-1 text-xs text-gold" data-retry-state>{retryNote(c).join(" · ")}</p>
              )}
              {c.pushUncertain > 0 && (
                <p role="alert" className="mt-1 rounded border border-gold/60 p-2 text-xs text-gold" data-uncertain-delivery>
                  {uncertainText(c.pushUncertain)}
                </p>
              )}
              {c.status === "sending" && (
                <button type="button" className="btn-secondary mt-2 !py-1 text-xs" disabled={busy} onClick={() => void resume(c.id)}>
                  Continue sending
                </button>
              )}
            </article>
          ))
        )}
      </div>
    </section>
  );
}
