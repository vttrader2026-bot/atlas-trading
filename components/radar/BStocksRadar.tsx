"use client";

// BSTOCKS-v1: Radar "bStocks" tab. Market data only: no watchlist, no buy/sell, no trade workflow. The official token list comes from
// /api/bstocks (Binance's tokenized-assets list, loaded on the server); live numbers come from the existing live ticker feed.
import { useEffect, useMemo, useState } from "react";
import { formatCompact, formatPrice } from "@/lib/binance";
import { useLiveTickers } from "@/lib/useLiveTickers";
import { useLanguage } from "@/lib/i18n";
import { ChangePill } from "@/components/market/MarketBits";
import {
  BSTOCK_DEFAULT_SORT, BSTOCK_SORT_KEYS, bstockDefaultDir, buildBStockRows, searchBStocks, sortBStocks,
  type BStockAsset, type BStockRow, type BStockSortDir, type BStockSortKey,
} from "@/lib/bstocks";

type Load = { state: "loading" } | { state: "unavailable" } | { state: "ready"; assets: BStockAsset[]; stale: boolean };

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

const price = (n: number | null) => (n === null ? "—" : `$${formatPrice(n)}`);
const vol = (n: number | null) => (n === null ? "—" : `$${formatCompact(n)}`);
const dirOptions = (key: BStockSortKey): { value: BStockSortDir; labelKey: string }[] =>
  key === "name" || key === "symbol"
    ? [{ value: "asc", labelKey: "bstocks.dir.az" }, { value: "desc", labelKey: "bstocks.dir.za" }]
    : [{ value: "desc", labelKey: "bstocks.dir.highest" }, { value: "asc", labelKey: "bstocks.dir.lowest" }];

export default function BStocksRadar() {
  const { t } = useLanguage();
  const tickers = useLiveTickers();
  const [load, setLoad] = useState<Load>({ state: "loading" });
  const [query, setQuery] = useState("");
  const [sortKey, setSortKey] = useState<BStockSortKey>(BSTOCK_DEFAULT_SORT.key);
  const [sortDir, setSortDir] = useState<BStockSortDir>(BSTOCK_DEFAULT_SORT.dir);

  useEffect(() => {
    let off = false;
    (async () => {
      try {
        const res = await fetch("/api/bstocks", { cache: "no-store" });
        const d = (await res.json()) as { status?: string; stale?: boolean; assets?: unknown };
        if (off) return;
        if (res.ok && d.status === "ok" && Array.isArray(d.assets) && d.assets.length > 0) setLoad({ state: "ready", assets: d.assets as BStockAsset[], stale: d.stale === true });
        else setLoad({ state: "unavailable" });
      } catch {
        if (!off) setLoad({ state: "unavailable" });
      }
    })();
    return () => { off = true; };
  }, []);

  const rows = useMemo<BStockRow[]>(() => (load.state === "ready" ? buildBStockRows(load.assets, tickers) : []), [load, tickers]);
  const shown = useMemo(() => sortBStocks(searchBStocks(rows, query), sortKey, sortDir), [rows, query, sortKey, sortDir]);
  const searching = query.trim().length > 0;
  const noPrice = rows.filter((r) => r.price === null).length;

  return (
    <section data-bstocks className="mt-6">
      <div role="note" className="max-w-3xl border-s-2 border-gold ps-3 text-sm leading-relaxed text-text-muted">
        <p className="font-semibold text-text">{t("bstocks.noticeTitle")}</p>
        <p className="mt-1">{t("bstocks.notice")}</p>
      </div>

      {load.state === "loading" && <p className="mt-8 text-base text-text-muted">{t("bstocks.loading")}</p>}
      {load.state === "unavailable" && <p role="alert" className="mt-8 text-base text-bear">{t("bstocks.unavailable")}</p>}

      {load.state === "ready" && (
        <>
          {load.stale && <p role="status" className="mt-4 text-sm text-text-muted">{t("bstocks.stale")}</p>}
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
              onChange={(e) => { const k = e.target.value as BStockSortKey; setSortKey(k); setSortDir(bstockDefaultDir(k)); }}
              className="input min-w-0 flex-1 !w-auto !py-2 !px-3 text-sm max-sm:min-h-11 sm:flex-none"
            >
              {BSTOCK_SORT_KEYS.map((k) => <option key={k} value={k}>{t(`bstocks.sort.${k}`)}</option>)}
            </select>
            <label className="sr-only" htmlFor="bstocks-sort-dir">{t("bstocks.sortDirection")}</label>
            <select id="bstocks-sort-dir" value={sortDir} onChange={(e) => setSortDir(e.target.value as BStockSortDir)} className="input min-w-0 flex-1 !w-auto !py-2 !px-3 text-sm max-sm:min-h-11 sm:flex-none">
              {dirOptions(sortKey).map((o) => <option key={o.value} value={o.value}>{t(o.labelKey)}</option>)}
            </select>
          </div>
          <p className="mt-3 text-xs text-text-muted">
            {(noPrice > 0 ? t("bstocks.countNoPrice") : t("bstocks.count")).replace("{n}", String(rows.length)).replace("{m}", String(noPrice))} · {t("bstocks.source")}
          </p>

          {shown.length === 0 ? (
            <div className="panel mt-4 py-12 text-center text-base text-text-muted">{searching ? t("bstocks.searchEmpty") : t("bstocks.empty")}</div>
          ) : (
            <>
              <div className="panel mt-4 hidden overflow-x-auto sm:block" data-bstocks-table>
                <table className="w-full min-w-[720px]">
                  <thead className="bg-surface-raised/40">
                    <tr>
                      <th className="mkt-th text-start">{t("bstocks.col.token")}</th>
                      <th className="mkt-th !whitespace-normal text-start">{t("bstocks.col.company")}</th>
                      <th className="mkt-th text-end">{t("bstocks.col.price")}</th>
                      <th className="mkt-th text-end">{t("bstocks.col.change")}</th>
                      <th className="mkt-th text-end">{t("bstocks.col.volume")}</th>
                      <th className="mkt-th text-end">{t("bstocks.col.high")}</th>
                      <th className="mkt-th text-end">{t("bstocks.col.low")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {shown.map((r) => (
                      <tr key={r.code} className="mkt-row border-t border-line">
                        <td className="mkt-td font-data font-semibold" dir="ltr">{r.code}</td>
                        <td className="mkt-td">
                          <span className="text-base">{r.name ?? "—"}</span>
                          {r.underlying && <span className="ms-2 inline-block"><span className="font-data text-xs text-text-muted" dir="ltr">{r.underlying}</span></span>}
                        </td>
                        <td className="mkt-td font-data text-end text-base font-medium" dir="ltr">{r.price === null ? <span className="text-text-muted" title={t("bstocks.noPrice")}>—</span> : price(r.price)}</td>
                        <td className="mkt-td text-end"><ChangePill value={r.change} /></td>
                        <td className="mkt-td font-data text-end text-text-muted" dir="ltr">{vol(r.volume)}</td>
                        <td className="mkt-td font-data text-end text-text-muted" dir="ltr">{price(r.high)}</td>
                        <td className="mkt-td font-data text-end text-text-muted" dir="ltr">{price(r.low)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <ul className="mt-4 grid gap-3 sm:hidden" data-bstocks-cards>
                {shown.map((r) => (
                  <li key={r.code} className="panel p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-data text-base font-semibold" dir="ltr">{r.code}</p>
                        <p className="truncate text-sm text-text-muted">{r.name ?? "—"}</p>
                      </div>
                      <div className="text-end">
                        <p className="font-data text-base font-medium" dir="ltr">{price(r.price)}</p>
                        <ChangePill value={r.change} />
                      </div>
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                      {([["col.volume", vol(r.volume)], ["col.high", price(r.high)], ["col.low", price(r.low)]] as const).map(([k, v]) => (
                        <div key={k}><dt className="text-text-muted">{t(`bstocks.${k}`)}</dt><dd className="font-data" dir="ltr">{v}</dd></div>
                      ))}
                    </dl>
                  </li>
                ))}
              </ul>
            </>
          )}
        </>
      )}
    </section>
  );
}
