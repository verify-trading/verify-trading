import { afterEach, describe, expect, it, vi } from "vitest";

import { fetchOfficialNews } from "@/lib/markets/official-news";
import { MAX_RESULT_FETCHES_PER_MONTH, needsResultFetch, takeResultFetch } from "@/lib/markets/release-results";
import type { EconomicEventItem } from "@/lib/markets/economic-calendar";

const NOW = Date.parse("2026-12-17T14:00:00Z");
const item = (title: string, date: string) => `<item><title><![CDATA[${title}]]></title><pubDate>${date}</pubDate></item>`;
const feeds = (byHost: Record<string, string | number>) =>
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    const body = Object.entries(byHost).find(([host]) => url.includes(host))?.[1] ?? "";
    return typeof body === "number" ? new Response("", { status: body }) : new Response(`<rss version="2.0">${body}</rss>`);
  }));

describe("official news", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("keeps recognised, recent stories and ignores the rest", async () => {
    feeds({
      bankofengland: item("Bank Rate maintained at 4% - December 2026 Monetary Policy Summary and Minutes", "Thu, 17 Dec 2026 12:00:00 Z") + item("Index-linked Treasury Stock", "Thu, 17 Dec 2026 12:00:00 Z"),
      "ecb.europa": item("Monetary policy decisions", "Thu, 17 Dec 2026 14:15:00 +0100"),
      "bea.gov": item("Personal Income and Outlays, November 2026", "Wed, 16 Dec 2026 08:30:00 EST"),
      "ons.gov": item("Consumer price inflation, UK: December 2026", "Wed, 20 Jan 2027 07:00:00 +0000"),
    });
    const { bySource, failed } = await fetchOfficialNews(null, NOW);
    expect(Object.values(bySource).flat().map((s) => s.key).sort()).toEqual(["EU:interest-rate-decision", "GB:interest-rate-decision"]);
    expect(failed).toEqual([]);
  });

  it("drops a withdrawn story, but keeps it when the feed merely failed", async () => {
    const story = { key: "GB:interest-rate-decision", text: "t", title: "t", publishedAt: "2026-12-17T12:00:00Z" };
    const previous = { bySource: { boe: [story] } };
    feeds({});
    expect((await fetchOfficialNews(previous, NOW)).bySource.boe).toEqual([]);
    feeds({ bankofengland: 403 });
    const failed = await fetchOfficialNews(previous, NOW);
    expect(failed.bySource.boe).toEqual([story]);
    expect(failed.failed).toEqual(["boe"]);
  });
});

describe("fetching results after a release", () => {
  const at = Date.parse("2026-12-10T13:30:00Z");
  const event = { timeUtc: "2026-12-10T13:30:00Z", country: "US", event: "Consumer Price Index (YoY)", impact: "high", actual: null } as EconomicEventItem;
  const minutes = (n: number) => at + n * 60_000;
  const iso = (n: number) => new Date(minutes(n)).toISOString();

  it("tries soon after the release, once more later, then stops", () => {
    expect(needsResultFetch([event], iso(-800), minutes(2))).toBe(false);
    expect(needsResultFetch([event], iso(-800), minutes(30))).toBe(true);
    expect(needsResultFetch([event], iso(30), minutes(60))).toBe(false);
    expect(needsResultFetch([event], iso(30), minutes(90))).toBe(true);
    expect(needsResultFetch([event], iso(90), minutes(300))).toBe(false);
    expect(needsResultFetch([event], iso(-800), minutes(400))).toBe(false);
  });

  it("skips releases we already have, small ones and speeches", () => {
    for (const over of [{ actual: "3.1" }, { impact: "medium" }, { event: "Fed Chair Speech" }, { country: "NZ" }]) {
      expect(needsResultFetch([{ ...event, ...over } as EconomicEventItem], iso(-800), minutes(30))).toBe(false);
    }
  });

  it("never passes the monthly allowance, and starts again next month", () => {
    const used = { month: "2026-12", count: MAX_RESULT_FETCHES_PER_MONTH };
    expect(takeResultFetch(used, at)).toBeNull();
    expect(takeResultFetch(used, Date.parse("2027-01-02T00:00:00Z"))).toEqual({ month: "2027-01", count: 1 });
  });
});
