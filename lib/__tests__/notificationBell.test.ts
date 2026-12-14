// NOTIFY-CENTER-v2: the header bell (unread badge, one request, no polling) and the shared bell-summary helper.
import { readFileSync } from "node:fs";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
vi.mock("next/navigation", () => ({ usePathname: () => "/" }));
vi.mock("@/lib/i18n", () => ({
  useLanguage: () => ({ lang: "en", t: (k: string) => (k === "nav.notifications" ? "Notifications" : k) }),
}));
import { NotificationBellView } from "@/components/NotificationBell";
import { EMPTY_BELL, fetchBellSummary, normalizeBellSummary, resetBellSummaryForTests } from "@/lib/bellSummary";

const view = (p: { count?: number; dueCount?: number; unread?: number }) => renderToStaticMarkup(createElement(NotificationBellView, { count: p.count ?? 0, dueCount: p.dueCount, unread: p.unread }));

describe("bell markup", () => {
  it("opens the inbox with no badge when nothing is pending", () => {
    const m = view({});
    expect(m).toContain('href="/notifications"');
    expect(m).not.toContain("data-unread-notifications");
    expect(m).not.toContain("rounded-full border-2");
  });
  it("shows the unread count with a label (singular and plural)", () => {
    expect(view({ unread: 1 })).toContain('aria-label="1 unread notification"');
    const m = view({ unread: 3 });
    expect(m).toContain('data-unread-notifications="3"');
    expect(m).toContain("3 unread notifications");
    expect(m).toContain(">3</span>");
  });
  it("adds unread, new videos and due DCA into ONE badge, and caps at 9+", () => {
    const m = view({ unread: 2, count: 1, dueCount: 1 });
    expect(m).toContain(">4</span>");
    expect(m).toContain('data-unread-notifications="2"');
    expect(m).toContain('data-new-videos="1"');
    expect(m).toContain('data-dca-due="1"');
    expect(view({ unread: 8, count: 5 })).toContain(">9+</span>");
  });
  it("the badge sits on the logical end edge (RTL-safe)", () => {
    expect(view({ unread: 1 })).toContain("-end-1.5");
    expect(readFileSync("components/NotificationBell.tsx", "utf8")).not.toMatch(/\b(left|right)-\d|-(left|right)-\d/);
  });
});

describe("one bell, one request, no polling", () => {
  it("nothing in the bell, the helper or the inbox uses a timer", () => {
    for (const f of ["components/NotificationBell.tsx", "lib/bellSummary.ts", "components/notifications/NotificationInbox.tsx"]) {
      expect(readFileSync(f, "utf8"), f).not.toMatch(/setInterval|setTimeout/);
    }
  });
  it("Nav mounts the bell once", () => {
    expect((readFileSync("components/Nav.tsx", "utf8").match(/<NotificationBell \/>/g) ?? []).length).toBe(1);
  });
  it("the bell asks only /api/me/bell for its numbers (the POST to mark videos seen stays on /videos)", () => {
    const src = readFileSync("components/NotificationBell.tsx", "utf8");
    expect(src).not.toMatch(/fetch\("\/api\/me\/(dca-due|notifications)/);
    expect(src).toContain("fetchBellSummary");
  });
});

describe("fetchBellSummary", () => {
  const body = { videos: { count: 2, latestId: "abc" }, dca: { count: 1 }, unread: 4 };
  let calls: string[];
  let release: (() => void) | null;
  beforeEach(() => {
    resetBellSummaryForTests();
    calls = [];
    release = null;
    vi.stubGlobal("fetch", vi.fn(async (url: string) => {
      calls.push(url);
      await new Promise<void>((r) => { release = r; setTimeout(r, 0); });
      return new Response(JSON.stringify(body), { status: 200 });
    }));
  });
  afterEach(() => { vi.unstubAllGlobals(); });

  it("callers that ask while a request is in flight share it (bell + inbox mount together = ONE request)", async () => {
    const [a, b, c] = await Promise.all([fetchBellSummary(), fetchBellSummary(), fetchBellSummary()]);
    expect(calls).toEqual(["/api/me/bell"]);
    expect(a).toEqual(body); expect(b).toEqual(body); expect(c).toEqual(body);
  });
  it("maxAgeMs reuses a very recent answer (focus events), a fresh request is made afterwards", async () => {
    await fetchBellSummary();
    await fetchBellSummary({ maxAgeMs: 10_000 });
    expect(calls).toHaveLength(1);
    await fetchBellSummary();
    expect(calls).toHaveLength(2);
  });
  it("fresh:true always asks again (after the member marks something read)", async () => {
    await fetchBellSummary();
    await fetchBellSummary({ fresh: true, maxAgeMs: 10_000 });
    expect(calls).toHaveLength(2);
  });
  it("an error or a non-OK answer gives null (no indicator), never throws", async () => {
    vi.stubGlobal("fetch", vi.fn(async () => new Response("no", { status: 401 })));
    expect(await fetchBellSummary()).toBeNull();
    vi.stubGlobal("fetch", vi.fn(async () => { throw new Error("offline"); }));
    expect(await fetchBellSummary({ fresh: true })).toBeNull();
  });
  it("normalizeBellSummary tolerates junk", () => {
    expect(normalizeBellSummary(null)).toEqual(EMPTY_BELL);
    expect(normalizeBellSummary({ videos: { count: -3, latestId: 5 }, dca: "x", unread: "7" })).toEqual(EMPTY_BELL);
    expect(normalizeBellSummary({ unread: 2.9 }).unread).toBe(2);
  });
});
