// HEADERS-v2 (English): Homepage hero text, Institutional Radar description, Analyzer limit wording ({free} and {elite} are filled from
// lib/entitlementConfig.ts by the Analyzer page, so the numbers are never typed into the page). Merged by lib/i18n/loader.ts after headers.en.ts.
import type { Dict } from "@/lib/i18n/types";

export const headersExtraEn: Dict = {
  home: {
    heroBody:
      "Atlas Trading helps you analyze charts with AI, follow the market, plan Spot trades, manage risk and track your portfolio, all in one place.",
  },
  intelSection: {
    body: "Discover and compare crypto assets linked to major institutional portfolios, indices and market themes. A research tool for discovery, not a promise of returns.",
  },
  analyzer: {
    valueProp: "⚡ {free} free AI analyses every day",
    limitUpgradeBody:
      "Free accounts get {free} AI chart analyses per day, which reset at midnight UTC. ATLAS ELITE gives you {elite} a day, plus private spot signals and full trade management.",
  },
};
