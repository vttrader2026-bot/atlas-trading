// ATLAS-GUIDE-PKG2-v1: every word the Atlas Guide says, in English, Arabic and French. Scripted text only (no AI, no network).
// No prices, no limits and no plan names: the guide never talks about ELITE. Page tips are keyed by real Atlas routes.
import type { Interest } from "@/lib/interest";
import { PATH_LABELS, type L3 } from "@/lib/personalizeCopy";

const L = (en: string, ar: string, fr: string): L3 => ({ en, ar, fr });

export const GUIDE_UI = {
  title: L("Atlas Guide", "دليل أطلس", "Guide Atlas"),
  launcher: L("Guide", "الدليل", "Guide"),
  open: L("Open Atlas Guide", "افتح دليل أطلس", "Ouvrir le guide Atlas"),
  minimize: L("Minimize", "تصغير", "Réduire"),
  hide: L("Hide guide", "إخفاء الدليل", "Masquer le guide"),
  greetNew: L(
    "Welcome to Atlas. Tell me what you're here for and I'll point you to the right place.",
    "مرحباً بك في أطلس. أخبرني بما تبحث عنه وسأوجّهك إلى المكان المناسب.",
    "Bienvenue sur Atlas. Dites-moi ce que vous cherchez et je vous orienterai.",
  ),
  interestOnly: L(
    "These are beginner-friendly steps for now. Tell me your experience and I'll fine-tune them.",
    "هذه خطوات مناسبة للمبتدئين حالياً. أخبرني بخبرتك وسأضبطها لك.",
    "Voici des étapes adaptées aux débutants pour l'instant. Dites-moi votre expérience et je les affinerai.",
  ),
  personalize: L("Personalize", "خصّص", "Personnaliser"),
  tellExperience: L("Tell me your experience", "أخبرني بخبرتك", "Indiquez votre expérience"),
  change: L("Change my answers", "غيّر إجاباتي", "Modifier mes réponses"),
  next: L("Next steps", "الخطوات التالية", "Prochaines étapes"),
  about: L("About this page", "عن هذه الصفحة", "À propos de cette page"),
  createAccount: L("Create a free account", "أنشئ حساباً مجانياً", "Créer un compte gratuit"),
  accountBadge: L("Free account", "حساب مجاني", "Compte gratuit"),
  focus: L("Focus", "الاهتمام", "Centre d'intérêt"),
  academy: L("Browse the Academy", "تصفّح الأكاديمية", "Parcourir l'Académie"),
  videos: L("Watch the videos", "شاهد الفيديوهات", "Voir les vidéos"),
  workflowGuided: PATH_LABELS.guided,
  workflowDirect: PATH_LABELS.direct,
  lesson: PATH_LABELS.lesson,
  open2: PATH_LABELS.open,
} as const;

export const INTEREST_LABEL: Record<Interest, L3> = {
  spot: L("Spot trading", "التداول الفوري", "Trading spot"),
  invest: L("Investing", "الاستثمار", "Investissement"),
  learn: L("Learning", "التعلّم", "Apprentissage"),
  explore: L("Exploring everything", "استكشاف كل شيء", "Tout explorer"),
};

export type GuideTipCopy = { what: L3; account?: L3 };

/** Account notes only where an action really needs a free account. Shown to signed-out visitors only. */
const NOTE_RUN = L(
  "You can open it freely. Running it needs a free account.",
  "يمكنك فتحه بحرية. تشغيله يتطلب حساباً مجانياً.",
  "Vous pouvez l'ouvrir librement. L'exécuter nécessite un compte gratuit.",
);

/** Keyed by the real route. Lesson pages (/academy/<slug>) get their tip from the lesson itself. */
export const TIPS: Record<string, GuideTipCopy> = {
  "/": {
    what: L(
      "This is the Atlas home page. The Workflow shows the whole path from idea to review.",
      "هذه الصفحة الرئيسية لأطلس. يعرض مسار العمل الطريق كاملاً من الفكرة إلى المراجعة.",
      "Voici l'accueil d'Atlas. Le parcours montre tout le chemin, de l'idée à la revue.",
    ),
  },
  "/workflow": {
    what: L(
      "Each step names the tool to use. Go in order, or jump to the step you need.",
      "كل خطوة تذكر الأداة المناسبة. اتبعها بالترتيب أو انتقل إلى الخطوة التي تحتاجها.",
      "Chaque étape indique l'outil à utiliser. Suivez l'ordre, ou passez à l'étape voulue.",
    ),
  },
  "/academy": {
    what: L(
      "Short lessons on charts, risk and habits. Where a tool fits, the lesson links to it.",
      "دروس قصيرة عن الرسوم البيانية والمخاطرة والعادات. وحيث تناسب أداة، يرتبط بها الدرس.",
      "De courtes leçons sur les graphiques, le risque et les habitudes. Quand un outil convient, la leçon y renvoie.",
    ),
  },
  "/videos": {
    what: L(
      "Videos published by Atlas: tutorials for the tools and education on the basics.",
      "فيديوهات منشورة من أطلس: شروحات للأدوات وتعليم للأساسيات.",
      "Vidéos publiées par Atlas : tutoriels sur les outils et éducation sur les bases.",
    ),
  },
  "/radar": {
    what: L(
      "The Radar scans the market for coins showing strength, so you can see leaders and laggards.",
      "يمسح الرادار السوق بحثاً عن العملات القوية، لترى القيادية والمتأخرة.",
      "Le Radar parcourt le marché pour repérer les cryptos fortes, afin de voir les meneuses et les retardataires.",
    ),
  },
  "/market-intelligence": {
    what: L(
      "Market Intelligence gives a read on overall market conditions before you pick a coin.",
      "يقدّم ذكاء السوق قراءة لحالة السوق العامة قبل أن تختار عملة.",
      "Market Intelligence donne une lecture des conditions générales du marché avant de choisir une crypto.",
    ),
  },
  "/analyzer": {
    what: L(
      "The Analyzer reviews a chart setup so you can check an idea before acting on it.",
      "يراجع المحلل إعداد الرسم البياني لتتحقق من فكرتك قبل التنفيذ.",
      "L'Analyseur examine une configuration de graphique pour vérifier une idée avant d'agir.",
    ),
    account: NOTE_RUN,
  },
  "/trade-plan": {
    what: L(
      "Write down your entry, stop-loss and target before you trade, then follow the plan.",
      "اكتب نقطة دخولك ووقف الخسارة والهدف قبل التداول، ثم التزم بالخطة.",
      "Notez votre entrée, votre stop-loss et votre objectif avant de trader, puis suivez le plan.",
    ),
    account: L(
      "You can open it freely. Saving a plan needs a free account.",
      "يمكنك فتحه بحرية. حفظ الخطة يتطلب حساباً مجانياً.",
      "Vous pouvez l'ouvrir librement. Enregistrer un plan nécessite un compte gratuit.",
    ),
  },
  "/risk": {
    what: L(
      "The Risk calculator turns your stop-loss into a position size.",
      "تحوّل حاسبة المخاطرة وقف الخسارة إلى حجم مركز.",
      "Le calculateur de risque transforme votre stop-loss en taille de position.",
    ),
  },
  "/watchlist": {
    what: L(
      "Keep the coins you follow in one place.",
      "احتفظ بالعملات التي تتابعها في مكان واحد.",
      "Gardez les cryptos que vous suivez au même endroit.",
    ),
    account: L(
      "You can open it freely. Saving coins needs a free account.",
      "يمكنك فتحه بحرية. حفظ العملات يتطلب حساباً مجانياً.",
      "Vous pouvez l'ouvrir librement. Enregistrer des cryptos nécessite un compte gratuit.",
    ),
  },
  "/trade-feed": {
    what: L(
      "The Trade Feed shows trade ideas as they are shared.",
      "يعرض موجز الصفقات أفكار التداول فور مشاركتها.",
      "Le fil de trades affiche les idées de trade au fur et à mesure de leur partage.",
    ),
  },
  "/journal": {
    what: L(
      "Your Journal records your trades, so you can review what worked and what didn't.",
      "يسجّل دفتر التداول صفقاتك لتراجع ما نجح وما لم ينجح.",
      "Votre journal enregistre vos trades pour revoir ce qui a marché ou non.",
    ),
  },
  "/investor": {
    what: L(
      "The Investor page is for tracking your long-term investments.",
      "صفحة المستثمر لمتابعة استثماراتك طويلة الأجل.",
      "La page Investisseur sert à suivre vos investissements à long terme.",
    ),
  },
};
