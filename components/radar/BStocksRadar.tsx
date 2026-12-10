"use client";

// BSTOCKS-v1: Radar "bStocks" tab. Market data only: no watchlist, no buy/sell, no trade workflow. The official token list comes from
// /api/bstocks (Binance's tokenized-assets list, loaded on the server); live numbers come from the existing live ticker feed.
import Link from "next/link";
import { Fragment, useEffect, useMemo, useState, type ReactNode } from "react";
import { formatCompact, formatPrice } from "@/lib/binance";
import { useLiveStatus, useLiveTickers, useTickerMeta } from "@/lib/useLiveTickers";
import { useLanguage } from "@/lib/i18n";
import { ChangePill } from "@/components/market/MarketBits";
import { BStockCompanyLogo } from "@/components/radar/BStockCompanyLogo";
import { getSpotTradingSymbols } from "@/lib/binance";
import { bstockChartHref, bstockChartable } from "@/lib/bstocksChart";
import { BSTOCK_FILTERS, applyBStockFilter, bstockAriaSort, bstockFilterCounts, highVolumeThreshold, nextBStockSort } from "@/lib/bstocksFilter";
import { BSTOCKS_VIEW_DEFAULT, isDefaultBStocksView, readBStocksView, writeBStocksView, type BStocksView } from "@/lib/radarMarketTab";
import {
  BSTOCK_SORT_KEYS, bstockDefaultDir, buildBStockRows, searchBStocks, sortBStocks,
  type BStockAsset, type BStockRow, type BStockSortDir, type BStockSortKey,
} from "@/lib/bstocks";

import {
  ageParts, connectionState, inactiveReason, listFreshness, priceFreshness, usSession,
  type ConnectionState, type ListFreshness, type PriceFreshness, type UsSession,
} from "@/lib/bstocksFreshness";

type Load = { state: "loading" } | { state: "unavailable" } | { state: "ready"; assets: BStockAsset[]; stale: boolean; updatedAt: number | null };

/** Crypto | bStocks switch shown at the top of Radar. */
export function RadarMarketSwitch({ market, onChange }: { market: "crypto" | "bstocks"; onChange: (m: "crypto" | "bstocks") => void }) {
  const { t } = useLanguage();
  return (
    <div role="group" aria-label={t("bstocks.marketLabel")} className="mt-6 inline-flex overflow-hidden rounded-lg border border-line">
      {(["crypto", "bstocks"] as const).map((m) => (
        <button
          key={m}
          type="button"
          onClick={() => onChange(m)}
          aria-pressed={market === m}
          className={`min-h-11 sm:min-h-9 px-4 text-sm font-semibold transition-colors ${market === m ? "bg-gold/15 text-gold" : "text-text-muted hover:text-text"}`}
        >
          {t(m === "crypto" ? "bstocks.marketCrypto" : "bstocks.marketBStocks")}
        </button>
      ))}
    </div>
  );
}

/** Puts a React node where "{key}" is in a translated sentence (so times and numbers can stay left-to-right inside Arabic text). */
function fillNode(template: string, key: string, node: ReactNode): ReactNode {
  const parts = template.split(`{${key}}`);
  return parts.map((part, i) => <Fragment key={i}>{part}{i < parts.length - 1 ? node : null}</Fragment>);
}
const DOT: Record<ConnectionState, string> = { live: "bg-bull", reconnecting: "bg-gold", "no-updates": "bg-gold", offline: "bg-bear" };
const CONN_KEY: Record<ConnectionState, string> = { live: "live", reconnecting: "reconnecting", "no-updates": "noUpdates", offline: "offline" };

const SESSION_BADGE: Record<UsSession["state"], string> = {
  open: "border-bull/40 bg-bull/10 text-bull",
  outside: "border-gold/40 bg-gold/10 text-gold",
  closed: "border-line bg-surface-raised text-text-muted",
};
const LIST_DOT: Record<ListFreshness["level"], string> = { fresh: "bg-bull", old: "bg-gold", stale: "bg-gold", unknown: "bg-text-muted" };

function Card({ title, children, ...rest }: { title: string; children: ReactNode } & Record<`data-${string}`, string | undefined>) {
  return (
    <section {...rest} className="panel min-w-0 p-4">
      <h2 className="text-label text-text-muted">{title}</h2>
      {children}
    </section>
  );
}
const Row = ({ label, children }: { label: string; children: ReactNode }) => (
  <div className="flex items-baseline justify-between gap-3 py-1">
    <dt className="text-text-muted">{label}</dt>
    <dd className="font-medium text-text">{children}</dd>
  </div>
);

/**
 * BSTOCKS-FRESHNESS-v2: three cards. Price feed (is the live socket delivering, and when did prices last arrive), bStocks list (how fresh is the
 * official list, inactive tokens) and the U.S. market session (New York and Nouakchott clocks, Open / Outside regular hours / Closed).
 * The session card is an approximate hint, never a connection state, and "Live" is shown only when the feed really is live.
 */
export function StatusBar({ t, now, conn, price: pf, list, session, inactiveCount }: {
  t: (k: string) => string; now: number; conn: ConnectionState; price: PriceFreshness; list: ListFreshness; session: UsSession; inactiveCount: number;
}) {
  const age = (at: number) => { const a = ageParts(now - at); return t(`bstocks.status.age.${a.unit}`).replace("{n}", String(a.n)); };
  const warn = conn !== "live" ? (conn === "offline" ? "bstocks.status.connOffline" : conn === "no-updates" ? "bstocks.status.connNoUpdates" : "bstocks.status.connReconnecting") : pf.level === "delayed" ? "bstocks.status.priceDelayed" : null;
  const stateKey = session.state === "open" ? "sessionOpen" : session.state === "outside" ? "sessionOutside" : "sessionClosed";
  return (
    <>
      <div data-bstocks-status role="group" aria-label={t("bstocks.status.label")} className="mt-4 grid gap-3 text-sm md:grid-cols-2 lg:grid-cols-3">
        <Card title={t("bstocks.status.feedTitle")}>
          <p data-conn={conn} role="status" className="mt-2 flex items-center gap-2 text-base font-semibold text-text">
            <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${DOT[conn]}`} />
            <span className="sr-only">{t("bstocks.status.connLabel")}: </span>{t(`bstocks.status.conn.${CONN_KEY[conn]}`)}
          </p>
          <p data-prices={pf.level} className="mt-1.5 text-text-muted">{pf.at === null ? t("bstocks.status.pricesWaiting") : fillNode(t("bstocks.status.prices"), "age", <bdi>{age(pf.at)}</bdi>)}</p>
        </Card>
        <Card title={t("bstocks.status.listTitle")}>
          <p data-list={list.level} className="mt-2 flex items-center gap-2 text-base font-semibold text-text">
            <span aria-hidden className={`h-2.5 w-2.5 shrink-0 rounded-full ${LIST_DOT[list.level]}`} />
            {t(`bstocks.status.listLevel.${list.level}`)}
          </p>
          {list.at !== null && <p className="mt-1.5 text-text-muted">{fillNode(t("bstocks.status.list"), "age", <bdi>{age(list.at)}</bdi>)}</p>}
          {inactiveCount > 0 && <p data-inactive-count className="mt-1.5 text-text-muted">{t("bstocks.status.inactiveCount").replace("{n}", String(inactiveCount))}</p>}
        </Card>
        <Card title={t("bstocks.status.sessionCardTitle")} data-session={session.inRegularHours ? "in" : "out"} data-session-state={session.state}>
          <p className="mt-2">
            <span className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-sm font-semibold ${SESSION_BADGE[session.state]}`}>{t(`bstocks.status.${stateKey}`)}</span>
            {session.weekend && <span className="ms-2 text-xs text-text-muted">{t("bstocks.status.sessionWeekend")}</span>}
          </p>
          <dl className="mt-2">
            <Row label={t("bstocks.status.cityNy")}><bdi dir="ltr" className="font-data">{session.etTime}</bdi> <bdi dir="ltr" className="text-xs font-normal text-text-muted">{session.etAbbr}</bdi></Row>
            <Row label={t("bstocks.status.cityNkc")}><bdi dir="ltr" className="font-data">{session.nouakchottTime}</bdi></Row>
          </dl>
          <p className="mt-2 border-t border-line pt-2 text-xs text-text-muted">{t("bstocks.status.hoursTitle")}</p>
          <dl>
            <Row label={t("bstocks.status.cityNy")}><bdi dir="ltr" className="font-data">09:30 – 16:00</bdi></Row>
            <Row label={t("bstocks.status.cityNkc")}><bdi dir="ltr" className="font-data">{session.openNouakchott} – {session.closeNouakchott}</bdi></Row>
          </dl>
          <p data-session-diff={session.aheadHours} className="mt-1 text-xs text-text-muted">{fillNode(t("bstocks.status.ahead"), "n", <bdi dir="ltr" className="font-data">{session.aheadHours}</bdi>)}</p>
        </Card>
      </div>
      <p className="mt-2 text-xs leading-relaxed text-text-muted">{t("bstocks.status.sessionNote")}</p>
      {warn && <p data-warning="prices" role="status" className={`mt-3 text-sm ${conn === "offline" ? "text-bear" : "text-text-muted"}`}>{t(warn)}</p>}
      {list.level === "old" && <p data-warning="list-old" role="status" className="mt-3 text-sm text-text-muted">{t("bstocks.status.listOld")}</p>}
    </>
  );
}

const price = (n: number | null) => (n === null ? "—" : `$${formatPrice(n)}`);
const vol = (n: number | null) => (n === null ? "—" : `$${formatCompact(n)}`);
const dirOptions = (key: BStockSortKey): { value: BStockSortDir; labelKey: string }[] =>
  key === "name" || key === "symbol"
    ? [{ value: "asc", labelKey: "bstocks.dir.az" }, { value: "desc", labelKey: "bstocks.dir.za" }]
    : [{ value: "desc", labelKey: "bstocks.dir.highest" }, { value: "asc", labelKey: "bstocks.dir.lowest" }];

/**
 * BSTOCKS-MOBILE-v1: phone list below 768px, built like the Crypto Radar mobile list (one .panel, divide-y rows, 40px badge, three lines).
 * Rows are not interactive (chart navigation is a later stage). The badge is local initials: no external image is requested.
 */
export function BStocksMobileList({ t, rows, inactive, stale, chartable = () => false }: { t: (k: string) => string; rows: BStockRow[]; inactive: (r: BStockRow) => boolean; stale: boolean; chartable?: (r: BStockRow) => boolean }) {
  return (
    <ul className={`mt-4 panel overflow-hidden divide-y divide-line md:hidden ${stale ? "opacity-70" : ""}`} data-bstocks-cards data-stale={stale ? "true" : undefined}>
      {rows.map((r) => {
        const href = chartable(r) ? bstockChartHref(r.symbol) : null;
        const body = (
          <>
            <BStockCompanyLogo ticker={r.underlying} code={r.code} />
            <div className="min-w-0 flex-1">
              <div className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 flex-wrap items-baseline gap-x-2 font-data" dir="ltr">
                  <span className="text-base font-semibold">{r.code}</span>
                  {r.underlying && <span className="break-all text-sm text-text-muted">{r.underlying}</span>}
                </span>
                <span className="shrink-0 font-data text-base font-medium" dir="ltr">{price(r.price)}</span>
              </div>
              <div className="mt-1.5 flex items-start justify-between gap-2">
                <span className="min-w-0 break-words text-sm text-text-muted line-clamp-2" dir="auto">{r.name ?? "—"}</span>
                <span className="shrink-0"><ChangePill value={r.change} /></span>
              </div>
              {r.price === null && <p data-no-price className="mt-1 text-xs text-text-muted">{t("bstocks.noPrice")}</p>}
              {inactive(r) && <p data-inactive className="mt-1 text-xs text-text-muted" dir="auto">{t("bstocks.status.inactive")}</p>}
              <dl className="mt-1.5 flex flex-wrap gap-x-3 gap-y-0.5 text-xs text-text-muted">
                {([["volume", vol(r.volume)], ["high", price(r.high)], ["low", price(r.low)]] as const).map(([k, v]) => (
                  <div key={k} className="flex gap-1">
                    <dt>{t(`bstocks.colShort.${k}`)}</dt>
                    <dd className="font-data" dir="ltr">{v}</dd>
                  </div>
                ))}
              </dl>
              {href === null && <p data-chart-unavailable className="mt-1 text-xs text-text-muted" dir="auto">{t("bstocks.chart.unavailable")}</p>}
            </div>
          </>
        );
        return (
          <li key={r.code} data-bstock-row>
            {href ? (
              <Link href={href} prefetch={false} data-chart-link className="flex items-start gap-3 px-4 py-3.5 transition-colors active:bg-surface-raised/50 focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-gold">
                {body}
                <span aria-hidden="true" className="self-center text-text-muted rtl:rotate-180">{"→"}</span>
                <span className="sr-only">{t("bstocks.chart.open").replace("{symbol}", r.code)}</span>
              </Link>
            ) : (
              <div className="flex items-start gap-3 px-4 py-3.5">{body}<span aria-hidden="true" className="invisible self-center">{"→"}</span></div>
            )}
          </li>
        );
      })}
    </ul>
  );
}

/** Binance Spot USDT symbols that are trading. null = still loading, or the list could not be loaded (links stay enabled, the chart page validates). */
function useSpotSymbols(): Set<string> | null {
  const [spot, setSpot] = useState<Set<string> | null>(null);
  useEffect(() => {
    let alive = true;
    getSpotTradingSymbols().then((s) => { if (alive) setSpot(s); }).catch(() => {});
    return () => { alive = false; };
  }, []);
  return spot;
}

export default function BStocksRadar() {
  const { t } = useLanguage();
  const tickers = useLiveTickers();
  const live = useLiveStatus();
  const meta = useTickerMeta(tickers);
  const spot = useSpotSymbols();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  // Filter, search and sort live in one object so they can be remembered (sessionStorage) and reset together.
  const [view, setView] = useState<BStocksView>(BSTOCKS_VIEW_DEFAULT);
  const { filter, query, sortKey, sortDir } = view;
  const update = (patch: Partial<BStocksView>) => { const next = { ...view, ...patch }; setView(next); writeBStocksView(next); };
  const setQuery = (q: string) => update({ query: q });
  const setSortDir = (d: BStockSortDir) => update({ sortDir: d });
  const reset = () => update(BSTOCKS_VIEW_DEFAULT);
  // BSTOCKS-STAGE3: restore the remembered view after mount (the server render cannot see it). Writes only happen in the handlers above.
  useEffect(() => {
    const saved = readBStocksView();
    /* eslint-disable react-hooks/set-state-in-effect -- one-time read of the remembered view after mount */
    if (saved) setView(saved);
    /* eslint-enable react-hooks/set-state-in-effect */
  }, []);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const res = await fetch("/api/bstocks", { cache: "no-store" });
        const d = (await res.json()) as { status?: string; stale?: boolean; updatedAt?: unknown; assets?: unknown };
        if (off) return;
        if (res.ok && d.status === "ok" && Array.isArray(d.assets) && d.assets.length > 0) setLoad({ state: "ready", assets: d.assets as BStockAsset[], stale: d.stale === true, updatedAt: typeof d.updatedAt === "number" ? d.updatedAt : null });
        else setLoad({ state: "unavailable" });
      } catch {
        if (!off) setLoad({ state: "unavailable" });
      }
    })();
    return () => { off = true; };
  }, []);

  const rows = useMemo<BStockRow[]>(() => (load.state === "ready" ? buildBStockRows(load.assets, tickers) : []), [load, tickers]);
  const inactive = (r: BStockRow) => inactiveReason(r.volume, meta[r.symbol]?.trades, r.price !== null) !== null;
  // rows -> filter -> search -> sort. The high-volume line comes from the FULL list, so searching never moves it.
  const threshold = useMemo(() => highVolumeThreshold(rows), [rows]);
  const shown = useMemo(
    () => sortBStocks(searchBStocks(applyBStockFilter(rows, filter, inactive, threshold), query), sortKey, sortDir),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `inactive` is rebuilt every render from `meta`
    [rows, filter, threshold, query, sortKey, sortDir, meta],
  );
  const counts = useMemo(
    () => bstockFilterCounts(searchBStocks(rows, query), inactive, threshold),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- `inactive` is rebuilt every render from `meta`
    [rows, query, threshold, meta],
  );
  const searching = query.trim().length > 0;
  const filtering = filter !== "all";
  const canReset = !isDefaultBStocksView(view);
  const noPrice = rows.filter((r) => r.price === null).length;
  const sortBy = (k: BStockSortKey) => update(nextBStockSort(sortKey, sortDir, k));
  const ariaSort = (k: BStockSortKey) => bstockAriaSort(k, sortKey, sortDir);
  const inactiveCount = rows.filter(inactive).length;
  const clock = live.now > 0 ? live.now : null; // nothing time-based is shown until the first tick
  const online = typeof navigator === "undefined" ? true : navigator.onLine !== false;
  // Prices stay visible during an outage, dimmed and flagged, while the connection is anything but live.
  const feedStale = clock !== null && connectionState(live.status, clock, online) !== "live";

  return (
    <section data-bstocks className="mt-6">
      <div role="note" data-bstocks-notice className="panel max-w-3xl border-s-2 !border-s-gold p-4 text-sm leading-relaxed text-text-muted">
        <p className="font-semibold text-text">{t("bstocks.noticeTitle")}</p>
        <p className="mt-1">{t("bstocks.notice")}</p>
      </div>

      {load.state === "loading" && <p className="mt-8 text-base text-text-muted">{t("bstocks.loading")}</p>}
      {load.state === "unavailable" && <p role="alert" className="mt-8 text-base text-bear">{t("bstocks.unavailable")}</p>}

      {load.state === "ready" && (
        <>
          {load.stale && <p data-warning="list-stale" role="status" className="mt-4 text-sm text-text-muted">{t("bstocks.stale")}</p>}
          {clock !== null && (
            <StatusBar
              t={t} now={clock} conn={connectionState(live.status, clock, online)} price={priceFreshness(live.status, clock)}
              list={listFreshness(load.updatedAt, load.stale, clock)} session={usSession(clock)} inactiveCount={inactiveCount}
            />
          )}
          <div className="mt-6 flex flex-wrap items-center gap-2">
            <div className="relative w-full min-w-0 sm:w-auto sm:flex-1 sm:max-w-md">
              <label className="sr-only" htmlFor="bstocks-search">{t("bstocks.searchLabel")}</label>
              <input
                id="bstocks-search" type="search" inputMode="search" autoComplete="off" value={query}
                onChange={(e) => setQuery(e.target.value)} placeholder={t("bstocks.searchPlaceholder")}
                className="input w-full !py-2 !ps-3 !pe-10 text-sm [&::-webkit-search-cancel-button]:hidden [&::-webkit-search-cancel-button]:appearance-none"
              />
              {searching && (
                <button type="button" onClick={() => setQuery("")} aria-label={t("bstocks.searchClear")} className="absolute end-2 top-1/2 -translate-y-1/2 px-2 text-text-muted hover:text-text">×</button>
              )}
            </div>
            <label className="sr-only" htmlFor="bstocks-sort">{t("bstocks.sortBy")}</label>
            <select
              id="bstocks-sort" value={sortKey}
              onChange={(e) => { const k = e.target.value as BStockSortKey; update({ sortKey: k, sortDir: bstockDefaultDir(k) }); }}
              className="input min-w-0 flex-1 !w-auto !py-2 !px-3 text-sm max-sm:min-h-11 sm:flex-none md:hidden"
            >
              {BSTOCK_SORT_KEYS.map((k) => <option key={k} value={k}>{t(`bstocks.sort.${k}`)}</option>)}
            </select>
            <label className="sr-only" htmlFor="bstocks-sort-dir">{t("bstocks.sortDirection")}</label>
            <select id="bstocks-sort-dir" value={sortDir} onChange={(e) => setSortDir(e.target.value as BStockSortDir)} className="input min-w-0 flex-1 !w-auto !py-2 !px-3 text-sm max-sm:min-h-11 sm:flex-none md:hidden">
              {dirOptions(sortKey).map((o) => <option key={o.value} value={o.value}>{t(o.labelKey)}</option>)}
            </select>
          </div>
          <div role="group" aria-label={t("bstocks.filter.label")} data-bstocks-filters className="mt-3 flex flex-wrap items-center gap-2">
            {BSTOCK_FILTERS.map((f) => (
              <button
                key={f} type="button" onClick={() => update({ filter: f })} aria-pressed={filter === f} data-filter={f}
                className={`inline-flex min-h-11 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors md:min-h-9 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${filter === f ? "border-gold bg-gold/15 text-gold" : "border-line text-text-muted hover:text-text"}`}
              >
                {t(`bstocks.filter.${f}`)}
                <span className="font-data text-xs font-normal opacity-80" dir="ltr">{counts[f]}</span>
              </button>
            ))}
            {canReset && (
              <button type="button" onClick={reset} data-bstocks-reset className="inline-flex min-h-11 items-center px-2 text-sm font-semibold text-gold underline-offset-2 hover:underline md:min-h-9 focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">{t("bstocks.reset")}</button>
            )}
          </div>
          {filter === "volume" && <p data-filter-hint className="mt-2 text-xs text-text-muted">{t("bstocks.filter.hintVolume")}</p>}
          <p className="mt-3 text-xs text-text-muted" data-bstocks-count>
            {(filtering || searching ? t("bstocks.countFiltered").replace("{n}", String(shown.length)).replace("{total}", String(rows.length)) : (noPrice > 0 ? t("bstocks.countNoPrice") : t("bstocks.count")).replace("{n}", String(rows.length)).replace("{m}", String(noPrice)))} · {t("bstocks.source")}
          </p>

          {shown.length === 0 ? (
            <div className="panel mt-4 py-12 text-center text-base text-text-muted" data-bstocks-empty>
              {filtering ? t("bstocks.filterEmpty") : searching ? t("bstocks.searchEmpty") : t("bstocks.empty")}
              {canReset && <div className="mt-3"><button type="button" onClick={reset} className="min-h-11 px-3 text-sm font-semibold text-gold hover:underline">{t("bstocks.reset")}</button></div>}
            </div>
          ) : (
            <>
              <div className={`panel mt-4 hidden overflow-x-auto md:block ${feedStale ? "opacity-70" : ""}`} data-bstocks-table data-stale={feedStale ? "true" : undefined}>
                <table className="w-full min-w-[720px]">
                  <thead className="bg-surface-raised/40">
                    <tr>
                      <th className="mkt-th text-start" aria-sort={ariaSort("symbol")}>
                        <button type="button" onClick={() => sortBy("symbol")} data-sort="symbol" className={`relative inline-flex w-full items-center gap-1 justify-start uppercase hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${sortKey === "symbol" ? "text-text" : ""}`}>{t("bstocks.col.token")}<span aria-hidden="true" className="pointer-events-none absolute start-full top-1/2 ms-0.5 -translate-y-1/2 text-[10px]">{sortKey === "symbol" ? (sortDir === "asc" ? "▲" : "▼") : ""}</span></button>
                      </th>
                      <th className="mkt-th !whitespace-normal text-start" aria-sort={ariaSort("name")}>
                        <button type="button" onClick={() => sortBy("name")} data-sort="name" className={`relative inline-flex w-full items-center gap-1 justify-start uppercase hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${sortKey === "name" ? "text-text" : ""}`}>{t("bstocks.col.company")}<span aria-hidden="true" className="pointer-events-none absolute start-full top-1/2 ms-0.5 -translate-y-1/2 text-[10px]">{sortKey === "name" ? (sortDir === "asc" ? "▲" : "▼") : ""}</span></button>
                      </th>
                      <th className="mkt-th text-end" aria-sort={ariaSort("price")}>
                        <button type="button" onClick={() => sortBy("price")} data-sort="price" className={`relative inline-flex w-full items-center gap-1 justify-end uppercase hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${sortKey === "price" ? "text-text" : ""}`}>{t("bstocks.col.price")}<span aria-hidden="true" className="pointer-events-none absolute start-full top-1/2 ms-0.5 -translate-y-1/2 text-[10px]">{sortKey === "price" ? (sortDir === "asc" ? "▲" : "▼") : ""}</span></button>
                      </th>
                      <th className="mkt-th text-end" aria-sort={ariaSort("change")}>
                        <button type="button" onClick={() => sortBy("change")} data-sort="change" className={`relative inline-flex w-full items-center gap-1 justify-end uppercase hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${sortKey === "change" ? "text-text" : ""}`}>{t("bstocks.col.change")}<span aria-hidden="true" className="pointer-events-none absolute start-full top-1/2 ms-0.5 -translate-y-1/2 text-[10px]">{sortKey === "change" ? (sortDir === "asc" ? "▲" : "▼") : ""}</span></button>
                      </th>
                      <th className="mkt-th text-end" aria-sort={ariaSort("volume")}>
                        <button type="button" onClick={() => sortBy("volume")} data-sort="volume" className={`relative inline-flex w-full items-center gap-1 justify-end uppercase hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${sortKey === "volume" ? "text-text" : ""}`}>{t("bstocks.col.volume")}<span aria-hidden="true" className="pointer-events-none absolute start-full top-1/2 ms-0.5 -translate-y-1/2 text-[10px]">{sortKey === "volume" ? (sortDir === "asc" ? "▲" : "▼") : ""}</span></button>
                      </th>
                      <th className="mkt-th text-end" aria-sort={ariaSort("high")}>
                        <button type="button" onClick={() => sortBy("high")} data-sort="high" className={`relative inline-flex w-full items-center gap-1 justify-end uppercase hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${sortKey === "high" ? "text-text" : ""}`}>{t("bstocks.col.high")}<span aria-hidden="true" className="pointer-events-none absolute start-full top-1/2 ms-0.5 -translate-y-1/2 text-[10px]">{sortKey === "high" ? (sortDir === "asc" ? "▲" : "▼") : ""}</span></button>
                      </th>
                      <th className="mkt-th text-end" aria-sort={ariaSort("low")}>
                        <button type="button" onClick={() => sortBy("low")} data-sort="low" className={`relative inline-flex w-full items-center gap-1 justify-end uppercase hover:text-text focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold ${sortKey === "low" ? "text-text" : ""}`}>{t("bstocks.col.low")}<span aria-hidden="true" className="pointer-events-none absolute start-full top-1/2 ms-0.5 -translate-y-1/2 text-[10px]">{sortKey === "low" ? (sortDir === "asc" ? "▲" : "▼") : ""}</span></button>
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.code} className="mkt-row border-t border-line">
                        <td className="mkt-td font-data font-semibold" dir="ltr">
                          {bstockChartable(r.symbol, spot) ? (
                            <Link href={bstockChartHref(r.symbol) ?? "/charts"} prefetch={false} data-chart-link aria-label={t("bstocks.chart.open").replace("{symbol}", r.code)} className="relative -my-2 inline-flex items-center py-2 hover:text-gold focus-visible:outline focus-visible:outline-2 focus-visible:outline-gold">
                              {r.code}<span aria-hidden="true" className="pointer-events-none absolute start-full top-1/2 ms-1.5 -translate-y-1/2 text-text-muted">{"→"}</span>
                            </Link>
                          ) : (
                            <span data-chart-unavailable title={t("bstocks.chart.unavailable")}>{r.code}<span className="sr-only">{t("bstocks.chart.unavailable")}</span></span>
                          )}
                        </td>
                        <td className="mkt-td">
                          <div className="flex min-w-0 items-center gap-3">
                            <BStockCompanyLogo ticker={r.underlying} code={r.code} size="sm" />
                            <div className="min-w-0">
                              <span className="text-base">{r.name ?? "—"}</span>
                              {r.underlying && <span className="ms-2 inline-block"><span className="font-data text-xs text-text-muted" dir="ltr">{r.underlying}</span></span>}
                            </div>
                          </div>
                        </td>
                        <td className="mkt-td font-data text-end text-base font-medium" dir="ltr">{r.price === null ? <span className="text-text-muted" title={t("bstocks.noPrice")}>—</span> : price(r.price)}{inactive(r) && <span data-inactive className="block text-[11px] font-normal text-text-muted" dir="auto">{t("bstocks.status.inactive")}</span>}</td>
                        <td className="mkt-td text-end"><ChangePill value={r.change} /></td>
                        <td className="mkt-td font-data text-end text-text-muted" dir="ltr">{vol(r.volume)}</td>
                        <td className="mkt-td font-data text-end text-text-muted" dir="ltr">{price(r.high)}</td>
                        <td className="mkt-td font-data text-end text-text-muted" dir="ltr">{price(r.low)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <BStocksMobileList t={t} rows={shown} inactive={inactive} stale={feedStale} chartable={(r) => bstockChartable(r.symbol, spot)} />
            </>
          )}
        </>
      )}
    </section>
  );
}
