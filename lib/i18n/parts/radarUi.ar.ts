// RADAR-UI-v1: copy for the Radar cards, category tabs and actions. Keep the three languages in step (a test checks the keys).
import type { Dict } from "@/lib/i18n/types";

export const radarUiAr: Dict = {
  unusual: "حركة غير عادية خلال 24 ساعة",
  unusualNote: "الحركة غير العادية خلال 24 ساعة تعني تغيّرًا في السعر أو مدى سعريًا خلال 24 ساعة أكبر بكثير من باقي الأزواج. تعتمد على أسعار آخر 24 ساعة فقط وليست قفزة في حجم التداول.",
  unusualRule: "حركة غير عادية خلال 24 ساعة = مدى 24 ساعة لا يقل عن ضعف وسيط السوق (و6% فأكثر)، أو تغيّر 24 ساعة لا يقل عن 3 أضعاف الوسيط (و8% فأكثر). بيانات الأسعار فقط، وليست قفزة في الحجم.",
  prepare: "جهّز صفقة",
  prepareLabel: "جهّز صفقة لعملة {coin}",
  journal: "اليوميات",
  journalLabel: "افتح اليوميات لعملة {coin}",
  chart: "الرسم",
  showMore: "عرض المزيد ({shown} من {total})",
  viewLabel: "العرض",
  viewCards: "بطاقات",
  viewTable: "جدول",
  categories: "الفئات",
  filters: "المرشّحات",
  statVolume: "الحجم",
  volumeRank: "رقم {n}",
  statFromHigh: "دون أعلى 24س",
  rangeLow: "أدنى سعر 24س",
  rangeHigh: "أعلى سعر 24س",
  lagging: "أضعف من BTC",
  nearLowHint: "ضمن 1% من أدنى سعر خلال 24 ساعة. هذا هو أدنى سعر في اليوم وليس دعمًا فنيًا.",
  learnMore: "تعلّم المزيد",
  searchShort: "ابحث عن عملة",
};
