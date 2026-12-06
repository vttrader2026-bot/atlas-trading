"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { formatPrice, formatCompact, getSpotTradingSymbols } from "@/lib/binance";
import { useLiveTickers } from "@/lib/useLiveTickers";
import { buildRadarRows, RadarRow, RadarTag, MarketCondition } from "@/lib/radar";
import { TABS, applyView, tabCounts, volumeRanks, type RadarTab, type VsBtcFilter } from "@/lib/radarView";
import RadarCard from "@/components/radar/RadarCard";
import { useLanguage } from "@/lib/i18n";
import dynamic from "next/dynamic";
import { ChangePill, CoinLogo, RangeBar } from "@/components/market/MarketBits";
import StarButton from "@/components/watchlist/StarButton";
import ActiveSignalBadge from "@/components/tradefeed/ActiveSignalBadge";
import { useActiveSignals } from "@/lib/useActiveSignals";
import { searchRows } from "@/lib/radarSearch";
import BStocksRadar, { RadarMarketSwitch } from "@/components/radar/BStocksRadar";
import { readRadarMarket, writeRadarMarket, type RadarMarket } from "@/lib/radarMarketTab";
import { DEFAULT_SORT, SORT_KEYS, defaultDir, sortRows, type SortDir, type SortKey } from "@/lib/radarSort";

const AnalysisPanel = dynamic(() => import("@/components/charts/AnalysisPanel"), { ssr: false }); // PERF-1: chart code loads only when a chart is opened

// Only filters with a genuinely matching Academy lesson get an info icon —
// no icon is better than a forced, misleading link.
const FILTER_LESSON_SLUGS: Partial<Record<RadarTag, string>> = {
  breakout: "breakout-retest",
  outperformBtc: "relative-strength-btc",
};

const SHORTLIST_SIZE = 8;
const PAGE_STEP = 24; // cards shown at a time (keeps phones smooth while prices update live)

// Direction labels depend on the field: highest/lowest, nearest/farthest, A–Z.
function dirOptions(key: SortKey): { value: SortDir; labelKey: string }[] {
  if (key === "distHigh" || key === "distLow")
    return [
      { value: "asc", labelKey: "radar.dir.nearest" },
      { value: "desc", labelKey: "radar.dir.farthest" },
    ];
  if (key === "name")
    return [
      { value: "asc", labelKey: "radar.dir.az" },
      { value: "desc", labelKey: "radar.dir.za" },
    ];
  return [
    { value: "desc", labelKey: "radar.dir.highest" },
    { value: "asc", labelKey: "radar.dir.lowest" },
  ];
}

export default function RadarPage() {
  const { t } = useLanguage();
  const signalFor = useActiveSignals(); // ACTIVE-SIGNAL-v1
  const tickers = useLiveTickers();
  const [error, setError] = useState(false);
  // undefined = still loading, null = unavailable (fall back to built-in rules), Set = live spot list
  const [spot, setSpot] = useState<Set<string> | null | undefined>(undefined);
  const [market, setMarket] = useState<"crypto" | "bstocks">("crypto"); // BSTOCKS-v1: Crypto stays the default
  // BSTOCKS-STAGE2: coming back from /charts restores the tab that was open (sessionStorage, this browser tab only).
  useEffect(() => {
    /* eslint-disable react-hooks/set-state-in-effect -- one-time read of the remembered tab after mount (SSR cannot see it) */
    if (readRadarMarket() === "bstocks") setMarket("bstocks");
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);
  const changeMarket = (m: RadarMarket) => { setMarket(m); writeRadarMarket(m); };
  const [tab, setTab] = useState<RadarTab>("all");
  const [vsBtc, setVsBtc] = useState<VsBtcFilter>(null);
  const [nearLow, setNearLow] = useState(false);
  const [view, setView] = useState<"cards" | "table">("cards");
  const [more, setMore] = useState<{ n: number; sig: string }>({ n: PAGE_STEP, sig: "" });
  const [query, setQuery] = useState("");
  const [chartSymbol, setChartSymbol] = useState<string | null>(null);
  const [sortKey, setSortKey] = useState<SortKey>(DEFAULT_SORT.key);
  const [sortDir, setSortDir] = useState<SortDir>(DEFAULT_SORT.dir);

  // The live WebSocket feed (lib/binanceStream) bootstraps itself via REST
  // and keeps reconnecting on its own, so the only failure mode worth
  // surfacing here is "still nothing after a while" (e.g. the stream is
  // blocked by the network).
  useEffect(() => {
    if (Object.keys(tickers).length > 0) {
      setError(false);
      return;
    }
    const timer = setTimeout(() => setError(true), 15000);
    return () => clearTimeout(timer);
  }, [tickers]);

  useEffect(() => {
    let cancelled = false;
    getSpotTradingSymbols().then((s) => {
      if (!cancelled) setSpot(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const rows = useMemo<RadarRow[] | null>(() => {
    const list = Object.values(tickers);
    if (list.length === 0 || spot === undefined) return null;
    const btc = tickers["BTCUSDT"];
    const btcChange = btc ? parseFloat(btc.priceChangePercent) : 0;
    return buildRadarRows(list, btcChange, spot);
  }, [tickers, spot]);

  const shortlist = useMemo(() => {
    if (!rows) return [];
    return [...rows]
      .filter((r) => r.tags.includes("outperformBtc") && r.tags.includes("highVolume"))
      .sort((a, b) => b.vsBtcPct - a.vsBtcPct)
      .slice(0, SHORTLIST_SIZE);
  }, [rows]);

  const searching = query.trim().length > 0;
  const filters = useMemo(() => ({ vsBtc, nearLow }), [vsBtc, nearLow]);
  const sorted = useMemo(() => {
    if (!rows) return [];
    // A search looks across ALL categories (tabs and filters are ignored while typing, and kept afterwards).
    const list = searching ? searchRows(rows, query) : applyView(rows, tab, filters);
    // Default (volume, highest first) is exactly the previous ordering.
    return sortRows(list, sortKey, sortDir);
  }, [rows, tab, filters, sortKey, sortDir, query, searching]);
  // Table keeps its previous cap of 60 rows; cards show PAGE_STEP at a time with "Show more".
  const filtered = useMemo(() => (searching ? sorted : sorted.slice(0, 60)), [sorted, searching]);
  const viewSig = `${tab}|${vsBtc}|${nearLow}|${sortKey}|${sortDir}|${query}`;
  const shownCount = more.sig === viewSig ? more.n : PAGE_STEP;
  const ranks = useMemo(() => (rows ? volumeRanks(rows) : new Map<string, number>()), [rows]);

  // Real counts per category, with the active filters applied, derived from the same rows the tabs use.
  const counts = useMemo(() => (rows ? tabCounts(rows, filters) : null), [rows, filters]);

  if (market === "bstocks") {
    return (
      <main className="max-w-6xl mx-auto px-6 py-12 sm:py-14">
        <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight">{t("radar.title")}</h1>
        <RadarMarketSwitch market={market} onChange={changeMarket} />
        <BStocksRadar />
      </main>
    );
  }

  return (
    <main className="max-w-6xl mx-auto px-6 py-12 sm:py-14">
      <h1 className="text-3xl sm:text-4xl md:text-5xl font-bold tracking-tight">{t("radar.title")}</h1>
      <p className="text-text-muted text-base mt-2 max-w-2xl leading-relaxed">
        {t("radar.subtitle")}
      </p>
      <RadarMarketSwitch market={market} onChange={changeMarket} />

      {!error && !rows && <p className="mt-8 text-base text-text-muted">{t("radar.loading")}</p>}
      {error && <p className="mt-6 text-base text-bear">{t("radar.error")}</p>}

      {rows && (
        <>
          <div className="mt-10">
            <div>
              <h2 className="font-heading text-xl sm:text-2xl font-bold tracking-tight">
                {t("radar.shortlistTitle")}
              </h2>
              <p className="mt-1 max-w-2xl text-sm text-text-muted">{t("radar.shortlistNote")}</p>
            </div>

            {shortlist.length === 0 ? (
              <p className="mt-4 text-base text-text-muted">{t("radar.shortlistEmpty")}</p>
            ) : (
              <div className="mt-4 flex sm:grid sm:grid-cols-2 lg:grid-cols-4 gap-3 overflow-x-auto sm:overflow-visible snap-x snap-mandatory scrollbar-none -mx-6 px-6 sm:mx-0 sm:px-0 pb-1">
                {shortlist.map((row, i) => (
                  <ShortlistCard key={row.ticker.symbol} row={row} rank={i + 1} t={t} onViewChart={setChartSymbol} />
                ))}
              </div>
            )}
          </div>

          <div className="mt-10 sm:mt-14 border-t border-line pt-6 sm:pt-10">
            <div className="mb-4 flex items-center gap-2">
            <div className="relative min-w-0 flex-1 sm:max-w-md">
              <label className="sr-only" htmlFor="radar-search">{t("radar.searchLabel")}</label>
              <input
                id="radar-search"
                type="search"
                inputMode="search"
                autoComplete="off"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder={t("radarUi.searchShort")}
                title={t("radar.searchPlaceholder")}
                className="input w-full !py-2 !ps-3 !pe-10 text-sm [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-cancel-button]:appearance-none"
              />
              {searching && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  aria-label={t("radar.searchClear")}
                  className="absolute end-2 top-1/2 -translate-y-1/2 px-2 text-text-muted hover:text-text"
                >
                  ×
                </button>
              )}
            </div>
              <div role="group" aria-label={t("radarUi.viewLabel")} className="flex shrink-0 overflow-hidden rounded-lg border border-line">
                {(["cards", "table"] as const).map((v) => {
                  const active = view === v;
                  return (
                    <button
                      key={v}
                      onClick={() => setView(v)}
                      aria-pressed={active}
                      className={`min-h-11 sm:min-h-9 px-3.5 text-[13px] font-semibold transition-colors ${active ? "bg-gold/15 text-gold" : "text-text-muted hover:text-text"}`}
                    >
                      {t(v === "cards" ? "radarUi.viewCards" : "radarUi.viewTable")}
                    </button>
                  );
                })}
              </div>
            </div>
            {searching && (
              <p className="mb-3 text-sm text-text-muted" role="status">{t("radar.searchAll")}</p>
            )}
            <div role="group" aria-label={t("radarUi.categories")} className="flex gap-2 overflow-x-auto scrollbar-none pb-1 -mx-6 px-6 sm:mx-0 sm:px-0">
              {TABS.map((f) => {
                const lessonSlug = f.key === "breakout" ? FILTER_LESSON_SLUGS.breakout : undefined;
                const active = tab === f.key && !searching;
                return (
                  <div key={f.key} className="flex shrink-0 items-center gap-1">
                    <button
                      onClick={() => setTab(f.key)}
                      aria-pressed={active}
                      className={`inline-flex min-h-11 sm:min-h-9 items-center gap-2 whitespace-nowrap px-3.5 py-1.5 rounded-lg text-sm font-semibold border transition-colors ${
                        active
                          ? "border-gold text-gold bg-gold/10"
                          : "border-line text-text-muted hover:text-text hover:border-text-muted"
                      }`}
                    >
                      {t(f.labelKey)}
                      <span
                        className={`font-data text-xs px-1.5 rounded ${
                          active ? "bg-gold/20 text-gold" : "bg-surface-raised text-text-muted"
                        }`}
                      >
                        {counts?.[f.key] ?? 0}
                      </span>
                    </button>
                    {lessonSlug && (
                      <Link
                        href={`/academy/${lessonSlug}`}
                        className="text-text-muted hover:text-gold transition-colors text-base px-1"
                        title={t("radarUi.learnMore")}
                        aria-label={t("radarUi.learnMore")}
                      >
                        {"ⓘ"}
                      </Link>
                    )}
                  </div>
                );
              })}
            </div>

            {!searching && tab === "unusual" && (
              <p className="mt-3 rounded-lg border border-[#8b5cf6]/40 bg-[#8b5cf6]/10 px-3 py-2 text-sm text-text-muted" data-unusual-note>{t("radarUi.unusualNote")}</p>
            )}

            <div className="mt-3 flex items-center gap-2 overflow-x-auto scrollbar-none -mx-6 px-6 sm:mx-0 sm:px-0 sm:flex-wrap sm:overflow-visible" role="group" aria-label={t("radarUi.filters")}>
              {([
                { on: vsBtc === "out", label: t("radar.filterOutperform"), toggle: () => setVsBtc(vsBtc === "out" ? null : "out"), key: "out" },
                { on: vsBtc === "under", label: t("radarUi.lagging"), toggle: () => setVsBtc(vsBtc === "under" ? null : "under"), key: "under" },
                { on: nearLow, label: t("radar.filterNearLow"), toggle: () => setNearLow(!nearLow), key: "low", hint: t("radarUi.nearLowHint") },
              ]).map((c) => {
                const active = c.on;
                return (
                  <button
                    key={c.key}
                    onClick={c.toggle}
                    aria-pressed={active}
                    title={c.hint}
                    className={`inline-flex shrink-0 min-h-11 sm:min-h-8 items-center whitespace-nowrap rounded-full border px-3.5 py-1 text-[13px] font-medium transition-colors ${
                      active ? "border-gold text-gold bg-gold/10" : "border-line text-text-muted hover:text-text hover:border-text-muted"
                    }`}
                  >
                    {c.label}
                  </button>
                );
              })}
              {vsBtc === "out" && (
                <Link href={`/academy/${FILTER_LESSON_SLUGS.outperformBtc}`} className="text-text-muted hover:text-gold transition-colors text-base px-1" title={t("radarUi.learnMore")} aria-label={t("radarUi.learnMore")}>{"ⓘ"}</Link>
              )}
              <label className="sr-only" htmlFor="radar-sort-key">{t("radar.sortBy")}</label>
              <select
                id="radar-sort-key"
                value={sortKey}
                onChange={(e) => {
                  const k = e.target.value as SortKey;
                  setSortKey(k);
                  setSortDir(defaultDir(k));
                }}
                className="input shrink-0 !w-auto !py-2 !px-3 text-sm max-sm:min-h-11"
              >
                {SORT_KEYS.map((k) => (
                  <option key={k} value={k}>
                    {t("radar.sortBy")}: {t(`radar.sort.${k}`)}
                  </option>
                ))}
              </select>
              <label className="sr-only" htmlFor="radar-sort-dir">{t("radar.sortDirection")}</label>
              <select
                id="radar-sort-dir"
                value={sortDir}
                onChange={(e) => setSortDir(e.target.value as SortDir)}
                className="input shrink-0 !w-auto !py-2 !px-3 text-sm max-sm:min-h-11"
              >
                {dirOptions(sortKey).map((o) => (
                  <option key={o.value} value={o.value}>
                    {t(o.labelKey)}
                  </option>
                ))}
              </select>
            </div>

            {view === "cards" && (
              <div className="mt-4" data-radar-cards>
                {sorted.length === 0 ? (
                  <div className="panel py-12 text-center text-base text-text-muted">{searching ? t("radar.searchEmpty") : t("radar.empty")}</div>
                ) : (
                  <>
                    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                      {sorted.slice(0, shownCount).map((row) => (
                        <RadarCard
                          key={row.ticker.symbol}
                          row={row}
                          rank={ranks.get(row.ticker.symbol)}
                          signal={signalFor(row.ticker.symbol.replace(/USDT$/, ""))}
                          t={t}
                          onViewChart={setChartSymbol}
                        />
                      ))}
                    </div>
                    {sorted.length > shownCount && (
                      <div className="mt-4 text-center">
                        <button
                          onClick={() => setMore({ n: shownCount + PAGE_STEP, sig: viewSig })}
                          className="inline-flex min-h-11 sm:min-h-9 items-center rounded-lg border border-line px-5 text-sm font-semibold text-text-muted transition-colors hover:border-gold/60 hover:text-gold"
                        >
                          {t("radarUi.showMore").replace("{shown}", String(shownCount)).replace("{total}", String(sorted.length))}
                        </button>
                      </div>
                    )}
                  </>
                )}
              </div>
            )}

            {view === "table" && (
            <div className="mt-4 panel overflow-hidden">
              {/* Desktop / tablet: compact terminal-style table */}
              <div className="hidden sm:block overflow-x-auto">
                <table className="w-full min-w-[720px]">
                  <thead className="bg-surface-raised/40">
                    <tr>
                      <th className="mkt-th text-start">{t("radar.pair")}</th>
                      <th className="mkt-th text-end">{t("radar.price")}</th>
                      <th className="mkt-th text-end">{t("radar.change24h")}</th>
                      <th className="mkt-th text-end">{t("radar.volume")}</th>
                      <th className="mkt-th !whitespace-normal text-start hidden xl:table-cell">{t("radar.range24h")}</th>
                      <th className="mkt-th !whitespace-normal text-start">{t("radar.conditionHeader")} / {t("radar.setupHeader")}</th>
                      <th className="mkt-th" aria-hidden="true" />
                    </tr>
                  </thead>
                  <tbody>
                    {filtered.length === 0 && (
                      <tr>
                        <td colSpan={8} className="text-center py-12 text-base text-text-muted">
                          {searching ? t("radar.searchEmpty") : t("radar.empty")}
                        </td>
                      </tr>
                    )}
                    {filtered.map((row) => {
                      const base = row.ticker.symbol.replace("USDT", "");
                      return (
                        <tr key={row.ticker.symbol} className="mkt-row group border-t border-line">
                          <td className="mkt-td">
                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                              <button
                                onClick={() => setChartSymbol(base)}
                                title={t("radar.viewChart")}
                                className="flex items-center gap-3 group-hover:text-gold transition-colors text-start"
                              >
                                <CoinLogo base={base} size={36} />
                                <span className="font-data">
                                  <span className="font-semibold text-base">{base}</span>
                                  <span className="text-text-muted text-sm">/USDT</span>
                                </span>
                              </button>
                              <ActiveSignalBadge signal={signalFor(base)} coin={base} />
                            </div>
                          </td>
                          <td className="mkt-td font-data text-end text-base font-medium">
                            ${formatPrice(row.ticker.lastPrice)}
                          </td>
                          <td className="mkt-td text-end">
                            <ChangePill value={row.change} />
                          </td>
                          <td className="mkt-td font-data text-end text-text-muted">
                            ${formatCompact(row.volume)}
                          </td>
                          <td className="mkt-td hidden xl:table-cell">
                            <RangeBar
                              low={parseFloat(row.ticker.lowPrice)}
                              high={parseFloat(row.ticker.highPrice)}
                              last={parseFloat(row.ticker.lastPrice)}
                            />
                          </td>
                          <td className="mkt-td">
                            <ConditionBadge condition={row.condition} label={t(`radar.condition.${row.condition}`)} />
                            <div className="mt-1 text-sm text-text-muted">{t(`radar.setup.${row.setup}`)}</div>
                          </td>
                          <td className="mkt-td ps-0 text-end whitespace-nowrap">
                            <StarButton symbol={row.ticker.symbol} />
                            <Link href={`/trade-plan?pair=${encodeURIComponent(base)}`} className="inline-flex h-9 items-center rounded-lg px-2.5 text-xs font-semibold text-gold hover:bg-gold/10 transition-colors">{t("radarUi.prepare")}</Link>
                            <Link href={`/journal?pair=${encodeURIComponent(base)}`} title={t("radarUi.journal")} aria-label={t("radarUi.journalLabel").replace("{coin}", base)} className="inline-flex h-9 items-center rounded-lg px-2 text-xs text-text-muted hover:text-gold hover:bg-gold/10 transition-colors">{t("radarUi.journal")}</Link>
                            <button
                              onClick={() => setChartSymbol(base)}
                              title={t("radar.viewChart")}
                              aria-label={`${t("radar.viewChart")} ${base}`}
                              className="inline-flex items-center justify-center w-9 h-9 rounded-lg text-text-muted opacity-60 group-hover:opacity-100 hover:text-gold hover:bg-gold/10 transition-all"
                            >
                              <span aria-hidden="true" className="rtl:rotate-180">{"→"}</span>
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Mobile: compact stacked rows, no horizontal scroll */}
              <div className="sm:hidden divide-y divide-line">
                {filtered.length === 0 && (
                  <div className="text-center py-12 text-base text-text-muted">{searching ? t("radar.searchEmpty") : t("radar.empty")}</div>
                )}
                {filtered.map((row) => {
                  const base = row.ticker.symbol.replace("USDT", "");
                  const sig = signalFor(base);
                  return (
                    <div key={row.ticker.symbol}>
                    <div className="flex items-stretch">
                    <button
                      onClick={() => setChartSymbol(base)}
                      className="flex items-center gap-3 ps-4 pe-2 py-3.5 flex-1 min-w-0 text-start active:bg-surface-raised/50 transition-colors"
                    >
                      <CoinLogo base={base} size={40} />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-data truncate">
                            <span className="font-semibold text-base">{base}</span>
                            <span className="text-text-muted text-sm">/USDT</span>
                          </span>
                          <span className="font-data text-base font-medium">${formatPrice(row.ticker.lastPrice)}</span>
                        </div>
                        <div className="mt-1.5 flex items-start justify-between gap-2">
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-1 min-w-0">
                            <ConditionBadge condition={row.condition} label={t(`radar.condition.${row.condition}`)} />
                            <span className="text-sm text-text-muted">{t(`radar.setup.${row.setup}`)}</span>
                          </div>
                          <ChangePill value={row.change} />
                        </div>
                      </div>
                    </button>
                    <StarButton symbol={row.ticker.symbol} className="items-center pe-3" />
                    </div>
                    {sig && (
                      <div className="ps-[4.25rem] pe-4 pb-3 -mt-1">
                        <ActiveSignalBadge signal={sig} coin={base} />
                      </div>
                    )}
                    </div>
                  );
                })}
              </div>
            </div>
            )}
          </div>
        </>
      )}

      <p className="mt-6 text-sm text-text-muted leading-relaxed max-w-2xl">
        {t("radar.disclaimer")}{" "}{t("radarUi.unusualRule")}
      </p>

      {chartSymbol && <AnalysisPanel baseAsset={chartSymbol} onClose={() => setChartSymbol(null)} />}
    </main>
  );
}

function ShortlistCard({
  row,
  rank,
  t,
  onViewChart,
}: {
  row: RadarRow;
  rank: number;
  t: (key: string) => string;
  onViewChart: (base: string) => void;
}) {
  const base = row.ticker.symbol.replace("USDT", "");
  // Compact strip card: same data as before (price, 24h change, lead over BTC), just less space.
  return (
    <div className="group relative flex min-w-[220px] shrink-0 snap-start items-center gap-2.5 overflow-hidden rounded-xl border border-line bg-surface py-2 ps-3.5 pe-1.5 transition-colors hover:border-gold/50 sm:min-w-0 sm:shrink">
      <span aria-hidden className="absolute inset-y-0 start-0 w-1 bg-bull/70" />
      <button onClick={() => onViewChart(base)} className="flex min-w-0 flex-1 items-center gap-2.5 text-start" aria-label={`${t("radar.viewChart")}: ${base}`}>
        <CoinLogo base={base} size={30} />
        <span className="min-w-0 flex-1 leading-tight">
          <span className="font-data block" dir="ltr">
            <span className="text-sm font-semibold">{base}</span>
            <span className="ms-1 font-data text-[10px] text-text-muted">#{rank}</span>
          </span>
          <span className="font-data block truncate text-xs text-text-muted" dir="ltr">${formatPrice(row.ticker.lastPrice)}</span>
        </span>
        <span className="ms-auto flex shrink-0 flex-col items-end gap-0.5">
          <span className="font-data text-xs font-bold text-bull" dir="ltr" style={{ unicodeBidi: "isolate" }}>+{row.vsBtcPct.toFixed(1)}pp</span>
          <ChangePill value={row.change} />
        </span>
      </button>
      <StarButton symbol={row.ticker.symbol} />
    </div>
  );
}

function ConditionBadge({ condition, label }: { condition: MarketCondition; label: string }) {
  const styles: Record<MarketCondition, string> = {
    bullish: "tag-bull",
    bearish: "tag-bear",
    range: "tag-gold",
  };
  return <span className={`tag ${styles[condition]}`}>{label}</span>;
}
// RADAR-VIEWCHART-2205
// RADAR-NOANALYZE-0217
// RADAR-REDESIGN-1951
// RADAR-SORT-0245
