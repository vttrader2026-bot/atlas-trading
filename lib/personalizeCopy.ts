// PERSONALIZE-STAGE1-v1: the words on the final Personalize screen. One heading per experience, one description per experience x interest,
// and the section labels. Kept apart from the popup so the copy can be checked in all three languages. Plain text only.
import type { Experience, Interest } from "@/lib/interest";

export type L3 = { en: string; ar: string; fr: string };
const L = (en: string, ar: string, fr: string): L3 => ({ en, ar, fr });

/** The heading that tells the visitor which path they are on. */
export const PATH_HEADING: Record<Experience, L3> = {
  beginner: L("Your beginner path", "مسارك كمبتدئ", "Votre parcours débutant"),
  trader: L("Your trader path", "مسارك كمتداول", "Votre parcours trader"),
};

/** One short description for every experience x interest. */
export const PATH_DESCRIPTION: Record<Experience, Record<Interest, L3>> = {
  beginner: {
    spot: L(
      "New to trading? Learn how candlesticks and risk work first, then practice step by step with Atlas's tools.",
      "جديد على التداول؟ تعلّم أولاً كيف تعمل الشموع اليابانية والمخاطرة، ثم تدرّب خطوة بخطوة على أدوات أطلس.",
      "Nouveau dans le trading ? Apprenez d'abord comment fonctionnent les bougies et le risque, puis pratiquez pas à pas avec les outils d'Atlas.",
    ),
    invest: L(
      "New to investing? Understand how investing differs from trading, then explore long-term research and track your investments.",
      "جديد على الاستثمار؟ افهم الفرق بين الاستثمار والتداول، ثم استكشف الأبحاث طويلة الأجل وتابع استثماراتك.",
      "Nouveau dans l'investissement ? Comprenez la différence avec le trading, puis explorez la recherche long terme et suivez vos investissements.",
    ),
    learn: L(
      "Start from zero. The basics lessons take you from what crypto is to reading a chart, at your own pace.",
      "ابدأ من الصفر. دروس الأساسيات تأخذك من فهم ما هي العملات الرقمية إلى قراءة الرسم البياني، بالسرعة التي تناسبك.",
      "Partez de zéro. Les leçons de base vous mènent de ce qu'est la crypto à la lecture d'un graphique, à votre rythme.",
    ),
    explore: L(
      "You'll see the full Atlas experience. A good first stop: the basics, then the guided Workflow.",
      "ستحصل على تجربة أطلس الكاملة. نقطة بداية جيدة: الأساسيات ثم مسار العمل الإرشادي.",
      "Vous verrez toute l'expérience Atlas. Un bon premier arrêt : les bases, puis le parcours guidé.",
    ),
  },
  trader: {
    spot: L(
      "You already trade. Go straight to your tools, then sharpen your entries and position sizing.",
      "أنت تتداول بالفعل. انتقل مباشرة إلى أدواتك، ثم حسّن نقاط دخولك وحجم مراكزك.",
      "Vous tradez déjà. Allez droit à vos outils, puis affinez vos entrées et la taille de vos positions.",
    ),
    invest: L(
      "You already trade. Check market strength and track your long-term investments, with the lessons that frame the difference.",
      "أنت تتداول بالفعل. تحقق من قوة السوق وتابع استثماراتك طويلة الأجل، مع الدروس التي توضح الفرق.",
      "Vous tradez déjà. Vérifiez la force du marché et suivez vos investissements long terme, avec les leçons qui expliquent la différence.",
    ),
    learn: L(
      "Skip the basics. Go straight to breakouts, stop-loss placement and the trade plan checklist, each linked to its tool.",
      "تخطَّ الأساسيات. انتقل مباشرة إلى الاختراقات ووضع وقف الخسارة وقائمة التحقق من خطة الصفقة، كلٌّ مرتبط بأداته.",
      "Passez les bases. Allez directement aux cassures, au placement du stop-loss et à la checklist du plan de trade, chacun relié à son outil.",
    ),
    explore: L(
      "You'll see the full Atlas experience. Open the Radar or the Analyzer directly, or jump to any Workflow step.",
      "ستحصل على تجربة أطلس الكاملة. افتح الرادار أو المحلل مباشرة، أو انتقل إلى أي خطوة في مسار العمل.",
      "Vous verrez toute l'expérience Atlas. Ouvrez directement le Radar ou l'Analyseur, ou passez à n'importe quelle étape du parcours.",
    ),
  },
};

export const PATH_LABELS = {
  /** Beginner sections */
  basics: L("Start with the basics", "ابدأ بالأساسيات", "Commencez par les bases"),
  tryIt: L("Then try it in Atlas", "ثم جرّبه في أطلس", "Puis essayez-le dans Atlas"),
  guided: L("Follow the guided steps", "اتبع الخطوات الإرشادية", "Suivez les étapes guidées"),
  /** Trader sections */
  openTools: L("Open your tools", "افتح أدواتك", "Ouvrez vos outils"),
  sharpen: L("Sharpen your edge", "حسّن أداءك", "Affinez votre avantage"),
  direct: L("Go straight to the Workflow", "انتقل مباشرة إلى مسار العمل", "Allez directement au parcours"),
  /** Shared */
  startHere: L("Start here", "ابدأ من هنا", "Commencez ici"),
  open: L("Open", "افتح", "Ouvrir"),
  watch: L("Watch", "شاهد", "Regarder"),
  lesson: L("Lesson", "درس", "Leçon"),
  moreLearning: L("More learning", "المزيد من التعلّم", "Pour aller plus loin"),
} as const;
