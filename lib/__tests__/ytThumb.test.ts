// YT-THUMB-v1: YouTube Thumbnail Creator inside the Social Media Studio.
import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { THUMB_H, THUMB_TEMPLATES, THUMB_W, clampNum, isAllowedImage, shadowCss, templateOf, thumbFileName, MAX_IMAGE_BYTES, type ThumbSpec } from "@/lib/ytThumb";
import YtThumbCanvas from "@/components/studio/YtThumbCanvas";
import { initialThumbSpec, restoreThumb } from "@/lib/studioRestore";

const read = (p: string) => readFileSync(p, "utf8");
const spec = (o: Partial<ThumbSpec> = {}): ThumbSpec => {
  const t = templateOf("bitcoin");
  return { lang: "en", headline: t.headline.en, subtitle: t.subtitle.en, tag: "BTC", ...t.style, align: "start", image: null, imgZoom: 100, imgX: 50, imgY: 50, showLogo: true, showUrl: true, url: "atlastrading.app", ...o };
};

describe("preset and templates", () => {
  it("is exactly 1280x720 and names files accordingly", () => {
    expect([THUMB_W, THUMB_H]).toEqual([1280, 720]);
    expect(thumbFileName("bitcoin", "ar", "jpeg")).toBe("atlas-thumbnail-bitcoin-1280x720-ar.jpg");
    expect(thumbFileName("atlas", "en", "png")).toBe("atlas-thumbnail-atlas-1280x720-en.png");
  });
  it("covers analysis, Bitcoin, Ethereum, market update, Atlas videos and ATLAS Updates in EN/AR/FR", () => {
    expect(THUMB_TEMPLATES.map((t) => t.id)).toEqual(["analysis", "bitcoin", "ethereum", "market", "atlas", "updates"]);
    for (const t of THUMB_TEMPLATES) for (const l of ["en", "ar", "fr"] as const) { expect(t.headline[l].length).toBeGreaterThan(0); expect(t.subtitle[l].length).toBeGreaterThan(0); expect(t.name[l].length).toBeGreaterThan(0); }
  });
});

describe("ATLAS Updates template (UPDATES-THUMB-v1)", () => {
  const u = templateOf("updates");
  it("is the sixth template, named ATLAS Updates, with EN/AR/FR headline, subtitle and tag", () => {
    expect(THUMB_TEMPLATES).toHaveLength(6); expect(THUMB_TEMPLATES[5].id).toBe("updates"); expect(u.name.en).toBe("ATLAS Updates");
    for (const l of ["en", "ar", "fr"] as const) for (const f of [u.headline, u.subtitle, u.tag, u.name]) expect(f[l].length).toBeGreaterThan(0);
    expect(u.headline.ar).not.toBe(u.headline.en); expect(u.headline.fr).not.toBe(u.headline.en);
  });
  it("uses the navy and gold identity and keeps the other templates as they were", () => {
    expect(u.style).toMatchObject({ bg1: "#031433", bg2: "#0b2a5b", accent: "#e3a23d", headColor: "#ffffff" });
    expect(templateOf("bitcoin").style).toMatchObject({ bg1: "#1a0f02", bg2: "#7a3d00", accent: "#f7931a" });
    expect(templateOf("atlas").style).toMatchObject({ bg1: "#f7c25c", bg2: "#c98f2e", motif: "none" });
    expect(templateOf("analysis").headline.en).toBe("Where Is the Market Going?");
  });
  it("renders 1280x720 in each language, RTL for Arabic, with logo and URL, and exports with the usual file name", () => {
    for (const l of ["en", "ar", "fr"] as const) {
      const sp = { ...spec(), lang: l, headline: u.headline[l], subtitle: u.subtitle[l], tag: u.tag[l], ...u.style };
      const out = renderToStaticMarkup(createElement(YtThumbCanvas, { spec: sp }));
      expect(out).toContain("width:1280px"); expect(out).toContain("height:720px"); expect(out).toContain(`dir="${l === "ar" ? "rtl" : "ltr"}"`);
      for (const s of [u.headline[l], u.subtitle[l], "/brand/icon-192.png", "atlastrading.app"]) expect(out).toContain(s.replace("'", "&#x27;"));
    }
    expect(thumbFileName("updates", "ar", "jpeg")).toBe("atlas-thumbnail-updates-1280x720-ar.jpg");
  });
  it("restores a saved Updates project, still keeps the single uploaded image, and an unknown template still falls back", () => {
    const sp = initialThumbSpec("updates", "fr");
    expect(sp.headline).toBe(u.headline.fr);
    const r = restoreThumb({ tpl: "updates", spec: { ...sp, image: "data:image/png;base64,AAAA" } });
    expect(r.tpl).toBe("updates"); expect(r.spec.image).toBe("data:image/png;base64,AAAA"); expect(r.spec.lang).toBe("fr");
    expect(restoreThumb({ tpl: "nope", spec: {} }).tpl).toBe("analysis");
    expect(Object.keys(r.spec).sort()).toEqual(Object.keys(initialThumbSpec("analysis", "en")).sort());
  });
});

describe("helpers", () => {
  it("accepts only PNG/JPEG/WebP up to 8 MB", () => {
    expect(isAllowedImage({ type: "image/png", size: 1000 })).toBe(true);
    expect(isAllowedImage({ type: "image/webp", size: MAX_IMAGE_BYTES })).toBe(true);
    expect(isAllowedImage({ type: "image/svg+xml", size: 1000 })).toBe(false);
    expect(isAllowedImage({ type: "application/pdf", size: 1000 })).toBe(false);
    expect(isAllowedImage({ type: "image/png", size: MAX_IMAGE_BYTES + 1 })).toBe(false);
    expect(isAllowedImage({ type: "image/png", size: 0 })).toBe(false);
  });
  it("clamps numbers and builds the shadow", () => {
    expect(clampNum(999, 0, 12, 0)).toBe(12); expect(clampNum("x", 0, 12, 3)).toBe(3);
    expect(shadowCss(0)).toBe("none"); expect(shadowCss(50)).toMatch(/^0 \d+px \d+px rgba\(0,0,0,/);
  });
});

describe("YtThumbCanvas", () => {
  const html = (o?: Partial<ThumbSpec>) => renderToStaticMarkup(createElement(YtThumbCanvas, { spec: spec(o) }));
  it("renders at 1280x720 with headline, subtitle, tag, logo and URL", () => {
    const out = html();
    expect(out).toContain("width:1280px"); expect(out).toContain("height:720px");
    for (const s of ["Bitcoin Next Move", "Key levels to watch", "BTC", "/brand/icon-192.png", "atlastrading.app"]) expect(out).toContain(s);
  });
  it("hides branding, shows an uploaded image with overlay, outline and shadow", () => {
    expect(html({ showLogo: false, showUrl: false })).not.toContain("icon-192");
    const out = html({ image: "data:image/png;base64,AAAA", overlay: 40, outline: 6, imgZoom: 150 });
    expect(out).toContain("data:image/png;base64,AAAA"); expect(out).toContain("opacity:0.4"); expect(out).toContain("-webkit-text-stroke:6px"); expect(out).toContain("scale(1.5)");
    expect(html({ image: null })).not.toContain("<img src=\"data:");
  });
  it("is RTL for Arabic and ignores invalid colors", () => {
    expect(html({ lang: "ar", headline: "الخطوة القادمة" })).toContain('dir="rtl"');
    expect(html()).toContain('dir="ltr"');
    expect(html({ headColor: "red;x" })).not.toContain("red;x");
  });
});

describe("wiring", () => {
  it("is a Studio tab, exports PNG and JPEG via the Studio pipeline, reads images locally, no external services", () => {
    const page = read("app/share/page.tsx");
    expect(page).toContain("<YtThumbCreator"); expect(page).toContain("<EndScreenCreator"); expect(page).toContain("<StudioCanvas");
    const c = read("components/studio/YtThumbCreator.tsx");
    expect(c).toContain("renderStudioPng"); expect(c).toContain("pngToJpeg"); expect(c).toContain("FileReader"); expect(c).not.toMatch(/fetch\(|https?:\/\/(?!www\.w3)/);
    expect(read("components/studio/exportImage.ts")).toContain("image/jpeg");
  });
});
