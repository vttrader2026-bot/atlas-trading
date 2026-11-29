import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";

const root = process.cwd();
const read = (p: string) => readFileSync(path.join(root, p), "utf8");
const css = read("components/magic/magic.css");
const page = read("app/page.tsx");

describe("Magic UI enhancements (CSS only)", () => {
  it("adds no dependency", () => {
    const pkg = JSON.parse(read("package.json"));
    const deps = Object.keys({ ...pkg.dependencies, ...pkg.devDependencies });
    expect(deps.some((d) => /framer-motion|^motion$|magic|gsap|react-spring/.test(d))).toBe(false);
  });

  it("every animation is switched off for prefers-reduced-motion", () => {
    const block = css.slice(css.indexOf("@media (prefers-reduced-motion: reduce)"));
    expect(block).toContain(".magic-shimmer::after");
    expect(block).toContain(".magic-beam");
    expect(block).toContain(".magic-shiny-text");
    expect(block).toContain("animation: none");
    // shiny text must stay readable without animation
    expect(block).toMatch(/\.magic-shiny-text[^}]*-webkit-text-fill-color: currentColor/);
  });

  it("effects are decorative: no pointer events, hidden from assistive tech", () => {
    expect(css).toMatch(/\.magic-beam\s*\{[^}]*pointer-events: none/);
    expect(css).toMatch(/\.magic-shimmer::after\s*\{[^}]*pointer-events: none/);
    expect(read("components/magic/BorderBeam.tsx")).toContain("aria-hidden");
  });

  it("is applied to exactly the three intended spots on the homepage", () => {
    expect(page.match(/magic-shimmer/g)).toHaveLength(2);
    expect(page.match(/magic-shiny-text/g)).toHaveLength(1);
    expect(page.match(/<BorderBeam \/>/g)).toHaveLength(1);
    // same links and translation keys as before
    expect(page).toContain('href="/workflow"');
    expect(page).toContain('href="/elite"');
    expect(page).toContain('t("eliteSection.cta")');
    expect(page).toContain('t("homeV2.hero.eyebrow")');
  });

  it("does not touch the shared stylesheet or the Elite payment page", () => {
    expect(read("app/globals.css")).not.toContain("magic");
    expect(read("app/elite/page.tsx")).not.toContain("magic");
  });
});
