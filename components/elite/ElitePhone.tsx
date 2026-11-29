"use client";

// ELITE-PHONE-v1: the centerpiece of the Elite page. A CSS smartphone (same frame as the homepage HeroPhone) that plays a slow,
// looping demo of the Elite experience: private spot signal, entry zone and plan, TP1/TP2/TP3 and stop-loss updates, with
// notifications. All DEMO data (the S constant below): invented levels, labelled on screen, never a real signal,
// never live prices, never account data. No network, no animation library: one timer + CSS transitions. The loop pauses when the
// phone is off-screen or the tab is hidden, and reduced-motion users get one still frame (the whole story visible).
import { useEffect, useRef, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { CoinLogo } from "@/components/market/MarketBits";
import { TP_ALLOCATION } from "@/lib/tradeFeedView";

/** Illustrative levels, local to this demo (invented, labelled on screen). */
const S = { pair: "SOL/USDT", timeframe: "4H", entryLow: 148.0, entryHigh: 150.5, stop: 141.2, tp1: 158, tp2: 166, tp3: 175 } as const;
const SCREEN_W = 390;
const SCREEN_H = 844;
const STEP_MS = 3800;
const LAST = 7;
const STILL_STEP = 5; // reduced motion: signal + plan + TP1 reached + stop-loss updated, all on one frame

/** Where the demo price sits at each step (zone is 148.00 - 150.50). */
const PRICE = [153.2, 152.0, 149.4, 151.8, 158.6, 157.2, 166.4, 175.2] as const;
const NEW_STOP = S.entryLow; // the stop-loss update shown in the demo
const HITS: number[][] = [[], [], [], [], [1], [1], [1, 2], [1, 2, 3]];
const NOTIF_AT: Record<number, "signal" | "tp1" | "sl" | "tp2" | "tp3"> = { 0: "signal", 4: "tp1", 5: "sl", 6: "tp2", 7: "tp3" };
/** Which feature chip is lit at each step. */
const CHIP_AT = [0, 0, 1, 1, 2, 3, 2, 2] as const;
const CHIP_STEP = [0, 2, 4, 5] as const;

const COPY = {
  en: { notifSignal: "New private signal", notifSl: "Stop-loss updated", notifTp: "TP{n} reached", notifTpBody: "Remaining targets stay open", notifTp3: "All targets reached", now: "now", demo: "Illustrative demo with sample levels. Not a real signal.", aria: "Demo of the Atlas Elite experience on a smartphone: private spot signal, entry zone, TP1, TP2 and TP3 updates, stop-loss update and notifications" },
  fr: { notifSignal: "Nouveau signal privé", notifSl: "Stop-loss mis à jour", notifTp: "TP{n} atteint", notifTpBody: "Les objectifs restants restent ouverts", notifTp3: "Tous les objectifs atteints", now: "maintenant", demo: "Démo illustrative avec des niveaux fictifs. Ce n'est pas un vrai signal.", aria: "Démo de l'expérience Atlas Elite sur un smartphone : signal spot privé, zone d'entrée, mises à jour TP1, TP2 et TP3, mise à jour du stop-loss et notifications" },
  ar: { notifSignal: "إشارة خاصة جديدة", notifSl: "تحديث وقف الخسارة", notifTp: "تم بلوغ TP{n}", notifTpBody: "الأهداف المتبقية تبقى مفتوحة", notifTp3: "تم بلوغ كل الأهداف", now: "الآن", demo: "عرض توضيحي بمستويات تجريبية. ليست إشارة حقيقية.", aria: "عرض توضيحي لتجربة Atlas Elite على هاتف ذكي: إشارة سبوت خاصة، نطاق الدخول، تحديثات TP1 وTP2 وTP3، تحديث وقف الخسارة والإشعارات" },
} as const;

const fmt = (n: number) => n.toFixed(2);
const pos = (p: number) => Math.min(100, Math.max(0, ((p - 138) / (178 - 138)) * 100));

function Num({ children, className = "" }: { children: React.ReactNode; className?: string }) {
  return (
    <span dir="ltr" className={"font-data " + className} style={{ unicodeBidi: "isolate" }}>
      {children}
    </span>
  );
}

export default function ElitePhone() {
  const { t, lang } = useLanguage();
  const c = COPY[lang === "ar" ? "ar" : lang === "fr" ? "fr" : "en"];
  const wrapRef = useRef<HTMLDivElement>(null);
  const screenRef = useRef<HTMLDivElement>(null);
  const [scale, setScale] = useState(0.74);
  const [step, setStep] = useState(0);
  const [still, setStill] = useState(false);
  const [onScreen, setOnScreen] = useState(true);
  const [tabVisible, setTabVisible] = useState(true);

  useEffect(() => {
    const el = screenRef.current;
    if (!el || typeof ResizeObserver === "undefined") return;
    const ro = new ResizeObserver(() => setScale(el.clientWidth / SCREEN_W));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    const mq = window.matchMedia("(prefers-reduced-motion: reduce)");
    const apply = () => { setStill(mq.matches); if (mq.matches) setStep(STILL_STEP); };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, []);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting), { threshold: 0.15 });
    io.observe(el);
    const vis = () => setTabVisible(!document.hidden);
    document.addEventListener("visibilitychange", vis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", vis);
    };
  }, []);

  const playing = !still && onScreen && tabVisible;
  useEffect(() => {
    if (!playing) return;
    // Hold the finished story one extra beat, then start over from the first notification.
    const id = setTimeout(() => setStep((s) => (s >= LAST ? 0 : s + 1)), step === LAST ? STEP_MS * 1.6 : STEP_MS);
    return () => clearTimeout(id);
  }, [playing, step]);

  const s = step;
  const hit = HITS[s];
  const price = PRICE[s];
  const stop = s >= 5 ? NEW_STOP : S.stop;
  const cardOn = s >= 1;
  const planOn = s >= 3;
  const state = s === 1 ? "waiting" : s === 2 ? "inZone" : s === 3 ? "active" : s === 7 ? "completed" : s >= 4 ? "tpHit" : "waiting";
  const lastTp = hit.length ? `TP${hit[hit.length - 1]}` : "";
  const notif = NOTIF_AT[s];
  const tps = [S.tp1, S.tp2, S.tp3];
  const chips = [t("eliteSection.f1"), t("tradeFeed.entryZone"), t("eliteSection.f3"), t("eliteSection.f4")];
  const stateTone = state === "tpHit" || state === "completed" ? "bull" : "gold";

  let notifTitle = "", notifBody = "";
  if (notif === "signal") { notifTitle = c.notifSignal; notifBody = `${S.pair} · ${t("tradeFeed.entryZone")} ${fmt(S.entryLow)} – ${fmt(S.entryHigh)}`; }
  else if (notif === "sl") { notifTitle = c.notifSl; notifBody = `${t("tradeFeed.stopLoss")} ${fmt(S.stop)} → ${fmt(NEW_STOP)}`; }
  else if (notif === "tp3") { notifTitle = c.notifTp.replace("{n}", "3"); notifBody = c.notifTp3; }
  else if (notif) { const n = notif === "tp1" ? "1" : "2"; notifTitle = c.notifTp.replace("{n}", n); notifBody = c.notifTpBody; }

  return (
    <figure ref={wrapRef} className="m-0 w-full">
      <style>{`
        @keyframes ep-banner { 0% { opacity: 0; transform: translateY(-120%); } 12%, 82% { opacity: 1; transform: translateY(0); } 100% { opacity: 0; transform: translateY(-120%); } }
        @keyframes ep-float { 0%, 100% { transform: translateY(0); } 50% { transform: translateY(-8px); } }
        @keyframes ep-pulse { 0% { transform: scale(1); opacity: .55; } 80%, 100% { transform: scale(2.4); opacity: 0; } }
        @keyframes ep-glow { 0%, 100% { opacity: .55; } 50% { opacity: .9; } }
        .ep-banner { animation: ep-banner ${STEP_MS - 300}ms cubic-bezier(.22,.61,.36,1) both; }
        .ep-float { animation: ep-float 7s ease-in-out infinite; }
        .ep-ping { animation: ep-pulse 2.4s cubic-bezier(0,0,.2,1) infinite; }
        .ep-glow { animation: ep-glow 6s ease-in-out infinite; }
        .ep-t { transition: all 900ms cubic-bezier(.22,.61,.36,1); }
        @media (prefers-reduced-motion: reduce) { .ep-float, .ep-ping, .ep-glow { animation: none; } .ep-t { transition: none; } .ep-banner { animation: none; opacity: 0; } }
      `}</style>

      <div className="relative mx-auto w-full max-w-[290px] sm:max-w-[320px]">
        {/* soft gold halo behind the phone */}
        <div aria-hidden className="ep-glow pointer-events-none absolute -inset-10 rounded-full bg-[radial-gradient(closest-side,color-mix(in_srgb,var(--gold)_28%,transparent),transparent)] blur-2xl" />
        <div className="ep-float relative">
          <div
            role="img"
            aria-label={c.aria}
            className="relative rounded-[2.7rem] border border-white/10 bg-[#14181f] p-[7px] shadow-[0_34px_70px_-20px_rgba(0,0,0,0.7),0_0_0_1px_rgba(245,185,66,0.18)]"
          >
            <span aria-hidden className="absolute -start-[3px] top-24 h-10 w-[3px] rounded-s bg-[#14181f]" />
            <span aria-hidden className="absolute -end-[3px] top-32 h-16 w-[3px] rounded-e bg-[#14181f]" />
            {/* glass reflection */}
            <span aria-hidden className="pointer-events-none absolute inset-[7px] z-10 rounded-[2.1rem] bg-[linear-gradient(115deg,rgba(255,255,255,0.07),transparent_28%)]" />

            <div ref={screenRef} className="relative overflow-hidden rounded-[2.1rem] bg-bg" style={{ height: SCREEN_H * scale }}>
              <div aria-hidden className="absolute left-0 top-0 origin-top-left text-text" style={{ width: SCREEN_W, height: SCREEN_H, transform: `scale(${scale})` }}>
                {/* status bar + island */}
                <div className="flex items-center justify-between px-7 pt-3 text-[13px] font-semibold" dir="ltr">
                  <span>9:41</span>
                  <span className="absolute left-1/2 top-2.5 h-[26px] w-[96px] -translate-x-1/2 rounded-full bg-black" />
                  <span className="flex items-center gap-1.5">
                    <svg width="16" height="11" viewBox="0 0 16 11" fill="currentColor"><rect x="0" y="7" width="3" height="4" rx="1" /><rect x="4.3" y="5" width="3" height="6" rx="1" /><rect x="8.6" y="2.5" width="3" height="8.5" rx="1" /><rect x="12.9" y="0" width="3" height="11" rx="1" /></svg>
                    <svg width="24" height="11" viewBox="0 0 24 11" fill="none" stroke="currentColor"><rect x="0.5" y="0.5" width="20" height="10" rx="3" opacity="0.6" /><rect x="2" y="2" width="15" height="7" rx="1.6" fill="currentColor" stroke="none" /><rect x="22" y="3.5" width="1.6" height="4" rx="0.8" fill="currentColor" stroke="none" opacity="0.6" /></svg>
                  </span>
                </div>

                {/* app header */}
                <div className="flex items-center gap-2.5 px-4 pt-5">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src="/brand/icon-192.png" alt="" width={32} height={32} className="rounded-lg border border-line" />
                  <span className="font-heading text-xl font-bold">Atlas</span>
                  <span className="rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-gold">Elite</span>
                  <span className="ms-auto rounded-full border border-line px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-text-muted">{t("homeApp.demoBadge")}</span>
                </div>

                {/* notification banner: remounts each step so the CSS animation replays */}
                {notif && !still && (
                  <div key={step} className="ep-banner absolute inset-x-3 top-12 z-20 flex items-center gap-3 rounded-2xl border border-gold/30 bg-surface-raised/95 p-3 shadow-[0_14px_32px_-10px_rgba(0,0,0,0.7)] backdrop-blur">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src="/brand/icon-192.png" alt="" width={36} height={36} className="rounded-lg" />
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center justify-between gap-2 text-[11px] uppercase tracking-wide text-text-muted">
                        <span>Atlas Elite</span>
                        <span>{c.now}</span>
                      </div>
                      <div className={"truncate text-[14px] font-semibold " + (notif === "sl" ? "text-gold" : notif === "signal" ? "text-text" : "text-bull")}>{notifTitle}</div>
                      <div className="truncate text-[12px] text-text-muted">{notifBody}</div>
                    </div>
                  </div>
                )}

                {/* waiting state before the first signal */}
                <div className={"ep-t absolute inset-x-4 top-[150px] " + (cardOn ? "opacity-0" : "opacity-100")}>
                  <div className="card flex items-center gap-3 p-4">
                    <span className="relative flex h-3 w-3"><span className="ep-ping absolute inset-0 rounded-full bg-gold" /><span className="relative h-3 w-3 rounded-full bg-gold" /></span>
                    <span className="text-[14px] text-text-muted">{t("eliteSection.f1")}</span>
                  </div>
                </div>

                {/* signal card */}
                <div className={"ep-t absolute inset-x-4 top-[124px] " + (cardOn ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0")}>
                  <div className="overflow-hidden rounded-2xl border border-gold/25 bg-gradient-to-b from-surface-raised to-surface shadow-[0_18px_44px_-24px_color-mix(in_srgb,var(--gold)_55%,transparent)]">
                    <div className={"h-px w-full bg-gradient-to-r from-transparent to-transparent " + (stateTone === "bull" ? "via-bull" : "via-gold")} />
                    <div className="space-y-3.5 p-4">
                      <div className="flex items-center gap-3">
                        <div className="rounded-full p-0.5 ring-1 ring-gold/40"><CoinLogo base="SOL" size={36} /></div>
                        <div className="min-w-0">
                          <div className="font-heading text-[19px] font-semibold leading-tight"><Num>{S.pair}</Num></div>
                          <div className="mt-1 flex items-center gap-1.5">
                            <span className="rounded-md border border-bull/40 bg-bull/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-bull">{t("risk.long")}</span>
                            <span className="rounded-md border border-gold/40 bg-gold/10 px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-gold">{t("tradeFeed.spot")}</span>
                            <span className="rounded-md border border-line px-1.5 py-0.5 text-[10px] text-text-muted"><Num>{S.timeframe}</Num></span>
                          </div>
                        </div>
                        <div className="ms-auto text-end">
                          <div className="text-[10px] uppercase tracking-wide text-text-muted">{t("tradeFeed.live")}</div>
                          <Num className={"ep-t text-[18px] font-bold " + (s >= 4 ? "text-bull" : "")}>${fmt(price)}</Num>
                        </div>
                      </div>

                      <span className={"inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium " + (stateTone === "bull" ? "border-bull/40 bg-bull/10 text-bull" : "border-gold/40 bg-gold/10 text-gold")}>
                        <span className="h-1.5 w-1.5 rounded-full bg-current" />
                        {t(`tradeFeed.${state === "waiting" ? "stWaiting" : state === "inZone" ? "stInZone" : state === "active" ? "stActive" : state === "completed" ? "stCompleted" : "stTpHit"}`)}
                        {lastTp && state !== "active" && <><span>·</span><Num>{lastTp}</Num></>}
                      </span>

                      {/* price map */}
                      <div className="relative h-8" dir="ltr">
                        <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-line" />
                        <div className="ep-t absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-gradient-to-r from-bear/70 to-bear/10" style={{ left: `${pos(stop)}%`, width: `${pos(S.entryLow) - pos(stop)}%` }} />
                        <div className="absolute top-1/2 h-4 -translate-y-1/2 rounded-sm border border-gold/60 bg-gold/25" style={{ left: `${pos(S.entryLow)}%`, width: `${pos(S.entryHigh) - pos(S.entryLow)}%` }} />
                        <div className="absolute top-1/2 h-1 -translate-y-1/2 rounded-full bg-gradient-to-r from-bull/10 to-bull/70" style={{ left: `${pos(S.entryHigh)}%`, width: `${pos(S.tp3) - pos(S.entryHigh)}%` }} />
                        <span className="ep-t absolute top-1/2 h-5 w-0.5 -translate-x-1/2 -translate-y-1/2 rounded bg-bear" style={{ left: `${pos(stop)}%` }} />
                        {tps.map((p, i) => (
                          <span key={i} className={"ep-t absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px] border-2 border-bull " + (hit.includes(i + 1) ? "bg-bull" : "bg-surface")} style={{ left: `${pos(p)}%` }} />
                        ))}
                        <span className="ep-t absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-bg bg-text shadow" style={{ left: `${pos(price)}%` }} />
                      </div>

                      <div className="grid grid-cols-2 gap-2.5">
                        <div className="rounded-xl border border-line bg-surface/60 p-2.5">
                          <div className="text-[10px] uppercase tracking-wide text-text-muted">{t("tradeFeed.entryZone")}</div>
                          <Num className="mt-0.5 block text-[14px] font-semibold">{fmt(S.entryLow)} – {fmt(S.entryHigh)}</Num>
                        </div>
                        <div className={"ep-t rounded-xl border p-2.5 " + (s === 5 ? "border-gold/60 bg-gold/10" : "border-line bg-surface/60")}>
                          <div className="text-[10px] uppercase tracking-wide text-text-muted">{t("tradeFeed.stopLoss")}</div>
                          <Num className={"mt-0.5 block text-[14px] font-semibold " + (s >= 5 ? "text-gold" : "text-bear")}>{fmt(stop)}</Num>
                        </div>
                      </div>
                    </div>
                  </div>
                </div>

                {/* take-profit plan */}
                <div className={"ep-t absolute inset-x-4 top-[484px] " + (planOn ? "translate-y-0 opacity-100" : "translate-y-6 opacity-0")}>
                  <div className="card p-4">
                    <div className="mb-2.5 flex items-center justify-between">
                      <span className="text-label text-text-muted">{t("tradeFeed.targets")}</span>
                      <span className="text-[10px] uppercase tracking-wide text-text-muted">{t("tradeFeed.ofPosition")}</span>
                    </div>
                    <div className="space-y-2">
                      {tps.map((p, i) => {
                        const reached = hit.includes(i + 1);
                        const next = !reached && (i === 0 || hit.includes(i));
                        return (
                          <div key={i} className={"ep-t flex items-center gap-3 rounded-xl border px-3 py-2.5 " + (reached ? "border-bull/40 bg-bull/10" : next ? "border-gold/40 bg-gold/5" : "border-line bg-surface/50")}>
                            <span className={"ep-t flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[10px] font-bold " + (reached ? "bg-bull text-bg" : "border border-line text-text-muted")}>
                              {reached ? "✓" : i + 1}
                            </span>
                            <span className="font-data text-[13px] font-semibold">TP{i + 1}</span>
                            <Num className="text-[14px] font-semibold">${fmt(p)}</Num>
                            <Num className="ms-auto text-[12px] text-text-muted">{TP_ALLOCATION[i]}%</Num>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                </div>

                {/* premium member footer */}
                <div className="absolute inset-x-4 bottom-6 flex items-center justify-center gap-2 text-[11px] uppercase tracking-[0.18em] text-gold/80">
                  <span aria-hidden className="h-px w-8 bg-gold/40" />
                  <span>⚜ Atlas Elite</span>
                  <span aria-hidden className="h-px w-8 bg-gold/40" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* feature chips: they follow the demo and also act as a scrubber */}
      <div className="mx-auto mt-7 grid max-w-md grid-cols-2 gap-2">
        {chips.map((label, i) => {
          const active = CHIP_AT[s] === i;
          return (
            <button
              key={i}
              type="button"
              onClick={() => { setStep(CHIP_STEP[i]); }}
              aria-pressed={active}
              className={
                "ep-t rounded-xl border px-3 py-2.5 text-start text-xs leading-snug sm:text-sm " +
                (active ? "border-gold/60 bg-gold/10 text-text" : "border-line bg-surface text-text-muted hover:border-text-muted")
              }
            >
              <span className={"me-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle " + (active ? "bg-gold" : "bg-line")} />
              {label}
            </button>
          );
        })}
      </div>
      <figcaption className="mt-3 text-center text-xs text-text-muted">{c.demo}</figcaption>
    </figure>
  );
}
