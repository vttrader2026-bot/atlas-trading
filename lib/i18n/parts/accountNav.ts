// ACCOUNT-NAV-v1: the header's "My Account" link label and the tooltip / accessible name of the avatar (Clerk UserButton).
// Kept here, not in the main dictionaries, so this change touches no dictionary file. Arabic keeps its existing "حسابي".
import type { Lang } from "@/lib/i18n/types";

export const ACCOUNT_NAV: Record<Lang, { link: string; profileMenu: string }> = {
  en: { link: "My Account", profileMenu: "Profile & Sign Out" },
  ar: { link: "حسابي", profileMenu: "الملف الشخصي وتسجيل الخروج" },
  fr: { link: "Mon compte", profileMenu: "Profil et déconnexion" },
};

export const accountLinkLabel = (lang: Lang): string => (ACCOUNT_NAV[lang] ?? ACCOUNT_NAV.en).link;
export const profileMenuLabel = (lang: Lang): string => (ACCOUNT_NAV[lang] ?? ACCOUNT_NAV.en).profileMenu;
