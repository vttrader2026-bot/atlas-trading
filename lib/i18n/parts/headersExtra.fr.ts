// HEADERS-v2 (français): texte du héros de l'accueil, description d'Institutional Radar, formulation de la limite de l'analyseur
// ({free} et {elite} sont remplis depuis lib/entitlementConfig.ts) et "configuration" remplacé par "opportunité"/"idée de trade".
import type { Dict } from "@/lib/i18n/types";

export const headersExtraFr: Dict = {
  home: {
    heroBody:
      "Atlas Trading vous aide à analyser les graphiques avec l'IA, suivre le marché, planifier vos trades Spot, gérer le risque et suivre votre portefeuille, au même endroit.",
    spotPromo: {
      title: "Opportunités Spot réfléchies. Coût zéro.",
      body: "Construisez votre portefeuille avec des signaux Spot livrés directement dans votre fil. Le timing compte : activez les notifications pour voir chaque opportunité dès sa publication.",
      cta: "Voir les opportunités gratuites",
      sampleTag: "OPPORTUNITÉ D'EXEMPLE",
    },
  },
  homeV2: { hero: { eyebrow: "En direct de Binance Spot" } },
  intelSection: {
    body: "Découvrez et comparez les actifs numériques liés aux grands portefeuilles institutionnels, aux indices et aux thèmes de marché. Un outil de recherche et de découverte, sans promesse de rendement.",
  },
  analyzer: {
    valueProp: "⚡ {free} analyses IA gratuites chaque jour",
    limitUpgradeBody:
      "Les comptes gratuits disposent de {free} analyses IA par jour, réinitialisées à minuit UTC. ATLAS ELITE en offre {elite} par jour, avec des signaux spot privés et une gestion complète des trades.",
  },
  journal: { notesPlaceholder: "Notes — idée de trade, raisonnement, ce qui s'est passé" },
  tradePlan: { reasoningPlaceholder: "Pourquoi ce trade — structure, confirmation, ce que vous surveillez" },
  radar: { setupHeader: "Opportunité" },
};
