// RADAR-UI-v1: copy for the Radar cards, category tabs and actions. Keep the three languages in step (a test checks the keys).
import type { Dict } from "@/lib/i18n/types";

export const radarUiFr: Dict = {
  unusual: "Mouvement 24h inhabituel",
  unusualNote: "Un mouvement 24h inhabituel est une variation de prix ou une amplitude sur 24h exceptionnellement grande par rapport aux autres paires. Basé uniquement sur les prix des dernières 24h, ce n'est pas un pic de volume.",
  unusualRule: "Mouvement 24h inhabituel = amplitude 24h d'au moins 2x la médiane du marché (et 6 %+), ou variation 24h d'au moins 3x la médiane (et 8 %+). Données de prix uniquement, pas un pic de volume.",
  prepare: "Préparer un trade",
  prepareLabel: "Préparer un trade pour {coin}",
  journal: "Journal",
  journalLabel: "Ouvrir le Journal pour {coin}",
  chart: "Graphique",
  showMore: "Afficher plus ({shown} sur {total})",
  viewLabel: "Affichage",
  viewCards: "Cartes",
  viewTable: "Tableau",
  categories: "Catégories",
  filters: "Filtres",
  statVolume: "Volume",
  volumeRank: "n° {n}",
  statFromHigh: "Sous le + haut 24h",
  rangeLow: "Plus bas 24h",
  rangeHigh: "Plus haut 24h",
  lagging: "Derrière BTC",
  nearLowHint: "À moins de 1 % du plus bas 24h. C'est le plus bas du jour, pas un support technique.",
  learnMore: "En savoir plus",
  searchShort: "Chercher une crypto",
};
