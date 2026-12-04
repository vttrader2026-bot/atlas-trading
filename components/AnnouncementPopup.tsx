"use client";
// ANNOUNCE-v1: the site announcement popup. Mounted once through components/LazyGlobals.tsx.
//  - The SERVER decides who may see it (GET /api/announcements/active): signed-out visitors and verified Free members only for the
//    Year-End offer, never ELITE members. This component only displays what it is given.
//  - Appears once per visit (sessionStorage), SHOW_DELAY_MS after the first load. Never on /elite, sign-in, sign-up or /admin.
//  - Never on top of another dialog (Welcome, Install, confirmations...): it waits for them, and steps aside if one opens while it is up.
//  - Non-modal: no backdrop, no focus trap, it never blocks navigation. Close, Esc and the button all end it for this visit.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/lib/i18n";
import { SEEN_PREFIX, SHOW_DELAY_MS, isHiddenPath, isInternalHref, type Lang3, type PublicAnnouncement } from "@/lib/announcements";

const CLOSE: Record<Lang3, string> = { en: "Close", ar: "إغلاق", fr: "Fermer" };
const pickText = (v: { en: string; ar: string; fr: string }, lang: Lang3) => v[lang]?.trim() || v.en;

/** Presentational card, also used by the admin preview. Responsive: bottom sheet on phones, corner card from sm up. */
export function AnnouncementCard({ a, lang, onClose, onCta, preview = false, titleId }: {
  a: PublicAnnouncement; lang: Lang3; onClose?: () => void; onCta?: () => void; preview?: boolean; titleId?: string;
}) {
  const [imgOk, setImgOk] = useState(true);
  const cta = pickText(a.ctaLabel, lang);
  const ctaClass = "btn-primary inline-flex w-full justify-center sm:w-auto";
  return (
    <div
      role={preview ? "group" : "dialog"} aria-modal={preview ? undefined : false} aria-labelledby={titleId} data-announcement dir={lang === "ar" ? "rtl" : "ltr"} lang={lang}
      className="card relative w-full overflow-hidden border-gold/30 shadow-2xl"
    >
      {a.imageUrl && imgOk && (
        // eslint-disable-next-line @next/next/no-img-element -- admin-supplied https image; hidden if it fails to load
        <img src={a.imageUrl} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} className="aspect-[16/7] w-full bg-surface-raised object-cover" />
      )}
      <div className="p-5">
        {onClose && (
          <button type="button" onClick={onClose} aria-label={CLOSE[lang]}
            className="absolute end-2 top-2 flex h-10 w-10 items-center justify-center rounded-lg bg-surface/70 text-text-muted transition-colors hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
            <svg width="16" height="16" viewBox="0 0 18 18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M3 3l12 12M15 3L3 15" strokeLinecap="round" /></svg>
          </button>
        )}
        <h2 id={titleId} className="font-heading text-base font-bold leading-snug pe-8">{pickText(a.title, lang)}</h2>
        <p className="mt-1.5 text-sm leading-snug text-text-muted">{pickText(a.description, lang)}</p>
        <div className="mt-4">
          {preview ? (
            <span className={ctaClass}>{cta}</span>
          ) : isInternalHref(a.ctaHref) ? (
            <Link href={a.ctaHref} onClick={onCta} className={ctaClass}>{cta}</Link>
          ) : (
            <a href={a.ctaHref} target="_blank" rel="noopener noreferrer" onClick={onCta} className={ctaClass}>{cta}</a>
          )}
        </div>
      </div>
    </div>
  );
}

/** Any dialog other than ours (Welcome, Install, confirmations, Clerk modals...). */
const otherDialogOpen = (): boolean =>
  typeof document !== "undefined" && !!document.querySelector('[role="dialog"]:not([data-announcement]), [role="alertdialog"], [aria-modal="true"]:not([data-announcement]), .cl-modalBackdrop');

export default function AnnouncementPopup() {
  const { lang } = useLanguage();
  const pathname = usePathname();
  const [delayDone, setDelayDone] = useState(false);
  const [data, setData] = useState<PublicAnnouncement | null>(null);
  const [visible, setVisible] = useState(false);
  const closed = useRef(false); // closed by the visitor, or already shown once in this tab session
  const fetched = useRef(false);
  const titleId = "announcement-title";

  useEffect(() => {
    const id = window.setTimeout(() => setDelayDone(true), SHOW_DELAY_MS);
    return () => window.clearTimeout(id);
  }, []);

  const hidden = isHiddenPath(pathname);

  // After the delay: ask the server once (not on hidden pages), then show when the screen is free.
  useEffect(() => {
    if (!delayDone || hidden || closed.current || fetched.current) return;
    fetched.current = true;
    let off = false;
    fetch("/api/announcements/active", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { announcement?: PublicAnnouncement | null } | null) => {
        const a = d?.announcement;
        if (off || !a || typeof a.id !== "string") return;
        let seen = false;
        try { seen = window.sessionStorage.getItem(`${SEEN_PREFIX}${a.id}.${a.updatedAt}`) === "1"; } catch { /* storage blocked: still once per page load */ }
        if (seen) { closed.current = true; return; }
        setData(a);
      })
      .catch(() => { fetched.current = false; });
    return () => { off = true; };
  }, [delayDone, hidden]);

  // Show only while nothing else is on screen; step aside (without ending the visit's one showing) when something else opens.
  useEffect(() => {
    if (!data || closed.current) return;
    if (hidden) return; // nothing is rendered on hidden pages; the check below runs again as soon as the visitor leaves one
    const tick = () => {
      if (closed.current) return;
      const other = otherDialogOpen();
      setVisible((v) => {
        if (other) return false;
        if (!v) {
          try { window.sessionStorage.setItem(`${SEEN_PREFIX}${data.id}.${data.updatedAt}`, "1"); } catch { /* ignore */ }
        }
        return true;
      });
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [data, hidden]);

  const close = useCallback(() => { closed.current = true; setVisible(false); }, []);
  useEffect(() => {
    if (!visible) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") close(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [visible, close]);

  if (!data || !visible || hidden) return null;
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-[60] p-3 sm:inset-x-auto sm:end-4 sm:w-[24rem] sm:p-0 lg:bottom-4">
      <div className="pointer-events-auto max-h-[70dvh] overflow-y-auto rounded-2xl">
        <AnnouncementCard a={data} lang={lang} onClose={close} onCta={close} titleId={titleId} />
      </div>
    </div>
  );
}
