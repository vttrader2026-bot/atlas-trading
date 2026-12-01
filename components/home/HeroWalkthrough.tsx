"use client";

// HERO-WALKTHROUGH-v1: the homepage hero phone as a guided, looping "how to use Atlas Trading" walkthrough, one real
// tool per step: Market, Radar, Analyzer, Charts (spot long-position tool), Risk Calculator and Trade Plan. It follows a
// single demo idea (NEAR/USDT, a spot long) from the market overview to a saved plan. Same presentation as the Elite
// phone (see PhoneStory.tsx). Sizing and the long-position maths come from the real code (calcRiskBased, longStats).
// All DEMO data, labelled on screen: invented prices, never a live signal, never a real account or trade.
import { useLanguage } from "@/lib/i18n";
import { calcRiskBased } from "@/lib/riskCalc";
import { longStats } from "@/lib/drawingKinds/long";
import { chartExtras } from "@/lib/chartExtras";
import { CoinLogo } from "@/components/market/MarketBits";
import { DEMO_INTEL, DEMO_MARKET, DEMO_RADAR, fmtPct, fmtUsd } from "@/lib/demoHero";
import { Num, PhoneShell, StepExplainer, StoryChips, Typed, usePhoneStory } from "@/components/home/PhoneStory";

const LAST = 5;
const STILL_STEP = 3; // reduced motion: the chart with the planned long position
const ORDER = [0, 1, 2, 3, 4, 5] as const;
const NAV = ["nav.markets", "nav.radar", "nav.analyzer", "nav.charts", "nav.riskCalculator", "nav.tradePlan"] as const;

// One demo idea carried through every step: a spot long on NEAR.
const ENTRY = 4.85, STOP = 4.55, TARGET = 5.6, BALANCE = 5000, RISK_PCT = 1;
const SIZING = calcRiskBased({ balance: BALANCE, riskPct: RISK_PCT, entry: ENTRY, stop: STOP, tp: TARGET });
const SZ = SIZING.ok ? SIZING.value : null;
const STATS = longStats(ENTRY, STOP, TARGET);
const px = (n: number) => n.toFixed(2);

const COPY = {
  en: {
    step: "Step", demo: "Demo",
    aria: "Demo of how to use Atlas Trading on a smartphone: Market, Radar, Analyzer, Charts, Risk Calculator and Trade Plan. Demo data, not a real signal.",
    note: "Demo data for illustration. Not live prices, not a real signal, not financial advice.",
    cap: [
      ["Check the market first", "Start with the big picture: BTC and ETH, market sentiment (Fear & Greed) and Bitcoin dominance, all in one place."],
      ["Find coins getting stronger", "Radar ranks spot coins that are beating Bitcoin. Tap one to analyze it."],
      ["Check the setup", "Upload a chart screenshot. Atlas reads the pair and timeframe, then checks structure, volume, the higher timeframe and the room to the target."],
      ["Mark the plan on the chart", "Draw a long position with entry, stop-loss and target, then drag the levels to adjust. Spot only: no shorting."],
      ["Size the position", "Enter your balance, the % you risk and your stop. Atlas gives the position size, so a loss stays small and planned."],
      ["Save your trade plan", "Put the numbers and your reasoning in a Trade Plan, then save it to your journal to review later."],
    ],
    reading: "Reading chart…", file: "near_4h.png", period: "30D", balanceL: "Account balance (USDT)", riskL: "Risk per trade (%)", targetL: "Take-profit price",
    ch: ["Structure", "Volume", "Higher TF", "Target room"], planned: "Planned", reasonL: "Reasoning",
    reason: "Higher low held, volume rising, room to 5.60.", unit: "NEAR",
  },
  fr: {
    step: "Étape", demo: "Démo",
    aria: "Démo de l'utilisation d'Atlas Trading sur un smartphone : Marché, Radar, Analyseur, Graphiques, Calculateur de risque et Plan de trade. Données fictives, pas un vrai signal.",
    note: "Données fictives pour illustration. Pas de prix en direct, pas un vrai signal, pas un conseil financier.",
    cap: [
      ["Regardez d'abord le marché", "Commencez par la vue d'ensemble : BTC et ETH, le sentiment du marché (Peur et Cupidité) et la dominance du Bitcoin, au même endroit."],
      ["Repérez les cryptos qui se renforcent", "Le Radar classe les cryptos spot qui battent le Bitcoin. Touchez-en une pour l'analyser."],
      ["Vérifiez le setup", "Importez une capture du graphique. Atlas lit la paire et l'unité de temps, puis vérifie la structure, le volume, l'unité supérieure et la marge jusqu'à l'objectif."],
      ["Posez le plan sur le graphique", "Dessinez une position longue avec entrée, stop et objectif, puis déplacez les niveaux. Spot uniquement : pas de vente à découvert."],
      ["Dimensionnez la position", "Saisissez votre solde, le % risqué et votre stop. Atlas donne la taille de position : la perte reste petite et prévue."],
      ["Enregistrez votre plan de trade", "Mettez les chiffres et votre raisonnement dans un Plan de trade, puis enregistrez-le dans votre journal pour le revoir."],
    ],
    reading: "Lecture du graphique…", file: "near_4h.png", period: "30J", balanceL: "Solde du compte (USDT)", riskL: "Risque par trade (%)", targetL: "Prix de prise de profit",
    ch: ["Structure", "Volume", "UT supérieure", "Marge cible"], planned: "Prévu", reasonL: "Raisonnement",
    reason: "Creux plus haut tenu, volume en hausse, marge jusqu'à 5,60.", unit: "NEAR",
  },
  ar: {
    step: "الخطوة", demo: "تجريبي",
    aria: "عرض توضيحي لاستخدام Atlas Trading على هاتف ذكي: السوق والرادار والمحلل والشارت وحاسبة المخاطر وخطة الصفقة. بيانات تجريبية وليست توصية حقيقية.",
    note: "بيانات تجريبية للتوضيح. ليست أسعارًا مباشرة ولا توصية حقيقية ولا نصيحة مالية.",
    cap: [
      ["ابدأ بنظرة على السوق", "ابدأ بالصورة الكبيرة: BTC وETH ومعنويات السوق (الخوف والطمع) وهيمنة البيتكوين في مكان واحد."],
      ["اعثر على العملات الأقوى", "يرتّب الرادار عملات السبوت التي تتفوق على البيتكوين. اضغط على واحدة لتحليلها."],
      ["افحص الإعداد", "ارفع لقطة شاشة للشارت. يقرأ Atlas الزوج والإطار الزمني ثم يفحص الهيكل والحجم والإطار الأعلى والمساحة حتى الهدف."],
      ["ارسم خطتك على الشارت", "ارسم صفقة شراء بنقطة الدخول ووقف الخسارة والهدف، ثم اسحب المستويات لتعديلها. سبوت فقط: بلا بيع على المكشوف."],
      ["حدّد حجم الصفقة", "أدخل رصيدك ونسبة المخاطرة ووقف الخسارة. يعطيك Atlas حجم الصفقة لتبقى الخسارة صغيرة ومخططًا لها."],
      ["احفظ خطة صفقتك", "ضع الأرقام ومبرراتك في خطة صفقة ثم احفظها في يومياتك لمراجعتها لاحقًا."],
    ],
    reading: "جارٍ قراءة الشارت…", file: "near_4h.png", period: "30 يوم", balanceL: "رصيد الحساب (USDT)", riskL: "المخاطرة لكل صفقة (%)", targetL: "سعر جني الربح",
    ch: ["الهيكل", "الحجم", "الإطار الأعلى", "مساحة الهدف"], planned: "مخططة", reasonL: "المبررات",
    reason: "قاع أعلى صامد وحجم متزايد ومساحة حتى 5.60.", unit: "NEAR",
  },
} as const;
type Copy = (typeof COPY)[keyof typeof COPY];
type T = (k: string) => string;

function Spark({ values, up, draw }: { values: readonly number[]; up: boolean; draw?: boolean }) {
  const min = Math.min(...values), span = Math.max(...values) - min || 1;
  const pts = values.map((v, i) => `${((i / (values.length - 1)) * 100).toFixed(1)},${(26 - ((v - min) / span) * 22).toFixed(1)}`).join(" ");
  return (
    <svg viewBox="0 0 100 28" preserveAspectRatio="none" className="h-8 w-full" aria-hidden="true">
      <polyline className={draw ? "ps-draw" : ""} pathLength={1} points={pts} fill="none" stroke={up ? "var(--bull)" : "var(--bear)"} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" vectorEffect="non-scaling-stroke" />
    </svg>
  );
}

function Market({ t }: { t: T }) {
  const coins = [DEMO_MARKET.btc, DEMO_MARKET.eth];
  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        {coins.map((c, i) => (
          <section key={c.symbol} className="card ps-in p-3" style={{ animationDelay: `${i * 140}ms` }}>
            <div className="flex items-center gap-1.5"><CoinLogo base={c.symbol} size={20} /><span className="font-data text-[13px] font-semibold">{c.symbol}</span><Num className="ms-auto text-[12px] text-bull">{fmtPct(c.changePct)}</Num></div>
            <Num className="mt-1.5 block text-[17px] font-semibold leading-tight">{fmtUsd(c.price)}</Num>
            <Spark values={c.series} up draw />
          </section>
        ))}
      </div>
      <section className="card ps-in mt-2.5 p-3.5" style={{ animationDelay: "320ms" }}>
        <div className="flex items-baseline justify-between"><h2 className="text-label text-text-muted">{t("homeApp.heroFearGreed")}</h2><Num className="text-[22px] font-bold text-bull">{DEMO_INTEL.fearGreed}</Num></div>
        <div className="relative mt-2.5 h-2.5 rounded-full" dir="ltr" style={{ background: "linear-gradient(90deg, var(--bear), var(--gold, #f5b942) 50%, var(--bull))" }}>
          <span className="ps-t absolute top-1/2 h-4 w-1.5 -translate-y-1/2 rounded-full bg-text shadow" style={{ left: `${DEMO_INTEL.fearGreed}%` }} />
        </div>
        <div className="mt-1.5 text-[12px] font-semibold text-bull">{t("homeApp.heroGreed")}</div>
      </section>
      <section className="card ps-in mt-2.5 flex items-center justify-between p-3.5" style={{ animationDelay: "480ms" }}>
        <h2 className="text-label text-text-muted">{t("homeApp.heroDominance")}</h2>
        <Num className="text-[20px] font-bold">{DEMO_INTEL.btcDominancePct}%</Num>
      </section>
      <section className="card mt-2.5 p-0">
        <ul className="divide-y divide-line">
          {[["BTC", DEMO_MARKET.btc.price, DEMO_MARKET.btc.changePct], ["ETH", DEMO_MARKET.eth.price, DEMO_MARKET.eth.changePct], ["NEAR", 4.85, 3.12]].map(([sym, price, chg], i) => (
            <li key={sym as string} className="ps-in flex items-center gap-2.5 px-3.5 py-2.5" style={{ animationDelay: `${700 + i * 220}ms` }}>
              <CoinLogo base={sym as string} size={24} /><span className="font-data text-[13px] font-semibold">{sym as string}</span>
              <Num className="ms-auto text-[13px]">{fmtUsd(price as number)}</Num><Num className="w-16 text-end text-[12px] text-bull">{fmtPct(chg as number)}</Num>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Radar({ t, c }: { t: T; c: Copy }) {
  const max = Math.max(...DEMO_RADAR.map((r) => r.vsBtcPct));
  return (
    <>
      <section className="card mt-3 p-3.5">
        <div className="flex items-center justify-between"><h2 className="text-label text-text-muted">{t("homeApp.heroBeatBtc")}</h2><Num className="text-[11px] text-text-muted">{c.period}</Num></div>
        <ul className="mt-2 space-y-2">
          {DEMO_RADAR.map((r, i) => (
            <li key={r.symbol} className={`ps-in relative rounded-xl border px-3 py-2.5 ${r.symbol === "NEAR" ? "border-gold/60 bg-gold/10" : "border-line"}`} style={{ animationDelay: `${150 + i * 220}ms` }}>
              <div className="flex items-center gap-2"><CoinLogo base={r.symbol} size={24} /><span className="font-data text-[14px] font-semibold">{r.symbol}</span><Num className="ms-auto text-[14px] font-semibold text-bull">{fmtPct(r.vsBtcPct)}</Num></div>
              <div className="mt-2 h-1.5 rounded-full bg-surface-raised" dir="ltr"><div className="ps-grow h-full rounded-full bg-bull" style={{ width: `${(r.vsBtcPct / max) * 100}%`, animationDelay: `${400 + i * 220}ms` }} /></div>
              {r.symbol === "NEAR" && <span aria-hidden className="ps-tap pointer-events-none absolute end-8 top-3 h-8 w-8 rounded-full bg-gold/60" style={{ ["--dl" as string]: "1900ms" }} />}
            </li>
          ))}
        </ul>
      </section>
      <section className="card ps-in mt-2.5 border-gold/50 p-3.5" style={{ animationDelay: "2300ms" }}>
        <div className="flex items-center gap-2.5"><CoinLogo base="NEAR" size={26} /><span className="font-data text-[14px] font-semibold">NEAR/USDT</span><Num className="ms-auto text-[13px]">{fmtUsd(4.85)}</Num></div>
        <div className="mt-3 flex gap-2"><span className="btn-primary !px-4 !py-1.5 text-[12px]">{t("nav.analyzer")}</span><span className="btn-secondary !px-4 !py-1.5 text-[12px]">{t("nav.charts")}</span></div>
      </section>
    </>
  );
}

function Analyzer({ t, c }: { t: T; c: Copy }) {
  return (
    <>
      <section className="card ps-in mt-3 p-3.5">
        <div className="flex items-center gap-3 rounded-xl border border-dashed border-line p-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-surface-raised text-lg" aria-hidden>🖼</span>
          <div className="min-w-0"><div className="truncate text-[12px] font-medium">{c.file}</div><div className="ps-out mt-0.5 text-[10px] text-text-muted"><span className="ps-pulse inline-block">{c.reading}</span></div></div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2.5">
          <div><div className="mb-0.5 text-[11px] text-text-muted">{t("analyzer.pairLabel")}</div><div className="input !py-1.5 !text-[13px] font-data"><Typed text="NEAR/USDT" delay={600} dur={500} /></div></div>
          <div><div className="mb-0.5 text-[11px] text-text-muted">{t("analyzer.timeframeLabel")}</div><div className="input !py-1.5 !text-[13px] font-data"><Typed text="4H" delay={1150} dur={200} /></div></div>
        </div>
      </section>
      <section className="card mt-2.5 p-3.5">
        <ul className="space-y-1.5">
          {c.ch.map((label, i) => (
            <li key={label} className="ps-in flex items-center gap-2.5 rounded-lg border border-line px-3 py-2 text-[13px]" style={{ animationDelay: `${1500 + i * 300}ms` }}>
              <span className="flex h-5 w-5 items-center justify-center rounded-full bg-bull text-[11px] font-bold text-bg">✓</span>{label}
            </li>
          ))}
        </ul>
        <div className="ps-in mt-3 rounded-xl border border-bull/50 bg-bull/10 px-3 py-2.5 text-center text-[14px] font-semibold text-bull" style={{ animationDelay: "2800ms" }}>{t("homeApp.heroValid")}</div>
        <div className="ps-in mt-2.5 flex justify-between text-[12px]" style={{ animationDelay: "3000ms" }}><span className="text-text-muted">{t("analyzer.keyLevels")}</span><Num>{px(STOP)} / {px(TARGET)}</Num></div>
      </section>
    </>
  );
}

const CLOSES = [4.52, 4.6, 4.55, 4.66, 4.71, 4.64, 4.7, 4.78, 4.74, 4.69, 4.62, 4.58, 4.64, 4.7, 4.77, 4.83, 4.79, 4.86, 4.92, 4.88, 4.81, 4.76, 4.8, 4.85];

function Charts({ t, c, lang }: { t: T; c: Copy; lang: "en" | "fr" | "ar" }) {
  void c;
  const ex = chartExtras(lang);
  const W = 358, H = 330, lo = 4.3, hi = 5.8, x0 = 6, cw = 9.6, plotR = x0 + CLOSES.length * cw;
  const y = (v: number) => H - 10 - ((v - lo) / (hi - lo)) * (H - 20);
  const boxX = plotR - 8, boxW = W - boxX - 4;
  return (
    <>
      <div className="mt-3 flex items-center gap-2">
        <span className="font-data text-[13px] font-semibold">NEAR/USDT</span><Num className="text-[11px] text-text-muted">4H</Num>
        <span className="ps-in ms-auto inline-flex items-center gap-1.5 rounded-lg border border-gold/60 bg-gold/10 px-2.5 py-1 text-[11px] font-semibold text-gold" style={{ animationDelay: "300ms" }}>{ex.longTool}</span>
      </div>
      <section className="card mt-2.5 p-2" dir="ltr">
        <svg viewBox={`0 0 ${W} ${H}`} className="h-[330px] w-full" role="presentation">
          {[0.25, 0.5, 0.75].map((f) => <line key={f} x1="0" x2={W} y1={H * f} y2={H * f} stroke="var(--line)" strokeDasharray="2 5" />)}
          {CLOSES.map((cl, i) => {
            const op = i === 0 ? cl - 0.05 : CLOSES[i - 1], up = cl >= op, h = Math.max(cl, op) + 0.05 + (i % 3) * 0.015, l = Math.min(cl, op) - 0.05 - (i % 4) * 0.012, col = up ? "var(--bull)" : "var(--bear)", x = x0 + i * cw;
            return (
              <g key={i} className="ps-in" style={{ animationDelay: `${i * 28}ms` }}>
                <line x1={x + 3.5} x2={x + 3.5} y1={y(h)} y2={y(l)} stroke={col} strokeWidth="1" />
                <rect x={x} y={y(Math.max(cl, op))} width="7" height={Math.max(2, Math.abs(y(cl) - y(op)))} fill={col} rx="1" />
              </g>
            );
          })}
          <g className="ps-in" style={{ animationDelay: "1100ms" }}>
            <rect x={boxX} y={y(TARGET)} width={boxW} height={y(ENTRY) - y(TARGET)} fill="var(--bull)" opacity=".16" />
            <rect x={boxX} y={y(ENTRY)} width={boxW} height={y(STOP) - y(ENTRY)} fill="var(--bear)" opacity=".16" />
          </g>
          {[[TARGET, "var(--bull)", 1300], [ENTRY, "var(--text)", 1100], [STOP, "var(--bear)", 1500]].map(([v, col, d]) => (
            <line key={String(v)} className="ps-grow" x1={boxX} x2={boxX + boxW} y1={y(v as number)} y2={y(v as number)} stroke={col as string} strokeWidth="1.5" style={{ animationDelay: `${d}ms`, transformBox: "fill-box" }} />
          ))}
          <g className="ps-in" style={{ animationDelay: "1900ms" }} fontSize="10" fontWeight="600">
            <text x={boxX + 4} y={y(TARGET) + 12} fill="var(--bull)">TP +{STATS.rewardPct.toFixed(2)}% · {px(TARGET)}</text>
            <text x={boxX + 4} y={y(ENTRY) - 4} fill="var(--text)">{t("risk.entry")} {px(ENTRY)} · R:R {STATS.rr.toFixed(2)}</text>
            <text x={boxX + 4} y={y(STOP) - 4} fill="var(--bear)">SL −{STATS.riskPct.toFixed(2)}% · {px(STOP)}</text>
          </g>
        </svg>
      </section>
      <div className="ps-in mt-2.5 grid grid-cols-3 gap-2 text-center text-[11px]" style={{ animationDelay: "2300ms" }}>
        <div className="rounded-lg border border-bear/40 px-1 py-1.5"><div className="text-text-muted">{t("risk.stop")}</div><Num className="font-semibold text-bear">{px(STOP)}</Num></div>
        <div className="rounded-lg border border-line px-1 py-1.5"><div className="text-text-muted">{t("risk.entry")}</div><Num className="font-semibold">{px(ENTRY)}</Num></div>
        <div className="rounded-lg border border-bull/40 px-1 py-1.5"><div className="text-text-muted">TP</div><Num className="font-semibold text-bull">{px(TARGET)}</Num></div>
      </div>
      <p className="ps-in mt-2 text-[11px] leading-snug text-text-muted" style={{ animationDelay: "2600ms" }}>{ex.longHint}</p>
    </>
  );
}

function RiskCalc({ t, c }: { t: T; c: Copy }) {
  const rows: [string, string, number][] = [[c.balanceL, BALANCE.toLocaleString("en-US"), 100], [c.riskL, String(RISK_PCT), 550], [t("risk.entry"), px(ENTRY), 1000], [t("risk.stop"), px(STOP), 1450]];
  return (
    <>
      <section className="card ps-in mt-3 space-y-2 p-3.5">
        <div className="flex items-center justify-between"><h2 className="text-[14px] font-semibold">{t("risk.title")}</h2><span className="rounded border border-gold/40 bg-gold/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-gold">{t("risk.spotLong")}</span></div>
        {rows.map(([l, v, d]) => (
          <div key={l}><div className="mb-0.5 text-[11px] text-text-muted">{l}</div><div dir="ltr" className="input !py-1.5 !text-[13px] font-data"><Typed text={v} delay={d} dur={400} /></div></div>
        ))}
      </section>
      {SZ && (
        <section className="card mt-2.5 space-y-1.5 p-3.5">
          {[[t("risk.risking"), `$${SZ.maxLoss.toFixed(2)}`], [t("risk.positionSize"), `${SZ.quantity.toFixed(2)} ${c.unit}`], [t("risk.notional"), `$${SZ.positionUsdt.toFixed(2)}`], [t("risk.rewardRisk"), SZ.rr === null ? "—" : SZ.rr.toFixed(2)]].map(([l, v], i) => (
            <div key={i} className="ps-in flex justify-between gap-3 text-[13px]" style={{ animationDelay: `${2000 + i * 220}ms` }}><span className="text-text-muted">{l}</span><Num className="font-semibold">{v}</Num></div>
          ))}
        </section>
      )}
    </>
  );
}

function Plan({ t, c }: { t: T; c: Copy }) {
  return (
    <>
      <section className="card ps-in mt-3 space-y-2 p-3.5">
        <div className="flex items-center justify-between"><h2 className="text-[14px] font-semibold">{t("tradePlan.title")}</h2><span className="rounded border border-gold/40 bg-gold/10 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-gold">{t("risk.spotLong")}</span></div>
        <div className="grid grid-cols-2 gap-2.5">
          <div><div className="mb-0.5 text-[11px] text-text-muted">{t("tradePlan.pair")}</div><div dir="ltr" className="input !py-1.5 !text-[13px] font-data">NEAR/USDT</div></div>
          <div><div className="mb-0.5 text-[11px] text-text-muted">{t("tradePlan.entry")}</div><div dir="ltr" className="input !py-1.5 !text-[13px] font-data">{px(ENTRY)}</div></div>
          <div><div className="mb-0.5 text-[11px] text-text-muted">{t("tradePlan.invalidation")}</div><div dir="ltr" className="input !py-1.5 !text-[13px] font-data">{px(STOP)}</div></div>
          <div><div className="mb-0.5 text-[11px] text-text-muted">{t("risk.positionSize")}</div><div dir="ltr" className="input !py-1.5 !text-[13px] font-data">{SZ ? SZ.quantity.toFixed(2) : "—"}</div></div>
        </div>
        <div><div className="mb-0.5 text-[11px] text-text-muted">{c.reasonL}</div><div className="input !py-1.5 !text-[12px] leading-snug" dir="auto"><Typed text={c.reason} delay={200} dur={1300} /></div></div>
        <div className="relative flex justify-end pt-1">
          <span className="btn-primary !px-4 !py-1.5 text-[13px]">{t("tradePlan.saveToJournal")}</span>
          <span aria-hidden className="ps-tap pointer-events-none absolute end-8 top-0 h-8 w-8 rounded-full bg-gold/60" style={{ ["--dl" as string]: "1900ms" }} />
        </div>
      </section>
      <p className="ps-in mt-2.5 rounded-xl border border-bull/40 bg-bull/10 px-3 py-2 text-center text-[12px] font-semibold text-bull" style={{ animationDelay: "2300ms" }}>✓ {t("tradePlan.saved")}</p>
      <section className="card ps-in mt-2.5 flex items-center gap-3 p-3" style={{ animationDelay: "2700ms" }}>
        <CoinLogo base="NEAR" size={26} />
        <span className="min-w-0 flex-1"><span className="block text-[13px] font-semibold leading-tight">NEAR/USDT</span><span dir="ltr" className="block font-data text-[10px] leading-tight text-text-muted">{t("nav.journal")} · {px(ENTRY)} → {px(TARGET)}</span></span>
        <span className="rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold text-gold">{c.planned}</span>
      </section>
    </>
  );
}

export default function HeroWalkthrough() {
  const { t, lang } = useLanguage();
  const l = lang === "ar" ? "ar" : lang === "fr" ? "fr" : "en";
  const c = COPY[l];
  const { wrapRef, screenRef, scale, step, setStep } = usePhoneStory(LAST, STILL_STEP);
  const [title, body] = c.cap[step];
  const tools = NAV.map((k) => t(k));

  return (
    <PhoneShell
      wrapRef={wrapRef}
      screenRef={screenRef}
      scale={scale}
      widthClass="hero-phone-w"
      aria={c.aria}
      below={
        <>
          <StepExplainer n={step + 1} total={LAST + 1} title={title} body={body} word={c.step} />
          <StoryChips labels={tools} activeChip={step} stepOf={ORDER} onPick={setStep} cols="grid-cols-3" />
          <figcaption className="mt-4 text-center text-xs leading-relaxed text-text-muted" dir="auto">{c.note}</figcaption>
        </>
      }
    >
      <div key={step} className="ps-screen px-4 pt-4">
        <div className="flex items-center gap-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src="/brand/icon-192.png" alt="" width={30} height={30} className="rounded-lg border border-line" />
          <span className="font-heading text-xl font-bold">Atlas Trading</span>
          <span className="ms-auto rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold">{t("homeApp.demoBadge")}</span>
        </div>
        <div className="mt-3 flex items-center gap-1.5" dir="ltr">
          {tools.map((_, i) => (
            <span key={i} className={"ps-t flex h-6 flex-1 items-center justify-center rounded-full text-[10px] font-bold " + (i === step ? "bg-gold text-bg" : i < step ? "bg-gold/25 text-gold" : "bg-surface-raised text-text-muted")}>{i + 1}</span>
          ))}
        </div>
        <div className="mt-3 text-[17px] font-bold leading-tight" dir="auto">{tools[step]}</div>
        {step === 0 && <Market t={t} />}
        {step === 1 && <Radar t={t} c={c} />}
        {step === 2 && <Analyzer t={t} c={c} />}
        {step === 3 && <Charts t={t} c={c} lang={l} />}
        {step === 4 && <RiskCalc t={t} c={c} />}
        {step === 5 && <Plan t={t} c={c} />}
      </div>
    </PhoneShell>
  );
}
