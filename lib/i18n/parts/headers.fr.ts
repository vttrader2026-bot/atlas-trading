// HEADERS-v1 (français): titres, descriptions et notes d'en-tête. Fusionnés sur le dictionnaire principal par lib/i18n/loader.ts.
import type { Dict } from "@/lib/i18n/types";

export const headersFr: Dict = {
  analyzer: {
    title: "Analyseur de graphiques",
    subtitle: "Importez une capture de graphique et obtenez une lecture claire de la tendance, des niveaux clés et des scénarios possibles pour le trading spot.",
    note: "Une lecture de structure pour vérifier votre propre réflexion, pas un conseil financier.",
  },
  tradePlan: {
    subtitle: "Transformez une idée en plan : définissez entrée, stop et objectifs, dimensionnez la position, puis envoyez-la au Journal. Spot uniquement (Long ou Attendre).",
  },
  journal: {
    title: "Journal de trading",
    subtitle: "Enregistrez vos trades spot, suivez les résultats ouverts et clôturés et apprenez-en. Enregistré sur cet appareil ; connectez-vous pour synchroniser vos appareils.",
  },
  tradeFeed: {
    subtitle: "Configurations de trade publiées par Atlas, avec entrée, stop et objectifs. Utilisez-les pour vérifier votre propre réflexion.",
    note: "Pas un conseil financier.",
  },
  radar: {
    subtitle: "Repérez les cryptos spot à surveiller. Le Radar passe en revue chaque paire USDT de Binance selon des règles claires et publiées, sans notation cachée.",
    subtitleBStocks: "Parcourez les bStocks, des titres tokenisés listés sur Binance, avec prix en direct, variation 24 h et volume. Données de marché uniquement.",
  },
  ticker: {
    title: "Marché en direct",
    subtitle: "Prix et variation sur 24 h de chaque paire USDT de Binance, mis à jour en direct.",
  },
  risk: {
    title: "Calculateur de risque",
    subtitle: "Saisissez votre solde, votre risque, l'entrée et le stop pour obtenir la taille de position à utiliser et votre perte maximale.",
  },
  watchlist: {
    subtitle: "Gardez vos cryptos au même endroit, avec le prix en direct, la variation 24 h et le statut Radar.",
  },
  perf: {
    subtitle: "Voyez la performance de vos trades clôturés : résultat net après frais, en USDT.",
  },
};
