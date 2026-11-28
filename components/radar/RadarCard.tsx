"use client";

import Link from "next/link";
import { formatPrice, formatCompact } from "@/lib/binance";
import type { RadarRow, RadarTag } from "@/lib/radar";
import { cardTags } from "@/lib/radarView";
import { KNOWN } from "@/lib/coinNamesKnown";
import { ChangePill, CoinLogo } from "@/components/market/MarketBits";
import StarButton from "@/components/watchlist/StarButton";
import ActiveSignalBadge from "@/components/tradefeed/ActiveSignalBadge";
import type { ActiveSignalRef } from "@/lib/activeSignals";

// RADAR-CARD-v1: one compact card per pair. Presentation only: every number comes from the row Radar already built.
// Actions: Prepare trade (primary) -> /trade-plan?pair=, Chart (opens the existing panel), Journal -> /journal?pair=, Watchlist star.
// Nothing is saved by the card itself; Trade Plan and Journal only pre-fill the coin and wait for the user's confirmation.

const TAG_STYLE: Record<string, string> = {
  breakout: "border-bull/40 bg-bull/10 text-bull",
  pullback: "border-[#3b8fe8]/40 bg-[#3b8fe8]/10 text-[#3b8fe8]",
  unusual: "border-[#8b5cf6]/40 bg-[#8b5cf6]/10 text-[#8b5cf6]",
  highVolume: "border-gold/40 bg-gold/10 text-gold",
};
const TAG_LABEL: Partial<Record<RadarTag, string>> = {
  breakout: "radar.tag.breakout",
  pullback: "radar.tag.pullback",
  unusual: "radarUi.unusual",
  highVolume: "radar.tag.highVolume",
};

const fill = (s: string, vars: Record<string, string>) => s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? vars[k] : m));

export default function RadarCard({
  row, rank, signal, t, onViewChart,
}: {
  row: RadarRow;
  rank: number | undefined;
  signal: ActiveSignalRef | null;
  t: (key: string) => string;
  onViewChart: (base: string) => void;
}) {
  const base = row.ticker.symbol.replace(/USDT$/, "");
  const name = KNOWN[base] ?? "";
  const low = parseFloat(row.ticker.lowPrice);
  const high = parseFloat(row.ticker.highPrice);
  const last = parseFloat(row.ticker.lastPrice);
  const pos = high > low && Number.isFinite(last) ? Math.min(1, Math.max(0, (last - low) / (high - low))) : null;
  const tags = cardTags(row);
  const vs = row.vsBtcPct;
  const vsUp = vs >= 0;
  const act = "inline-flex items-center justify-center rounded-lg border border-line text-text-muted transition-colors hover:border-gold/60 hover:text-gold h-11 sm:h-9";

  return (
    <article data-radar-card={row.ticker.symbol} className="flex flex-col gap-2.5 rounded-2xl border border-line bg-surface p-3.5 transition-colors hover:border-gold/40">
      <div className="flex items-center gap-2.5">
        <button
          type="button"
          onClick={() => onViewChart(base)}
          aria-label={`${t("radar.viewChart")}: ${base}`}
          className="flex min-w-0 flex-1 items-center gap-2.5 text-start"
        >
          <CoinLogo base={base} size={34} />
          <span className="min-w-0 leading-tight">
            <span className="font-data block truncate" dir="ltr">
              <span className="text-base font-semibold">{base}</span>
              <span className="text-xs text-text-muted">/USDT</span>
            </span>
            {name && <span className="block truncate text-[11px] text-text-muted">{name}</span>}
          </span>
        </button>
        <div className="flex shrink-0 flex-col items-end gap-0.5">
          <span className="font-data text-[17px] font-bold leading-tight tracking-tight" dir="ltr">${formatPrice(row.ticker.lastPrice)}</span>
          <ChangePill value={row.change} />
        </div>
      </div>

      <div className="grid grid-cols-3 gap-1.5">
        <Stat label={t("radarUi.statVolume")}>
          <span className="font-data text-[13px] font-semibold" dir="ltr">${formatCompact(row.volume)}</span>
          {rank !== undefined && <span className="font-data text-[10px] text-text-muted" dir="ltr">{fill(t("radarUi.volumeRank"), { n: String(rank) })}</span>}
        </Stat>
        <Stat label={t("radar.vsBtc")}>
          <span className={`font-data text-[13px] font-semibold ${vsUp ? "text-bull" : "text-bear"}`} dir="ltr" style={{ unicodeBidi: "isolate" }}>
            {vsUp ? "+" : "−"}{Math.abs(vs).toFixed(1)}pp
          </span>
        </Stat>
        <Stat label={t("radarUi.statFromHigh")}>
          <span className="font-data text-[13px] font-semibold" dir="ltr">{row.distFromHighPct.toFixed(1)}%</span>
        </Stat>
      </div>

      {pos !== null && (
        <div className="flex items-center gap-1.5 text-[10px] text-text-muted" dir="ltr" title={`${t("radarUi.rangeLow")} ${row.ticker.lowPrice} – ${t("radarUi.rangeHigh")} ${row.ticker.highPrice}`}>
          <span aria-hidden>L</span>
          <div className="relative h-1 flex-1 rounded-full bg-line">
            <span className="absolute top-1/2 h-2.5 w-[3px] -translate-x-1/2 -translate-y-1/2 rounded-full bg-gold" style={{ left: `${pos * 100}%` }} />
          </div>
          <span aria-hidden>H</span>
        </div>
      )}

      {(tags.length > 0 || signal) && (
        <div className="flex flex-wrap items-center gap-1.5">
          {tags.map((tag) => (
            <span key={tag} className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold ${TAG_STYLE[tag]}`}>{t(TAG_LABEL[tag] as string)}</span>
          ))}
          <ActiveSignalBadge signal={signal} coin={base} />
        </div>
      )}

      <div className="mt-auto flex items-center gap-1.5">
        <Link
          href={`/trade-plan?pair=${encodeURIComponent(base)}`}
          aria-label={fill(t("radarUi.prepareLabel"), { coin: base })}
          className="inline-flex h-11 flex-1 items-center justify-center rounded-lg bg-gold px-3 text-[13px] font-semibold text-[#1a1205] transition-opacity hover:opacity-90 sm:h-9"
        >
          {t("radarUi.prepare")}
        </Link>
        <button type="button" onClick={() => onViewChart(base)} className={`${act} px-3 text-[13px] font-semibold`}>{t("radarUi.chart")}</button>
        <Link href={`/journal?pair=${encodeURIComponent(base)}`} aria-label={fill(t("radarUi.journalLabel"), { coin: base })} title={t("radarUi.journal")} className={`${act} w-11 sm:w-9`}>
          <svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M4 20h4L19 9a2.1 2.1 0 0 0-3-3L5 17v3Z" /><path d="m14.5 7.5 3 3" /></svg>
        </Link>
        <StarButton symbol={row.ticker.symbol} size={18} className="max-sm:[&_button]:h-11 max-sm:[&_button]:w-11 [&_button]:border [&_button]:border-line" />
      </div>
    </article>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="flex min-w-0 flex-col rounded-lg bg-surface-raised px-2 py-1.5">
      <span className="truncate text-[10px] uppercase tracking-wide text-text-muted" title={label}>{label}</span>
      {children}
    </div>
  );
}
