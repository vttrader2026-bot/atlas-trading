// ACCOUNT-NAV-v1: "My Account" link label and the avatar's tooltip / accessible name, in English, Arabic (RTL) and French.
import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ACCOUNT_NAV, accountLinkLabel, profileMenuLabel } from "@/lib/i18n/parts/accountNav";

const read = (f: string) => readFileSync(f, "utf8");
const langs = ["en", "ar", "fr"] as const;

describe("labels", () => {
  it("link: My Account / حسابي (unchanged) / Mon compte", () => {
    expect(accountLinkLabel("en")).toBe("My Account"); expect(accountLinkLabel("ar")).toBe("حسابي"); expect(accountLinkLabel("fr")).toBe("Mon compte");
  });
  it("avatar tooltip: exact text in each language", () => {
    expect(profileMenuLabel("en")).toBe("Profile & Sign Out");
    expect(profileMenuLabel("ar")).toBe("الملف الشخصي وتسجيل الخروج");
    expect(profileMenuLabel("fr")).toBe("Profil et déconnexion");
  });
  it("every language has both labels, none empty, and the two labels differ", () => {
    for (const l of langs) { expect(ACCOUNT_NAV[l].link.trim()).not.toBe(""); expect(ACCOUNT_NAV[l].profileMenu.trim()).not.toBe(""); expect(ACCOUNT_NAV[l].link).not.toBe(ACCOUNT_NAV[l].profileMenu); }
  });
});

describe("AccountMenu", () => {
  it("wraps the avatar with a tooltip (the accessible name is set on Clerk's button by an effect, see accountNavAria.test.ts), and keeps Clerk's button, its menu items and the language rows", () => {
    const m = read("components/AccountMenu.tsx");
    expect(m).toMatch(/<span ref=\{wrapRef\} title=\{label\} className=/); expect(m).not.toMatch(/role="group"/);
    expect(m).toContain("<UserButton>"); expect(m).toContain("UserButton.MenuItems");
    expect(m).toContain('href="/account#notifications"'); expect(m).toContain("LANGUAGES.map"); expect(m).toContain("setLang(l.code)");
    expect(m).not.toMatch(/localization|appearance=|afterSignOut|signOut|useClerk/); // Clerk settings and its built-in labels are not touched
  });
  it("renders the title in each language (Clerk itself is stubbed)", async () => {
    const { vi } = await import("vitest");
    for (const l of langs) {
      vi.resetModules();
      vi.doMock("@clerk/nextjs", () => { const UB = Object.assign(() => createElement("button", null, "avatar"), { MenuItems: () => null, Link: () => null, Action: () => null }); return { UserButton: UB }; });
      vi.doMock("@/lib/i18n", () => ({ useLanguage: () => ({ lang: l, setLang: () => {}, t: (k: string) => k }) }));
      vi.doMock("@/components/LangFlags", () => ({ default: () => null }));
      vi.doMock("@/components/LanguageSelect", () => ({ LANGUAGES: [] }));
      const { default: AccountMenu } = await import("@/components/AccountMenu");
      const html = renderToStaticMarkup(createElement(AccountMenu));
      expect(html).toContain(`title="${profileMenuLabel(l).replace("&", "&amp;")}"`); expect(html).not.toContain("role=\"group\"");
      expect(html).toContain("avatar");
    }
  });
});

describe("Nav", () => {
  it("shows the new link label in both places (desktop controls and mobile menu), still links to /account, and keeps both controls", () => {
    const n = read("components/Nav.tsx");
    expect(n.match(/\{accountLinkLabel\(lang\)\}/g)).toHaveLength(2);
    expect(n).not.toContain('t("nav.account")');
    expect(n.match(/href="\/account"/g)).toHaveLength(2);
    expect((n.match(/<AccountMenu \/>/g) ?? []).length).toBe(2);
  });
  it("authentication and the Account page are untouched", () => {
    expect(read("app/layout.tsx")).toContain('<ClerkProvider signInUrl="/sign-in"');
    expect(read("app/layout.tsx")).not.toMatch(/localization/);
    expect(read("lib/privateRoutes.ts")).toContain("/journal");
  });
});
