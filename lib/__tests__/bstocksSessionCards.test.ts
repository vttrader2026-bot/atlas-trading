import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { readFileSync } from "node:fs";
import { StatusBar } from "@/components/radar/BStocksRadar";
import { connectionState, listFreshness, priceFreshness, usSession, zoneOffsetMinutes, type ConnectionState } from "@/lib/bstocksFreshness";
import { bstocksEn } from "@/lib/i18n/parts/bstocks.en";
import { bstocksAr } from "@/lib/i18n/parts/bstocks.ar";
import { bstocksFr } from "@/lib/i18n/parts/bstocks.fr";
import { lookup } from "@/lib/i18n/loader";
import type { Dict } from "@/lib/i18n/types";

const at = (iso: string) => usSession(Date.parse(iso));
const dicts = { en: bstocksEn, ar: bstocksAr, fr: bstocksFr } as const;
const tOf = (l: keyof typeof dicts) => (k: string) => String(lookup(dicts[l], k.replace(/^bstocks\./, "")) ?? `MISSING:${k}`);
const NOW = Date.parse("2026-12-07T15:07:00Z"); // Monday 10:07 New York (EST), 15:07 Nouakchott
const bar = (l: keyof typeof dicts, over: Record<string, unknown> = {}) =>
  renderToStaticMarkup(createElement(StatusBar, {
    t: tOf(l), now: NOW, conn: "live" as ConnectionState, price: { at: NOW - 3000, level: "fresh" }, list: { at: NOW - 600_000, level: "fresh" },
    session: usSession(NOW), inactiveCount: 0, ...over,
  } as never));

describe("time zones and the New York / Nouakchott difference", () => {
  it("Nouakchott is on GMT all year; New York is UTC-5 in winter and UTC-4 in summer", () => {
    expect(zoneOffsetMinutes("Africa/Nouakchott", Date.parse("2026-01-15T12:00:00Z"))).toBe(0);
    expect(zoneOffsetMinutes("Africa/Nouakchott", Date.parse("2026-07-15T12:00:00Z"))).toBe(0);
    expect(zoneOffsetMinutes("America/New_York", Date.parse("2026-01-15T12:00:00Z"))).toBe(-300);
    expect(zoneOffsetMinutes("America/New_York", Date.parse("2026-07-15T12:00:00Z"))).toBe(-240);
  });
  it("the difference is 5 h in winter and 4 h in U.S. daylight saving time, and the hours convert with it", () => {
    expect(at("2026-12-07T15:07:00Z")).toMatchObject({ etAbbr: "EST", etTime: "10:07", nouakchottTime: "15:07", aheadHours: 5, openNouakchott: "14:30", closeNouakchott: "21:00" });
    expect(at("2026-07-08T15:07:00Z")).toMatchObject({ etAbbr: "EDT", etTime: "11:07", nouakchottTime: "15:07", aheadHours: 4, openNouakchott: "13:30", closeNouakchott: "20:00" });
  });
  it("follows the 2026 U.S. changeovers (clocks forward 8 March, back 1 November)", () => {
    expect(at("2026-03-06T15:00:00Z").aheadHours).toBe(5); // Friday before
    expect(at("2026-03-09T15:00:00Z").aheadHours).toBe(4); // Monday after
    expect(at("2026-10-30T15:00:00Z").aheadHours).toBe(4); // Friday before
    expect(at("2026-11-02T15:00:00Z").aheadHours).toBe(5); // Monday after
    expect(at("2026-03-09T13:29:00Z").state).toBe("outside"); // 09:29 EDT
    expect(at("2026-03-09T13:30:00Z").state).toBe("open"); // 09:30 EDT
    expect(at("2026-11-02T14:29:00Z").state).toBe("outside"); // 09:29 EST
    expect(at("2026-11-02T14:30:00Z").state).toBe("open"); // 09:30 EST
  });
  it("Open / Outside regular hours / Closed", () => {
    expect(at("2026-12-07T15:00:00Z").state).toBe("open");
    expect(at("2026-12-07T21:00:00Z").state).toBe("outside"); // 16:00 ET sharp
    expect(at("2026-12-07T12:00:00Z").state).toBe("outside"); // 07:00 ET
    expect(at("2026-12-05T15:00:00Z").state).toBe("closed"); // Saturday
    expect(at("2026-12-06T15:00:00Z").state).toBe("closed"); // Sunday
    expect(at("2026-12-07T15:00:00Z")).toMatchObject({ inRegularHours: true, weekend: false });
  });
});

describe("session card", () => {
  for (const l of ["en", "ar", "fr"] as const) {
    it(`${l}: shows both cities, hours in both zones, the difference and the approximate-hours disclaimer`, () => {
      const h = bar(l);
      for (const s of ["10:07", "15:07", "09:30 – 16:00", "14:30 – 21:00", "EST"]) expect(h).toContain(s);
      expect(h).toContain(lookup(dicts[l], "status.cityNy")); expect(h).toContain(lookup(dicts[l], "status.cityNkc"));
      expect(h).toContain(lookup(dicts[l], "status.sessionOpen")); expect(h).toContain('data-session-state="open"');
      expect(h).toMatch(/data-session-diff="5"/);
      expect(h).toContain(String(lookup(dicts[l], "status.sessionNote")).slice(0, 25));
    });
  }
  it("states: outside regular hours and closed (weekend), each with its own label", () => {
    const out = bar("en", { session: at("2026-12-07T22:00:00Z") });
    expect(out).toContain('data-session-state="outside"'); expect(out).toContain("Outside regular hours");
    const closed = bar("en", { session: at("2026-12-06T15:00:00Z") });
    expect(closed).toContain('data-session-state="closed"'); expect(closed).toContain(">Closed<"); expect(closed).toContain("Weekend");
  });
  it("summer card shows the 4 h difference and the shifted hours", () => {
    const h = bar("en", { session: at("2026-07-08T15:07:00Z") });
    expect(h).toContain('data-session-diff="4"'); expect(h).toContain("13:30 – 20:00");
  });
  it("keeps the original disclaimer: approximate, holidays and early closes not included, not an official status", () => {
    expect(lookup(bstocksEn, "status.sessionNote")).toMatch(/holidays and early closes are not included/);
    expect(lookup(bstocksEn, "status.sessionNote")).toMatch(/not an official market status/);
    expect(lookup(bstocksAr, "status.sessionNote")).toContain("العطل الرسمية"); expect(lookup(bstocksFr, "status.sessionNote")).toContain("jours fériés");
  });
});

describe("price feed and list freshness are separate and honest", () => {
  const base = { socket: "open", attempt: 0, everOpened: true, openedAt: NOW - 60_000, lastMessageAt: NOW - 2000, lastRestAt: 0 };
  it("shows Live only when the feed is live", () => {
    const states: [Record<string, unknown>, boolean, ConnectionState][] = [
      [base, true, "live"],
      [{ ...base, lastMessageAt: NOW - 30_000 }, true, "no-updates"],
      [{ ...base, socket: "closed", attempt: 2 }, true, "reconnecting"],
      [{ ...base, socket: "closed", attempt: 6 }, true, "offline"],
      [base, false, "offline"],
    ];
    for (const [s, online, want] of states) {
      const conn = connectionState(s as never, NOW, online);
      expect(conn).toBe(want);
      const h = bar("en", { conn });
      expect(h.includes(">Live<")).toBe(want === "live");
      expect(h).toContain(`data-conn="${want}"`);
      if (want !== "live") expect(h).toContain('data-warning="prices"');
    }
  });
  it("a connection problem never changes the list card, and an old list never changes the feed card", () => {
    const feedDown = bar("en", { conn: "offline", price: priceFreshness({ lastMessageAt: NOW - 120_000, lastRestAt: 0 }, NOW) });
    expect(feedDown).toContain('data-list="fresh"'); expect(feedDown).toContain("Up to date");
    const oldList = bar("en", { list: listFreshness(NOW - 3 * 3600_000, false, NOW) });
    expect(oldList).toContain('data-list="old"'); expect(oldList).toContain('data-conn="live"'); expect(oldList).toContain(">Live<");
    const stale = bar("en", { list: listFreshness(NOW - 1000, true, NOW) });
    expect(stale).toContain('data-list="stale"'); expect(stale).toContain("Showing the last known list");
    expect(bar("en", { list: listFreshness(null, false, NOW) })).toContain("Update time unknown");
  });
  it("the three cards, responsive grid and 24h inactive count", () => {
    const h = bar("en", { inactiveCount: 3 });
    expect(h.match(/<section/g)).toHaveLength(3);
    expect(h).toContain("grid-cols-2"); expect(h).toContain("lg:grid-cols-3"); expect(h).toContain("data-inactive-count");
    expect(h).toContain("Price feed"); expect(h).toContain("bStocks list"); expect(h).toContain("U.S. market session");
  });
  it("Arabic and French: times stay left-to-right in isolated spans", () => {
    for (const l of ["ar", "fr"] as const) expect(bar(l)).toMatch(/<bdi dir="ltr" class="font-data">10:07<\/bdi>/);
  });
});

describe("About bStocks notice and copy parity", () => {
  const FLAT = (d: Dict, p = ""): string[] => Object.entries(d).flatMap(([k, v]) => (typeof v === "string" ? [p + k] : FLAT(v, `${p}${k}.`))).sort();
  it("is shorter than before but keeps ownership, eligibility, market-data-only and no-advice information", () => {
    const en = String(lookup(bstocksEn, "notice")); expect(en.length).toBeLessThan(330);
    expect(en).toMatch(/tokenized securities issued by a Binance group company/); expect(en).toMatch(/not shares/); expect(en).toMatch(/no direct ownership/);
    expect(en).toMatch(/eligibility rules/); expect(en).toMatch(/may not be offered in your country/); expect(en).toMatch(/market data only/); expect(en).toMatch(/no trading or investment advice/);
    const ar = String(lookup(bstocksAr, "notice")); expect(ar).toContain("ليست أسهمًا"); expect(ar).toContain("الأهلية"); expect(ar).toContain("بيانات السوق فقط"); expect(ar).toContain("نصيحة استثمارية");
    const fr = String(lookup(bstocksFr, "notice")); expect(fr).toContain("ne donnent pas la propriété directe"); expect(fr).toContain("éligibilité"); expect(fr).toContain("données de marché"); expect(fr).toContain("conseil en investissement");
  });
  it("the three languages have the same keys and placeholders", () => {
    expect(FLAT(bstocksAr)).toEqual(FLAT(bstocksEn)); expect(FLAT(bstocksFr)).toEqual(FLAT(bstocksEn));
    const ph = (s: unknown) => (String(s).match(/\{[a-z]+\}/g) ?? []).sort().join();
    for (const k of FLAT(bstocksEn)) { expect(ph(lookup(bstocksAr, k)), k).toBe(ph(lookup(bstocksEn, k))); expect(ph(lookup(bstocksFr, k)), k).toBe(ph(lookup(bstocksEn, k))); }
  });
  it("price streaming and list fetching code are untouched", () => {
    const radar = readFileSync("components/radar/BStocksRadar.tsx", "utf8");
    for (const f of ["connectionState(live.status", "priceFreshness(live.status", "listFreshness(load.updatedAt"]) expect(radar).toContain(f);
  });
});
