// ATLAS-SPLASH-v1: the mobile launch splash. Pure CSS from the first HTML paint (no JavaScript needed to show it).
//  - The CSS is inlined in <head> by app/layout.tsx. It draws a full-screen overlay on <html>::before: the brand background (#0a0d12) and
//    the existing Atlas symbol (public/brand/atlas-symbol-small.svg, inlined so it needs no request). Phones and tablets only
//    (narrow screen with a touch pointer); desktop never gets it.
//  - It is purely visual: pointer-events none, so it can never block a tap, scroll, dialog or sign-in.
//  - components/SplashDone.tsx hides it (class below) once the page is ready, after SPLASH_MIN_MS, and only when the language boot is no longer holding
//    the page back. If that never happens, a CSS animation hides it anyway after SPLASH_FAILSAFE_MS, which is later than the language
//    boot's own limit, so Arabic and French visitors never see a blank page between the two.
//  - It is on <html>, not <body>: the language boot hides <body> (visibility) while it loads Arabic or French; the splash stays visible meanwhile.
export const SPLASH_DONE_CLASS = "atlas-splash-done";
export const SPLASH_BG = "#0a0d12";
export const SPLASH_MIN_MS = 600;
export const SPLASH_FADE_MS = 350;
export const SPLASH_FAILSAFE_MS = 5000;
/** Phones and tablets: narrow and touch. Desktop windows, even narrow ones, are excluded. */
export const SPLASH_MEDIA = "(max-width:1023px) and (pointer:coarse)";

/** The Atlas symbol, identical to public/brand/atlas-symbol-small.svg (a test compares them). */
export const SPLASH_LOGO_SVG =
  "<svg xmlns=\"http://www.w3.org/2000/svg\" viewBox=\"20 30 725 470\" fill=\"none\"><defs><linearGradient id=\"ag\" gradientUnits=\"userSpaceOnUse\" x1=\"250\" y1=\"90\" x2=\"520\" y2=\"330\"><stop offset=\"0\" stop-color=\"#FBE6A6\"/><stop offset=\".5\" stop-color=\"#F0B957\"/><stop offset=\"1\" stop-color=\"#D99A2E\"/></linearGradient><linearGradient id=\"dg\" gradientUnits=\"userSpaceOnUse\" x1=\"200\" y1=\"330\" x2=\"460\" y2=\"420\"><stop offset=\"0\" stop-color=\"#E9B04A\"/><stop offset=\"1\" stop-color=\"#B8741A\"/></linearGradient><linearGradient id=\"tg\" gradientUnits=\"userSpaceOnUse\" x1=\"368\" y1=\"235\" x2=\"420\" y2=\"315\"><stop offset=\"0\" stop-color=\"#F3CB78\"/><stop offset=\"1\" stop-color=\"#C98A2A\"/></linearGradient><linearGradient id=\"w1\" gradientUnits=\"userSpaceOnUse\" x1=\"135\" y1=\"445\" x2=\"730\" y2=\"330\"><stop offset=\"0\" stop-color=\"#0E5CC0\"/><stop offset=\".6\" stop-color=\"#22A2EE\"/><stop offset=\"1\" stop-color=\"#4AD2FA\"/></linearGradient><linearGradient id=\"w2\" gradientUnits=\"userSpaceOnUse\" x1=\"280\" y1=\"480\" x2=\"735\" y2=\"380\"><stop offset=\"0\" stop-color=\"#0B4DAE\"/><stop offset=\".6\" stop-color=\"#1C8FE3\"/><stop offset=\"1\" stop-color=\"#37BDF3\"/></linearGradient><linearGradient id=\"rg\" gradientUnits=\"userSpaceOnUse\" x1=\"75\" y1=\"340\" x2=\"540\" y2=\"60\"><stop offset=\"0\" stop-color=\"#9C6A2A\" stop-opacity=\".6\"/><stop offset=\".35\" stop-color=\"#E4B25A\"/><stop offset=\"1\" stop-color=\"#F6DC92\"/></linearGradient><linearGradient id=\"rg2\" gradientUnits=\"userSpaceOnUse\" x1=\"640\" y1=\"155\" x2=\"695\" y2=\"300\"><stop offset=\"0\" stop-color=\"#D8A850\" stop-opacity=\".9\"/><stop offset=\"1\" stop-color=\"#9C6A2A\" stop-opacity=\".2\"/></linearGradient><linearGradient id=\"sg\" gradientUnits=\"userSpaceOnUse\" x1=\"573\" y1=\"37\" x2=\"573\" y2=\"193\"><stop offset=\"0\" stop-color=\"#FFF0B8\"/><stop offset=\"1\" stop-color=\"#E2A83E\"/></linearGradient></defs><path d=\"M573.0,37.0 L580.8,107.2 L635.0,115.0 L580.8,122.8 L573.0,193.0 L565.2,122.8 L511.0,115.0 L565.2,107.2Z\" fill=\"url(#sg)\"/><path fill=\"url(#w2)\" d=\"M280,478 C430,480 540,412 612,376 C682,342 724,392 733,474 C698,424 648,410 596,438 C500,486 400,498 280,480Z\"/><path fill=\"#0A3F94\" fill-opacity=\".55\" d=\"M430,470 C520,455 600,428 700,442 C620,448 540,474 430,470Z\"/><path fill=\"url(#w1)\" d=\"M135,442 C290,452 430,386 555,322 C640,286 706,318 728,380 C686,346 636,350 566,376 C440,432 290,470 135,442Z\"/><path fill=\"url(#ag)\" fill-rule=\"evenodd\" d=\"M390,70 L553,283 C530,293 500,300 470,304 C405,338 300,384 215,408 C150,424 90,446 30,462 C85,425 118,408 150,388 Z M391,176 L488,300 C440,312 380,325 335,334 C310,340 290,346 275,350 Z\"/><path fill=\"url(#dg)\" d=\"M176,392 C250,352 330,350 440,322 L472,304 C400,332 300,374 210,394 Z\"/><path fill=\"url(#tg)\" d=\"M324,300 L368,308 L368,240 L368,232 L377,232 L377,238 L384,238 L384,232 L393,232 L393,238 L400,238 L400,232 L409,232 L409,238 L418,238 L418,320 L440,322 L330,334 L324,330Z\"/><path fill=\"#001737\" d=\"M381,247 a4,4 0 0 1 8,0 v12 h-8Z M405,290 a4,4 0 0 1 8,0 v12 h-8Z\"/></svg>";

export const splashCss = (): string => {
  const img = `url("data:image/svg+xml,${encodeURIComponent(SPLASH_LOGO_SVG)}")`;
  return (
    `@media ${SPLASH_MEDIA}{` +
    `html::before{content:"";position:fixed;top:0;right:0;bottom:0;left:0;z-index:2147483647;pointer-events:none;` +
    `background:${SPLASH_BG} ${img} no-repeat center/min(40vw,168px) auto;opacity:1;visibility:visible;` +
    `transition:opacity ${SPLASH_FADE_MS}ms ease,visibility 0s linear ${SPLASH_FADE_MS}ms;` +
    `animation:atlas-splash-failsafe ${SPLASH_FADE_MS}ms ease ${SPLASH_FAILSAFE_MS}ms forwards}` +
    `html.${SPLASH_DONE_CLASS}::before{opacity:0;visibility:hidden;animation:none}` +
    `@keyframes atlas-splash-failsafe{to{opacity:0;visibility:hidden}}` +
    `@media (prefers-reduced-motion:reduce){html::before{transition:none;animation-duration:1ms}}` +
    `}`
  );
};
export const SPLASH_CSS = splashCss();

/** How much longer the splash must stay up so it is shown for at least SPLASH_MIN_MS after it first painted. */
export function splashRemaining(now: number, firstPaint: number | null | undefined, min: number = SPLASH_MIN_MS): number {
  const start = typeof firstPaint === "number" && Number.isFinite(firstPaint) && firstPaint >= 0 && firstPaint <= now ? firstPaint : 0;
  return Math.min(min, Math.max(0, min - (now - start)));
}
