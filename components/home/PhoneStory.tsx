"use client";

// PHONE-STORY-v1: shared plumbing for the homepage phone walkthroughs (Hero and Investor). It follows the Elite phone's
// presentation: one timer steps through a scripted story (3.8 s per step, a longer pause on the last one), CSS transitions
// and entrance animations only, the loop pauses when the phone is off-screen or the tab is hidden, and reduced-motion users
// get one still frame. The chips under the phone follow the story and also work as a scrubber (also with reduced motion).
// No network, no animation library. ElitePhone.tsx is not touched and does not use this file.
import { useEffect, useRef, useState, type ReactNode, type RefObject } from "react";

export const STEP_MS = 3800;
export const SCREEN_W = 390;
export const SCREEN_H = 844;

export function usePhoneStory(last: number, stillStep: number) {
  const wrapRef = useRef<HTMLElement>(null);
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
    const apply = () => { setStill(mq.matches); if (mq.matches) setStep(stillStep); };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [stillStep]);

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
    // Hold the finished story one extra beat, then start over from the first step.
    const id = setTimeout(() => setStep((s) => (s >= last ? 0 : s + 1)), step === last ? STEP_MS * 1.6 : STEP_MS);
    return () => clearTimeout(id);
  }, [playing, step, last]);

  return { wrapRef, screenRef, scale, step, setStep, still };
}

const CSS = `
  @keyframes ps-in { from { opacity: 0; transform: translateY(10px); } to { opacity: 1; transform: translateY(0); } }
  @keyframes ps-grow { from { transform: scaleX(0); } to { transform: scaleX(1); } }
  @keyframes ps-draw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
  @keyframes ps-type { from { max-width: 0; } to { max-width: calc(var(--n) * 1ch); } }
  @keyframes ps-tap { 0% { opacity: 0; transform: scale(.4); } 30% { opacity: .9; } 100% { opacity: 0; transform: scale(1.7); } }
  @keyframes ps-flash { 0% { background-color: color-mix(in srgb, var(--bull) 30%, transparent); } 100% { background-color: transparent; } }
  @keyframes ps-pulse { 0%, 100% { opacity: 1; } 50% { opacity: .45; } }
  .ps-screen { animation: ps-in 500ms cubic-bezier(.22,.61,.36,1) both; }
  .ps-in { animation: ps-in 600ms cubic-bezier(.22,.61,.36,1) both; }
  .ps-grow { transform-origin: left center; animation: ps-grow 900ms cubic-bezier(.22,.61,.36,1) both; }
  [dir="rtl"] .ps-grow { transform-origin: right center; }
  .ps-draw { stroke-dasharray: 1; animation: ps-draw 1500ms cubic-bezier(.22,.61,.36,1) both; }
  .ps-type { display: inline-block; overflow: hidden; white-space: nowrap; vertical-align: bottom; max-width: 0; animation: ps-type var(--d, 700ms) steps(var(--n)) var(--dl, 0ms) forwards; }
  .ps-tap { animation: ps-tap 900ms ease-out var(--dl, 0ms) both; }
  .ps-flash { animation: ps-flash 1800ms ease-out var(--dl, 0ms) both; }
  .ps-pulse { animation: ps-pulse 1200ms ease-in-out infinite; }
  .ps-out { animation: ps-out 400ms ease 1500ms forwards; }
  @keyframes ps-out { to { opacity: 0; } }
  .ps-t { transition: all 900ms cubic-bezier(.22,.61,.36,1); }
  @media (prefers-reduced-motion: reduce) {
    .ps-screen, .ps-in, .ps-grow, .ps-flash, .ps-pulse { animation: none; }
    .ps-draw { animation: none; stroke-dashoffset: 0; }
    .ps-type { animation: none; max-width: none; }
    .ps-tap { animation: none; opacity: 0; }
    .ps-out { animation: none; display: none; }
    .ps-t { transition: none; }
  }
`;

/** The same phone frame, screen scaling and status bar as the other homepage phones. `children` is the 390 x 844 screen. */
export function PhoneShell({
  wrapRef, screenRef, scale, widthClass, aria, children, below,
}: {
  wrapRef: RefObject<HTMLElement | null>; screenRef: RefObject<HTMLDivElement | null>; scale: number; widthClass: string; aria: string; children: ReactNode; below: ReactNode;
}) {
  return (
    <figure ref={wrapRef as RefObject<HTMLElement>} className="m-0 w-full">
      <style>{CSS}</style>
      <div className={`${widthClass} mx-auto w-full`}>
        <div
          role="img"
          aria-label={aria}
          className="relative rounded-[2.7rem] border border-white/10 bg-[#14181f] p-[7px] shadow-[0_28px_60px_-18px_rgba(0,0,0,0.65),0_0_0_1px_rgba(245,185,66,0.12)]"
        >
          <span aria-hidden className="absolute -start-[3px] top-24 h-10 w-[3px] rounded-s bg-[#14181f]" />
          <span aria-hidden className="absolute -end-[3px] top-32 h-16 w-[3px] rounded-e bg-[#14181f]" />
          <div ref={screenRef} className="relative overflow-hidden rounded-[2.1rem] bg-bg" style={{ height: SCREEN_H * scale }}>
            <div aria-hidden className="absolute left-0 top-0 origin-top-left text-text" style={{ width: SCREEN_W, height: SCREEN_H, transform: `scale(${scale})` }}>
              <div className="flex items-center justify-between px-7 pt-3 text-[13px] font-semibold" dir="ltr">
                <span>9:41</span>
                <span className="absolute left-1/2 top-2.5 h-[26px] w-[96px] -translate-x-1/2 rounded-full bg-black" />
                <span className="flex items-center gap-1.5">
                  <svg width="16" height="11" viewBox="0 0 16 11" fill="currentColor"><rect x="0" y="7" width="3" height="4" rx="1" /><rect x="4.3" y="5" width="3" height="6" rx="1" /><rect x="8.6" y="2.5" width="3" height="8.5" rx="1" /><rect x="12.9" y="0" width="3" height="11" rx="1" /></svg>
                  <svg width="24" height="11" viewBox="0 0 24 11" fill="none" stroke="currentColor"><rect x="0.5" y="0.5" width="20" height="10" rx="3" opacity="0.6" /><rect x="2" y="2" width="15" height="7" rx="1.6" fill="currentColor" stroke="none" /><rect x="22" y="3.5" width="1.6" height="4" rx="0.8" fill="currentColor" stroke="none" opacity="0.6" /></svg>
                </span>
              </div>
              {children}
              <span className="absolute bottom-2 left-1/2 h-1 w-28 -translate-x-1/2 rounded-full bg-text/40" />
            </div>
          </div>
        </div>
      </div>
      {below}
    </figure>
  );
}

/** Step chips (like the Elite phone's): they follow the story and jump to a step when tapped. */
export function StoryChips({ labels, activeChip, stepOf, onPick, cols }: { labels: string[]; activeChip: number; stepOf: readonly number[]; onPick: (step: number) => void; cols: string }) {
  return (
    <div className={`mx-auto mt-6 grid max-w-md gap-2 ${cols}`}>
      {labels.map((label, i) => {
        const active = activeChip === i;
        return (
          <button
            key={i}
            type="button"
            onClick={() => onPick(stepOf[i])}
            aria-pressed={active}
            className={"ps-t rounded-xl border px-2.5 py-2 text-start text-[11px] leading-snug sm:text-xs " + (active ? "border-gold/60 bg-gold/10 text-text" : "border-line bg-surface text-text-muted hover:border-text-muted")}
          >
            <span className={"me-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle " + (active ? "bg-gold" : "bg-line")} />
            {label}
          </button>
        );
      })}
    </div>
  );
}

/** "Step 3 of 6" + what the visitor learns / does on this step. */
export function StepExplainer({ n, total, title, body, word }: { n: number; total: number; title: string; body: string; word: string }) {
  return (
    <div className="mx-auto mt-4 min-h-[5.25rem] max-w-md text-center" dir="auto">
      <div className="text-[11px] font-semibold uppercase tracking-[0.14em] text-gold"><span dir="ltr">{word} {n} / {total}</span> · {title}</div>
      <p className="mt-1.5 text-sm leading-relaxed text-text-muted">{body}</p>
    </div>
  );
}

/** A value that types itself in (CSS only). `n` is its length in characters. */
export function Typed({ text, delay = 0, dur = 700, on = true }: { text: string; delay?: number; dur?: number; on?: boolean }) {
  if (!on) return <>{text}</>;
  return <span className="ps-type" style={{ ["--n" as string]: text.length, ["--d" as string]: `${dur}ms`, ["--dl" as string]: `${delay}ms` }}>{text}</span>;
}

export function Num({ children, className = "" }: { children: ReactNode; className?: string }) {
  return <span dir="ltr" className={"font-data " + className} style={{ unicodeBidi: "isolate" }}>{children}</span>;
}
