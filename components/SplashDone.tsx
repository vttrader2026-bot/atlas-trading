"use client";

// ATLAS-SPLASH-v1: ends the mobile launch splash (lib/splash.ts) once the page is ready.
// Ready = this component has mounted (the page is hydrated) AND the language boot is no longer holding the page back
// (no data-lang-pending on <html>, set only for a saved Arabic or French language). The splash then stays up until it has been
// visible for at least SPLASH_MIN_MS, and fades out. It never touches anything but one class on <html>. If this never runs, the CSS
// failsafe in lib/splash.ts hides the splash by itself.
import { useEffect } from "react";
import { LANG_PENDING_ATTR } from "@/lib/i18n/boot";
import { SPLASH_DONE_CLASS, splashRemaining } from "@/lib/splash";

export default function SplashDone() {
  useEffect(() => {
    const root = document.documentElement;
    if (root.classList.contains(SPLASH_DONE_CLASS)) return; // already done in this document (nothing to do on later renders)
    let timer: number | undefined;
    let frame: number | undefined;
    let observer: MutationObserver | undefined;
    const finish = () => root.classList.add(SPLASH_DONE_CLASS);
    const ready = () => {
      // Two frames so the page has really painted behind the splash before it fades.
      frame = window.requestAnimationFrame(() => {
        frame = window.requestAnimationFrame(() => {
          let firstPaint: number | undefined;
          try { firstPaint = performance.getEntriesByName("first-paint")[0]?.startTime; } catch { /* older browsers: measured from navigation start */ }
          timer = window.setTimeout(finish, splashRemaining(performance.now(), firstPaint));
        });
      });
    };
    if (!root.hasAttribute(LANG_PENDING_ATTR)) ready();
    else {
      observer = new MutationObserver(() => {
        if (root.hasAttribute(LANG_PENDING_ATTR)) return;
        observer?.disconnect();
        ready();
      });
      observer.observe(root, { attributes: true, attributeFilter: [LANG_PENDING_ATTR] });
    }
    return () => {
      observer?.disconnect();
      if (frame !== undefined) window.cancelAnimationFrame(frame);
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, []);
  return null;
}
