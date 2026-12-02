"use client";

// BITWISE-FUNDS-v1: one Bitwise fund at a time, each with its own disclosures. Never a combined portfolio.
import { useState } from "react";
import { BITWISE_FUNDS, type BitwiseDisclosure, type BitwiseFund } from "@/lib/bitwiseFunds";

type Tr = (key: string) => string;

function DisclosureCard({ d, tr }: { d: BitwiseDisclosure; tr: Tr }) {
  const hasQty = d.holdings.some((h) => h.quantity);
  const hasWeight = d.holdings.some((h) => h.weight);
  const hasPerShare = d.holdings.some((h) => h.assetPerShare);
  const historical = d.status === "historical";
  return (
    <section className="mt-4 panel p-4 sm:p-5" aria-label={`${tr(historical ? "bitwiseFunds.statusHistorical" : "bitwiseFunds.statusLatest")} ${d.reportedAsOf}`}>
      <div className="flex flex-wrap items-center gap-2">
        <span className={`px-2 py-0.5 rounded-md border text-xs font-semibold ${historical ? "border-gold text-gold" : "border-line text-text"}`}>
          {tr(historical ? "bitwiseFunds.statusHistorical" : "bitwiseFunds.statusLatest")}
        </span>
        <span className="text-sm text-text-muted">{tr("bitwiseFunds.reportedAsOf")}:</span>
        <span className="font-data font-semibold" dir="ltr">{d.reportedAsOf}</span>
        <span className="text-xs text-text-muted">· {tr(`bitwiseFunds.kind.${d.kind}`)}</span>
      </div>
      <p className="mt-2 text-sm text-text-muted leading-relaxed">
        {tr(historical ? "bitwiseFunds.historicalNote" : "bitwiseFunds.snapshotNote")}
      </p>
      <div className="mt-2 text-sm text-text-muted flex flex-wrap gap-x-4 gap-y-1">
        <a href={d.sourceUrl} target="_blank" rel="noopener noreferrer" className="text-gold underline underline-offset-2 break-all">
          {tr("bitwiseFunds.source")}
        </a>
        <span>{tr("bitwiseFunds.retrievedOn")}: <span className="font-data" dir="ltr">{d.retrievedAt}</span></span>
        {d.filing && (
          <span dir="ltr" className="font-data">
            {d.filing.form} · {d.filing.accession} · {tr("bitwiseFunds.filedOn")} {d.filing.filedAt} · {tr("bitwiseFunds.periodEnd")} {d.filing.periodEnd}
          </span>
        )}
      </div>
      <p className="mt-2 text-xs text-text-muted">{tr(`bitwiseFunds.unit.${d.valueUnit}`)}</p>

      <div className="mt-3 hidden sm:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-text-muted">
            <tr>
              <th className="mkt-th text-start">{tr("bitwiseFunds.col.name")}</th>
              <th className="mkt-th text-start">{tr("bitwiseFunds.col.ticker")}</th>
              {hasQty && <th className="mkt-th text-end">{tr("bitwiseFunds.col.quantity")}</th>}
              <th className="mkt-th text-end">{tr(d.kind === "sec_filing" ? "bitwiseFunds.col.fairValue" : "bitwiseFunds.col.marketValue")}</th>
              {hasWeight && <th className="mkt-th text-end">{tr("bitwiseFunds.col.weight")}</th>}
              {hasPerShare && <th className="mkt-th text-end">{tr("bitwiseFunds.col.perShare")}</th>}
            </tr>
          </thead>
          <tbody>
            {d.holdings.map((h) => (
              <tr key={h.ticker} className="border-t border-line">
                <td className="py-2 px-2">{h.name}</td>
                <td className="py-2 px-2 font-data" dir="ltr">{h.ticker}</td>
                {hasQty && <td className="py-2 px-2 text-end font-data whitespace-nowrap" dir="ltr">{h.quantity ?? tr("bitwiseFunds.notPublished")}</td>}
                <td className="py-2 px-2 text-end font-data whitespace-nowrap" dir="ltr">{h.value ?? tr("bitwiseFunds.notPublished")}</td>
                {hasWeight && <td className="py-2 px-2 text-end font-data whitespace-nowrap" dir="ltr">{h.weight ?? tr("bitwiseFunds.notPublished")}</td>}
                {hasPerShare && <td className="py-2 px-2 text-end font-data whitespace-nowrap" dir="ltr">{h.assetPerShare ?? tr("bitwiseFunds.notPublished")}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Phones: one card per holding, so no column is ever cut off. */}
      <div className="mt-3 sm:hidden">
        {d.holdings.map((h) => {
          const cells: Array<[string, string | undefined]> = [
            [d.kind === "sec_filing" ? "bitwiseFunds.col.fairValue" : "bitwiseFunds.col.marketValue", h.value],
            ...(hasQty ? ([["bitwiseFunds.col.quantity", h.quantity]] as Array<[string, string | undefined]>) : []),
            ...(hasWeight ? ([["bitwiseFunds.col.weight", h.weight]] as Array<[string, string | undefined]>) : []),
            ...(hasPerShare ? ([["bitwiseFunds.col.perShare", h.assetPerShare]] as Array<[string, string | undefined]>) : []),
          ];
          return (
            <div key={h.ticker} className="border-t border-line py-2.5">
              <div className="flex items-baseline justify-between gap-2">
                <span className="font-medium">{h.name}</span>
                <span className="font-data text-sm text-text-muted" dir="ltr">{h.ticker}</span>
              </div>
              <dl className="mt-1.5 grid grid-cols-2 gap-x-3 gap-y-1">
                {cells.map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs text-text-muted">{tr(k)}</dt>
                    <dd className="font-data text-sm" dir="ltr">{v ?? tr("bitwiseFunds.notPublished")}</dd>
                  </div>
                ))}
              </dl>
            </div>
          );
        })}
      </div>

      {d.figures && d.figures.length > 0 && (
        <div className="mt-4 rounded-xl border border-line p-3">
          <div className="text-sm font-semibold">{tr("bitwiseFunds.figuresTitle")}</div>
          <p className="mt-1 text-xs text-text-muted leading-relaxed">{tr("bitwiseFunds.figuresNote")}</p>
          <dl className="mt-2 grid grid-cols-1 sm:grid-cols-2 gap-3">
            {d.figures.map((f) => (
              <div key={f.id} className="rounded-lg bg-surface-raised/40 p-3">
                <dt className="text-xs text-text-muted">{tr(`bitwiseFunds.fig.${f.id}`)}</dt>
                <dd className="mt-1 font-data text-lg font-semibold" dir="ltr">{f.value} {f.unit}</dd>
                <dd className="text-xs text-text-muted" dir="ltr">{f.reportedAsOf}</dd>
              </div>
            ))}
          </dl>
        </div>
      )}

      {d.noteKeys && d.noteKeys.length > 0 && (
        <ul className="mt-3 text-sm text-text-muted space-y-1 list-disc ps-5">
          {d.noteKeys.map((k) => <li key={k}>{tr(`bitwiseFunds.note.${k}`)}</li>)}
        </ul>
      )}

      {d.footnotes && d.footnotes.length > 0 && (
        <div className="mt-3">
          <div className="text-xs font-semibold text-text-muted">{tr("bitwiseFunds.footnotes")}</div>
          <ul className="mt-1 text-xs text-text-muted space-y-1 list-disc ps-5" dir="ltr" lang="en">
            {d.footnotes.map((n) => <li key={n}>{n}</li>)}
          </ul>
        </div>
      )}
    </section>
  );
}

export function FundPanel({ fund, tr }: { fund: BitwiseFund; tr: Tr }) {
  return (
    <div>
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
        <h2 className="font-heading text-xl font-bold tracking-tight">{fund.name}</h2>
        <span className="font-data text-sm text-text-muted" dir="ltr">{fund.ticker}</span>
        <span className="text-xs text-text-muted">· {tr("bitwiseFunds.productType")}</span>
        <a href={fund.officialUrl} target="_blank" rel="noopener noreferrer" className="text-sm text-gold underline underline-offset-2">
          {tr("bitwiseFunds.officialSite")}
        </a>
      </div>
      {fund.disclosures.length === 0 ? (
        <div className="mt-4 panel p-5">
          <div className="font-semibold">{tr("bitwiseFunds.noDisclosure")}</div>
          <p className="mt-1 text-sm text-text-muted leading-relaxed">{tr("bitwiseFunds.noDisclosureNote")}</p>
        </div>
      ) : (
        fund.disclosures.map((d) => <DisclosureCard key={d.id} d={d} tr={tr} />)
      )}
      <p className="mt-3 text-xs text-text-muted">{tr("bitwiseFunds.checkedOn")}: <span className="font-data" dir="ltr">{fund.lastCheckedAt}</span></p>
    </div>
  );
}

export default function BitwiseFunds({ tr }: { tr: Tr }) {
  const [id, setId] = useState(BITWISE_FUNDS[0].id);
  const fund = BITWISE_FUNDS.find((f) => f.id === id) ?? BITWISE_FUNDS[0];
  return (
    <div className="mt-6" data-testid="bitwise-funds">
      <p className="text-sm text-text-muted leading-relaxed max-w-3xl">{tr("bitwiseFunds.intro")}</p>
      <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label={tr("bitwiseFunds.selector")}>
        {BITWISE_FUNDS.map((f) => (
          <button
            key={f.id}
            type="button"
            onClick={() => setId(f.id)}
            aria-pressed={f.id === id}
            title={f.name}
            className={`px-3 py-1.5 rounded-md border text-sm font-data transition-colors ${f.id === id ? "border-gold bg-gold/10 text-gold" : "border-line text-text-muted hover:text-text hover:border-text-muted"}`}
          >
            {f.ticker}
          </button>
        ))}
      </div>
      <div className="mt-4"><FundPanel fund={fund} tr={tr} /></div>
    </div>
  );
}
