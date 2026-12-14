// NOTIFY-CENTER-v2: the inbox page and bell strings. Plain synchronous {en, ar, fr} maps (the same pattern as components/videos/chrome.ts and
// the announcement popup), so the text is never a raw key while a dictionary loads. English, Arabic and French keep identical keys and
// identical {placeholders} (checked by lib/__tests__/notificationCenter.test.ts).
import type { Lang } from "@/lib/i18n/types";
import type { NotificationType } from "@/lib/notificationCenter";

type L3 = Record<Lang, string>;

export const NOTIF_TEXT = {
  title: { en: "Notifications", ar: "الإشعارات", fr: "Notifications" },
  subtitle: {
    en: "Updates from ATLAS TRADING, plus anything that needs your attention.",
    ar: "تحديثات من ATLAS TRADING وكل ما يحتاج إلى انتباهك.",
    fr: "Les actualités d'ATLAS TRADING et tout ce qui demande votre attention.",
  },
  eyebrow: { en: "YOUR INBOX", ar: "صندوقك", fr: "VOTRE BOÎTE" },
  settings: { en: "Notification settings", ar: "إعدادات الإشعارات", fr: "Paramètres de notification" },
  markAll: { en: "Mark all as read", ar: "تحديد الكل كمقروء", fr: "Tout marquer comme lu" },
  markRead: { en: "Mark as read", ar: "تحديد كمقروء", fr: "Marquer comme lue" },
  filterAll: { en: "All", ar: "الكل", fr: "Toutes" },
  filterUnread: { en: "Unread", ar: "غير المقروءة", fr: "Non lues" },
  filters: { en: "Filter notifications", ar: "تصفية الإشعارات", fr: "Filtrer les notifications" },
  empty: { en: "You're all caught up.", ar: "لا توجد إشعارات جديدة.", fr: "Vous êtes à jour." },
  emptyUnread: { en: "No unread notifications.", ar: "لا توجد إشعارات غير مقروءة.", fr: "Aucune notification non lue." },
  emptyBody: {
    en: "New announcements and updates from Atlas appear here for 30 days.",
    ar: "ستظهر هنا الإعلانات والتحديثات الجديدة من أطلس لمدة 30 يومًا.",
    fr: "Les nouvelles annonces et mises à jour d'Atlas apparaissent ici pendant 30 jours.",
  },
  limitNote: {
    en: "Showing the newest {n} notifications. Older ones from the last 30 days are not listed.",
    ar: "يتم عرض أحدث {n} إشعارًا. الإشعارات الأقدم من آخر 30 يومًا غير مدرجة.",
    fr: "Affichage des {n} notifications les plus récentes. Les plus anciennes des 30 derniers jours ne sont pas listées.",
  },
  retention: { en: "Notifications are kept for 30 days.", ar: "تُحفظ الإشعارات لمدة 30 يومًا.", fr: "Les notifications sont conservées 30 jours." },
  loading: { en: "Loading notifications…", ar: "جارٍ تحميل الإشعارات…", fr: "Chargement des notifications…" },
  error: { en: "Could not load your notifications.", ar: "تعذّر تحميل إشعاراتك.", fr: "Impossible de charger vos notifications." },
  retry: { en: "Try again", ar: "إعادة المحاولة", fr: "Réessayer" },
  newBadge: { en: "New", ar: "جديد", fr: "Nouveau" },
  open: { en: "Open", ar: "فتح", fr: "Ouvrir" },
  reminders: { en: "Reminders", ar: "تذكيرات", fr: "Rappels" },
  unreadOne: { en: "1 unread notification", ar: "إشعار واحد غير مقروء", fr: "1 notification non lue" },
  unreadMany: { en: "{n} unread notifications", ar: "{n} إشعارات غير مقروءة", fr: "{n} notifications non lues" },
} satisfies Record<string, L3>;

const TYPE_LABEL: Record<NotificationType, L3> = {
  announcement: { en: "Announcement", ar: "إعلان", fr: "Annonce" },
  update: { en: "Platform update", ar: "تحديث للمنصة", fr: "Mise à jour" },
  market: { en: "Market alert", ar: "تنبيه سوق", fr: "Alerte marché" },
  promotion: { en: "Promotion", ar: "عرض", fr: "Promotion" },
  maintenance: { en: "Maintenance", ar: "صيانة", fr: "Maintenance" },
  custom: { en: "Notification", ar: "إشعار", fr: "Notification" },
};

export const typeLabel = (type: NotificationType, lang: Lang): string => TYPE_LABEL[type]?.[lang] ?? TYPE_LABEL.custom[lang];
export const NOTIF_TYPE_LABELS = TYPE_LABEL;

/** Date and time in the member's language (Latin digits, so Arabic dates read the same way as the rest of the site). */
export function formatWhen(ms: number, lang: Lang): string {
  const locale = lang === "ar" ? "ar-u-nu-latn" : lang;
  try {
    return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(new Date(ms));
  } catch {
    return new Date(ms).toISOString().slice(0, 16).replace("T", " ");
  }
}
