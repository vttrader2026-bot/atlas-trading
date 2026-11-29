// ATLAS CHARTS: strings for the additions in this update (Fibonacci tool, structure overlays, trade-plan shortcut),
// kept beside the feature so the shared EN/FR/AR dictionaries stay untouched. Same three languages as the rest of the app.
import type { Lang } from "@/lib/i18n";

type Extras = {
  fibTool: string;
  fibHint: string;
  longTool: string;
  longHint: string;
  structure: string;
  zones: string;
  indNote: string;
  planTrade: string;
  planTradeTitle: string;
  levelSupport: string;
  levelResistance: string;
};

const EXTRAS: Record<"en" | "fr" | "ar", Extras> = {
  en: {
    fibTool: "Fibonacci retracement",
    fibHint: "Drag, or tap two points: from a swing low to a swing high (or back).",
    longTool: "Long position (spot)",
    longHint: "Drag up from your entry to your target. The stop starts at 1:2 risk-reward; drag the handles to adjust. A plan on the chart only.",
    structure: "Swing structure (HH / HL / LH / LL)",
    zones: "Auto support / resistance",
    indNote: "Indicators are calculated from the candles on screen. They describe the past and do not predict price.",
    planTrade: "Prepare a trade",
    planTradeTitle: "Open the Trade Plan with this coin filled in",
    levelSupport: "S",
    levelResistance: "R",
  },
  fr: {
    fibTool: "Retracement de Fibonacci",
    fibHint: "Glissez, ou touchez deux points : d'un creux à un sommet (ou l'inverse).",
    longTool: "Position longue (spot)",
    longHint: "Glissez vers le haut depuis votre entrée jusqu'à votre objectif. Le stop démarre à 1:2 ; déplacez les poignées pour ajuster. Un plan sur le graphique seulement.",
    structure: "Structure des swings (HH / HL / LH / LL)",
    zones: "Support / résistance automatiques",
    indNote: "Les indicateurs sont calculés à partir des bougies affichées. Ils décrivent le passé et ne prédisent pas le prix.",
    planTrade: "Préparer un trade",
    planTradeTitle: "Ouvrir le Plan de trade avec cette crypto préremplie",
    levelSupport: "S",
    levelResistance: "R",
  },
  ar: {
    fibTool: "تصحيح فيبوناتشي",
    fibHint: "اسحب، أو المس نقطتين: من قاع إلى قمة (أو العكس).",
    longTool: "صفقة شراء (سبوت)",
    longHint: "اسحب للأعلى من نقطة دخولك إلى هدفك. يبدأ الوقف بنسبة 1:2؛ اسحب المقابض للتعديل. مجرد خطة على الرسم.",
    structure: "هيكل القمم والقيعان (HH / HL / LH / LL)",
    zones: "دعم / مقاومة تلقائية",
    indNote: "تُحسب المؤشرات من الشموع المعروضة. هي تصف الماضي ولا تتنبأ بالسعر.",
    planTrade: "حضّر صفقة",
    planTradeTitle: "افتح خطة الصفقة مع تعبئة هذه العملة",
    levelSupport: "S",
    levelResistance: "R",
  },
};

export function chartExtras(lang: Lang): Extras {
  return EXTRAS[lang === "ar" ? "ar" : lang === "fr" ? "fr" : "en"];
}
