// BITWISE-FUNDS-v1: each Bitwise fund is separate, values are exactly as published, nothing is invented or combined.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { BITWISE_FUNDS, type BitwiseFund } from "@/lib/bitwiseFunds";
import BitwiseFundsView, { FundPanel } from "@/components/market/BitwiseFunds";
import { miT, type MiLang } from "@/lib/marketIntelI18n";

const read = (f: string) => readFileSync(f, "utf8");
const fund = (id: string) => BITWISE_FUNDS.find((f) => f.id === id) as BitwiseFund;
const num = (s: string) => Number(s.replace(/[$,%]/g, "").replace(/,/g, ""));
const view = (lang: MiLang, f?: BitwiseFund) => {
  const tr = (k: string) => miT(lang, k);
  return renderToStaticMarkup(f ? createElement(FundPanel, { fund: f, tr }) : createElement(BitwiseFundsView, { tr }));
};

describe("the seven funds", () => {
  it("are exactly BITW, BITB, BHYP, CLNK, BSOL, NRR and XRP with their official names", () => {
    expect(BITWISE_FUNDS.map((f) => [f.ticker, f.name])).toEqual([
      ["BITW", "Bitwise 10 Crypto Index ETF"], ["BITB", "Bitwise Bitcoin ETF"], ["BHYP", "Bitwise Hyperliquid ETF"],
      ["CLNK", "Bitwise Chainlink ETF"], ["BSOL", "Bitwise Solana Staking ETF"], ["NRR", "Bitwise NEAR ETF"], ["XRP", "Bitwise XRP ETF"],
    ]);
  });
  it("are all investment products: there is no corporate treasury data", () => {
    for (const f of BITWISE_FUNDS) expect(f.productType).toBe("investment_product");
    expect(JSON.stringify(BITWISE_FUNDS).toLowerCase()).not.toContain("treasury");
  });
  it("BHYP, CLNK, BSOL, NRR and XRP have no disclosure and show 'No verified disclosure available' in all three languages", () => {
    for (const id of ["bhyp", "clnk", "bsol", "nrr", "xrp"]) {
      expect(fund(id).disclosures).toEqual([]);
      for (const lang of ["en", "ar", "fr"] as const) expect(view(lang, fund(id))).toContain(miT(lang, "bitwiseFunds.noDisclosure"));
    }
    expect(miT("en", "bitwiseFunds.noDisclosure")).toBe("No verified disclosure available");
  });
});

describe("BITW current (official fund page)", () => {
  const d = fund("bitw").disclosures.find((x) => x.kind === "fund_page")!;
  it("has all ten holdings exactly as published, dated 2026-11-30, with no quantities", () => {
    expect(d.reportedAsOf).toBe("2026-11-30");
    expect(d.status).toBe("latest");
    expect(d.holdings.map((h) => [h.name, h.ticker, h.value, h.weight])).toEqual([
      ["Bitcoin", "BTC", "$380,405,481.90", "77.10%"], ["Ethereum", "ETH", "$64,675,771.99", "13.11%"],
      ["XRP", "XRP", "$19,184,314.25", "3.89%"], ["Solana", "SOL", "$13,561,073.77", "2.75%"],
      ["Hyperliquid", "HYPE", "$4,779,973.07", "0.97%"], ["Zcash", "ZEC", "$4,230,224.43", "0.86%"],
      ["Chainlink", "LINK", "$2,163,438.84", "0.44%"], ["Cardano", "ADA", "$1,772,650.35", "0.36%"],
      ["Stellar Lumens", "XLM", "$1,359,466.63", "0.28%"], ["NEAR Protocol", "NEAR", "$1,267,409.54", "0.26%"],
    ]);
    expect(d.holdings.every((h) => h.quantity === undefined)).toBe(true);
    expect(d.sourceUrl).toBe("https://www.bitwiseetfs.com/diversified-crypto/bitw");
  });
  it("weights are stored as published, not recalculated or normalised", () => {
    expect(d.holdings.reduce((a, h) => a + num(h.weight as string), 0)).toBeCloseTo(100.02, 2);
  });
});

describe("BITW FY2025 10-K (separate historical disclosure)", () => {
  const d = fund("bitw").disclosures.find((x) => x.kind === "sec_filing")!;
  it("is a separate disclosure dated 2025-12-31, labelled historical, with the filing details", () => {
    expect(fund("bitw").disclosures).toHaveLength(2);
    expect(d.status).toBe("historical");
    expect(d.reportedAsOf).toBe("2025-12-31");
    expect(d.filing).toEqual({ form: "10-K", accession: "0001193125-26-085428", filedAt: "2026-03-02", periodEnd: "2025-12-31" });
    expect(d.sourceUrl).toBe("https://www.sec.gov/Archives/edgar/data/1723788/000119312526085428/bitw-20251231.htm");
  });
  it("has the ten quantities and fair values exactly as filed, in USD thousands", () => {
    expect(d.valueUnit).toBe("USD_thousands");
    expect(d.holdings.map((h) => [h.ticker, h.quantity, h.value])).toEqual([
      ["BTC", "8,836.1188", "773,549"], ["ETH", "53,393.7681", "158,683"], ["XRP", "26,808,148.3800", "48,981"],
      ["SOL", "248,993.3542", "30,865"], ["ADA", "16,225,913.9193", "5,402"], ["LINK", "313,437.5474", "3,837"],
      ["AVAX", "190,139.0261", "2,345"], ["SUI", "1,653,967.2590", "2,308"], ["LTC", "33,920.6399", "2,598"], ["DOT", "729,577.6306", "1,300"],
    ]);
  });
  it("the ten fair values add up to the filing's statement total of 1,029,868 (thousands)", () => {
    expect(d.holdings.reduce((a, h) => a + num(h.value as string), 0)).toBe(1029868);
  });
  it("is rendered with the Historical label and its own date, never mixed into the current table", () => {
    const html = view("en", fund("bitw"));
    expect(html).toContain("Historical disclosure");
    expect(html).toContain("2025-12-31");
    expect(html).toContain("2026-11-30");
    expect(html).toContain("8,836.1188");
  });
});

describe("BITB", () => {
  const d = fund("bitb").disclosures[0];
  it("keeps holdings, Trust Net Assets and Bitcoin Reserve as three separate published figures", () => {
    expect(d.reportedAsOf).toBe("2026-11-30");
    expect(d.holdings).toEqual([{ name: "BITCOIN", ticker: "BTC", quantity: "35,096.48", value: "$2,037,641,428.36", weight: "100.00%", assetPerShare: "0.0005" }]);
    expect(d.figures).toEqual([
      { id: "trustNetAssets", value: "35,096", unit: "BTC", reportedAsOf: "2026-11-30" },
      { id: "bitcoinReserve", value: "35,096", unit: "BTC", reportedAsOf: "2026-11-30" },
    ]);
    expect(d.sourceUrl).toBe("https://www.bitwiseetfs.com/single-asset/bitb");
  });
  it("carries Bitwise's own footnotes and shows them with the figures; Atlas does not reconcile them", () => {
    expect(d.footnotes?.some((n) => n.includes("may be higher than"))).toBe(true);
    const html = view("en", fund("bitb"));
    expect(html).toContain("Trust Net Assets");
    expect(html).toContain("Bitcoin Reserve");
    expect(html).toContain("35,096.48");
    expect(html).toContain("does not combine or reconcile");
  });
});

describe("data rules", () => {
  const today = new Date().toISOString().slice(0, 10);
  const OFFICIAL = /^https:\/\/((www\.)?bitwiseetfs\.com|www\.sec\.gov|bitwiseinvestments\.com|bhypetf\.com|clnketf\.com|bsoletf\.com|nrretf\.com|bitxrpetf\.com)\//;
  it("every date is a valid ISO date that is not in the future and every source is official", () => {
    for (const f of BITWISE_FUNDS) {
      expect(f.officialUrl).toMatch(OFFICIAL);
      expect(f.lastCheckedAt).toMatch(/^\d{4}-\d{2}-\d{2}$/);
      expect(f.lastCheckedAt <= today).toBe(true);
      for (const d of f.disclosures) {
        expect(d.sourceUrl).toMatch(OFFICIAL);
        for (const date of [d.reportedAsOf, d.retrievedAt, ...(d.figures ?? []).map((x) => x.reportedAsOf)]) {
          expect(date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
          expect(Number.isNaN(Date.parse(date))).toBe(false);
          expect(date <= today).toBe(true);
        }
        expect(d.reportedAsOf <= d.retrievedAt).toBe(true);
      }
    }
  });
  it("funds are never combined: ids are unique, each disclosure is under one fund, no aggregate field exists", () => {
    const ids = BITWISE_FUNDS.flatMap((f) => f.disclosures.map((d) => d.id));
    expect(new Set(ids).size).toBe(ids.length);
    expect(new Set(BITWISE_FUNDS.map((f) => f.id)).size).toBe(7);
    for (const f of BITWISE_FUNDS) for (const d of f.disclosures) expect(new Set(d.holdings.map((h) => h.ticker)).size).toBe(d.holdings.length);
    expect(Object.keys(fund("bitw")).sort()).toEqual(["disclosures", "id", "lastCheckedAt", "name", "officialUrl", "productType", "ticker"]);
    expect(read("lib/bitwiseFunds.ts")).not.toMatch(/export (const|function) (total|aggregate|combined|portfolio)/i);
  });
  it("the selector shows exactly one fund at a time, starting with BITW, and never an all-funds view", () => {
    const html = view("en");
    expect(html).toContain("Bitwise 10 Crypto Index ETF");
    expect(html).not.toContain("Bitwise Bitcoin ETF</h2>");
    for (const f of BITWISE_FUNDS) expect(html).toContain(`>${f.ticker}</button>`);
    expect(read("components/market/BitwiseFunds.tsx")).not.toMatch(/all funds|allFunds/i);
  });
});

describe("English, Arabic and French", () => {
  const keys = ["funds", "intro", "selector", "productType", "officialSite", "noDisclosure", "noDisclosureNote", "statusLatest", "statusHistorical",
    "snapshotNote", "historicalNote", "reportedAsOf", "retrievedOn", "checkedOn", "source", "filedOn", "periodEnd", "kind.fund_page", "kind.sec_filing",
    "unit.USD", "unit.USD_thousands", "col.name", "col.ticker", "col.quantity", "col.marketValue", "col.fairValue", "col.weight", "col.perShare",
    "notPublished", "figuresTitle", "figuresNote", "fig.trustNetAssets", "fig.bitcoinReserve", "footnotes",
    "note.pageNoQuantity", "note.tenKUnit", "note.tenKWeights", "note.tenKAmendment"].map((k) => `bitwiseFunds.${k}`);
  it("every key exists and is translated in all three languages", () => {
    for (const k of keys) {
      const en = miT("en", k);
      expect(en, k).not.toBe(k);
      for (const lang of ["ar", "fr"] as const) { expect(miT(lang, k), `${lang} ${k}`).not.toBe(k); expect(miT(lang, k), `${lang} ${k}`).not.toBe(en); }
    }
  });
  it("every note, figure and kind used by the data has a translation", () => {
    for (const f of BITWISE_FUNDS) for (const d of f.disclosures) {
      for (const n of d.noteKeys ?? []) expect(miT("fr", `bitwiseFunds.note.${n}`)).not.toBe(`bitwiseFunds.note.${n}`);
      for (const g of d.figures ?? []) expect(miT("ar", `bitwiseFunds.fig.${g.id}`)).not.toBe(`bitwiseFunds.fig.${g.id}`);
    }
  });
  it("the Arabic and French panels render translated labels", () => {
    expect(view("ar", fund("bitb"))).toContain(miT("ar", "bitwiseFunds.figuresTitle"));
    expect(view("fr", fund("bitw"))).toContain(miT("fr", "bitwiseFunds.statusHistorical"));
  });
});

describe("scope: nothing else changed", () => {
  it("the page shows the fund panel only for the Bitwise tile and keeps its existing parts", () => {
    const page = read("app/market-intelligence/page.tsx");
    expect(page).toContain('{category === "bitwise" && <BitwiseFunds tr={tr} />}');
    for (const k of ["CATEGORY_META", "GROUP_STYLE", "AnalysisPanel", "useAuth", "methodology.title"]) expect(page).toContain(k);
  });
  it("the registry, API route, compute and snapshots do not mention the Bitwise funds, and no asset carries a bitwise tag", () => {
    for (const f of ["lib/marketIntelAssets.ts", "app/api/market-intel/data/route.ts", "lib/marketIntelCompute.ts", "lib/marketIntelSnapshots.ts"]) expect(read(f), f).not.toMatch(/bitwiseFunds|BitwiseFunds/);
    expect(read("lib/marketIntelAssets.ts")).not.toMatch(/categories: \[[^\]]*"bitwise"/);
    expect(read("app/api/market-intel/data/route.ts")).toContain("TICKER_TIMEOUT_MS"); // the reliability fix is still in place
  });
  it("the Standard Radar does not use the Bitwise funds", () => {
    expect(read("app/radar/page.tsx")).not.toMatch(/bitwiseFunds|BitwiseFunds/);
  });
});
