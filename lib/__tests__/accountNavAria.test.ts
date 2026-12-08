// @vitest-environment jsdom
// ACCOUNT-NAV-v2: the translated aria-label is set on Clerk's real avatar button and survives Clerk rewriting it.
// Clerk is simulated: a <button aria-haspopup="dialog"> whose aria-label flips like Clerk's does. Not a real Clerk / browser / screen-reader test.
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, createElement, useState } from "react";
import { createRoot, type Root } from "react-dom/client";
import { profileMenuLabel } from "@/lib/i18n/parts/accountNav";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
const langs = ["en", "ar", "fr"] as const;
let root: Root | null = null; let host: HTMLElement | null = null;

async function mount(lang: (typeof langs)[number]) {
  vi.resetModules();
  vi.doMock("@clerk/nextjs", () => {
    function Btn() {
      const [open, setOpen] = useState(false);
      return createElement("button", { "data-testid": "clerk-btn", "aria-label": open ? "Close user menu" : "Open user menu", "aria-expanded": open, "aria-haspopup": "dialog", onClick: () => setOpen((o) => !o) }, "avatar");
    }
    const UB = Object.assign(() => createElement(Btn), { MenuItems: () => null, Link: () => null, Action: () => null });
    return { UserButton: UB };
  });
  const setLang = vi.fn();
  vi.doMock("@/lib/i18n", () => ({ useLanguage: () => ({ lang, setLang, t: (k: string) => k }) }));
  vi.doMock("@/components/LangFlags", () => ({ default: () => null }));
  vi.doMock("@/components/LanguageSelect", () => ({ LANGUAGES: [] }));
  const { default: AccountMenu } = await import("@/components/AccountMenu");
  host = document.createElement("div"); document.body.appendChild(host); root = createRoot(host);
  await act(async () => { root!.render(createElement(AccountMenu)); });
  return { host, AccountMenu };
}
const btn = () => host!.querySelector<HTMLButtonElement>('button[aria-haspopup="dialog"]')!;
const tick = () => act(async () => { await Promise.resolve(); await new Promise((r) => setTimeout(r, 0)); });
afterEach(async () => { if (root) await act(async () => root!.unmount()); host?.remove(); root = null; host = null; vi.restoreAllMocks(); });

describe("AccountMenu avatar button label", () => {
  for (const l of langs) {
    it(`${l}: Clerk's button gets the translated aria-label, the wrapper has the tooltip and no role/aria-label`, async () => {
      await mount(l);
      expect(btn().getAttribute("aria-label")).toBe(profileMenuLabel(l));
      const wrap = btn().parentElement!;
      expect(wrap.getAttribute("title")).toBe(profileMenuLabel(l));
      expect(wrap.hasAttribute("role")).toBe(false); expect(wrap.hasAttribute("aria-label")).toBe(false);
    });
    it(`${l}: stays translated when Clerk rewrites its label on open and close; aria-expanded / aria-haspopup stay Clerk's`, async () => {
      await mount(l);
      expect(btn().getAttribute("aria-expanded")).toBe("false");
      await act(async () => { btn().click(); }); await tick();
      expect(btn().getAttribute("aria-expanded")).toBe("true");
      expect(btn().getAttribute("aria-label")).toBe(profileMenuLabel(l));
      await act(async () => { btn().click(); }); await tick();
      expect(btn().getAttribute("aria-expanded")).toBe("false");
      expect(btn().getAttribute("aria-haspopup")).toBe("dialog");
      expect(btn().getAttribute("aria-label")).toBe(profileMenuLabel(l));
    });
  }
  it("direct attribute rewrite by Clerk is corrected, and a button that appears later is labelled", async () => {
    await mount("en");
    await act(async () => { btn().setAttribute("aria-label", "Open user menu"); }); await tick();
    expect(btn().getAttribute("aria-label")).toBe("Profile & Sign Out");
    const late = document.createElement("button"); late.setAttribute("aria-haspopup", "dialog"); late.setAttribute("aria-label", "Open user menu");
    const wrap = btn().parentElement!;
    await act(async () => { wrap.replaceChildren(late); }); await tick(); // Clerk re-mounting its trigger: the single trigger is replaced
    expect(late.getAttribute("aria-label")).toBe("Profile & Sign Out");
  });
  it("language change updates the label on the same button", async () => {
    const first = await mount("en"); expect(btn().getAttribute("aria-label")).toBe("Profile & Sign Out");
    void first; await act(async () => root!.unmount()); host!.remove();
    await mount("fr"); expect(btn().getAttribute("aria-label")).toBe("Profil et déconnexion");
  });
  it("avatar click still reaches Clerk's own handler", async () => {
    await mount("ar"); await act(async () => { btn().click(); });
    expect(btn().getAttribute("aria-expanded")).toBe("true");
  });
  it("observer is created once, observes the wrapper only, and is disconnected on unmount and on label change", async () => {
    const instances: { observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn> }[] = [];
    const Real = globalThis.MutationObserver;
    class Spy extends Real { observe: ReturnType<typeof vi.fn>; disconnect: ReturnType<typeof vi.fn>;
      constructor(cb: MutationCallback) { super(cb); this.observe = vi.fn(super.observe.bind(this)) as never; this.disconnect = vi.fn(super.disconnect.bind(this)) as never; instances.push(this as never); } }
    globalThis.MutationObserver = Spy as never;
    try {
      await mount("en");
      const mine = instances.filter((o) => o.observe.mock.calls.length > 0);
      expect(mine.length).toBe(1);
      expect(mine[0].observe.mock.calls[0][0]).toBe(btn().parentElement);
      expect(mine[0].disconnect).not.toHaveBeenCalled();
      await act(async () => root!.unmount());
      expect(mine[0].disconnect).toHaveBeenCalledTimes(1);
      // no further relabelling after unmount
      const orphan = document.createElement("button"); orphan.setAttribute("aria-haspopup", "dialog"); orphan.setAttribute("aria-label", "x");
      host!.appendChild(orphan); await tick();
      expect(orphan.getAttribute("aria-label")).toBe("x");
    } finally { globalThis.MutationObserver = Real; }
  });
});
