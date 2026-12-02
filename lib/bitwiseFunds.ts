// ATLAS INSTITUTIONAL RADAR - Bitwise fund holdings (BITWISE-FUNDS-v1)
//
// Each Bitwise fund is its own record with its own disclosures. Funds are NEVER combined into one portfolio, and this is
// fund (investment product) data only: no Bitwise corporate treasury. Every value below is copied as published (text, not
// recalculated or normalised) from the fund's official page or from its SEC filing. A fund with no verified disclosure has an
// empty `disclosures` list and the page says "No verified disclosure available". Nothing is estimated.
//
// To update: re-read the official source, copy the values and dates exactly, and set `retrievedAt` / `lastCheckedAt`.

export type BitwiseHolding = {
  name: string;
  ticker: string;
  /** Units as published (text). Absent when the source does not publish quantities. */
  quantity?: string;
  /** Market value (fund page) or fair value (SEC filing), as published, in the disclosure's `valueUnit`. */
  value?: string;
  /** Weight as published, e.g. "77.22%". Absent when the source does not publish it. */
  weight?: string;
  /** "Asset per Share" as published (BITB). */
  assetPerShare?: string;
};

export type BitwiseFigure = {
  id: "trustNetAssets" | "bitcoinReserve";
  value: string; // as published, e.g. "35,096"
  unit: string; // "BTC"
  reportedAsOf: string; // ISO date
};

export type BitwiseDisclosure = {
  id: string;
  kind: "fund_page" | "sec_filing";
  /** "latest" = the newest disclosure Atlas has verified (a snapshot, never live). "historical" = an older period. */
  status: "latest" | "historical";
  sourceUrl: string;
  /** ISO date the source says the data is as of (fund page "Data as of", or the filing's period end). */
  reportedAsOf: string;
  /** ISO date Atlas last read the source. */
  retrievedAt: string;
  valueUnit: "USD" | "USD_thousands";
  holdings: BitwiseHolding[];
  /** Separately published figures that Atlas must not combine or reconcile with the holdings. */
  figures?: BitwiseFigure[];
  filing?: { form: string; accession: string; filedAt: string; periodEnd: string };
  /** Keys under bitwiseFunds.note.* in lib/marketIntelI18n.ts. */
  noteKeys?: string[];
  /** The source's own footnotes, in the source's wording. */
  footnotes?: string[];
};

export type BitwiseFund = {
  id: string;
  name: string;
  ticker: string;
  productType: "investment_product";
  officialUrl: string;
  /** Newest first. Empty = no verified disclosure. */
  disclosures: BitwiseDisclosure[];
  lastCheckedAt: string;
};

const BITW_PAGE = "https://www.bitwiseetfs.com/diversified-crypto/bitw";
const BITB_PAGE = "https://www.bitwiseetfs.com/single-asset/bitb";
const BITW_10K = "https://www.sec.gov/Archives/edgar/data/1723788/000119312526085428/bitw-20251231.htm";

const NAV_FOOTNOTE =
  "Holdings data reflects the investment book of record, which may differ from the accounting book of record used for the purposes of determining the Net Assets (NAV) of the Fund.";
const RISK_FOOTNOTE = "Holdings are subject to change. Current and future holdings are subject to risk.";

export const BITWISE_FUNDS: BitwiseFund[] = [
  {
    id: "bitw",
    name: "Bitwise 10 Crypto Index ETF",
    ticker: "BITW",
    productType: "investment_product",
    officialUrl: BITW_PAGE,
    lastCheckedAt: "2026-12-01",
    disclosures: [
      {
        id: "bitw-page-2026-11-30",
        kind: "fund_page",
        status: "latest",
        sourceUrl: BITW_PAGE,
        reportedAsOf: "2026-11-30",
        retrievedAt: "2026-12-01",
        valueUnit: "USD",
        holdings: [
          { name: "Bitcoin", ticker: "BTC", value: "$380,405,481.90", weight: "77.10%" },
          { name: "Ethereum", ticker: "ETH", value: "$64,675,771.99", weight: "13.11%" },
          { name: "XRP", ticker: "XRP", value: "$19,184,314.25", weight: "3.89%" },
          { name: "Solana", ticker: "SOL", value: "$13,561,073.77", weight: "2.75%" },
          { name: "Hyperliquid", ticker: "HYPE", value: "$4,779,973.07", weight: "0.97%" },
          { name: "Zcash", ticker: "ZEC", value: "$4,230,224.43", weight: "0.86%" },
          { name: "Chainlink", ticker: "LINK", value: "$2,163,438.84", weight: "0.44%" },
          { name: "Cardano", ticker: "ADA", value: "$1,772,650.35", weight: "0.36%" },
          { name: "Stellar Lumens", ticker: "XLM", value: "$1,359,466.63", weight: "0.28%" },
          { name: "NEAR Protocol", ticker: "NEAR", value: "$1,267,409.54", weight: "0.26%" },
        ],
        noteKeys: ["pageNoQuantity"],
        footnotes: [RISK_FOOTNOTE, NAV_FOOTNOTE],
      },
      {
        id: "bitw-10k-2025-12-31",
        kind: "sec_filing",
        status: "historical",
        sourceUrl: BITW_10K,
        reportedAsOf: "2025-12-31",
        retrievedAt: "2026-12-01",
        valueUnit: "USD_thousands",
        filing: { form: "10-K", accession: "0001193125-26-085428", filedAt: "2026-03-02", periodEnd: "2025-12-31" },
        holdings: [
          { name: "Bitcoin", ticker: "BTC", quantity: "8,836.1188", value: "773,549" },
          { name: "Ethereum", ticker: "ETH", quantity: "53,393.7681", value: "158,683" },
          { name: "XRP", ticker: "XRP", quantity: "26,808,148.3800", value: "48,981" },
          { name: "Solana", ticker: "SOL", quantity: "248,993.3542", value: "30,865" },
          { name: "Cardano", ticker: "ADA", quantity: "16,225,913.9193", value: "5,402" },
          { name: "Chainlink", ticker: "LINK", quantity: "313,437.5474", value: "3,837" },
          { name: "Avalanche", ticker: "AVAX", quantity: "190,139.0261", value: "2,345" },
          { name: "Sui", ticker: "SUI", quantity: "1,653,967.2590", value: "2,308" },
          { name: "Litecoin", ticker: "LTC", quantity: "33,920.6399", value: "2,598" },
          { name: "Polkadot", ticker: "DOT", quantity: "729,577.6306", value: "1,300" },
        ],
        noteKeys: ["tenKUnit", "tenKWeights", "tenKAmendment"],
      },
    ],
  },
  {
    id: "bitb",
    name: "Bitwise Bitcoin ETF",
    ticker: "BITB",
    productType: "investment_product",
    officialUrl: BITB_PAGE,
    lastCheckedAt: "2026-12-01",
    disclosures: [
      {
        id: "bitb-page-2026-11-30",
        kind: "fund_page",
        status: "latest",
        sourceUrl: BITB_PAGE,
        reportedAsOf: "2026-11-30",
        retrievedAt: "2026-12-01",
        valueUnit: "USD",
        holdings: [
          { name: "BITCOIN", ticker: "BTC", quantity: "35,096.48", value: "$2,037,641,428.36", weight: "100.00%", assetPerShare: "0.0005" },
        ],
        figures: [
          { id: "trustNetAssets", value: "35,096", unit: "BTC", reportedAsOf: "2026-11-30" },
          { id: "bitcoinReserve", value: "35,096", unit: "BTC", reportedAsOf: "2026-11-30" },
        ],
        footnotes: [
          RISK_FOOTNOTE,
          NAV_FOOTNOTE,
          "Balances displayed here and within the examination report reflect final settlement on a T+1 basis, resulting in a one business day reporting delay.",
          "“Bitcoin Reserve” reflects the total amount of Bitcoin held in wallets controlled by the Trust. It may be higher than “Trust Net Assets” because it does not account for management fees, which are accrued daily and paid monthly.",
          "Proof of Reserve Examinations are executed by The Network Firm LLP, an independent Certified Public Accounting Firm.",
          "The balance data presented above is for informational purposes only.",
        ],
      },
    ],
  },
  // No verified disclosure yet for the five funds below: Atlas could not read an official holdings disclosure for them.
  { id: "bhyp", name: "Bitwise Hyperliquid ETF", ticker: "BHYP", productType: "investment_product", officialUrl: "https://bhypetf.com/welcome/", lastCheckedAt: "2026-12-01", disclosures: [] },
  { id: "clnk", name: "Bitwise Chainlink ETF", ticker: "CLNK", productType: "investment_product", officialUrl: "https://clnketf.com/", lastCheckedAt: "2026-12-01", disclosures: [] },
  { id: "bsol", name: "Bitwise Solana Staking ETF", ticker: "BSOL", productType: "investment_product", officialUrl: "https://bsoletf.com/welcome", lastCheckedAt: "2026-12-01", disclosures: [] },
  { id: "nrr", name: "Bitwise NEAR ETF", ticker: "NRR", productType: "investment_product", officialUrl: "https://nrretf.com/welcome", lastCheckedAt: "2026-12-01", disclosures: [] },
  { id: "xrp", name: "Bitwise XRP ETF", ticker: "XRP", productType: "investment_product", officialUrl: "https://bitxrpetf.com/", lastCheckedAt: "2026-12-01", disclosures: [] },
];
