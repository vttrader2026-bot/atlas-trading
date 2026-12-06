// BSTOCKS-FRESHNESS-v1: connection health, price/list freshness, inactive tokens, the approximate US-session hint, the status bar
// in three languages, and the shared stream's consumers left alone. No network: times are fixed numbers.
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { StreamStatus } from "@/lib/binanceStream";
import {
  LIST_OLD_MS, OFFLINE_AFTER_MS, OFFLINE_ATTEMPTS, SILENT_MS, ageParts, connectionState, inactiveReason, lastPriceAt, listFreshness, priceFreshness, usSession,
} from "@/lib/bstocksFreshness";
import { StatusBar } from "@/components/radar/BStocksRadar";
import { bstocksEn } from "@/lib/i18n/parts/bstocks.en";
import { bstocksAr } from "@/lib/i18n/parts/bstocks.ar";
import { bstocksFr } from "@/lib/i18n/parts/bstocks.fr";
import type { Dict } from "@/lib/i18n/types";

const NOW = 1_800_000_000_000;
const st = (o: Partial<StreamStatus> = {}): StreamStatus => ({ socket: "open", attempt: 0, openedAt: NOW - 120_000, lastMessageAt: NOW - 1000, lastRestAt: NOW - 30_000, everOpened: true, ...o });
const lookup = (d: Dict, path: string): unknown => path.split(".").reduce<unknown>((o, k) => (o && typeof o === "object" ? (o as Dict)[k] : undefined), d);

describe("connection state", () => {
  it("is live while frames keep arriving", () => {
    expect(connectionState(st(), NOW)).toBe("live");
    expect(connectionState(st({ lastMessageAt: NOW - SILENT_MS }), NOW)).toBe("live");
  });
  it("says connected-but-no-updates (never live) when the socket is open but silent", () => {
    expect(connectionState(st({ lastMessageAt: NOW - SILENT_MS - 1 }), NOW)).toBe("no-updates");
    expect(connectionState(st({ lastMessageAt: NOW - 30_000 }), NOW)).toBe("no-updates");
    expect(connectionState(st({ lastMessageAt: NOW - OFFLINE_AFTER_MS - 1, lastRestAt: NOW - OFFLINE_AFTER_MS - 1 }), NOW)).toBe("offline");
    // opened, not one frame yet: still connecting for SILENT_MS, then no-updates. REST data never makes it live.
    expect(connectionState(st({ lastMessageAt: 0, openedAt: NOW - 2000 }), NOW)).toBe("reconnecting");
    expect(connectionState(st({ lastMessageAt: 0, openedAt: NOW - SILENT_MS - 1 }), NOW)).toBe("no-updates");
    // a frame that predates this socket's open does not count as fresh for it
    expect(connectionState(st({ lastMessageAt: NOW - 40_000, openedAt: NOW - 2000 }), NOW)).toBe("reconnecting");
  });
  it("is reconnecting after a close, and offline after repeated failures, a long silence, or no network", () => {
    expect(connectionState(st({ socket: "closed", attempt: 1 }), NOW)).toBe("reconnecting");
    expect(connectionState(st({ socket: "connecting", attempt: 2 }), NOW)).toBe("reconnecting");
    expect(connectionState(st({ socket: "closed", attempt: OFFLINE_ATTEMPTS }), NOW)).toBe("offline");
    expect(connectionState(st({ socket: "closed", attempt: 1, lastMessageAt: NOW - 120_000, lastRestAt: NOW - 120_000 }), NOW)).toBe("offline");
    expect(connectionState(st(), NOW, false)).toBe("offline");
  });
  it("does not flash 'reconnecting' on the very first connect while prices are fresh", () => {
    expect(connectionState(st({ socket: "connecting", everOpened: false, lastMessageAt: 0, lastRestAt: NOW - 500 }), NOW)).toBe("live");
    expect(connectionState(st({ socket: "idle", everOpened: false, lastMessageAt: 0, lastRestAt: 0 }), NOW)).toBe("reconnecting");
  });
  it("never looks at trade statistics or the market clock: a quiet market is not a connection failure", () => {
    // frames still arrive (other symbols trade) while every bStock is silent: the connection is live
    expect(connectionState(st(), NOW)).toBe("live");
    const src = readFileSync("lib/bstocksFreshness.ts", "utf8");
    const body = src.slice(src.indexOf("export function connectionState"), src.indexOf("export type AgeUnit"));
    expect(body).not.toMatch(/usSession|inactive|volume|trades/);
  });
});

describe("price and list freshness", () => {
  it("uses the newest of the live frame and the REST bootstrap", () => {
    expect(lastPriceAt({ lastMessageAt: 0, lastRestAt: 0 })).toBeNull();
    expect(lastPriceAt({ lastMessageAt: 5, lastRestAt: 9 })).toBe(9);
    expect(priceFreshness({ lastMessageAt: 0, lastRestAt: 0 }, NOW)).toEqual({ at: null, level: "unknown" });
    expect(priceFreshness({ lastMessageAt: NOW - 2000, lastRestAt: 0 }, NOW).level).toBe("fresh");
    expect(priceFreshness({ lastMessageAt: NOW - SILENT_MS - 1, lastRestAt: 0 }, NOW).level).toBe("delayed");
  });
  it("tells a stale list apart from an old list and from delayed prices", () => {
    expect(listFreshness(NOW - 60_000, false, NOW).level).toBe("fresh");
    expect(listFreshness(NOW - LIST_OLD_MS - 1, false, NOW).level).toBe("old");
    expect(listFreshness(NOW - 60_000, true, NOW).level).toBe("stale"); // server could not reach Binance, whatever the age
    expect(listFreshness(null, false, NOW)).toEqual({ at: null, level: "unknown" });
    expect(listFreshness(undefined, true, NOW)).toEqual({ at: null, level: "stale" });
    expect(listFreshness(Number.NaN, false, NOW).level).toBe("unknown");
    // a delayed price feed says nothing about the list, and a stale list says nothing about prices
    expect(listFreshness(NOW - 1000, false, NOW).level).toBe("fresh");
    expect(priceFreshness({ lastMessageAt: NOW - 1000, lastRestAt: 0 }, NOW).level).toBe("fresh");
  });
  it("turns an age into a unit and a number", () => {
    expect(ageParts(0)).toEqual({ unit: "now", n: 0 });
    expect(ageParts(4999)).toEqual({ unit: "now", n: 0 });
    expect(ageParts(5000)).toEqual({ unit: "sec", n: 5 });
    expect(ageParts(59_999)).toEqual({ unit: "sec", n: 59 });
    expect(ageParts(60_000)).toEqual({ unit: "min", n: 1 });
    expect(ageParts(3_600_000)).toEqual({ unit: "hour", n: 1 });
    expect(ageParts(86_400_000 * 3)).toEqual({ unit: "day", n: 3 });
    expect(ageParts(-5000)).toEqual({ unit: "now", n: 0 });
  });
});

describe("inactive tokens (Binance 24h statistics only)", () => {
  it("flags zero volume and zero trades, and nothing else", () => {
    expect(inactiveReason(0, 12, true)).toBe("no-volume");
    expect(inactiveReason(500, 0, true)).toBe("no-trades");
    expect(inactiveReason(0, 0, true)).toBe("no-volume");
    expect(inactiveReason(500, 12, true)).toBeNull();
    expect(inactiveReason(0.0001, 1, true)).toBeNull();
  });
  it("never treats unknown numbers as zero, and a token with no price is a different state", () => {
    expect(inactiveReason(null, undefined, true)).toBeNull();
    expect(inactiveReason(null, null, true)).toBeNull();
    expect(inactiveReason(Number.NaN, Number.NaN, true)).toBeNull();
    expect(inactiveReason(0, 0, false)).toBeNull();
  });
});

describe("US session approximation (America/New_York, Mon-Fri 09:30-16:00)", () => {
  const at = (iso: string) => usSession(Date.parse(iso));
  it("handles the open and close boundaries in winter (EST, UTC-5)", () => {
    expect(at("2026-12-07T14:29:00Z")).toMatchObject({ inRegularHours: false, etTime: "09:29" });
    expect(at("2026-12-07T14:30:00Z")).toMatchObject({ inRegularHours: true, etTime: "09:30" });
    expect(at("2026-12-07T20:59:00Z")).toMatchObject({ inRegularHours: true, etTime: "15:59" });
    expect(at("2026-12-07T21:00:00Z")).toMatchObject({ inRegularHours: false, etTime: "16:00" });
  });
  it("follows daylight saving in summer (EDT, UTC-4)", () => {
    expect(at("2026-07-06T13:29:00Z")).toMatchObject({ inRegularHours: false, etTime: "09:29" });
    expect(at("2026-07-06T13:30:00Z")).toMatchObject({ inRegularHours: true, etTime: "09:30" });
    expect(at("2026-07-06T19:59:00Z")).toMatchObject({ inRegularHours: true });
    expect(at("2026-07-06T20:00:00Z")).toMatchObject({ inRegularHours: false });
  });
  it("is never inside the session on a weekend, and uses New York's date, not UTC's", () => {
    expect(at("2026-12-05T15:00:00Z")).toMatchObject({ inRegularHours: false, weekend: true }); // Saturday
    expect(at("2026-12-06T15:00:00Z")).toMatchObject({ inRegularHours: false, weekend: true }); // Sunday
    expect(at("2026-12-04T20:59:00Z")).toMatchObject({ inRegularHours: true, weekend: false }); // Friday 15:59 ET
    expect(at("2026-12-05T01:00:00Z")).toMatchObject({ weekend: false, etTime: "20:00" }); // still Friday evening in New York
    expect(at("2026-12-07T04:30:00Z")).toMatchObject({ weekend: true, inRegularHours: false }); // Sunday 23:30 ET
    expect(at("2026-12-07T05:00:00Z")).toMatchObject({ weekend: false, etTime: "00:00" }); // Monday 00:00 ET, formatted as 00 not 24
  });
  it("does not know about holidays or early closes (and says so): it is a hint, not a status", () => {
    expect(at("2026-12-25T15:00:00Z").inRegularHours).toBe(true); // Christmas Day: a regular-hours hint, by design
    for (const d of [bstocksEn, bstocksAr, bstocksFr]) expect(lookup(d, "status.sessionNote")).toMatch(/\S/);
    expect(bstocksEn.status).toBeTruthy();
  });
});

describe("copy", () => {
  const FLAT = (d: Dict, p = ""): string[] => Object.entries(d).flatMap(([k, v]) => (typeof v === "string" ? [p + k] : FLAT(v, `${p}${k}.`))).sort();
  it("has the same status keys, with the same placeholders, in English, Arabic and French", () => {
    const en = FLAT(bstocksEn.status as Dict);
    expect(en.length).toBeGreaterThan(18);
    expect(FLAT(bstocksAr.status as Dict)).toEqual(en);
    expect(FLAT(bstocksFr.status as Dict)).toEqual(en);
    const ph = (s: unknown) => (String(s).match(/\{[a-z]+\}/g) ?? []).sort().join();
    for (const k of en) { expect(ph(lookup(bstocksAr.status as Dict, k)), k).toBe(ph(lookup(bstocksEn.status as Dict, k))); expect(ph(lookup(bstocksFr.status as Dict, k)), k).toBe(ph(lookup(bstocksEn.status as Dict, k))); }
  });
  it("never claims an authoritative market status", () => {
    const all = (d: Dict) => ["sessionTitle", "sessionIn", "sessionOut", "sessionNote", "inactive"].map((k) => lookup(d.status as Dict, k)).join(" ");
    expect(all(bstocksEn)).not.toMatch(/market (is )?(now )?(open|closed)|markets? (are )?(open|closed)|\bclosed\b/i);
    expect(all(bstocksAr)).not.toMatch(/السوق (مفتوح|مغلق)|مغلق/);
    expect(all(bstocksFr)).not.toMatch(/march[ée] (est )?(ouvert|ferm[ée])|ferm[ée]/i);
    expect(bstocksEn.status && lookup(bstocksEn, "status.sessionNote")).toMatch(/not an official market status/);
    expect(lookup(bstocksEn, "status.sessionNote")).toMatch(/may still trade outside regular US market hours/);
  });
});

describe("status bar in three languages", () => {
  const dicts = { en: bstocksEn, ar: bstocksAr, fr: bstocksFr } as const;
  const bar = (lang: keyof typeof dicts, over: Partial<Parameters<typeof StatusBar>[0]> = {}) =>
    renderToStaticMarkup(createElement(StatusBar, {
      t: (k: string) => String(lookup(dicts[lang], k.replace(/^bstocks\./, "")) ?? `MISSING:${k}`),
      now: NOW, conn: "live", price: { at: NOW - 7000, level: "fresh" }, list: { at: NOW - 12 * 60_000, level: "fresh" },
      session: usSession(Date.parse("2026-12-07T15:07:00Z")), inactiveCount: 0, ...over,
    }));
  it("renders every state in every language with no missing text", () => {
    for (const lang of ["en", "ar", "fr"] as const) for (const conn of ["live", "reconnecting", "no-updates", "offline"] as const) {
      const h = bar(lang, { conn });
      expect(h).not.toContain("MISSING:");
      expect(h).toContain(`data-conn="${conn}"`);
      expect(h).toContain(String(lookup(dicts[lang], `status.conn.${conn === "no-updates" ? "noUpdates" : conn}`)));
      expect(h).toContain("data-session=\"in\"");
      expect(h).toContain("data-prices=\"fresh\""); expect(h).toContain("data-list=\"fresh\"");
    }
  });
  it("keeps the time left-to-right inside Arabic text, and puts the ages in isolated spans", () => {
    const h = bar("ar");
    expect(h).toMatch(/<bdi dir="ltr" class="font-data">10:07<\/bdi>/);
    expect(h).toMatch(/<bdi>منذ 7 ث<\/bdi>/);
    expect(h).toMatch(/<bdi>منذ 12 د<\/bdi>/);
  });
  it("shows a reconnecting or offline warning only when the connection is not live, and a delayed warning for stale prices alone", () => {
    expect(bar("en")).not.toContain("data-warning");
    expect(bar("en", { conn: "reconnecting" })).toContain(bstocksEn.status && String(lookup(bstocksEn, "status.connReconnecting")));
    expect(bar("en", { conn: "offline" })).toContain(String(lookup(bstocksEn, "status.connOffline")));
    for (const lang of ["en", "ar", "fr"] as const) expect(bar(lang, { conn: "no-updates" })).toContain(String(lookup(dicts[lang], "status.connNoUpdates")).replace(/'/g, "&#x27;"));
    expect(bar("en", { price: { at: NOW - 40_000, level: "delayed" } })).toContain(String(lookup(bstocksEn, "status.priceDelayed")));
  });
  it("keeps prices, list and inactive tokens as separate items, and a quiet market adds no warning", () => {
    const h = bar("fr", { inactiveCount: 2, list: { at: NOW - 3 * 3_600_000, level: "old" } });
    expect(h).toContain("data-inactive-count"); expect(h).toContain("2 sans trade en 24 h");
    expect(h).toContain("data-warning=\"list-old\""); expect(h).not.toContain("data-warning=\"prices\"");
    const out = bar("en", { session: usSession(Date.parse("2026-12-06T15:00:00Z")) }); // Sunday: outside regular hours
    expect(out).toContain("data-session=\"out\""); expect(out).not.toContain("data-warning"); expect(out).toContain('data-conn="live"');
    expect(bar("en", { price: { at: null, level: "unknown" }, list: { at: null, level: "unknown" } })).toContain(String(lookup(bstocksEn, "status.pricesWaiting")));
  });
  it("shows an inactive-token count only when there are some", () => {
    expect(bar("en")).not.toContain("data-inactive-count");
  });
});

describe("shared stream and consumers", () => {
  const stream = readFileSync("lib/binanceStream.ts", "utf8");
  const hooks = readFileSync("lib/useLiveTickers.ts", "utf8");
  const radar = readFileSync("components/radar/BStocksRadar.tsx", "utf8");
  it("still opens exactly one WebSocket, and nothing else opens one", () => {
    expect((stream.match(/new WebSocket\(/g) ?? []).length).toBe(1);
    for (const src of [hooks, radar, readFileSync("lib/bstocksFreshness.ts", "utf8")]) expect(src).not.toMatch(/new WebSocket|WebSocket\(/);
  });
  it("keeps the existing exports and the useLiveTickers hook as before", () => {
    for (const n of ["subscribe", "getCachedTickers"]) expect(stream).toContain(`export function ${n}`);
    expect(hooks).toContain("export function useLiveTickers(): Record<string, Ticker24h>");
    expect(hooks).toContain("return subscribe((next) => setTickers({ ...next }));");
    expect(stream).toContain("cache[t.s] = {\n      symbol: t.s,\n      lastPrice: t.c,\n      priceChangePercent: t.P,\n      highPrice: t.h,\n      lowPrice: t.l,\n      quoteVolume: t.q,\n    };");
  });
  it("is limited to Stages 1-3: chart links, filters and sorting only (no watchlist, trade-plan, risk or analyzer features, and the crypto exclusion list is untouched", () => {
    expect(radar).not.toMatch(/StarButton|useWatchlist|\/trade-plan|\/risk|\/analyzer|filterBStocks/);
    expect(radar.match(/\/charts/g) ?? []).toHaveLength(1); // only the fallback beside bstockChartHref; every real chart URL is built there
    expect(readFileSync("lib/radarUniverse.ts", "utf8")).toContain('"CBRSB", "COINB", "DRAMB", "GLWB"');
    expect(radar).toContain("sortBStocks(searchBStocks(applyBStockFilter(rows, filter, inactive, threshold), query), sortKey, sortDir)"); // same search and sort as before
  });
  it("does not change the server loader or the API route", () => {
    const route = readFileSync("app/api/bstocks/route.ts", "utf8");
    expect(route).toContain("export async function GET");
    expect(radar).toContain('fetch("/api/bstocks", { cache: "no-store" })');
  });
});
