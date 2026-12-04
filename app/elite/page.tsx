"use client";

import { Suspense, useEffect, useState } from "react";
import { useUser } from "@clerk/nextjs";
import Link from "next/link";
import { useLanguage } from "@/lib/i18n";
import EliteRecord from "@/components/elite/EliteRecord";
import ElitePhone from "@/components/elite/ElitePhone";
import { PLAN_LIMITS } from "@/lib/entitlementConfig";
import {
  ANNUAL_ORIGINAL_USD,
  PLAN_PRICES,
  annualPercentOff,
  annualSavingsUsd,
  expectedAmount,
  formatMru,
  validateContact,
  type EliteDuration,
} from "@/lib/elitePricing";

type Method = "usdt" | "bankily" | "masrivi" | "sedad";
/** ATLAS ELITE is the only paid plan. */
const ELITE_PRICE = { usd: "14.99", mru: "600" };
type RowKey = "wallet" | "network" | "account";

const ROW_LABEL_KEYS: Record<RowKey, string> = {
  wallet: "elitePay.walletAddress",
  network: "elitePay.network",
  account: "elitePay.accountNumber",
};

const METHOD_DETAILS: Record<
  Method,
  {
    titleEn: string;
    titleKey?: string;
    badgeColor?: string;
    badgeLabel?: string;
    logo?: string;
    rows: { key: RowKey; value?: string; valueKey?: string }[];
    noteKey?: string;
  }
> = {
  usdt: {
    titleEn: "USDT — TRC20 Network",
    titleKey: "elitePay.usdtTitle",
    badgeColor: "#F7931A",
    badgeLabel: "₮",
    rows: [
      { key: "wallet", value: "TDci1YykFVMF6UfLEB5BdX161rBHwjhdsf" },
      { key: "network", valueKey: "elitePay.usdtNetworkValue" },
    ],
    noteKey: "elitePay.usdtNote",
  },
  bankily: {
    titleEn: "Bankily",
    logo: "/logos/bankily.png",
    rows: [{ key: "account", value: "33848396" }],
  },
  masrivi: {
    titleEn: "Masrivi",
    logo: "/logos/masrivi.png",
    rows: [{ key: "account", value: "33848396" }],
  },
  sedad: {
    titleEn: "Sedad",
    logo: "/logos/sedad.png",
    rows: [{ key: "account", value: "33554452" }],
  },
};

const MAX_DIMENSION = 1280;
const JPEG_QUALITY = 0.82;

/** Downscale + re-encode an uploaded image client-side before base64. */
function fileToCompressedBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(new Error("Could not read file"));
    reader.onload = () => {
      const img = new Image();
      img.onerror = () => reject(new Error("Could not read image"));
      img.onload = () => {
        let { width, height } = img;
        if (width > MAX_DIMENSION || height > MAX_DIMENSION) {
          const scale = MAX_DIMENSION / Math.max(width, height);
          width = Math.round(width * scale);
          height = Math.round(height * scale);
        }
        const canvas = document.createElement("canvas");
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Canvas not supported"));
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL("image/jpeg", JPEG_QUALITY));
      };
      img.src = reader.result as string;
    };
    reader.readAsDataURL(file);
  });
}

function CopyButton({ value }: { value: string }) {
  const { t } = useLanguage();
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={async () => {
        try {
          await navigator.clipboard.writeText(value);
          setCopied(true);
          setTimeout(() => setCopied(false), 1500);
        } catch {
          /* clipboard unavailable, ignore */
        }
      }}
      className={
        "shrink-0 text-xs px-2.5 py-1.5 rounded-md border transition-colors " +
        (copied ? "text-bull border-bull" : "border-line bg-surface-raised hover:border-gold")
      }
    >
      {copied ? t("elitePay.copied") : t("elitePay.copy")}
    </button>
  );
}

export default function ElitePage() {
  return (
    <Suspense fallback={null}>
      <ElitePageInner />
    </Suspense>
  );
}

function ElitePageInner() {
  const { lang, t } = useLanguage();
  /** Fills {placeholders} in a translation. Values are isolated so numbers keep their order inside Arabic text. */
  const f = (key: string, vars: Record<string, string>) => t(key).replace(/\{(\w+)\}/g, (_, k: string) => (k in vars ? `\u2066${vars[k]}\u2069` : ""));
  const { isSignedIn, isLoaded } = useUser();

  const [method, setMethod] = useState<Method>("usdt");
  const [duration, setDuration] = useState<EliteDuration>("month");
  const [fullName, setFullName] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [telegramUsername, setTelegramUsername] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [result, setResult] = useState<"success" | "error" | null>(null);
  const [errorMsg, setErrorMsg] = useState("");

  // ELITE-ANNUAL-v1: the annual offer is shown only while the server says it is available. The browser clock is never
  // trusted: the end time and the server's "now" come from /api/elite/pricing, and the payment API checks the deadline again.
  const [promo, setPromo] = useState<{ endsAt: number; offset: number } | null>(null);
  const [clock, setClock] = useState(0);
  useEffect(() => {
    let alive = true;
    fetch("/api/elite/pricing", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!alive || !d?.annual?.available || typeof d.annual.endsAt !== "number" || typeof d.serverNow !== "number") return;
        const local = Date.now();
        setPromo({ endsAt: d.annual.endsAt, offset: d.serverNow - local });
        setClock(local);
      })
      .catch(() => {});
    const id = window.setInterval(() => setClock(Date.now()), 15000);
    return () => {
      alive = false;
      window.clearInterval(id);
    };
  }, []);
  const annualOpen = promo !== null && clock + promo.offset < promo.endsAt;
  const plan: EliteDuration = duration === "year" && annualOpen ? "year" : "month";

  const apiError = (code: unknown): string => {
    switch (code) {
      case "promo_unavailable": return t("elitePay.errPromoGone");
      case "unlimited_member": return t("elitePay.errUnlimited");
      case "membership_unverified": return t("elitePay.errUnverified");
      case "name_invalid": return t("elitePay.errName");
      case "whatsapp_invalid": return t("elitePay.errWhatsapp");
      default: return t("elitePay.errFailed");
    }
  };

  async function handleSubmit() {
    if (!fullName.trim() || !whatsapp.trim() || !file) {
      setResult("error");
      setErrorMsg(t("elitePay.errMissing"));
      return;
    }
    const contact = validateContact({ fullName, whatsapp });
    if (!contact.ok) {
      setResult("error");
      setErrorMsg(contact.error === "name" ? t("elitePay.errName") : t("elitePay.errWhatsapp"));
      return;
    }
    setSubmitting(true);
    setResult(null);
    try {
      const proof = await fileToCompressedBase64(file);
      // No amount is sent: the server works out the exact amount from the plan and the method.
      const res = await fetch("/api/payments", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan: "elite", duration: plan, method, proof, fullName, whatsapp, telegramUsername }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (data?.code === "promo_unavailable") setPromo(null);
        throw new Error(apiError(data?.code));
      }
      setResult("success");
      setFullName("");
      setWhatsapp("");
      setTelegramUsername("");
      setFile(null);
    } catch (err) {
      setResult("error");
      setErrorMsg(err instanceof Error ? err.message : t("elitePay.errGeneric"));
    } finally {
      setSubmitting(false);
    }
  }

  const amount = expectedAmount(plan, method);
  const amountText = amount.currency === "MRU" ? `${formatMru(amount.value)} MRU` : `${amount.value} USDT`;
  const endsText = promo ? new Date(promo.endsAt).toLocaleString(lang, { dateStyle: "medium", timeStyle: "short" }) : "";

  const detail = METHOD_DETAILS[method];

  return (
    <main className="max-w-5xl mx-auto px-6 py-10">
      {/* Hero: the pitch + CTA on one side, the Elite experience on a phone on the other */}
      <section className="grid items-center gap-10 lg:grid-cols-[1.05fr_0.95fr] lg:gap-14">
        <div>
          <span className="badge inline-flex items-center gap-1.5 text-[11px] tracking-[0.16em] uppercase text-gold border border-gold/35 bg-gold/8 px-2.5 py-1 rounded-full">
            ⚜ {t("eliteSection.eyebrow")}
          </span>
          <h1 className="font-heading text-3xl sm:text-4xl lg:text-5xl font-bold tracking-tight mt-4 leading-[1.1]">
            {t("eliteSection.heading")}
          </h1>
          <p className="text-text-muted text-base mt-4 max-w-lg leading-relaxed">{t("eliteSection.subtitle")}</p>

          <ul className="mt-6 space-y-2.5 text-sm sm:text-base">
            {(["f1", "f3", "f4", "f9"] as const).map((k) => (
              <li key={k} className="flex items-center gap-3">
                <span aria-hidden className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-gold/15 text-[11px] text-gold">✓</span>
                {t(`eliteSection.${k}`)}
              </li>
            ))}
          </ul>

          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-4">
            <a href="#subscribe" className="btn-primary">{t("eliteSection.cta")}</a>
            <div>
              <div className="font-heading text-2xl font-bold leading-none">
                ${ELITE_PRICE.usd}<span className="text-sm text-text-muted font-normal">{t("eliteSection.perMonth")}</span>
              </div>
              <div className="text-xs text-text-muted mt-1"><bdi dir="ltr">≈ {ELITE_PRICE.mru} MRU</bdi></div>
            </div>
          </div>
          <p className="text-text-muted text-xs mt-4 max-w-md">
            {t("elitePay.manualVerification")}
          </p>
        </div>

        <ElitePhone />
      </section>

      <div className="grid sm:grid-cols-[1fr_1.4fr] gap-4 mt-16">
        <div className="card p-5">
          <div className="text-label">{t("elitePay.free")}</div>
          <div className="text-2xl font-bold mt-1">$0</div>
          <ul className="mt-3 text-sm text-text-muted space-y-1.5 ps-5 list-disc">
            <li>{t("eliteCompare.freeSignals")}</li>
            <li>{t("eliteCompare.freeIdeas")}</li>
            <li>{t("eliteCompare.freeAlerts")}</li>
            <li>{f("eliteCompare.freeAnalyzer", { n: String(PLAN_LIMITS.free.analyzerPerDay) })}</li>
            <li>{f("eliteCompare.freeWatchlist", { n: String(PLAN_LIMITS.free.watchlistItems) })}</li>
            <li>{f("eliteCompare.freePlans", { n: String(PLAN_LIMITS.free.activeTradePlans) })}</li>
            <li>{f("eliteCompare.freeDca", { n: String(PLAN_LIMITS.free.activeDcaPlans) })}</li>
            <li>{t("eliteCompare.freeTools")}</li>
            <li>{t("eliteCompare.freeInstitutional")}</li>
          </ul>
        </div>
        <div className="card card-accent p-5 text-start ring-1 ring-gold">
          <div className="flex items-baseline justify-between gap-3">
            <div className="text-label text-gold">Atlas Elite</div>
            <div className="text-xl font-bold">
              ${ELITE_PRICE.usd}<span className="text-sm text-text-muted font-normal">{t("eliteSection.perMonth")}</span>
              <span className="text-xs text-text-muted font-normal"> · <bdi dir="ltr">≈ {ELITE_PRICE.mru} MRU</bdi></span>
            </div>
          </div>
          <p className="mt-3 text-sm font-medium">{t("eliteCompare.everythingFree")}</p>
          <div className="mt-4 grid gap-x-6 gap-y-5 sm:grid-cols-2">
            {([
              ["eliteSection.g1", [t("eliteCompare.spot"), t("eliteCompare.ideas")]],
              ["eliteSection.g2", [f("eliteCompare.plans", { n: String(PLAN_LIMITS.elite.activeTradePlans), free: String(PLAN_LIMITS.free.activeTradePlans) }), t("eliteCompare.confirm"), t("eliteCompare.track"), t("eliteCompare.manage"), t("eliteCompare.alerts")]],
              ["eliteSection.g3", [f("eliteCompare.analyzer", { n: String(PLAN_LIMITS.elite.analyzerPerDay), free: String(PLAN_LIMITS.free.analyzerPerDay) }), f("eliteCompare.watchlist", { n: String(PLAN_LIMITS.elite.watchlistItems), free: String(PLAN_LIMITS.free.watchlistItems) }), f("eliteCompare.dca", { n: String(PLAN_LIMITS.elite.activeDcaPlans), free: String(PLAN_LIMITS.free.activeDcaPlans) })]],
              ["eliteSection.g4", [t("eliteCompare.telegram"), t("eliteCompare.updates"), t("eliteSection.f9")]],
            ] as const).map(([g, items]) => (
              <div key={g}>
                <div className="text-[11px] uppercase tracking-wide text-gold">{t(g)}</div>
                <ul className="mt-1.5 text-sm text-text-muted space-y-1.5 ps-5 list-disc marker:text-gold">
                  {items.map((x) => <li key={x}>{x}</li>)}
                </ul>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="max-w-2xl mx-auto">
      <EliteRecord />

      {/* Membership details */}
      <section className="card p-4 mt-8" aria-label={t("elitePay.membershipDetails")}>
        <h2 className="font-heading text-lg font-bold">{t("elitePay.membershipDetails")}</h2>
        <ul className="mt-2 text-sm text-text-muted space-y-1.5 list-disc list-inside marker:text-gold">
          <li>{f("elitePay.mdMonthly", { usd: ELITE_PRICE.usd, mru: ELITE_PRICE.mru })}</li>
          {annualOpen && <li>{f("elitePay.mdAnnual", { usd: PLAN_PRICES.year.usd, mru: formatMru(PLAN_PRICES.year.mru) })}</li>}
          <li>{t("elitePay.mdPay")}</li>
          <li>{t("elitePay.mdManual")}</li>
          <li>{t("elitePay.mdNoRecurring")}</li>
        </ul>
        <a href="#subscribe" className="btn-primary mt-4 inline-flex">{t("elitePay.subscribe")}</a>
      </section>

      <div id="subscribe" className="scroll-mt-20" />
      {!isLoaded ? null : !isSignedIn ? (
        <div className="card p-5 mt-6 text-center">
          <p className="text-sm text-text-muted">{t("elitePay.signInPrompt")}</p>
          <Link href="/sign-in" className="btn-primary mt-3 inline-flex">
            {t("elitePay.signIn")}
          </Link>
        </div>
      ) : (
        <>
          <label className="text-label block mt-6 mb-2">{t("elitePay.chooseMembership")}</label>
          <div className={"grid gap-3 " + (annualOpen ? "sm:grid-cols-2" : "")}>
            <button
              type="button"
              aria-pressed={plan === "month"}
              onClick={() => setDuration("month")}
              className={"text-left rounded-2xl border p-4 transition-colors " + (plan === "month" ? "border-gold bg-gold/6" : "border-line bg-surface hover:border-text-muted")}
            >
              <div className="font-medium text-sm">{t("elitePay.monthTitle")}</div>
              <div className="font-heading text-xl font-bold mt-1"><bdi dir="ltr">${ELITE_PRICE.usd}</bdi></div>
              <div className="text-xs text-text-muted"><bdi dir="ltr">≈ {formatMru(ELITE_PRICE.mru)} MRU</bdi></div>
              <div className="text-[11px] text-text-muted mt-2">{t("elitePay.monthDays")}</div>
            </button>
            {annualOpen && (
              <button
                type="button"
                aria-pressed={plan === "year"}
                onClick={() => setDuration("year")}
                className={"text-left rounded-2xl border p-4 transition-colors " + (plan === "year" ? "border-gold bg-gold/6" : "border-line bg-surface hover:border-text-muted")}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-medium text-sm">{t("elitePay.yearTitle")}</span>
                  <span className="text-[10px] uppercase tracking-wide text-gold border border-gold/40 rounded-full px-2 py-0.5">{t("elitePay.limitedOffer")}</span>
                </div>
                <div className="mt-1 flex flex-wrap items-baseline gap-x-2">
                  <del className="text-sm text-text-muted"><bdi dir="ltr">${ANNUAL_ORIGINAL_USD}</bdi></del>
                  <span className="font-heading text-xl font-bold"><bdi dir="ltr">${PLAN_PRICES.year.usd}</bdi></span>
                </div>
                <div className="text-xs text-text-muted"><bdi dir="ltr">≈ {formatMru(PLAN_PRICES.year.mru)} MRU</bdi></div>
                <div className="text-[11px] text-bull mt-2">{f("elitePay.saveText", { usd: annualSavingsUsd().toFixed(2), pct: String(annualPercentOff()) })}</div>
                <div className="text-[11px] text-text-muted mt-1">{t("elitePay.twelveMonths")} · {t("elitePay.noAutoRenew")}</div>
                <div className="text-[11px] text-text-muted mt-1">{f("elitePay.offerEnds", { date: endsText })}</div>
              </button>
            )}
          </div>

          <label className="text-label block mt-6 mb-2">{t("elitePay.chooseMethod")}</label>
          <div className="grid grid-cols-2 gap-3">
            {(Object.keys(METHOD_DETAILS) as Method[]).map((key) => {
              const m = METHOD_DETAILS[key];
              const active = method === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => setMethod(key)}
                  className={
                    "text-left rounded-2xl border p-3 sm:p-4 transition-colors " +
                    (active ? "border-gold bg-gold/6" : "border-line bg-surface hover:border-text-muted")
                  }
                >
                  <div className="flex flex-col items-center gap-2 text-center">
                    {m.logo ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={m.logo}
                        alt={m.titleEn}
                        className="h-14 w-14 sm:h-16 sm:w-16 rounded-xl object-contain bg-white p-1.5 shrink-0"
                      />
                    ) : (
                      <span
                        className="h-14 w-14 sm:h-16 sm:w-16 rounded-xl flex items-center justify-center text-white text-2xl sm:text-3xl font-bold shrink-0"
                        style={{ backgroundColor: m.badgeColor }}
                      >
                        {m.badgeLabel}
                      </span>
                    )}
                    <span className="font-medium text-sm leading-tight break-words">
                      {key === "usdt" ? "USDT (TRC20)" : m.titleEn}
                    </span>
                  </div>
                </button>
              );
            })}
          </div>

          <div className="card p-5 mt-4">
            <div className="font-medium mb-3">{detail.titleKey ? t(detail.titleKey) : detail.titleEn}</div>
            {detail.rows.map((row) => (
              <div key={row.key} className="flex items-center justify-between gap-3 py-2.5 border-b border-line last:border-b-0">
                <div>
                  <div className="text-[11px] uppercase tracking-wide text-text-muted">
                    {t(ROW_LABEL_KEYS[row.key])}
                  </div>
                  <div className="font-data text-sm break-all">{row.valueKey ? t(row.valueKey) : row.value}</div>
                </div>
                {row.value && <CopyButton value={row.value} />}
              </div>
            ))}
            {detail.noteKey && (
              <p className="text-[11px] text-bear mt-3">
                ⚠ {t(detail.noteKey)}
              </p>
            )}
          </div>

          <div className="card p-5 mt-4">
            <div className="font-medium mb-1">{t("elitePay.submitTitle")}</div>
            <p className="text-xs text-text-muted mb-3">{t(plan === "year" ? "elitePay.summaryYear" : "elitePay.summaryMonth")}</p>
            <div className="rounded-xl border border-gold/40 bg-gold/6 p-3 mb-2 text-center">
              <div className="text-[11px] uppercase tracking-wide text-text-muted">{t("elitePay.amountToPay")}</div>
              <div className="font-heading text-2xl font-bold mt-0.5"><bdi dir="ltr">{amountText}</bdi></div>
              <p className="text-xs text-text-muted mt-1">{f("elitePay.sendExactly", { method: method === "usdt" ? "USDT (TRC20)" : detail.titleEn })}</p>
            </div>
            <p className="text-[11px] text-text-muted mb-3">{t("elitePay.amountNote")}</p>
            <div className="mb-3">
              <label className="text-label block mb-1.5">{t("elitePay.fullName")} *</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={t("elitePay.fullNamePh")}
                autoComplete="name"
                maxLength={100}
                className="input"
              />
            </div>
            <div className="mb-3">
              <label className="text-label block mb-1.5">{t("elitePay.whatsapp")} *</label>
              <input
                type="tel"
                inputMode="tel"
                dir="ltr"
                value={whatsapp}
                onChange={(e) => setWhatsapp(e.target.value)}
                placeholder={t("elitePay.whatsappPh")}
                autoComplete="tel"
                className="input"
              />
              <p className="text-[11px] text-text-muted mt-1">{t("elitePay.whatsappHint")}</p>
            </div>
            <div className="mb-3">
              <label className="text-label block mb-1.5">{t("elitePay.telegramOptional")}</label>
              <input
                type="text"
                value={telegramUsername}
                onChange={(e) => setTelegramUsername(e.target.value)}
                placeholder="@yourusername"
                className="input"
              />
            </div>
            <div className="mb-3">
              <label className="text-label block mb-1.5">{t("elitePay.screenshot")}</label>
              <label className="block border border-dashed border-line rounded-lg p-4 text-center text-sm text-text-muted cursor-pointer hover:border-gold transition-colors">
                {file ? file.name : t("elitePay.upload")}
                <input
                  type="file"
                  accept="image/*"
                  className="hidden"
                  onChange={(e) => setFile(e.target.files?.[0] ?? null)}
                />
              </label>
            </div>

            {result === "error" && <p className="text-bear text-sm mb-3">{errorMsg}</p>}
            {result === "success" && (
              <p className="text-bull text-sm mb-3">
                {t("elitePay.success")}
              </p>
            )}

            <button type="button" onClick={handleSubmit} disabled={submitting} className="btn-primary w-full">
              {submitting ? t("elitePay.submitting") : t("elitePay.submit")}
            </button>
          </div>

          <div className="flex gap-2 mt-5 text-xs text-text-muted">
            <span className="border border-gold text-gold rounded-full px-3 py-1">{t("elitePay.pending")}</span>
            <span className="border border-line rounded-full px-3 py-1">→ {t("elitePay.approved")}</span>
            <span className="border border-line rounded-full px-3 py-1">{t("elitePay.orRejected")}</span>
          </div>
        </>
      )}
      </div>
    </main>
  );
}
