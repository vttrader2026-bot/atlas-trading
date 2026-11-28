// RADAR-UI-v1: copy for the Radar cards, category tabs and actions. Keep the three languages in step (a test checks the keys).
import type { Dict } from "@/lib/i18n/types";

export const radarUiEn: Dict = {
  unusual: "Unusual 24h move",
  unusualNote: "Unusual 24h move means an unusually large 24h price change or 24h range compared with other pairs. It is based on 24h price data only and is not a volume spike.",
  unusualRule: "Unusual 24h move = 24h range at least 2x the market median (and 6%+), or 24h change at least 3x the median (and 8%+). Price data only, not a volume spike.",
  prepare: "Prepare trade",
  prepareLabel: "Prepare a trade for {coin}",
  journal: "Journal",
  journalLabel: "Open the Journal for {coin}",
  chart: "Chart",
  showMore: "Show more ({shown} of {total})",
  viewLabel: "View",
  viewCards: "Cards",
  viewTable: "Table",
  categories: "Categories",
  filters: "Filters",
  statVolume: "Volume",
  volumeRank: "#{n}",
  statFromHigh: "From 24h high",
  rangeLow: "24h low",
  rangeHigh: "24h high",
  lagging: "Lagging BTC",
  nearLowHint: "Within 1% of the 24h low. This is the daily low, not technical support.",
  learnMore: "Learn more",
  searchShort: "Search coin or name",
};
