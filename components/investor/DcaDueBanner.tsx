"use client";

// DCA-DUE-v1: banner at the top of Atlas Investor listing the scheduled DCA purchases that are due (from /api/me/dca-due, the same data
// the bell counts). It is shown only while something is due and disappears once the purchase is recorded (refreshKey = the document
// revision, which changes on every save). It only displays: it never records a purchase or changes a plan.
import { useEffect, useState } from "react";
import { useLanguage } from "@/lib/i18n";
import { fill, usd } from "@/components/investor/fmt";

type Due = { planId: string; slot: string; planName: string; asset: string; date: string; amount: number };
const SHOWN = 3;

export default function DcaDueBanner({ refreshKey, onOpen }: { refreshKey: number; onOpen: () => void }) {
  const [due, setDue] = useState<Due[]>([]);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const res = await fetch("/api/me/dca-due", { cache: "no-store" });
        if (!res.ok) return;
        const d = (await res.json()) as { due?: unknown };
        if (!off) setDue(Array.isArray(d.due) ? (d.due as Due[]) : []);
      } catch {
        /* no banner */
      }
    })();
    return () => { off = true; };
  }, [refreshKey]);

  return <DcaDueBannerView due={due} onOpen={onOpen} />;
}

/** The banner itself (separate from the fetching so it can be rendered and tested on its own). */
export function DcaDueBannerView({ due, onOpen }: { due: Due[]; onOpen: () => void }) {
  const { t } = useLanguage();
  if (due.length === 0) return null;
  const title = due.length === 1 ? t("investor.dcaDueTitleOne") : fill(t("investor.dcaDueTitleMany"), { n: due.length });
  return (
    <section role="status" data-dca-due-banner={due.length} className="mt-5 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3">
      <p className="text-sm font-semibold text-gold">{title}</p>
      <ul className="mt-2 space-y-1 text-sm">
        {due.slice(0, SHOWN).map((d) => (
          <li key={`${d.planId}:${d.slot}`}>
            {fill(t("investor.dcaDueRow"), { plan: d.planName, asset: d.asset, date: d.date, amount: d.amount > 0 ? usd(d.amount) : "—" })}
          </li>
        ))}
        {due.length > SHOWN && <li className="text-text-muted">{fill(t("investor.dcaDueMore"), { n: due.length - SHOWN })}</li>}
      </ul>
      <p className="mt-2 text-xs text-text-muted">{t("investor.dcaDueNote")}</p>
      <button type="button" onClick={onOpen} className="mt-2 text-sm font-semibold text-gold underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-gold">
        {t("investor.dcaDueOpen")}
      </button>
    </section>
  );
}
