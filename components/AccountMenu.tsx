"use client";

// Clerk's account menu with two extra entries: Notification settings and Language.
import { useEffect, useRef } from "react";
import { UserButton } from "@clerk/nextjs";
import { useLanguage } from "@/lib/i18n";
import LangFlag from "@/components/LangFlags";
import { LANGUAGES } from "@/components/LanguageSelect";
import { profileMenuLabel } from "@/lib/i18n/parts/accountNav";

export default function AccountMenu() {
  const { lang, setLang, t } = useLanguage();
  const label = profileMenuLabel(lang);
  const wrapRef = useRef<HTMLSpanElement>(null);
  // ACCOUNT-NAV-v2: Clerk gives its avatar button an English aria-label and rewrites it when the menu opens or closes.
  // Keep the translated label on that button. Only aria-label is set; aria-expanded / aria-haspopup stay Clerk's.
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const apply = () => {
      const btn = wrap.querySelector<HTMLElement>('button[aria-haspopup="dialog"]');
      if (btn && btn.getAttribute("aria-label") !== label) btn.setAttribute("aria-label", label);
    };
    apply();
    const obs = new MutationObserver(apply);
    obs.observe(wrap, { subtree: true, childList: true, attributes: true, attributeFilter: ["aria-label"] });
    return () => obs.disconnect();
  }, [label]);
  return (
    <span ref={wrapRef} title={label} className="inline-flex shrink-0">
    <UserButton>
      <UserButton.MenuItems>
        <UserButton.Link
          label={t("nav.notificationSettings")}
          labelIcon={
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M6 9a6 6 0 1 1 12 0c0 5 2 6.5 2 6.5H4S6 14 6 9Z" />
              <path d="M10 19a2 2 0 0 0 4 0" />
            </svg>
          }
          href="/account#notifications"
        />
        {LANGUAGES.map((l) => (
          <UserButton.Action
            key={l.code}
            label={`${t("nav.language")}: ${l.name}${l.code === lang ? " ✓" : ""}`}
            labelIcon={<LangFlag code={l.code} />}
            onClick={() => setLang(l.code)}
          />
        ))}
      </UserButton.MenuItems>
    </UserButton>
    </span>
  );
}
