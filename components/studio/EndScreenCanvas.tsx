"use client";
// END-SCREEN-v1: the end-screen image at its EXACT export size. The editor shows it scaled down; export mounts a 1:1 copy.
// All sizes scale with the shorter side (1080 = 1x) so every canvas shape keeps the same proportions.
import { forwardRef } from "react";
import { isHexColor } from "@/lib/studio";
import type { EndSpec } from "@/lib/endScreen";

const hex = (v: string, fallback: string) => (isHexColor(v) ? v : fallback);

const EndScreenCanvas = forwardRef<HTMLDivElement, { spec: EndSpec }>(function EndScreenCanvas({ spec }, ref) {
  const rtl = spec.lang === "ar";
  const u = Math.min(spec.w, spec.h) / 1080;
  const wide = spec.w / spec.h > 1.3;
  const promo = spec.promo; // ELITE-YEAR-v1: price block of the year-end template; undefined for every other template
  const tall = spec.h / spec.w > 1.5;
  const k = tall ? 1 : 0.62; // year-end content is scaled down on shapes that are not vertical so it still fits
  const text = hex(spec.text, "#ffffff"), accent = hex(spec.accent, "#e3a23d");
  const items = spec.align === "center" ? "center" : spec.align === "start" ? "flex-start" : "flex-end";
  return (
    <div
      ref={ref}
      dir={rtl ? "rtl" : "ltr"}
      lang={spec.lang}
      data-endscreen={`${spec.w}x${spec.h}`}
      className="relative overflow-hidden"
      style={{
        width: spec.w, height: spec.h, color: text,
        background: `linear-gradient(160deg, ${hex(spec.bg1, "#0a0d12")}, ${hex(spec.bg2, "#1b2431")})`,
        fontFamily: rtl ? "var(--font-arabic), system-ui, sans-serif" : "var(--font-heading), system-ui, sans-serif",
      }}
    >
      <div className="absolute inset-0 flex flex-col justify-center" style={{ padding: `${64 * u}px ${(wide ? 140 : 80) * u}px`, alignItems: items, textAlign: spec.align, gap: (promo && !tall ? 14 : 28) * u }}>
        {spec.showLogo && (
          <div className="flex items-center" dir="ltr" style={{ gap: 14 * u, marginBottom: 12 * u }}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/brand/icon-192.png" alt="" width={Math.round(72 * u)} height={Math.round(72 * u)} style={{ borderRadius: 16 * u }} />
            <span style={{ fontSize: 44 * u, fontWeight: 700, letterSpacing: "-0.01em" }}>Atlas <span style={{ color: accent }}>TRADING</span></span>
          </div>
        )}
        <h1 style={{ fontSize: (promo ? (tall ? 70 : 54) : 96) * u * (spec.headScale / 100), lineHeight: 1.1, fontWeight: 800, letterSpacing: rtl ? 0 : "-0.02em", margin: 0, overflowWrap: "anywhere" }}>{spec.headline}</h1>
        {promo && (
          <div data-end-promo className="flex flex-col" style={{ alignItems: items, gap: 10 * u * k }}>
            <div dir="ltr" data-end-was style={{ fontSize: 64 * u * k, fontWeight: 700, lineHeight: 1, opacity: 0.7, textDecoration: "line-through", textDecorationThickness: 6 * u * k }}>${promo.was}</div>
            <div dir="ltr" data-end-price style={{ fontSize: 270 * u * k, fontWeight: 900, lineHeight: 1, letterSpacing: "-0.03em", color: accent }}>${promo.price}</div>
            <div data-end-badge style={{ border: `${4 * u * k}px solid ${accent}`, color: accent, borderRadius: 999, fontWeight: 800, fontSize: 40 * u * k, padding: `${12 * u * k}px ${36 * u * k}px`, background: "rgba(255,255,255,.06)" }}>{promo.badge}</div>
          </div>
        )}
        {spec.subtitle && <p style={{ fontSize: 44 * u * (spec.subScale / 100), lineHeight: 1.35, margin: 0, opacity: 0.85, maxWidth: 900 * u, overflowWrap: "anywhere" }}>{spec.subtitle}</p>}
        {spec.cta && (
          <div style={{ marginTop: 16 * u, background: accent, color: hex(spec.ctaText, "#0b0e11"), borderRadius: 999, fontWeight: 700, fontSize: 46 * u * (spec.ctaScale / 100), padding: `${24 * u}px ${64 * u}px`, boxShadow: `0 ${10 * u}px ${30 * u}px rgba(0,0,0,.25)` }}>{spec.cta}</div>
        )}
        {promo && promo.expiryLine && <div data-end-expiry style={{ fontSize: 36 * u * k, fontWeight: 600, opacity: 0.9 }}>{promo.expiryLine}</div>}
      </div>
      {spec.showUrl && spec.url && (
        <div dir="ltr" className="absolute inset-x-0 text-center" style={{ bottom: 48 * u, fontSize: 36 * u, opacity: 0.8, fontFamily: "var(--font-mono), monospace" }}>{spec.url}</div>
      )}
    </div>
  );
});
export default EndScreenCanvas;
