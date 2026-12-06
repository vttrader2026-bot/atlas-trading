// RISK-NAV-v1: the Risk Calculator is a standalone main tool: top bar (desktop + mobile), platform quick nav, homepage card, footer.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { BOTTOM_KEYS, QUICK_ITEMS, activeKey, showQuickNav, visibleItems } from "@/lib/quickNav";
import { isPrivatePath } from "@/lib/privateRoutes";

const read = (p: string) => readFileSync(p, "utf8");
const nav = read("components/Nav.tsx");

describe("Main navigation", () => {
  it("has a standalone Risk Calculator link with the existing key and icon, after Trading and before Investor", () => {
    expect(nav).toContain('const riskLink = { href: "/risk", icon: <IconRisk');
    expect(nav).toContain('label: t("nav.riskCalculator")');
    expect(nav).toContain("const TOOL_LINKS = [riskLink];");
    expect(nav).toContain("const COMMAND_LINKS = [investorLink];"); // Investor unchanged
    const d = nav.indexOf('<DropdownMenu label={t("nav.trading")}');
    const r = nav.indexOf("TOOL_LINKS.map", d);
    const i = nav.indexOf("COMMAND_LINKS.map", d);
    expect(d).toBeGreaterThan(0); expect(r).toBeGreaterThan(d); expect(i).toBeGreaterThan(r);
    expect(nav.indexOf('<DropdownMenu label={t("nav.markets")}')).toBeGreaterThan(i);
  });
  it("renders it on desktop (CommandNavLink) and in the mobile menu (Link), in the same place", () => {
    expect(nav).toMatch(/TOOL_LINKS\.map\(\(link\) => \(\s*<CommandNavLink/);
    expect(nav).toMatch(/TOOL_LINKS\.map\(\(link\) => \(\s*<Link key/);
    const mobile = nav.indexOf("{TOOL_LINKS.map((link) => (\n                <Link");
    expect(mobile).toBeGreaterThan(nav.indexOf("setTrOpen((v)"));
    expect(mobile).toBeLessThan(nav.lastIndexOf("COMMAND_LINKS.map"));
  });
  it("keeps the other main items (Home, Trading, Investor, Markets, Academy) and Trading's four entries", () => {
    for (const k of ["nav.home", "nav.trading", "nav.investor", "nav.markets", "nav.academy"]) expect(nav).toContain(`t("${k}")`);
    expect(nav).not.toContain('href: "/workflow"');
  });
});

describe("Platform quick navigation", () => {
  it("lists Risk Calculator right after Trade Plan, with the existing label key", () => {
    const keys = QUICK_ITEMS.map((i) => i.key);
    expect(keys.indexOf("risk")).toBe(keys.indexOf("plans") + 1);
    expect(QUICK_ITEMS.find((i) => i.key === "risk")).toMatchObject({ href: "/risk", labelKey: "nav.riskCalculator", icon: "risk" });
  });
  it("is available to signed-out visitors and signed-in members", () => {
    expect(isPrivatePath("/risk")).toBe(false);
    expect(visibleItems(false).map((i) => i.key)).toContain("risk");
    expect(visibleItems(true).map((i) => i.key)).toContain("risk");
  });
  it("sits in the mobile More menu: the four visible bottom-bar items are unchanged", () => {
    expect([...BOTTOM_KEYS]).toEqual(["dashboard", "feed", "radar", "analyzer"]);
    expect((BOTTOM_KEYS as readonly string[]).includes("risk")).toBe(false);
  });
  it("highlights Risk Calculator (and only it) on /risk", () => {
    expect(showQuickNav("/risk")).toBe(true);
    expect(activeKey("/risk")).toBe("risk");
    expect(activeKey("/risk/")).toBe("risk");
    expect(activeKey("/trade-plan")).toBe("plans");
  });
  it("has an icon mapping that is not the fallback", () => {
    const q = read("components/QuickNav.tsx");
    expect(q).toContain('case "risk": return <IconRisk className={cls} />;');
    expect(q).toMatch(/import \{[^}]*IconRisk[^}]*\} from "@\/components\/icons"/);
  });
});

describe("Footer", () => {
  it("uses the full label and keeps its position (after Trade Plan, before Journal)", () => {
    const f = read("components/Footer.tsx");
    expect(f).toContain('{ href: "/risk", label: t("nav.riskCalculator") }');
    expect(f).not.toContain('t("nav.risk")');
    expect(f.indexOf('href: "/trade-plan"')).toBeLessThan(f.indexOf('href: "/risk"'));
    expect(f.indexOf('href: "/risk"')).toBeLessThan(f.indexOf('href: "/journal"'));
  });
});

describe("Homepage Risk Calculator card", () => {
  const tools = read("components/home/ToolsSection.tsx");
  it("is its own full-width card with title, existing body text and a CTA to /risk", () => {
    expect(tools).toContain("data-risk-card");
    expect(tools).toContain("lg:col-span-5");
    expect(tools).toContain('t("nav.riskCalculator")');
    expect(tools).toContain('t("home.showcase.riskBody")');
    expect(tools).toContain('<Link href="/risk" className="btn-primary');
    expect(tools).toContain("flex-col"); expect(tools).toContain("sm:flex-row"); // stacks on phones
    expect(tools).toContain("rtl:rotate-180");
  });
  it("is no longer one of the small tiles, and the other three tiles remain", () => {
    const tiles = tools.slice(tools.indexOf("const others"), tools.indexOf("];", tools.indexOf("const others")));
    expect(tiles).not.toContain("/risk");
    for (const h of ["/journal", "/trade-plan", "/watchlist"]) expect(tiles).toContain(h);
    expect(tools).toContain('href="/analyzer"');
  });
  it("has the CTA text in English, Arabic and French, chosen by the current language", () => {
    expect(tools).toContain("RISK_CTA[lang]");
    expect(tools).toContain('en: "Open Risk Calculator"');
    expect(tools).toContain('ar: "افتح حاسبة المخاطر"');
    expect(tools).toContain('fr: "Ouvrir le calculateur de risque"');
  });
});

describe("Labels in English, Arabic and French", () => {
  it("nav.riskCalculator and home.showcase.riskBody exist in all three dictionaries", () => {
    const want: Record<string, string> = { en: "Risk Calculator", ar: "حاسبة المخاطر", fr: "Calculateur de risque" };
    for (const l of ["en", "ar", "fr"]) {
      const s = read(`lib/i18n/${l}.ts`);
      expect(s).toContain(`    riskCalculator: "${want[l]}",`);
      expect(s).toMatch(/riskBody: "[^"]{10,}"/);
    }
  });
});

describe("Boundaries", () => {
  it("does not touch the calculator, its page or access rules", () => {
    expect(read("app/risk/page.tsx")).toContain("calcRiskBased");
    expect(read("lib/riskCalc.ts")).toContain("export function calcRiskBased");
    expect(read("lib/privateRoutes.ts")).not.toContain("/risk");
  });
});
