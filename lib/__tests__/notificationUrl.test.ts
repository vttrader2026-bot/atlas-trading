// URL-HARDEN-v1: the notification destination validator. Pure rules, no I/O.
import { describe, expect, it } from "vitest";
import { parseCampaign, parseInternalPath, validateNotification } from "@/lib/notificationCenter";

const REFUSED = [
  // the /api block, plain
  "/api", "/api/", "/api/admin/notifications", "/api?x=1", "/api#x", "/API/admin/x", "/Api/x",
  // traversal that used to slip past a prefix check
  "/x/../api/admin/notifications", "/x/y/../../api/x", "/./api/admin/x", "/radar/./../api", "/..", "/../api", "/x/..", "/x/.", "/.",
  // encoded traversal (every case and mix), one layer and two layers
  "/%2e%2e/api/x", "/%2E%2E/api/x", "/%2e./api/x", "/.%2e/api/x", "/%2e/api/x", "/x/%2e%2e/api/x", "/%252e%252e/api/x", "/%25252e/x",
  // encoded slashes and backslashes inside a segment, encoded first segment "api"
  "/x%2f..%2fapi", "/x%2Fy", "/x%5cy", "/x%5Cy", "/%61pi/x", "/%41PI/x", "/a%70i",
  // not an internal path at all
  "//example.com", "//example.com/x", "https://example.com", "http://example.com", "javascript:alert(1)", "data:text/html,x", "mailto:a@b.co", "radar", "example.com/x", "\\\\example.com", "/\\example.com", "/x\\y",
  // control characters, whitespace, malformed encoding, over-long
  "/a b", "/a\tb", "/a\nb", "/a\u0000b", "/a%00b", "/a%0ab", "/x%", "/x%zz", "/x%e0%a4%a", "/" + "a".repeat(400),
];
const ACCEPTED = [
  "/academy", "/radar", "/notifications", "/analyzer", "/", "/academy/", "/academy#lesson-3", "/radar?coin=btc", "/radar?next=/api/x", "/academy?x=%2e%2e#frag",
  "/investor/plan", "/videos/abc-123", "/account#notifications", "/a.b/c", "/a..b", "/.well-known/x", "/x/..y", "/apiary", "/api-docs", "/x/api/y",
  "/ar/أكاديمية", "/fr/le%C3%A7on", "/caf%C3%A9",
];

describe("parseInternalPath: refused destinations", () => {
  for (const bad of REFUSED) it(`refuses ${JSON.stringify(bad.length > 60 ? bad.slice(0, 40) + "…" : bad)}`, () => expect(parseInternalPath(bad)).toBeNull());
  it("refuses non-strings", () => {
    for (const bad of [undefined, null, 5, {}, [], ["/radar"], true]) expect(parseInternalPath(bad)).toBeNull();
  });
});

describe("parseInternalPath: legitimate Atlas routes are kept exactly as written", () => {
  for (const ok of ACCEPTED) it(`keeps ${JSON.stringify(ok)}`, () => expect(parseInternalPath(ok)).toBe(ok));
  it("an empty destination stays empty (the default behaviour: no link; push falls back to /notifications)", () => {
    expect(parseInternalPath("")).toBe("");
    expect(parseInternalPath("   ")).toBe("");
  });
  it("surrounding spaces are trimmed", () => expect(parseInternalPath("  /radar  ")).toBe("/radar"));
});

describe("validateNotification and stored campaigns", () => {
  const base = { type: "update", audience: "all", channel: "both", promotional: false, title: { en: "Hello", ar: "مرحبا", fr: "Bonjour é" }, message: { en: "Body", ar: "نص", fr: "Texte à" } };
  it("rejects a traversal destination with the same operator-facing message as before", () => {
    for (const url of ["/x/../api/admin/x", "/%2e%2e/api/x", "/./api/x", "//example.com", "https://example.com", "/x\\y"]) {
      const r = validateNotification({ ...base, url });
      expect(r).toEqual({ ok: false, error: "Destination must be an internal Atlas path such as /radar." });
    }
  });
  it("accepts good destinations and an omitted one, and Arabic / French content is untouched", () => {
    for (const url of ["/academy", "/radar", "/notifications", "/analyzer", undefined, null, ""]) {
      const r = validateNotification({ ...base, url });
      expect(r.ok).toBe(true);
      if (r.ok) { expect(r.value.url).toBe(url ?? ""); expect(r.value.title.ar).toBe("مرحبا"); expect(r.value.message.fr).toBe("Texte à"); }
    }
  });
  it("stored campaigns go through the same validator: a good link is kept, an unsafe stored link makes the record unusable (fail closed, as before)", () => {
    const id = "00000000-0000-4000-8000-0000000000aa";
    const stored = (url: unknown) => parseCampaign({ ...base, id, createdAt: 5, status: "sent", url });
    expect(stored("/radar")?.url).toBe("/radar");
    expect(stored("/radar")?.title.fr).toBe("Bonjour \u00e9");
    expect(stored(undefined)?.url).toBe(""); // older records without a link
    expect(stored("/x/../api/admin/x")).toBeNull();
    expect(stored("/%2e%2e/api/x")).toBeNull();
    expect(stored("https://example.com")).toBeNull();
  });
});
