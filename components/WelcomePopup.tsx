"use client";
// WELCOME-v1 / ATLAS-GUIDE-v1: "What brings you to Atlas?" popup, now two steps: experience (Beginner / Already a Trader), then interest. Shown once to first-time visitors and to signed-in members with no saved interest, on the
// homepage and /workflow only. The choice is kept on this device and, when signed in, on the account (a choice made before sign-up is
// attached to the account afterwards). Never blocks any feature; "Maybe later" (or Esc / tapping outside) dismisses it for good.
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useAuth } from "@clerk/nextjs";
import { useLanguage } from "@/lib/i18n";
import { EXPERIENCES, INTERESTS, INTEREST_EVENT, WELCOME_PATHS, readLocalInterest, shouldAutoAsk, type Experience, type Interest, type StoredInterest } from "@/lib/interest";
import { startHere } from "@/lib/atlasGuide";
import { saveProfile, syncProfile } from "@/lib/profileSync";
import type { L3 } from "@/lib/studio";

const L = (en: string, ar: string, fr: string): L3 => ({ en, ar, fr });
const UI = {
  title: L("Welcome to Atlas Trading", "مرحباً بك في أطلس ترايدينغ", "Bienvenue sur Atlas Trading"),
  sub: L("Welcome! Let's personalize your Atlas experience. What brings you here today?", "أهلاً بك! لنخصّص تجربتك في أطلس. ما الذي يجذبك إلى هنا اليوم؟", "Bienvenue ! Personnalisons votre expérience Atlas. Qu'est-ce qui vous amène aujourd'hui ?"),
  subExp: L("Welcome! Let's personalize your Atlas experience. First, how would you describe yourself?", "أهلاً بك! لنخصّص تجربتك في أطلس. أولاً، كيف تصف نفسك؟", "Bienvenue ! Personnalisons votre expérience Atlas. D'abord, comment vous décrivez-vous ?"),
  stepOf: L("Step {n} of 2", "الخطوة {n} من 2", "Étape {n} sur 2"),
  expOpts: {
    beginner: { t: L("I'm a Beginner", "أنا مبتدئ", "Je suis débutant"), d: L("New to crypto or trading. Start with the basics.", "جديد على العملات الرقمية أو التداول. ابدأ بالأساسيات.", "Nouveau dans la crypto ou le trading. Commençons par les bases.") },
    trader: { t: L("I'm Already a Trader", "أنا متداول بالفعل", "Je suis déjà trader"), d: L("I already trade. Show me the tools.", "أتداول بالفعل. أرني الأدوات.", "Je trade déjà. Montrez-moi les outils.") },
  } as Record<Experience, { t: L3; d: L3 }>,
  signUp: L("Create a free account to keep these choices", "أنشئ حساباً مجانياً للاحتفاظ بهذه الاختيارات", "Créez un compte gratuit pour conserver ces choix"),
  later: L("Maybe later", "ربما لاحقاً", "Plus tard"), close: L("Close", "إغلاق", "Fermer"),
  recTitle: L("Good places to start", "أماكن مناسبة للبدء", "Bons points de départ"), exploreDone: L("You'll see the full Atlas experience. You can change this any time from the footer.", "ستحصل على تجربة أطلس الكاملة. يمكنك التغيير في أي وقت من أسفل الصفحة.", "Vous verrez l'expérience Atlas complète. Vous pouvez modifier cela à tout moment depuis le pied de page."),
  recNote: L("You can change this any time from the footer.", "يمكنك التغيير في أي وقت من أسفل الصفحة.", "Vous pouvez modifier cela à tout moment depuis le pied de page."),
  academy: L("Atlas Academy", "أكاديمية أطلس", "Atlas Academy"),
  academyBody: L("Learn cryptocurrency and technical analysis step by step.", "تعلّم العملات الرقمية والتحليل الفني خطوة بخطوة.", "Apprenez la crypto et l'analyse technique pas à pas."),
  academyCta: L("Start learning", "ابدأ التعلّم", "Commencer à apprendre"),
  videos: L("Watch Atlas Videos", "شاهد فيديوهات أطلس", "Regardez les vidéos Atlas"),
  done: L("Done", "تم", "Terminé"), back: L("Back", "رجوع", "Retour"),
  opts: {
    spot: { t: L("Spot Trading", "التداول الفوري", "Trading spot"), d: L("Analyze markets and manage your trades.", "حلّل الأسواق وأدر صفقاتك.", "Analysez les marchés et gérez vos trades.") },
    invest: { t: L("Long-term Investment", "الاستثمار طويل الأجل", "Investissement long terme"), d: L("Research and track your investments.", "ابحث وتابع استثماراتك.", "Recherchez et suivez vos investissements.") },
    learn: { t: L("Learning", "التعلّم", "Apprentissage"), d: L("Learn cryptocurrency and technical analysis.", "تعلّم العملات الرقمية والتحليل الفني.", "Apprenez la crypto et l'analyse technique.") },
    explore: { t: L("Explore Everything", "استكشف كل شيء", "Tout explorer"), d: L("Discover all Atlas features.", "اكتشف جميع ميزات أطلس.", "Découvrez toutes les fonctions d'Atlas.") },
  } as Record<Interest, { t: L3; d: L3 }>,
};
const ICON: Record<Interest, string> = { spot: "📈", invest: "🏛️", learn: "🎓", explore: "🧭" };
const EXP_ICON: Record<Experience, string> = { beginner: "🌱", trader: "📊" };

export function WelcomeView({ lang, t, selected, step, onChoose, onLater, onDone, onLang, onBack, firstRef, experience = null, onExperience, onPrev, showSignUp = false }: {
  lang: "en" | "ar" | "fr"; t: (k: string) => string; selected: Interest | null; step: "experience" | "choose" | "done";
  onChoose: (i: Interest) => void; onLater: () => void; onDone: () => void; onLang?: (l: "en" | "fr" | "ar") => void; onBack?: () => void; firstRef?: React.Ref<HTMLButtonElement>;
  /** ATLAS-GUIDE-v1: step 1 (experience). `onPrev` shows "Back" on step 2; `showSignUp` adds the optional free-account link for visitors. */
  experience?: Experience | null; onExperience?: (e: Experience) => void; onPrev?: () => void; showSignUp?: boolean;
}) {
  const recs = selected ? startHere({ experience, interest: selected }) : [];
  const label = (k: string) => (k === "welcome.academy" ? UI.academy[lang] : k === "welcome.videos" ? UI.videos[lang] : t(k));
  return (
    <div role="dialog" aria-modal="true" aria-labelledby="welcome-title" dir={lang === "ar" ? "rtl" : "ltr"} data-welcome
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/60 p-0 sm:items-center sm:p-4" onClick={(e) => { if (e.target === e.currentTarget) onLater(); }}>
      <div className="relative max-h-[92vh] w-full overflow-y-auto rounded-t-2xl border border-line bg-surface p-5 shadow-2xl sm:max-w-lg sm:rounded-2xl sm:p-7">
        <button type="button" onClick={onLater} aria-label={UI.close[lang]} className="absolute end-3 top-3 rounded-md p-2 text-text-muted hover:text-text">✕</button>
        {onLang && (
          <div role="group" aria-label="Language" dir="ltr" data-welcome-lang className="mb-4 inline-flex gap-1 rounded-lg border border-line p-0.5">
            {(["en", "fr", "ar"] as const).map((l) => (
              <button key={l} type="button" aria-pressed={lang === l} onClick={() => onLang(l)}
                className={`rounded-md px-2.5 py-1 text-xs font-semibold transition-colors ${lang === l ? "bg-gold/15 text-gold" : "text-text-muted hover:text-text"}`}>{l.toUpperCase()}</button>
            ))}
          </div>
        )}
        {step === "experience" ? (
          <>
            <div className="text-label text-gold" data-welcome-step>{UI.stepOf[lang].replace("{n}", "1")}</div>
            <h2 id="welcome-title" className="mt-1 pe-8 text-xl font-bold tracking-tight sm:text-2xl">{UI.title[lang]}</h2>
            <p className="mt-2 text-sm text-text-muted">{UI.subExp[lang]}</p>
            <div className="mt-5 grid gap-2.5 sm:grid-cols-2" role="group" aria-label={UI.subExp[lang]}>
              {EXPERIENCES.map((x, idx) => (
                <button key={x} type="button" ref={idx === 0 ? firstRef : undefined} aria-pressed={experience === x} data-experience={x} onClick={() => onExperience?.(x)}
                  className={`rounded-xl border p-3.5 text-start transition-colors hover:border-gold/60 ${experience === x ? "border-gold/60 bg-gold/10" : "border-line bg-surface-raised"}`}>
                  <div className="flex items-center gap-2 text-sm font-semibold"><span aria-hidden>{EXP_ICON[x]}</span>{UI.expOpts[x].t[lang]}</div>
                  <div className="mt-1 text-xs leading-relaxed text-text-muted">{UI.expOpts[x].d[lang]}</div>
                </button>
              ))}
            </div>
            <div className="mt-4 text-center"><button type="button" onClick={onLater} className="text-sm text-text-muted underline-offset-4 hover:text-text hover:underline">{UI.later[lang]}</button></div>
          </>
        ) : step === "choose" ? (
          <>
            {onPrev && (
              <button type="button" onClick={onPrev} data-welcome-prev className="mb-3 flex items-center gap-1.5 rounded-md py-1 text-sm text-text-muted transition-colors hover:text-text">
                <span aria-hidden className="rtl:rotate-180">←</span>{UI.back[lang]}
              </button>
            )}
            {onPrev && <div className="text-label text-gold" data-welcome-step>{UI.stepOf[lang].replace("{n}", "2")}</div>}
            <h2 id="welcome-title" className="pe-8 text-xl font-bold tracking-tight sm:text-2xl">{UI.title[lang]}</h2>
            <p className="mt-2 text-sm text-text-muted">{UI.sub[lang]}</p>
            <div className="mt-5 grid gap-2.5 sm:grid-cols-2" role="group" aria-label={UI.title[lang]}>
              {INTERESTS.map((i, idx) => (
                <button key={i} type="button" ref={idx === 0 ? firstRef : undefined} aria-pressed={selected === i} data-interest={i} onClick={() => onChoose(i)}
                  className={`rounded-xl border p-3.5 text-start transition-colors hover:border-gold/60 ${selected === i ? "border-gold/60 bg-gold/10" : "border-line bg-surface-raised"}`}>
                  <div className="flex items-center gap-2 text-sm font-semibold"><span aria-hidden>{ICON[i]}</span>{UI.opts[i].t[lang]}</div>
                  <div className="mt-1 text-xs leading-relaxed text-text-muted">{UI.opts[i].d[lang]}</div>
                </button>
              ))}
            </div>
            <div className="mt-4 text-center"><button type="button" onClick={onLater} className="text-sm text-text-muted underline-offset-4 hover:text-text hover:underline">{UI.later[lang]}</button></div>
          </>
        ) : (
          <>
            {onBack && (
              <button type="button" onClick={onBack} data-welcome-back className="mb-3 flex items-center gap-1.5 rounded-md py-1 text-sm text-text-muted transition-colors hover:text-text">
                <span aria-hidden className="rtl:rotate-180">←</span>{UI.back[lang]}
              </button>
            )}
            <h2 id="welcome-title" className="pe-8 text-xl font-bold tracking-tight sm:text-2xl">{selected ? UI.opts[selected].t[lang] : UI.title[lang]}</h2>
            {recs.length > 0 ? (
              <>
                <p className="mt-2 text-sm text-text-muted">{UI.recTitle[lang]}</p>
                {recs.filter((r) => r.primary).map((r) => (
                  <div key={r.href} data-welcome-primary className="mt-4 rounded-xl border border-gold/60 bg-gold/10 p-4">
                    <div className="text-base font-semibold">{label(r.labelKey)}</div>
                    <p className="mt-1 text-sm text-text-muted">{UI.academyBody[lang]}</p>
                    <Link href={r.href} onClick={onDone} className="btn-primary mt-3 flex w-full items-center justify-center gap-2 text-sm">{UI.academyCta[lang]}<span aria-hidden className="rtl:rotate-180">→</span></Link>
                  </div>
                ))}
                <ul className="mt-3 space-y-2">
                  {recs.filter((r) => !r.primary).map((r) => (
                    <li key={r.href}><Link href={r.href} onClick={onDone} className="flex items-center justify-between rounded-xl border border-line bg-surface-raised px-4 py-3 text-sm font-medium transition-colors hover:border-gold/60"><span>{label(r.labelKey)}</span><span aria-hidden className="text-gold rtl:rotate-180">→</span></Link></li>
                  ))}
                </ul>
                <p className="mt-4 text-xs text-text-muted">{UI.recNote[lang]}</p>
              </>
            ) : <p className="mt-2 text-sm text-text-muted">{UI.exploreDone[lang]}</p>}
            <div className="mt-5 text-center"><button type="button" onClick={onDone} className="btn-primary text-sm">{UI.done[lang]}</button></div>
            {showSignUp && <div className="mt-3 text-center"><Link href="/sign-up" onClick={onDone} data-welcome-signup className="text-sm text-text-muted underline-offset-4 hover:text-gold hover:underline">{UI.signUp[lang]}</Link></div>}
          </>
        )}
      </div>
    </div>
  );
}

export default function WelcomePopup() {
  const { lang, t, setLang } = useLanguage();
  const { isLoaded, isSignedIn, userId } = useAuth();
  const pathname = usePathname();
  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<"experience" | "choose" | "done">("experience");
  const [selected, setSelected] = useState<Interest | null>(null);
  const [experience, setExperience] = useState<Experience | null>(null);
  // If the sign-in service is slow or blocked, treat the visitor as signed out after a moment instead of never asking.
  const [waited, setWaited] = useState(false);
  useEffect(() => { const t = setTimeout(() => setWaited(true), 2500); return () => clearTimeout(t); }, []);
  const ready = isLoaded || waited;
  const firstRef = useRef<HTMLButtonElement>(null);
  const signedIn = !!(isLoaded && isSignedIn && userId);

  // Decide once the sign-in state is known, on the pages where the popup may appear by itself.
  // Signed-in members are asked only after their account profile has been joined with this device's (lib/profileSync.ts),
  // so someone who already chose an interest - on any device, or before registering - is never asked again.
  useEffect(() => {
    if (!ready || !WELCOME_PATHS.includes(pathname)) return;
    let off = false, timer: ReturnType<typeof setTimeout> | undefined;
    const show = (cur: StoredInterest) => { timer = setTimeout(() => { if (!off) { setSelected(cur.interest); setExperience(cur.experience ?? null); setStep("experience"); setOpen(true); } }, 1200); };
    (async () => {
      const profile = isSignedIn && userId ? await syncProfile(userId) : readLocalInterest();
      if (off) return;
      if (shouldAutoAsk(profile)) show(profile);
    })();
    return () => { off = true; if (timer) clearTimeout(timer); };
  }, [ready, isSignedIn, userId, pathname]);

  // "Personalize Atlas" in the footer reopens it (from the first question) with the current choices highlighted.
  useEffect(() => {
    const reopen = () => { const cur = readLocalInterest(); setSelected(cur.interest); setExperience(cur.experience ?? null); setStep("experience"); setOpen(true); };
    window.addEventListener(INTEREST_EVENT, reopen);
    return () => window.removeEventListener(INTEREST_EVENT, reopen);
  }, []);

  // "Maybe later" / Esc / tapping outside closes it. Answers already given are kept; with no interest chosen it is not offered again on its own.
  const later = useCallback(() => {
    setOpen(false);
    if (!readLocalInterest().interest) saveProfile({ dismissed: true }, signedIn);
  }, [signedIn]);
  useEffect(() => {
    if (!open) return;
    firstRef.current?.focus();
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") later(); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, step, later]);

  if (!open) return null;
  const chooseExperience = (x: Experience) => { setExperience(x); saveProfile({ experience: x }, signedIn); setStep("choose"); };
  const choose = (i: Interest) => { setSelected(i); saveProfile({ interest: i }, signedIn); setStep("done"); };
  return (
    <WelcomeView lang={lang} t={t} selected={selected} experience={experience} step={step} onExperience={chooseExperience} onChoose={choose} onLater={later}
      onDone={() => setOpen(false)} onLang={setLang} onBack={() => setStep("choose")} onPrev={() => setStep("experience")} firstRef={firstRef} showSignUp={!signedIn} />
  );
}
