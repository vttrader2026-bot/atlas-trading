"use client";

// INVESTOR-WALKTHROUGH-v1: the homepage Atlas Investor phone as a guided, looping walkthrough of the real module: the
// dashboard, recording a purchase (the Add purchase form is filled in and the fee is calculated), the purchase landing
// in "My records", the dashboard updating, the DCA planner, the risk simulator and performance. Same presentation as the
// Elite phone (see PhoneStory.tsx). Numbers come from the real Investor code (summarize, calcFee, applyShock, purchaseCost)
// run on DEMO data (lib/demoInvestor.ts): invented, labelled on screen, never a real portfolio or a real transaction.
import { useLanguage } from "@/lib/i18n";
import { summarize, type Summary } from "@/lib/investor/calc";
import { formatMoney } from "@/lib/investor/currency";
import { calcFee, feeRatePct, formatRate } from "@/lib/investor/fees";
import { applyShock, PRESET_SHOCKS } from "@/lib/investor/risk";
import { purchaseCost, r8, type Purchase } from "@/lib/investor/model";
import { DEMO_DOC, DEMO_MRU_RATE, DEMO_PRICES } from "@/lib/demoInvestor";
import { COLORS, Stat } from "@/components/investor/Dashboard";
import { fill, pct, qty as fmtQty, signedPct, tone, usd } from "@/components/investor/fmt";
import { CoinLogo } from "@/components/market/MarketBits";
import { Num, PhoneShell, StepExplainer, StoryChips, Typed, usePhoneStory } from "@/components/home/PhoneStory";

const LAST = 7;
const STILL_STEP = 3; // reduced motion: the purchase sits in "My records"
/** Which screen each step shows, which Investor tab is lit, and which chip follows. */
const SCREEN = ["dash", "form", "form", "ledger", "dash", "dca", "risk", "perf"] as const;
const TAB_AT = [0, 1, 1, 1, 0, 2, 3, 4] as const;
const CHIP_STEP = [0, 1, 5, 6, 7] as const;
const TABS = ["Dashboard", "Ledger", "Dca", "Risk", "Performance"] as const;
const VAL = "!text-[15px] !leading-tight";

// ---- the demo purchase: 0.4 ETH at 3,450 USDT, fee from the real Binance fee rules ----
const BUY_QTY = 0.4, BUY_PRICE = 3450, BUY_DATE = "2026-04-30";
const BUY_FEE = calcFee(BUY_QTY, BUY_PRICE, "USDT", false);
const BUY: Purchase = { id: "demo-new", asset: "ETH", date: BUY_DATE, qty: BUY_QTY, price: BUY_PRICE, fee: BUY_FEE, quote: "USDT" };
const BEFORE = summarize(DEMO_DOC, DEMO_PRICES);
const AFTER = summarize({ ...DEMO_DOC, purchases: [...DEMO_DOC.purchases, BUY] }, DEMO_PRICES);
const BUY_TOTAL = purchaseCost(BUY);
const money = (n: number) => formatMoney(n, "MRU", DEMO_MRU_RATE);
const signedMoney = (n: number) => (n > 0 ? "+" : "") + money(n);

const COPY = {
  en: {
    step: "Step",
    aria: "Demo of the Atlas Investor module on a smartphone: dashboard, recording a purchase, the DCA planner, the risk simulator and performance. Demo data, not real transactions.",
    demoRecord: "The purchase shown is a demo record, not a real transaction.",
    fee: "Fee (calculated)", rate: "Binance Taker fee {rate}%", quote: "Quote", bnb: "Pay fees with BNB (25% off)",
    note: "Atlas only records what you did on Binance. It never places orders.",
    cap: [
      ["Your portfolio at a glance", "Atlas Investor tracks your long-term spot holdings: what you put in, what it is worth now, your profit and how it is split."],
      ["Record a purchase", "Bought on Binance? Open My records, tap Add purchase, then enter the coin, the quantity and the real price you paid."],
      ["Fees are calculated for you", "Atlas adds the Binance spot fee for you (BNB discount optional) and shows the total cost before you save."],
      ["It lands in your records", "The purchase appears at the top of your list. Atlas only keeps the record: it never buys or sells for you."],
      ["Your totals update", "Holdings, amount invested, value and ROI are recalculated from the new record."],
      ["Plan with DCA", "Split a budget into scheduled purchases. Atlas keeps the checklist; you buy on Binance, then record it."],
      ["Stress-test the risk", "Pick a market-drop scenario to see the estimated value of your portfolio. Estimates only, not predictions."],
      ["Follow your performance", "See your portfolio value against what you paid over time, with realized and unrealized results."],
    ],
    plan: "ETH monthly", spentL: "Spent", doneOf: "{done} of {total} steps done", inRecord: "Record this purchase",
    slots: ["Initial investment", "Recurring purchase 1", "Recurring purchase 2", "Recurring purchase 3", "Recurring purchase 4"],
  },
  fr: {
    step: "Étape",
    aria: "Démo du module Atlas Investor sur un smartphone : tableau de bord, enregistrement d'un achat, planificateur DCA, simulateur de risque et performance. Données fictives, pas de vraies transactions.",
    demoRecord: "L'achat affiché est un enregistrement fictif, pas une vraie transaction.",
    fee: "Frais (calculés)", rate: "Frais Binance Taker {rate}%", quote: "Cotation", bnb: "Payer les frais en BNB (-25 %)",
    note: "Atlas enregistre seulement ce que vous avez fait sur Binance. Il ne passe jamais d'ordres.",
    cap: [
      ["Votre portefeuille en un coup d'œil", "Atlas Investor suit vos positions spot à long terme : ce que vous avez investi, leur valeur, votre gain et la répartition."],
      ["Enregistrer un achat", "Acheté sur Binance ? Ouvrez Mes enregistrements, touchez Ajouter un achat, puis saisissez la crypto, la quantité et le prix réel payé."],
      ["Les frais sont calculés pour vous", "Atlas ajoute les frais spot Binance (remise BNB en option) et affiche le coût total avant d'enregistrer."],
      ["Il arrive dans vos enregistrements", "L'achat apparaît en haut de la liste. Atlas ne fait que garder la trace : il n'achète ni ne vend à votre place."],
      ["Vos totaux se mettent à jour", "Positions, montant investi, valeur et ROI sont recalculés à partir du nouvel enregistrement."],
      ["Planifiez avec le DCA", "Répartissez un budget en achats programmés. Atlas tient la liste ; vous achetez sur Binance, puis vous l'enregistrez."],
      ["Testez la résistance au risque", "Choisissez un scénario de baisse pour voir la valeur estimée de votre portefeuille. Estimations, pas des prévisions."],
      ["Suivez votre performance", "Comparez la valeur du portefeuille à ce que vous avez payé dans le temps, avec gains réalisés et latents."],
    ],
    plan: "ETH mensuel", spentL: "Dépensé", doneOf: "{done} étapes sur {total} faites", inRecord: "Enregistrer cet achat",
    slots: ["Investissement initial", "Achat récurrent 1", "Achat récurrent 2", "Achat récurrent 3", "Achat récurrent 4"],
  },
  ar: {
    step: "الخطوة",
    aria: "عرض توضيحي لوحدة Atlas Investor على هاتف ذكي: لوحة المتابعة، تسجيل عملية شراء، مخطط DCA، محاكي المخاطر والأداء. بيانات تجريبية وليست معاملات حقيقية.",
    demoRecord: "عملية الشراء المعروضة سجل تجريبي وليست معاملة حقيقية.",
    fee: "الرسوم (محسوبة)", rate: "رسوم Binance للمنفِّذ {rate}%", quote: "العملة المقابلة", bnb: "دفع الرسوم بـ BNB (خصم 25%)",
    note: "يسجّل Atlas فقط ما نفّذته على Binance. ولا يضع أي أوامر أبدًا.",
    cap: [
      ["محفظتك في لمحة", "يتتبّع Atlas Investor مقتنياتك الفورية طويلة الأجل: ما استثمرته وقيمته الآن وربحك وكيف تتوزع."],
      ["سجّل عملية شراء", "اشتريت على Binance؟ افتح سجلاتي، واضغط إضافة شراء، ثم أدخل العملة والكمية والسعر الحقيقي الذي دفعته."],
      ["الرسوم تُحسب لك", "يضيف Atlas رسوم Binance الفورية تلقائيًا (خصم BNB اختياري) ويعرض التكلفة الكاملة قبل الحفظ."],
      ["تظهر في سجلاتك", "تظهر عملية الشراء في أعلى القائمة. يحتفظ Atlas بالسجل فقط: لا يشتري ولا يبيع نيابةً عنك."],
      ["تتحدّث إجمالياتك", "تُعاد حسابات المقتنيات والمبلغ المستثمر والقيمة والعائد من السجل الجديد."],
      ["خطّط بالشراء الدوري DCA", "قسّم ميزانية إلى مشتريات مجدولة. يحتفظ Atlas بقائمة المهام وأنت تشتري على Binance ثم تسجّل."],
      ["اختبر تحمّل المخاطر", "اختر سيناريو هبوط للسوق لترى القيمة التقديرية لمحفظتك. تقديرات فقط وليست توقعات."],
      ["تابع أداءك", "قارن قيمة محفظتك بما دفعته عبر الزمن، مع الأرباح المحققة وغير المحققة."],
    ],
    plan: "ETH شهريًا", spentL: "المُنفَق", doneOf: "تم {done} من {total} خطوات", inRecord: "سجّل هذه العملية",
    slots: ["الاستثمار الأول", "شراء دوري 1", "شراء دوري 2", "شراء دوري 3", "شراء دوري 4"],
  },
} as const;

/** Demo performance series: cost basis from the demo records, value drifting to today's demo value. */
function perfSeries(): { cost: number[]; value: number[] } {
  const days: string[] = [];
  for (let d = new Date("2026-01-05T00:00:00Z"); d <= new Date("2026-04-30T00:00:00Z"); d = new Date(d.getTime() + 7 * 864e5)) days.push(d.toISOString().slice(0, 10));
  days.push("2026-04-30");
  const recs = [...DEMO_DOC.purchases, BUY];
  const cost = days.map((day) => {
    const bought = recs.filter((p) => p.date <= day).reduce((a, p) => a + purchaseCost(p), 0);
    const sold = DEMO_DOC.sales.filter((s) => s.date <= day).reduce((a, s) => a + s.qty * s.price - s.fee, 0);
    return Math.max(0, r8(bought - sold));
  });
  const end = AFTER.value / (cost[cost.length - 1] || 1);
  const n = days.length - 1;
  const value = cost.map((c, i) => c * (1 + (end - 1) * (i / n) + 0.05 * Math.sin(i * 1.3) * (1 - i / n)));
  value[n] = AFTER.value;
  return { cost, value };
}
const PERF = perfSeries();

function Chart() {
  const W = 326, H = 150, all = [...PERF.cost, ...PERF.value], max = Math.max(...all), min = 0;
  const pts = (a: number[]) => a.map((v, i) => `${((i / (a.length - 1)) * W).toFixed(1)},${(H - 8 - ((v - min) / (max - min)) * (H - 20)).toFixed(1)}`).join(" ");
  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="h-[150px] w-full" role="presentation">
      <line x1="0" y1={H - 8} x2={W} y2={H - 8} stroke="var(--line)" />
      <polyline points={pts(PERF.cost)} fill="none" stroke="var(--text-muted)" strokeWidth="1.6" strokeDasharray="4 4" />
      <polyline className="ps-draw" pathLength={1} points={pts(PERF.value)} fill="none" stroke="var(--gold, #f5b942)" strokeWidth="2.4" strokeLinejoin="round" strokeLinecap="round" />
    </svg>
  );
}

function Dashboard({ s, hi, fresh, t }: { s: Summary; hi?: string; fresh?: boolean; t: (k: string) => string }) {
  const flash = fresh ? "ps-flash rounded-xl" : "";
  return (
    <>
      <div className="mt-3 flex items-center gap-3 text-sm">
        <span className="text-xs text-text-muted">{t("investor.currencyLabel")}</span>
        <div className="inline-flex overflow-hidden rounded-lg border border-line">
          <span className="px-3 py-1 text-xs font-semibold text-text-muted">{t("investor.currencyUsdt")}</span>
          <span className="bg-gold/15 px-3 py-1 text-xs font-semibold text-gold">{t("investor.currencyMru")}</span>
        </div>
      </div>
      <p className="mt-1 text-[11px] leading-snug text-text-muted" dir="auto">{fill(t("homeApp.demoRate"), { rate: DEMO_MRU_RATE })}</p>
      <div className="mt-2.5 grid grid-cols-2 gap-2.5">
        {[
          [t("investor.invested"), money(s.invested), VAL, true], [t("investor.value"), money(s.value), VAL, true],
          [t("investor.unrealized"), signedMoney(s.unrealized), `${tone(s.unrealized)} ${VAL}`, true], [t("investor.roi"), signedPct(s.roiPct), `${tone(s.roiPct)} ${VAL}`, true],
          [t("investor.realized"), signedMoney(s.realized), `${tone(s.realized)} ${VAL}`, false], [t("investor.cash"), money(s.cash), VAL, true],
        ].map(([l, v, c, f], i) => (
          <div key={i} className={`ps-in ${f ? flash : ""}`} style={{ animationDelay: `${80 + i * 70}ms`, ["--dl" as string]: `${500 + i * 70}ms` }}><Stat label={l as string} value={v as string} cls={c as string} /></div>
        ))}
      </div>
      <section className="card mt-2.5 p-3.5 ps-in" style={{ animationDelay: "480ms" }}>
        <h2 className="text-label text-text-muted">{t("investor.allocation")}</h2>
        <div className="mt-2 flex h-3 w-full overflow-hidden rounded-full bg-surface-raised" dir="ltr">
          {s.holdings.map((h, i) => (h.allocationPct ? <span key={h.asset} className="ps-grow ps-t" style={{ width: `${h.allocationPct}%`, background: COLORS[i % COLORS.length], animationDelay: `${600 + i * 90}ms` }} /> : null))}
        </div>
        <ul className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-[11px]">
          {s.holdings.map((h, i) => (
            <li key={h.asset} className="flex items-center gap-1.5"><span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ background: COLORS[i % COLORS.length] }} /><span className="font-data">{h.asset}</span><span dir="ltr" className="text-text-muted">{pct(h.allocationPct)}</span></li>
          ))}
        </ul>
      </section>
      <section className="card mt-2.5 p-0 ps-in" style={{ animationDelay: "600ms" }}>
        <ul className="divide-y divide-line">
          {s.holdings.map((h) => (
            <li key={h.asset} className={`flex items-center gap-2.5 px-3.5 py-1 ${hi === h.asset ? "ps-flash" : ""}`}>
              <CoinLogo base={h.asset} size={24} />
              <span className="min-w-0 flex-1">
                <span className="block truncate text-[13px] font-medium leading-tight">{h.name}</span>
                <span dir="ltr" className="block font-data text-[11px] leading-tight text-text-muted">{fmtQty(h.qty)} {h.asset}</span>
              </span>
              <span className="text-end">
                <span dir="ltr" className="block font-data text-[13px] leading-tight">{h.value === null ? "—" : money(h.value)}</span>
                <span dir="ltr" className={`block font-data text-[11px] leading-tight ${tone(h.roiPct)}`}>{signedPct(h.roiPct)}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

const field = "input !mt-0 !w-full !py-1.5 !text-[13px] !leading-snug";

function Form({ step, t, c }: { step: number; t: (k: string) => string; c: (typeof COPY)[keyof typeof COPY] }) {
  const typing = step === 1;
  const ready = step >= 2;
  return (
    <>
      <div className="relative mt-3 flex flex-wrap gap-2">
        <span className="btn-primary !px-4 !py-2 text-[13px]">{t("investor.addPurchase")}</span>
        <span className="btn-secondary !px-4 !py-2 text-[13px]">{t("investor.addCash")}</span>
        {typing && <span aria-hidden className="ps-tap pointer-events-none absolute start-8 top-1 h-7 w-7 rounded-full bg-gold/60" />}
      </div>
      <div className="card mt-3 space-y-2.5 p-3.5 ps-in">
        <h2 className="text-[15px] font-semibold">{t("investor.addPurchase")}</h2>
        <p className="text-[11px] text-text-muted">{t("investor.inputsUsdt")}</p>
        <div>
          <div className="mb-0.5 text-[12px] font-medium">{t("investor.fAsset")}</div>
          <div className={field + " flex items-center gap-2"}>
            {typing || ready ? <><CoinLogo base="ETH" size={18} /><span className="font-data"><Typed text="ETH" delay={350} dur={350} on={typing} /></span></> : <span className="text-text-muted">{t("investor.chooseAsset")}</span>}
          </div>
        </div>
        <div className="grid grid-cols-2 gap-2.5">
          <div>
            <div className="mb-0.5 text-[12px] font-medium">{t("investor.fQty")}</div>
            <div dir="ltr" className={field + " font-data"}><Typed text={String(BUY_QTY)} delay={1000} dur={450} on={typing} /></div>
          </div>
          <div>
            <div className="mb-0.5 text-[12px] font-medium">{t("investor.fPrice")}</div>
            <div dir="ltr" className={field + " font-data"}><Typed text="3,450" delay={1700} dur={650} on={typing} /></div>
          </div>
        </div>
        <div>
          <div className="mb-0.5 text-[12px] font-medium">{t("investor.fDate")}</div>
          <div dir="ltr" className={field + " font-data"}>{BUY_DATE}</div>
        </div>
        <div className="space-y-2 rounded-lg border border-line p-2.5">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
            <div className="flex items-center gap-1">
              <span className="me-1 text-[11px] text-text-muted">{c.quote}</span>
              <span className="rounded-md border border-gold px-2.5 py-0.5 text-[11px] text-gold">USDT</span>
              <span className="rounded-md border border-line px-2.5 py-0.5 text-[11px] text-text-muted">USDC</span>
            </div>
            <span className="flex items-center gap-1.5 text-[11px]"><span className="inline-block h-3 w-3 rounded-sm border border-line" />{c.bnb}</span>
          </div>
          <div className="flex flex-wrap items-baseline gap-x-2 text-[13px]">
            <span>{c.fee}:</span>
            {ready ? <b key="fee" dir="ltr" className="font-data ps-in">{usd(BUY_FEE)}</b> : <b dir="ltr" className="font-data">—</b>}
            {ready && <span className="ps-in text-[11px] text-text-muted">{fill(c.rate, { rate: formatRate(feeRatePct("USDT", false)) })}</span>}
          </div>
        </div>
        <div className="rounded-lg bg-surface-raised p-2.5 text-[13px]">
          <div className="flex justify-between gap-4"><span>{t("investor.totalCost")}</span>{ready ? <b key="tot" dir="ltr" className="font-data ps-in">{usd(BUY_TOTAL)}</b> : <b dir="ltr" className="font-data">—</b>}</div>
        </div>
        <div className="relative flex justify-end gap-2.5">
          <span className="btn-secondary !px-4 !py-1.5 text-[13px]">{t("investor.cancel")}</span>
          <span className={"btn-primary !px-5 !py-1.5 text-[13px] " + (ready ? "ps-pulse" : "")} style={ready ? { animationDelay: "1500ms" } : undefined}>{t("investor.save")}</span>
          {ready && <span aria-hidden className="ps-tap pointer-events-none absolute end-4 -top-1 h-8 w-8 rounded-full bg-gold/60" style={{ ["--dl" as string]: "2200ms" }} />}
        </div>
      </div>
    </>
  );
}

function Ledger({ t, c }: { t: (k: string) => string; c: (typeof COPY)[keyof typeof COPY] }) {
  void c;
  const rows = [BUY, ...[...DEMO_DOC.purchases].sort((a, b) => b.date.localeCompare(a.date))];
  return (
    <>
      <div className="mt-3 flex flex-wrap gap-2">
        <span className="btn-primary !px-4 !py-2 text-[13px]">{t("investor.addPurchase")}</span>
        <span className="btn-secondary !px-4 !py-2 text-[13px]">{t("investor.addCash")}</span>
      </div>
      <section className="card mt-3 p-3.5">
        <h2 className="text-label text-text-muted">{t("investor.purchases")}</h2>
        <ul className="mt-1 divide-y divide-line">
          {rows.map((p, i) => (
            <li key={p.id} className={`flex items-center gap-2.5 py-1.5 ${i === 0 ? "ps-flash ps-in -mx-1.5 rounded-lg px-1.5" : ""}`} style={i === 0 ? { animationDelay: "250ms", ["--dl" as string]: "250ms" } : undefined}>
              <CoinLogo base={p.asset} size={22} />
              <span className="min-w-0 flex-1">
                <span className="flex items-center gap-1.5 text-[13px] font-medium leading-tight"><span className="font-data">{p.asset}</span>{i === 0 && <span className="rounded border border-gold/40 bg-gold/10 px-1 text-[9px] font-semibold uppercase text-gold">{t("homeApp.demoBadge")}</span>}</span>
                <span dir="ltr" className="block font-data text-[10px] leading-tight text-text-muted">{p.date}</span>
              </span>
              <span className="text-end">
                <span dir="ltr" className="block font-data text-[11px] leading-tight">{fmtQty(p.qty)} × {money(p.price)}</span>
                <span dir="ltr" className="block font-data text-[10px] leading-tight text-text-muted">{t("investor.totalCost")} {money(purchaseCost(p))}</span>
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section className="card mt-2.5 p-3.5">
        <h2 className="text-label text-text-muted">{t("investor.sales")}</h2>
        <ul className="mt-1 divide-y divide-line">
          {DEMO_DOC.sales.map((sl) => (
            <li key={sl.id} className="flex items-center gap-2.5 py-1.5">
              <CoinLogo base={sl.asset} size={22} />
              <span className="min-w-0 flex-1"><span className="block font-data text-[13px] font-medium leading-tight">{sl.asset}</span><span dir="ltr" className="block font-data text-[10px] leading-tight text-text-muted">{sl.date}</span></span>
              <span className="text-end"><span dir="ltr" className="block font-data text-[11px] leading-tight">{fmtQty(sl.qty)} × {money(sl.price)}</span></span>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Dca({ t, c }: { t: (k: string) => string; c: (typeof COPY)[keyof typeof COPY] }) {
  const state = ["done", "done", "due", "upcoming", "upcoming"] as const;
  const dates = ["2026-03-30", "2026-03-30", "2026-04-30", "2026-05-30", "2026-06-30"];
  const label = { done: t("investor.stDone"), due: t("investor.stDue"), upcoming: t("investor.stUpcoming") };
  const spent = 400, budget = 1000;
  return (
    <>
      <section className="card mt-3 p-3.5 ps-in">
        <div className="flex items-center gap-2.5"><CoinLogo base="ETH" size={26} /><span className="text-[15px] font-semibold">{c.plan}</span></div>
        <div className="mt-2.5 grid grid-cols-2 gap-2.5 text-[12px]">
          <div><div className="text-text-muted">{c.spentL}</div><div dir="ltr" className="font-data text-[14px] font-semibold">{money(spent)}</div></div>
          <div><div className="text-text-muted">{t("investor.remaining")}</div><div dir="ltr" className="font-data text-[14px] font-semibold">{money(budget - spent)}</div></div>
        </div>
        <div className="mt-2.5 h-2 w-full overflow-hidden rounded-full bg-surface-raised" dir="ltr"><div className="ps-grow h-full rounded-full bg-gold" style={{ width: "40%", animationDelay: "400ms" }} /></div>
        <div className="mt-1 text-[11px] text-text-muted">{fill(c.doneOf, { done: 2, total: 5 })}</div>
      </section>
      <section className="card mt-2.5 p-3.5">
        <h2 className="text-label text-text-muted">{t("investor.schedule")}</h2>
        <ul className="mt-1.5 space-y-1.5">
          {state.map((st, i) => (
            <li key={i} className={`ps-in flex items-center gap-2.5 rounded-xl border px-2.5 py-1.5 ${st === "done" ? "border-bull/40 bg-bull/10" : st === "due" ? "border-gold/50 bg-gold/10" : "border-line bg-surface/60"}`} style={{ animationDelay: `${300 + i * 260}ms` }}>
              <span className={`flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[10px] font-bold ${st === "done" ? "bg-bull text-bg" : "border border-line text-text-muted"}`}>{st === "done" ? "✓" : i + 1}</span>
              <span className="min-w-0 flex-1"><span className="block truncate text-[12px] font-medium leading-tight">{c.slots[i]}</span><span dir="ltr" className="block font-data text-[10px] leading-tight text-text-muted">{dates[i]} · {money(200)}</span></span>
              <span className={`text-[10px] font-semibold uppercase tracking-wide ${st === "done" ? "text-bull" : st === "due" ? "text-gold ps-pulse" : "text-text-muted"}`}>{label[st]}</span>
            </li>
          ))}
        </ul>
        <div className="relative mt-3 flex justify-end">
          <span className="btn-primary !px-4 !py-1.5 text-[12px]">{c.inRecord}</span>
          <span aria-hidden className="ps-tap pointer-events-none absolute end-6 -top-1 h-8 w-8 rounded-full bg-gold/60" style={{ ["--dl" as string]: "2300ms" }} />
        </div>
        <p className="mt-3 text-[11px] leading-snug text-text-muted">{c.note}</p>
      </section>
    </>
  );
}

function Risk({ t }: { t: (k: string) => string }) {
  const shown = [-20, -40, -60] as const;
  const out = shown.map((p) => applyShock(AFTER.holdings, p));
  return (
    <>
      <p role="note" className="card ps-in mt-2.5 border-gold p-2.5 text-[10.5px] leading-snug text-gold">{t("investor.riskDisclaimer")}</p>
      <section className="card mt-2.5 p-3.5">
        <h2 className="text-label text-text-muted">{t("investor.presets")}</h2>
        <div className="relative mt-2 flex flex-wrap gap-1.5" dir="ltr">
          {PRESET_SHOCKS.map((p) => (
            <span key={p} className={`rounded-md border px-2 py-1 font-data text-[11px] ${p === -40 ? "ps-t border-gold bg-gold/15 text-gold" : "border-line text-text-muted"}`}>{p > 0 ? "+" : ""}{p}%</span>
          ))}
          <span aria-hidden className="ps-tap pointer-events-none absolute start-[62px] -top-0.5 h-7 w-7 rounded-full bg-gold/60" style={{ ["--dl" as string]: "700ms" }} />
        </div>
        <div className="mt-3 flex items-baseline justify-between text-[12px]"><span className="text-text-muted">{t("investor.before")}</span><Num className="text-[14px] font-semibold">{money(AFTER.value)}</Num></div>
      </section>
      <section className="card mt-2.5 p-3.5">
        <div className="grid grid-cols-[auto_1fr_1fr] gap-x-3 text-[10px] uppercase tracking-wide text-text-muted"><span>{t("investor.scenario")}</span><span className="text-end">{t("investor.after")}</span><span className="text-end">{t("investor.change")}</span></div>
        <ul className="mt-1.5 space-y-1.5">
          {out.map((o, i) => (
            <li key={o.shockPct} className={`ps-in grid grid-cols-[auto_1fr_1fr] items-center gap-x-3 rounded-lg border px-2.5 py-1.5 ${o.shockPct === -40 ? "border-gold/50 bg-gold/10" : "border-line"}`} style={{ animationDelay: `${500 + i * 250}ms` }}>
              <Num className="text-[13px] font-semibold">{o.shockPct}%</Num>
              <Num className="text-end text-[12px]">{money(o.after)}</Num>
              <Num className="text-end text-[12px] text-bear">{money(o.change)}</Num>
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}

function Perf({ t }: { t: (k: string) => string }) {
  return (
    <>
      <div className="mt-3 grid grid-cols-2 gap-2.5">
        <div className="card ps-in p-3"><div className="text-label text-text-muted !text-[10px]">{t("investor.realizedTotal")}</div><Num className={`mt-1 block text-[15px] font-semibold ${tone(AFTER.realized)}`}>{signedMoney(AFTER.realized)}</Num></div>
        <div className="card ps-in p-3" style={{ animationDelay: "120ms" }}><div className="text-label text-text-muted !text-[10px]">{t("investor.unrealizedTotal")}</div><Num className={`mt-1 block text-[15px] font-semibold ${tone(AFTER.unrealized)}`}>{signedMoney(AFTER.unrealized)}</Num></div>
      </div>
      <section className="card ps-in mt-2.5 p-3.5" style={{ animationDelay: "240ms" }}>
        <h2 className="text-label text-text-muted">{t("investor.perfValue")}</h2>
        <div className="mt-3" dir="ltr"><Chart /></div>
        <div className="mt-2 flex gap-5 text-[11px] text-text-muted">
          <span><span className="me-1 inline-block w-5 border-t-2 align-middle" style={{ borderColor: "var(--gold, #f5b942)" }} />{t("investor.value")}</span>
          <span><span className="me-1 inline-block w-5 border-t-2 border-dashed align-middle" />{t("investor.perfCost")}</span>
        </div>
      </section>
    </>
  );
}

export default function InvestorWalkthrough() {
  const { t, lang } = useLanguage();
  const c = COPY[lang === "ar" ? "ar" : lang === "fr" ? "fr" : "en"];
  const { wrapRef, screenRef, scale, step, setStep } = usePhoneStory(LAST, STILL_STEP);
  const screen = SCREEN[step];
  const [title, body] = c.cap[step];

  return (
    <PhoneShell
        wrapRef={wrapRef}
        screenRef={screenRef}
        scale={scale}
        widthClass="max-w-[300px]"
        aria={c.aria}
        below={
          <>
            <StepExplainer n={step + 1} total={LAST + 1} title={title} body={body} word={c.step} />
            <StoryChips labels={TABS.map((k) => t(`investor.tab${k}`))} activeChip={TAB_AT[step]} stepOf={CHIP_STEP} onPick={setStep} cols="grid-cols-2 [&>*:last-child:nth-child(odd)]:col-span-2" />
            <figcaption className="mt-4 text-center text-xs leading-relaxed text-text-muted" dir="auto">{t("homeApp.demoNote")} {c.demoRecord}</figcaption>
          </>
        }
      >
        <div key={screen} className="ps-screen px-4 pt-4">
          <div className="flex items-center gap-2.5">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/icon-192.png" alt="" width={30} height={30} className="rounded-lg border border-line" />
            <span className="font-heading text-xl font-bold">{t("investor.title")}</span>
            <span className="ms-auto rounded-full border border-gold/40 bg-gold/10 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-gold">{t("homeApp.demoBadge")}</span>
          </div>
          <div className="mt-3 flex border-b border-line">
            {TABS.map((k, i) => (
              <span key={k} className={`ps-t -mb-px flex-1 border-b-2 px-0.5 py-2 text-center text-[10px] leading-tight ${TAB_AT[step] === i ? "border-gold font-semibold text-gold" : "border-transparent text-text-muted"}`}>{t(`investor.tab${k}`)}</span>
            ))}
          </div>
          {screen === "dash" && <Dashboard s={step === 4 ? AFTER : BEFORE} hi={step === 4 ? "ETH" : undefined} fresh={step === 4} t={t} />}
          {screen === "form" && <Form step={step} t={t} c={c} />}
          {screen === "ledger" && <Ledger t={t} c={c} />}
          {screen === "dca" && <Dca t={t} c={c} />}
          {screen === "risk" && <Risk t={t} />}
          {screen === "perf" && <Perf t={t} />}
        </div>
      </PhoneShell>
  );
}
