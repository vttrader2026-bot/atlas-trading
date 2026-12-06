// ATLAS-GUIDE-PKG2-v1: the rendered launcher and panel, for every experience x interest x language.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { GuideView, Launcher, launcherPosition } from "../../components/AtlasGuide";
import { buildGuide } from "@/lib/atlasGuideScript";
import { GUIDE_UI } from "@/lib/guideCopy";
import { EXPERIENCES, INTERESTS } from "@/lib/interest";

type Lang = "en" | "ar" | "fr";
const LANGS: Lang[] = ["en", "ar", "fr"];
const plain = (h: string) => h.replace(/&#x27;/g, "'");
const noop = () => {};
const view = (lang: Lang, interest: (typeof INTERESTS)[number] | null, experience?: (typeof EXPERIENCES)[number], pathname = "/", signedOut = false) =>
  renderToStaticMarkup(createElement(GuideView, { lang, t: (k: string) => `«${k}»`, signedOut, onMinimize: noop, onHide: noop, onPersonalize: noop, onNavigate: noop,
    model: buildGuide({ profile: { interest, dismissed: false, ...(experience ? { experience } : {}) }, pathname, signedIn: signedOut ? false : true }) }));

describe("guide view", () => {
  it("renders for all 8 combinations x 3 languages as a complementary region, never a dialog", () => {
    for (const e of EXPERIENCES) for (const i of INTERESTS) for (const l of LANGS) {
      const h = view(l, i, e);
      expect(h).toContain('role="complementary"');
      expect(h).toContain("data-guide");
      expect(h).not.toMatch(/role="(alert)?dialog"|aria-modal/);
      expect(h).toContain(l === "ar" ? 'dir="rtl"' : 'dir="ltr"');
      expect(h).toContain(GUIDE_UI.title[l]);
      expect(h).toContain(GUIDE_UI.change[l]);
      expect(h).toContain(GUIDE_UI.hide[l]);
      expect(h).toContain(`aria-label="${GUIDE_UI.minimize[l]}"`);
      expect([...h.matchAll(/href="([^"]+)"/g)].length).toBeGreaterThan(0);
    }
  });
  it("beginner and trader panels differ", () => {
    for (const i of INTERESTS) expect(view("en", i, "beginner")).not.toBe(view("en", i, "trader"));
  });
  it("shows the right chips for each state", () => {
    expect(view("en", null)).toContain(GUIDE_UI.personalize.en);
    expect(view("en", null)).not.toContain(GUIDE_UI.change.en);
    const io = view("en", "spot");
    expect(io).toContain(GUIDE_UI.tellExperience.en); expect(io).toContain(GUIDE_UI.change.en); expect(plain(io)).toContain(GUIDE_UI.interestOnly.en);
    const full = view("en", "spot", "trader");
    expect(full).not.toContain(GUIDE_UI.tellExperience.en); expect(full).toContain("Your trader path");
  });
  it("adds the account note and sign-up link only for signed-out visitors on an account action page", () => {
    expect(view("en", "spot", "trader", "/analyzer", true)).toContain("/sign-up");
    expect(view("en", "spot", "trader", "/analyzer", false)).not.toContain("/sign-up");
    expect(view("en", "spot", "trader", "/radar", true)).not.toContain("/sign-up");
  });
  it("launcher sits bottom-start, lifts above the mobile bar on platform pages and clears the desktop rail", () => {
    const l = renderToStaticMarkup(createElement(Launcher, { lang: "ar", pathname: "/radar", pulse: true, onOpen: noop }));
    expect(l).toContain("start-4"); expect(l).toContain("bottom-[calc(4.5rem+env(safe-area-inset-bottom))]"); expect(l).toContain("lg:start-[calc(76px+1.5rem)]");
    expect(l).toContain("motion-safe:animate-ping"); expect(l).toContain(GUIDE_UI.open.ar);
    expect(renderToStaticMarkup(createElement(Launcher, { lang: "en", pathname: "/", pulse: false, onOpen: noop }))).not.toContain("animate-ping");
    expect(launcherPosition("/")).toContain("bottom-[calc(1rem+env(safe-area-inset-bottom))]");
    expect(launcherPosition("/")).not.toContain("76px");
    expect(launcherPosition("/")).not.toMatch(/(^|\s)(left|right)-|\s(end)-/);
  });
});
