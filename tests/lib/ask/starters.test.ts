import { afterEach, describe, expect, it, vi } from "vitest";

import { buildStarterPool, FALLBACK_STARTERS, isAskable, pickStarters, starterLicence, starterPlainText, type StarterFirm } from "@/lib/ask/starters";
import type { EconomicEventItem } from "@/lib/markets/economic-calendar";

const NOW = Date.parse("2026-12-10T12:00:00Z");
const event = (over: Partial<EconomicEventItem>): EconomicEventItem => ({
  id: "1", timeUtc: "2026-12-10T13:30:00Z", timeLabel: "", country: "US", currency: "USD",
  event: "Consumer Price Index (YoY)", impact: "high", forecast: null, previous: null, actual: null, ...over,
});
const pool = (events: EconomicEventItem[], over = {}) =>
  buildStarterPool({ countryName: "United Kingdom", events, quotes: {}, brokers: [], propFirms: [], now: NOW, ...over });
const eventTexts = (events: EconomicEventItem[]) => pool(events).filter((s) => s.category === "event").map((s) => starterPlainText(s.text));

describe("starter questions", () => {
  afterEach(() => vi.useRealTimers());

  it("previews a release, drops it at release time, and only speaks of a result once it is in", () => {
    expect(eventTexts([event({})])).toEqual(["How could US inflation data affect the dollar?"]);
    const released = "2026-12-10T11:30:00Z";
    expect(eventTexts([event({ timeUtc: released })])).toEqual([]);
    expect(eventTexts([event({ timeUtc: released, actual: "3.1" })])).toEqual(["What does the new US inflation figure mean for gold?"]);
    expect(eventTexts([event({ timeUtc: "2026-12-10T05:30:00Z", actual: "3.1" })])).toEqual([]);
  });

  it("puts a high-impact release within 24 hours first and skips speeches and low impact", () => {
    const events = [
      event({ event: "Retail Sales (MoM)", impact: "medium", timeUtc: "2026-12-10T12:30:00Z" }),
      event({ country: "GB", event: "BoE Interest Rate Decision" }),
      event({ event: "Fed Chair Speech" }),
      event({ event: "Jobless Claims", impact: "low" }),
    ];
    expect(eventTexts(events)).toEqual(["How could the UK interest rate decision affect the pound?", "How could US retail sales affect the dollar?"]);
  });

  it("says a broker is regulated somewhere only where our record covers it", () => {
    const texts = (brokers: StarterFirm[]) => pool([], { brokers }).filter((s) => s.category === "broker").map((s) => starterPlainText(s.text));
    const ig: StarterFirm = { name: "IG", licence: "local" };
    expect(texts([ig, { name: "XM", licence: null }, { name: "eToro", licence: "eu" }])).toEqual(["Is IG regulated in the UK?", "Is XM a safe broker?", "Is eToro regulated in the EU?"]);
    // Enough licensed names: the others are dropped. A home name never appears abroad.
    expect(texts([ig, { name: "XTB", licence: "local" }, { name: "HFM", licence: "local" }, { name: "XM", licence: null }])).toHaveLength(3);
    expect(texts([{ name: "Zerodha", licence: null }, { name: "Consorsbank", licence: "eu" }])).toEqual([]);
  });

  it("trusts only a numbered licence, and not an EU company's old UK one", () => {
    const row = (fit: string, licences: string | null) => ({ fit, licences });
    expect(starterLicence("GB", row("LOCAL LICENCE VERIFIED", "FCA:195355 (IG Markets Limited)"))).toBe("local");
    expect(starterLicence("GB", row("LOCAL LICENCE VERIFIED", "FCA:504072 (AVA Trade EU Limited)"))).toBeNull();
    // Singapore's register has no licence numbers; elsewhere a missing number means we can't point to one.
    expect(starterLicence("SG", row("LOCAL LICENCE VERIFIED", "MAS:n/a (DBS)"))).toBe("local");
    expect(starterLicence("BR", row("LOCAL LICENCE VERIFIED", "FINRA:n/a (X)"))).toBeNull();
    expect(starterLicence("IT", row("EEA PASSPORT POSSIBLE", "CYSEC:109/10 (Etoro (Europe) Ltd)"))).toBe("eu");
    expect(starterLicence("IT", undefined)).toBeNull();
  });

  it("asks who may join only when we hold the firm's own country list", () => {
    const texts = pool([], { propFirms: [{ name: "FTMO", accessKnown: true }, { name: "Blue Guardian", accessKnown: false }] }).filter((s) => s.category === "propfirm").map((s) => starterPlainText(s.text));
    expect(texts).toEqual(["Can traders in the UK join FTMO?", "Is Blue Guardian a legit prop firm?"]);
  });

  it("leaves out firms we can't answer about or that don't serve the country", () => {
    expect(isAskable("VERIFIED", "LOCAL LICENCE VERIFIED")).toBe(true);
    expect(isAskable("CAUTION", undefined)).toBe(true);
    expect(isAskable("VERIFIED", "NOT AVAILABLE")).toBe(false);
    expect(isAskable("INSUFFICIENT DATA", undefined)).toBe(false);
    expect(isAskable(null, undefined)).toBe(false);
  });

  it("picks six different topics, avoids the last visit's, and replaces only what expired", () => {
    vi.useFakeTimers({ now: NOW });
    const full = pool([event({})], {
      quotes: { "XAU/USD": { percent_change: 3, is_market_open: true }, "EUR/USD": {}, "GBP/USD": {}, "BTC/USD": {}, Nasdaq: {} },
      brokers: ["IG", "XM", "XTB"].map((name) => ({ name, licence: null })),
      propFirms: ["FTMO", "The5ers"].map((name) => ({ name, licence: null })),
    });
    const first = pickStarters(full, [], false).map((s) => s.id);
    expect(new Set(first).size).toBe(6);
    expect(first[0]).toContain("event:US");
    expect(first.filter((id) => id.startsWith("asset:gold"))).toHaveLength(1);

    const next = pickStarters(full, first, false).map((s) => s.id);
    expect(next.filter((id) => !first.includes(id)).length).toBeGreaterThanOrEqual(3);

    vi.setSystemTime(Date.parse("2026-12-10T13:31:00Z"));
    const kept = pickStarters(full, first, true).map((s) => s.id);
    expect(kept.slice(1)).toEqual(first.slice(1));
    expect(kept[0]).not.toBe(first[0]);
    expect(kept).toHaveLength(6);
  });

  it("asks about confirmed news for 12 hours, and only once when the calendar has the result too", () => {
    const story = { key: "US:inflation-data", text: "What does the new **US PCE inflation** figure mean for **gold**?", title: "", publishedAt: "2026-12-10T11:30:00Z" };
    const news = (items: EconomicEventItem[], now = NOW) => pool(items, { news: [story], now }).filter((s) => s.category === "news");
    expect(news([])).toHaveLength(1);
    expect(news([], NOW + 12 * 3_600_000)).toHaveLength(0);
    expect(news([event({ timeUtc: "2026-12-10T11:30:00Z", actual: "3.1" })])).toHaveLength(0);
    expect(pickStarters(pool([event({})], { news: [story], now: Date.now() }).concat({ id: "news:x", category: "news", text: "News?" }), [], false).some((s) => s.category === "news")).toBe(true);
  });

  it("still fills the row from general questions when there is no data", () => {
    expect(pickStarters(FALLBACK_STARTERS, [], false)).toHaveLength(6);
  });
});
