// ATLAS-GUIDE-PKG2-v1: how the guide is mounted, and the things it must NOT do or touch.
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
const read = (p: string) => readFileSync(p, "utf8");
const guide = read("components/AtlasGuide.tsx");

describe("guide wiring", () => {
  it("is mounted once in LazyGlobals, after the announcement, and nothing else there changed", () => {
    const s = read("components/LazyGlobals.tsx");
    expect(s).toContain('dynamic(() => import("@/components/AtlasGuide"), { ssr: false })');
    expect((s.match(/<AtlasGuide \/>/g) ?? []).length).toBe(1);
    expect(s.indexOf("<AnnouncementPopup />")).toBeLessThan(s.indexOf("<AtlasGuide />"));
    for (const c of ["<WhatsAppSupportButton />", "<ProfileSync />", "<WelcomePopup />", "<EmailRecoveryNotice />"]) expect(s).toContain(c);
  });
  it("footer link dispatches the guide event and hides on the guide's hide list", () => {
    const f = read("components/Footer.tsx");
    expect(f).toContain("new Event(GUIDE_EVENT)"); expect(f).toContain("isGuideHidden(usePathname())");
    for (const w of ["Atlas Guide", "دليل أطلس", "Guide Atlas"]) expect(f).toContain(w);
    expect(f).toContain("new Event(INTEREST_EVENT)");
  });
  it("uses its own hide list and leaves the announcement hide list alone", () => {
    expect(guide).toContain("isGuideHidden");
    const a = read("lib/announcements.ts");
    expect(a).toContain('export const HIDDEN_PATHS: readonly string[] = ["/elite", "/sign-in", "/sign-up", "/admin"];');
    expect(a).not.toMatch(/guide/i);
    expect(read("components/AnnouncementPopup.tsx")).not.toMatch(/guide/i);
  });
  it("is scripted and device-only: no network, no service worker, no plans or ELITE", () => {
    const code = (x: string) => x.split("\n").filter((l) => !l.trim().startsWith("//")).join("\n");
    const src = code(guide + read("lib/atlasGuideScript.ts") + read("lib/guideState.ts") + read("lib/guideCopy.ts"));
    expect(src).not.toMatch(/fetch\(|XMLHttpRequest|serviceWorker|sendBeacon|WebSocket/);
    expect(src).not.toMatch(/entitlement|isElite|subscription|price|\/api\//i);
    // "elite" appears only as the hidden /elite path in the guide's own hide list
    expect(code(guide + read("lib/atlasGuideScript.ts") + read("lib/guideCopy.ts"))).not.toMatch(/elite/i);
    expect(read("lib/guideState.ts").match(/elite/gi)?.length).toBe(1);
  });
  it("steps aside for the other popups and never uses dialog semantics itself", () => {
    for (const sel of ["[data-welcome]", "[data-announcement]", ".install-sheet", '[role="status"].fixed.bottom-4', '[role="alertdialog"]', ".cl-modalBackdrop"]) expect(guide).toContain(sel);
    expect(guide).not.toMatch(/role="(alert)?dialog"\s|aria-modal="true"\s+data-guide/);
    expect(guide).toContain('role="complementary"');
    expect(read("components/EmailRecoveryNotice.tsx")).toContain('role="status"');
    expect(read("components/EmailRecoveryNotice.tsx")).toContain("fixed bottom-4");
    expect(guide).toContain("INTEREST_EVENT");
    expect(guide).toContain('e.key === "Escape"');
  });
  it("does not touch the Workflow, Academy or Videos pages, or the service worker", () => {
    for (const f of ["app/workflow/page.tsx", "app/academy/page.tsx", "app/videos/page.tsx"]) if (existsSync(f)) expect(read(f)).not.toMatch(/AtlasGuide|guideState|GUIDE_EVENT/);
    expect(existsSync("app/api/published-videos")).toBe(false);
  });
});
