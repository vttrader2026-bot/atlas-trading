// ATLAS-GUIDE-PKG2-v1: the guide's device-only state and its own hide list.
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUIDE_EVENT, GUIDE_HIDDEN_PATHS, GUIDE_STORAGE_KEY, isGuideHidden, normalizeGuide, readGuide, writeGuide } from "@/lib/guideState";

const stub = (store: Record<string, string>, throws = false) => {
  vi.stubGlobal("window", { localStorage: {
    getItem: (k: string) => { if (throws) throw new Error("no"); return store[k] ?? null; },
    setItem: (k: string, v: string) => { if (throws) throw new Error("no"); store[k] = v; },
  } });
};
afterEach(() => vi.unstubAllGlobals());

describe("guide state", () => {
  it("normalizes anything to a safe shape", () => {
    expect(normalizeGuide(null)).toEqual({ hidden: false, pulsed: false });
    expect(normalizeGuide("x")).toEqual({ hidden: false, pulsed: false });
    expect(normalizeGuide({ hidden: "yes", pulsed: 1 })).toEqual({ hidden: false, pulsed: false });
    expect(normalizeGuide({ hidden: true, pulsed: true, extra: 1 })).toEqual({ hidden: true, pulsed: true });
  });
  it("round-trips through storage and survives broken storage", () => {
    const store: Record<string, string> = {};
    stub(store);
    expect(readGuide()).toEqual({ hidden: false, pulsed: false });
    writeGuide({ hidden: true, pulsed: true });
    expect(JSON.parse(store[GUIDE_STORAGE_KEY])).toEqual({ hidden: true, pulsed: true });
    expect(readGuide()).toEqual({ hidden: true, pulsed: true });
    store[GUIDE_STORAGE_KEY] = "{not json";
    expect(readGuide()).toEqual({ hidden: false, pulsed: false });
    stub({}, true);
    expect(() => writeGuide({ hidden: true, pulsed: true })).not.toThrow();
    expect(readGuide()).toEqual({ hidden: false, pulsed: false });
  });
  it("has exactly the approved hide list, with sub-paths, and nothing else hidden", () => {
    expect([...GUIDE_HIDDEN_PATHS]).toEqual(["/elite", "/sign-in", "/sign-up", "/admin", "/share"]);
    for (const p of GUIDE_HIDDEN_PATHS) { expect(isGuideHidden(p)).toBe(true); expect(isGuideHidden(`${p}/x`)).toBe(true); }
    for (const p of ["/", "/workflow", "/academy", "/videos", "/radar", "/journal", "/elitefoo", "/shared", "/administrator", null, undefined]) expect(isGuideHidden(p)).toBe(false);
    expect(GUIDE_EVENT).toBe("atlas:guide");
  });
});
