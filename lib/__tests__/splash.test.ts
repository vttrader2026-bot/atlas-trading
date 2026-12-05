// ATLAS-SPLASH-v1: the mobile launch splash. Pure rules and wiring here; the real behaviour (first paint, minimum time, language boot, failsafe, taps,
// reduced motion, desktop) is checked in a browser separately.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LANG_BOOT_FAILSAFE_MS, LANG_PENDING_ATTR } from "@/lib/i18n/boot";
import {
  SPLASH_BG, SPLASH_CSS, SPLASH_DONE_CLASS, SPLASH_FADE_MS, SPLASH_FAILSAFE_MS, SPLASH_LOGO_SVG, SPLASH_MEDIA, SPLASH_MIN_MS, splashRemaining,
} from "@/lib/splash";

const read = (p: string) => readFileSync(p, "utf8");
const flat = (s: string) => s.replace(/\s*\n\s*/g, "").trim();

describe("splash CSS", () => {
  it("uses the brand background and the existing Atlas symbol, inlined", () => {
    expect(SPLASH_BG).toBe("#0a0d12");
    expect(SPLASH_CSS).toContain("#0a0d12");
    expect(SPLASH_CSS).toContain("data:image/svg+xml,");
    expect(SPLASH_LOGO_SVG).toBe(flat(read("public/brand/atlas-symbol-small.svg")));
    expect(read("app/manifest.ts")).toContain("#0a0d12"); // the same colour the installed app already uses
  });
  it("phones and tablets only: narrow and touch, so desktop (even a narrow window) is untouched", () => {
    expect(SPLASH_MEDIA).toBe("(max-width:1023px) and (pointer:coarse)");
    expect(SPLASH_CSS.startsWith(`@media ${SPLASH_MEDIA}{`)).toBe(true);
    // everything lives inside that one media block
    expect(SPLASH_CSS.match(/@media/g)?.length).toBe(2); // the splash block and the nested reduced-motion block
  });
  it("is visual only: it cannot block taps, scrolling, dialogs or sign-in", () => {
    expect(SPLASH_CSS).toMatch(/html::before\{[^}]*pointer-events:none/);
    expect(SPLASH_CSS).toMatch(/position:fixed/);
    expect(SPLASH_CSS).not.toMatch(/overflow|touch-action|user-select/);
  });
  it("is drawn on <html>, not <body>, so the Arabic/French boot (which hides body) cannot hide it", () => {
    expect(SPLASH_CSS).toMatch(/html::before/);
    expect(SPLASH_CSS).not.toMatch(/body/);
    expect(read("app/globals.css")).toMatch(/html\[data-lang-pending\] body\s*\{\s*visibility:\s*hidden/);
    expect(LANG_PENDING_ATTR).toBe("data-lang-pending");
  });
  it("failsafe: hides itself with CSS alone, later than the language boot's own limit and never indefinitely", () => {
    expect(SPLASH_FAILSAFE_MS).toBeGreaterThan(LANG_BOOT_FAILSAFE_MS);
    expect(SPLASH_FAILSAFE_MS).toBeLessThanOrEqual(6000);
    expect(SPLASH_CSS).toContain(`animation:atlas-splash-failsafe ${SPLASH_FADE_MS}ms ease ${SPLASH_FAILSAFE_MS}ms forwards`);
    expect(SPLASH_CSS).toMatch(/@keyframes atlas-splash-failsafe\{to\{opacity:0;visibility:hidden\}\}/);
  });
  it("done class fades it out and removes it from view", () => {
    expect(SPLASH_CSS).toContain(`html.${SPLASH_DONE_CLASS}::before{opacity:0;visibility:hidden;animation:none}`);
    expect(SPLASH_CSS).toContain(`transition:opacity ${SPLASH_FADE_MS}ms ease,visibility 0s linear ${SPLASH_FADE_MS}ms`);
  });
  it("respects prefers-reduced-motion (no fade)", () => {
    expect(SPLASH_CSS).toMatch(/@media \(prefers-reduced-motion:reduce\)\{html::before\{transition:none;animation-duration:1ms\}\}/);
  });
});

describe("minimum display time", () => {
  it("about 600 ms after the first paint", () => {
    expect(SPLASH_MIN_MS).toBe(600);
    expect(splashRemaining(100, 80)).toBe(580);    // painted at 80, now 100: 580 left
    expect(splashRemaining(700, 80)).toBe(0);      // already shown for 620
    expect(splashRemaining(300, null)).toBe(300);  // no paint timing: measured from navigation start
    expect(splashRemaining(300, undefined)).toBe(300);
    expect(splashRemaining(300, 900)).toBe(300);   // paint "in the future": ignored
    expect(splashRemaining(300, NaN)).toBe(300);
    expect(splashRemaining(0, 0)).toBe(600);
    for (const [n, f] of [[10, 0], [5000, 10], [1, 1]] as const) {
      const r = splashRemaining(n, f);
      expect(r).toBeGreaterThanOrEqual(0); expect(r).toBeLessThanOrEqual(600);
    }
  });
});

describe("wiring", () => {
  const layout = read("app/layout.tsx");
  it("the layout inlines the CSS in <head> (first paint, no JavaScript) and mounts SplashDone once", () => {
    expect(layout).toMatch(/import \{ SPLASH_CSS \} from "@\/lib\/splash"/);
    expect(layout).toMatch(/<style dangerouslySetInnerHTML=\{\{ __html: SPLASH_CSS \}\} \/>/);
    expect(layout.indexOf("SPLASH_CSS }}")).toBeLessThan(layout.indexOf("LANG_BOOT_SCRIPT }}"));
    expect(layout.match(/^\s*<SplashDone \/>/gm)?.length).toBe(1);
  });
  it("SplashDone waits for the language boot, only touches one class on <html>, and cleans up", () => {
    const src = read("components/SplashDone.tsx");
    expect(src).toMatch(/LANG_PENDING_ATTR/);
    expect(src).toMatch(/MutationObserver/);
    expect(src).toMatch(/classList\.add\(SPLASH_DONE_CLASS\)/);
    expect(src).toMatch(/disconnect\(\)/); expect(src).toMatch(/clearTimeout/); expect(src).toMatch(/cancelAnimationFrame/);
    expect(src).not.toMatch(/localStorage|sessionStorage|fetch\(|serviceWorker|addEventListener/);
  });
  it("does not touch the service worker, caching, the manifest, the installer, push, Clerk or the announcement popup", () => {
    for (const f of ["lib/splash.ts", "components/SplashDone.tsx"]) expect(read(f), f).not.toMatch(/serviceWorker|caches\.|workbox|sw\.js|Clerk|clerk|push|announcement|InstallApp/i);
    for (const f of ["components/RegisterServiceWorker.tsx", "components/AnnouncementPopup.tsx", "components/InstallApp.tsx", "app/manifest.ts"]) expect(read(f), f).not.toMatch(/splash/i);
  });
  it("the layout keeps its existing providers and the language boot script", () => {
    for (const s of ["<ClerkProvider", "<LanguageProvider>", "<RegisterServiceWorker />", "<InstallProvider>", "LANG_BOOT_SCRIPT", "<LazyGlobals />"]) expect(layout).toContain(s);
  });
});
