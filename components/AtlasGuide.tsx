"use client";
// ATLAS-GUIDE-PKG2-v1: the Atlas Guide. A small floating launcher at the bottom-start corner that opens a scripted, profile-aware panel.
// Scripted only (no AI, no network). The panel is a complementary region, never a dialog, so it can never block the announcement popup.
// It steps aside (renders nothing) while the Welcome popup, install sheet, email notice, announcement or a Clerk dialog is on screen.
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { showQuickNav } from "@/lib/quickNav";
import { buildGuide, type GuideLink, type GuideModel } from "@/lib/atlasGuideScript";
import { GUIDE_UI, INTEREST_LABEL } from "@/lib/guideCopy";
import { GUIDE_EVENT, isGuideHidden, readGuide, writeGuide } from "@/lib/guideState";
import { INTEREST_EVENT, PROFILE_EVENT, WELCOME_PATHS, readLocalInterest, shouldAutoAsk, type StoredInterest } from "@/lib/interest";
import { PATH_HEADING } from "@/lib/personalizeCopy";

type Lang = "en" | "ar" | "fr";

/** Things the guide must never sit on top of or compete with. */
export const BLOCKING_SELECTOR = [
  "[data-welcome]", "[data-announcement]", ".install-sheet", '[role="status"].fixed.bottom-4', '[role="alertdialog"]',
  '[aria-modal="true"]:not([data-guide])', '[role="dialog"]:not([data-guide])', ".cl-modalBackdrop",
].join(", ");

const RING = "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-gold focus-visible:ring-offset-2 focus-visible:ring-offset-bg";
const ROW = `flex items-center justify-between gap-2 rounded-lg border border-line px-3 py-2 text-sm text-text hover:border-gold/50 hover:text-gold transition-colors ${RING}`;
const CHIP = `rounded-full border border-line px-3 py-1.5 text-xs font-medium text-text-muted hover:border-gold/50 hover:text-gold transition-colors ${RING}`;

export function launcherPosition(pathname: string | null | undefined): string {
  const platform = showQuickNav(pathname);
  const lift = platform ? "bottom-[calc(4.5rem+env(safe-area-inset-bottom))] lg:bottom-6" : "bottom-[calc(1rem+env(safe-area-inset-bottom))] sm:bottom-6";
  return `${lift} start-4 sm:start-6${platform ? " lg:start-[calc(76px+1.5rem)]" : ""}`;
}

export function Launcher({ lang, pathname, pulse, onOpen }: { lang: Lang; pathname: string | null | undefined; pulse: boolean; onOpen(): void }) {
  return (
    <button type="button" onClick={onOpen} aria-label={GUIDE_UI.open[lang]} data-guide-launcher
      className={`fixed ${launcherPosition(pathname)} z-[35] flex items-center gap-2 rounded-full bg-gold px-3.5 py-3 text-sm font-semibold text-black shadow-lg transition-transform duration-200 hover:scale-105 ${RING}`}>
      {pulse && <span aria-hidden className="pointer-events-none absolute inset-0 rounded-full bg-gold/60 motion-safe:animate-ping" />}
      <svg aria-hidden viewBox="0 0 24 24" className="relative h-5 w-5" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="9" /><path d="m15.5 8.5-2 5-5 2 2-5z" /></svg>
      <span className="relative hidden sm:inline">{GUIDE_UI.launcher[lang]}</span>
    </button>
  );
}

function LinkRow({ link, lang, t, signedOut, onGo }: { link: GuideLink; lang: Lang; t: (k: string) => string; signedOut: boolean; onGo(): void }) {
  const label = link.labelKey ? t(link.labelKey) : link.text ? link.text[lang] : "";
  const kind = link.kind === "lesson" ? GUIDE_UI.lesson[lang] : link.kind === "tool" ? GUIDE_UI.open2[lang] : "";
  return (
    <li>
      <Link href={link.href} onClick={onGo} className={ROW}>
        <span className="min-w-0"><span className="block truncate">{label}</span>{kind && <span className="block text-[11px] text-text-muted">{kind}</span>}</span>
        {link.accountRequired && signedOut && <span className="shrink-0 rounded-full bg-gold/10 px-2 py-0.5 text-[10px] font-semibold text-gold">{GUIDE_UI.accountBadge[lang]}</span>}
      </Link>
    </li>
  );
}

export function GuideView({ lang, t, model, signedOut, onMinimize, onHide, onPersonalize, onNavigate }: {
  lang: Lang; t: (k: string) => string; model: GuideModel; signedOut: boolean;
  onMinimize(): void; onHide(): void; onPersonalize(): void; onNavigate(): void;
}) {
  const dir = lang === "ar" ? "rtl" : "ltr";
  const U = GUIDE_UI;
  const heading = model.state === "full" && model.experience ? PATH_HEADING[model.experience][lang] : null;
  return (
    <aside role="complementary" aria-label={U.title[lang]} dir={dir} data-guide
      className="fixed inset-x-0 bottom-0 z-[35] max-h-[70dvh] overflow-y-auto rounded-t-2xl border border-line bg-surface p-4 pb-[calc(1rem+env(safe-area-inset-bottom))] shadow-2xl sm:inset-x-auto sm:bottom-6 sm:start-6 sm:w-[22rem] sm:rounded-2xl lg:start-[calc(76px+1.5rem)]">
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0">
          <div className="text-label text-gold">{U.title[lang]}</div>
          {heading && <div className="mt-0.5 text-sm font-semibold text-text">{heading}</div>}
          {model.interest && <div className="text-xs text-text-muted">{U.focus[lang]}: {INTEREST_LABEL[model.interest][lang]}</div>}
        </div>
        <div className="flex shrink-0 gap-1">
          <button type="button" onClick={onMinimize} aria-label={U.minimize[lang]} data-guide-minimize className={`rounded-md px-2 py-1 text-text-muted hover:text-gold ${RING}`}>&minus;</button>
          <button type="button" onClick={onHide} aria-label={U.hide[lang]} data-guide-hide className={`rounded-md px-2 py-1 text-text-muted hover:text-gold ${RING}`}>&#10005;</button>
        </div>
      </div>

      {model.state === "new" && <p className="mt-3 text-sm text-text-muted">{U.greetNew[lang]}</p>}
      {model.state === "interest-only" && <p className="mt-3 text-sm text-text-muted">{U.interestOnly[lang]}</p>}

      {model.next.length > 0 && (
        <section className="mt-3">
          <h2 className="text-label text-text-muted">{U.next[lang]}</h2>
          <ul className="mt-2 space-y-2">{model.next.map((l) => <LinkRow key={l.href} link={l} lang={lang} t={t} signedOut={signedOut} onGo={onNavigate} />)}</ul>
        </section>
      )}

      {model.tip && (
        <section className="mt-4">
          <h2 className="text-label text-text-muted">{U.about[lang]}</h2>
          <p className="mt-1 text-sm text-text">{model.tip.what[lang]}</p>
          {model.tip.account && <p className="mt-1 text-xs text-text-muted">{model.tip.account[lang]}</p>}
          {model.tip.action && <Link href={model.tip.action.href} onClick={onNavigate} className={`${ROW} mt-2`}><span>{model.tip.action.text[lang]}</span></Link>}
          {model.signup && <Link href={model.signup.href} onClick={onNavigate} className={`${ROW} mt-2`}><span>{model.signup.text?.[lang]}</span></Link>}
        </section>
      )}

      <div className="mt-4 flex flex-wrap gap-2">
        {model.state === "new" && <button type="button" onClick={onPersonalize} className={CHIP}>{U.personalize[lang]}</button>}
        {model.state === "interest-only" && <button type="button" onClick={onPersonalize} className={CHIP}>{U.tellExperience[lang]}</button>}
        {model.state !== "new" && <button type="button" onClick={onPersonalize} className={CHIP}>{U.change[lang]}</button>}
        <button type="button" onClick={onHide} className={CHIP}>{U.hide[lang]}</button>
      </div>
    </aside>
  );
}

export default function AtlasGuide() {
  const { lang, t } = useLanguage();
  const pathname = usePathname();
  const { isLoaded, isSignedIn } = useAuth();
  const [profile, setProfile] = useState<StoredInterest>({ interest: null, dismissed: false });
  const [hidden, setHidden] = useState(true); // hidden until the stored choice is read, so nothing flashes
  const [pulsed, setPulsed] = useState(true);
  const [open, setOpen] = useState(false);
  const [armedKey, setArmedKey] = useState("");
  const [blocked, setBlocked] = useState(false);
  const launcherRef = useRef<HTMLButtonElement | null>(null);
  const wasOpen = useRef(false);

  useEffect(() => {
    const g = readGuide();
    // Reading this device's saved choice once after mount (it does not exist on the server), so the first render matches and nothing flashes.
    /* eslint-disable react-hooks/set-state-in-effect */
    setHidden(g.hidden); setPulsed(g.pulsed); setProfile(readLocalInterest());
    /* eslint-enable react-hooks/set-state-in-effect */
    const reread = () => setProfile(readLocalInterest());
    const reopen = () => { if (isGuideHidden(window.location.pathname)) return; setHidden(false); writeGuide({ hidden: false, pulsed: true }); setPulsed(true); setOpen(true); };
    window.addEventListener(PROFILE_EVENT, reread);
    window.addEventListener("storage", reread);
    window.addEventListener(GUIDE_EVENT, reopen);
    return () => { window.removeEventListener(PROFILE_EVENT, reread); window.removeEventListener("storage", reread); window.removeEventListener(GUIDE_EVENT, reopen); };
  }, []);

  // Arming: wait a moment after load. On the Welcome pages, wait for the visitor's answer to the Welcome popup (12 s failsafe).
  const holdForWelcome = WELCOME_PATHS.includes(pathname ?? "") && shouldAutoAsk(profile);
  const answered = !!profile.interest || profile.dismissed;
  const armKey = `${pathname}|${holdForWelcome}|${answered}`;
  useEffect(() => {
    const wait = holdForWelcome ? 12000 : answered ? 600 : 1500;
    const id = window.setTimeout(() => setArmedKey(armKey), wait);
    return () => window.clearTimeout(id);
  }, [armKey, holdForWelcome, answered]);
  const armed = armedKey === armKey; // a new page or a new answer re-arms: the key no longer matches until the timer fires

  useEffect(() => {
    const check = () => setBlocked(!!document.querySelector(BLOCKING_SELECTOR));
    check();
    const id = window.setInterval(check, 800);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    if (wasOpen.current && !open) launcherRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  const minimize = useCallback(() => setOpen(false), []);
  const hide = useCallback(() => { setOpen(false); setHidden(true); writeGuide({ hidden: true, pulsed: true }); }, []);
  const openPanel = useCallback(() => { setOpen(true); if (!pulsed) { setPulsed(true); writeGuide({ hidden: false, pulsed: true }); } }, [pulsed]);
  const personalize = useCallback(() => { setOpen(false); window.dispatchEvent(new Event(INTEREST_EVENT)); }, []);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const model = useMemo(() => buildGuide({ profile, pathname, signedIn: isLoaded ? !!isSignedIn : null }), [profile, pathname, isLoaded, isSignedIn]);

  if (hidden || !armed || blocked || isGuideHidden(pathname)) return null;
  if (open) {
    return <GuideView lang={lang} t={t} model={model} signedOut={isLoaded && !isSignedIn} onMinimize={minimize} onHide={hide} onPersonalize={personalize} onNavigate={minimize} />;
  }
  return (
    <span ref={(el) => { launcherRef.current = (el?.firstElementChild as HTMLButtonElement | null) ?? null; }} className="contents">
      <Launcher lang={lang} pathname={pathname} pulse={!pulsed} onOpen={openPanel} />
    </span>
  );
}
