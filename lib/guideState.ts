// ATLAS-GUIDE-PKG2-v1: device-only state for the Atlas Guide (the scripted assistant). Nothing here is sent anywhere.
// Only "hidden" and "pulsed" are remembered; whether the panel is open is plain React state and resets on every page load.

export const GUIDE_STORAGE_KEY = "atlas-trading.guide";
/** Fired by the footer link: un-hides the guide and opens its panel. */
export const GUIDE_EVENT = "atlas:guide";

/** The guide has its own list (the announcement and /share lists are separate and untouched). */
export const GUIDE_HIDDEN_PATHS = ["/elite", "/sign-in", "/sign-up", "/admin", "/share"] as const;

export const isGuideHidden = (pathname: string | null | undefined): boolean =>
  !!pathname && GUIDE_HIDDEN_PATHS.some((p) => pathname === p || pathname.startsWith(`${p}/`));

export type GuideState = { hidden: boolean; pulsed: boolean };
export const EMPTY_GUIDE: GuideState = { hidden: false, pulsed: false };

export function normalizeGuide(raw: unknown): GuideState {
  if (!raw || typeof raw !== "object") return { ...EMPTY_GUIDE };
  const r = raw as Record<string, unknown>;
  return { hidden: r.hidden === true, pulsed: r.pulsed === true };
}

export function readGuide(): GuideState {
  try {
    const s = window.localStorage.getItem(GUIDE_STORAGE_KEY);
    return s ? normalizeGuide(JSON.parse(s)) : { ...EMPTY_GUIDE };
  } catch {
    return { ...EMPTY_GUIDE };
  }
}

export function writeGuide(v: GuideState): void {
  try {
    window.localStorage.setItem(GUIDE_STORAGE_KEY, JSON.stringify(normalizeGuide(v)));
  } catch {
    /* storage unavailable (private mode): the choice just isn't remembered on this device */
  }
}
