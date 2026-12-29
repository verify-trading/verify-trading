import { describe, expect, it, vi } from "vitest";

import { createAskTools } from "@/lib/ask/service/tools";
import type { EconomicCalendarSnapshot } from "@/lib/markets/economic-calendar";

const economicCalendarSnapshot: EconomicCalendarSnapshot = {
  updatedAt: "2026-05-08T06:00:00.000Z",
  from: "2026-05-07",
  to: "2026-05-16",
  countries: ["US", "GB", "DE"],
  dayLabel: "Upcoming events",
  items: [
    {
      id: "us-nfp",
      timeUtc: "2026-05-08T13:30:00.000Z",
      timeLabel: "13:30 UTC",
      country: "US",
      currency: "USD",
      event: "Nonfarm Payrolls",
      impact: "high",
      forecast: "180K",
      previous: "165K",
      actual: null,
    },
    {
      id: "us-cpi",
      timeUtc: "2026-05-08T15:00:00.000Z",
      timeLabel: "15:00 UTC",
      country: "US",
      currency: "USD",
      event: "Consumer Price Index",
      impact: "high",
      forecast: "3.1%",
      previous: "3.0%",
      actual: "3.4%",
    },
    {
      id: "gb-gdp",
      timeUtc: "2026-05-09T09:30:00.000Z",
      timeLabel: "09:30 UTC",
      country: "GB",
      currency: "GBP",
      event: "GDP m/m",
      impact: "medium",
      forecast: "0.2%",
      previous: "0.1%",
      actual: null,
    },
  ],
};

type NewsSearchToolResult = {
  query: string;
  note?: string;
  articles: Array<{
    title: string;
    source: string;
    description?: string | null;
  }>;
};

type CalendarToolResult = {
  totalMatched: number;
  events: Array<Record<string, unknown>>;
  nextHighImpactEvent: Record<string, unknown> | null;
};

function createDeferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });

  return { promise, resolve };
}

describe("createAskTools", () => {
  it("uses the live quote when margin price is missing", async () => {
    const tools = createAskTools({
      getMarketQuoteImpl: vi.fn().mockResolvedValue({
        asset: "EUR/USD",
        symbol: "EUR/USD",
        price: 1.15,
        changePercent: 0.1,
        direction: "up",
        isMarketOpen: true,
      }),
    });

    const result = await tools.calculate_margin_required.execute?.(
      {
        pair: "EUR/USD",
        lotSize: 1,
        contractSize: 100_000,
        leverage: 30,
        accountCurrency: "USD",
      },
      {} as never,
    );

    expect(result).toEqual({
      card: {
        type: "insight",
        headline: "Margin Needed",
        body: "1 lot on EUR/USD needs USD 3833.33 margin.",
        verdict: "Check free margin before you open the trade.",
      },
    });
  });

  it("uses the live pair price when position sizing needs a base-currency conversion", async () => {
    const getMarketQuoteImpl = vi.fn().mockResolvedValue({
      asset: "GBP/USD",
      symbol: "GBP/USD",
      price: 1.294,
      changePercent: 0.1,
      direction: "up",
      isMarketOpen: true,
    });
    const tools = createAskTools({ getMarketQuoteImpl });

    const result = await tools.calculate_position_size.execute?.(
      {
        accountSize: 7500,
        riskPercent: 0.75,
        stopLossPips: 28,
        pair: "GBP/USD",
        accountCurrency: "GBP",
      },
      {} as never,
    );

    expect(getMarketQuoteImpl).toHaveBeenCalledWith("GBP/USD");
    expect(result).toEqual({
      card: {
        type: "calc",
        lots: "0.26",
        risk_amount: "£56.25",
        account: "£7,500.00",
        risk_pct: "0.75%",
        sl_pips: "28",
        verdict: "Size down first. Protect the downside before chasing the upside.",
      },
    });
  });

  it("uses a live conversion pair when position sizing needs a third-currency conversion", async () => {
    const getMarketQuoteImpl = vi.fn().mockResolvedValue({
      asset: "USD/GBP",
      symbol: "USD/GBP",
      price: 0.8,
      changePercent: 0.1,
      direction: "up",
      isMarketOpen: true,
    });
    const tools = createAskTools({ getMarketQuoteImpl });

    const result = await tools.calculate_position_size.execute?.(
      {
        accountSize: 10000,
        riskPercent: 1,
        stopLossPips: 20,
        pair: "EUR/USD",
        accountCurrency: "GBP",
      },
      {} as never,
    );

    expect(getMarketQuoteImpl).toHaveBeenCalledWith("USD/GBP");
    expect(result).toEqual({
      card: {
        type: "calc",
        lots: "0.63",
        risk_amount: "£100.00",
        account: "£10,000.00",
        risk_pct: "1%",
        sl_pips: "20",
        verdict: "Size down first. Protect the downside before chasing the upside.",
      },
    });
  });

  it("uses the inverse live conversion pair when the direct conversion pair is unavailable", async () => {
    const getMarketQuoteImpl = vi
      .fn()
      .mockRejectedValueOnce(new Error("No direct conversion"))
      .mockResolvedValueOnce({
        asset: "GBP/USD",
        symbol: "GBP/USD",
        price: 1.25,
        changePercent: 0.1,
        direction: "up",
        isMarketOpen: true,
      });
    const tools = createAskTools({ getMarketQuoteImpl });

    const result = await tools.calculate_position_size.execute?.(
      {
        accountSize: 10000,
        riskPercent: 1,
        stopLossPips: 20,
        pair: "EUR/USD",
        accountCurrency: "GBP",
      },
      {} as never,
    );

    expect(getMarketQuoteImpl).toHaveBeenNthCalledWith(1, "USD/GBP");
    expect(getMarketQuoteImpl).toHaveBeenNthCalledWith(2, "GBP/USD");
    expect(result).toEqual({
      card: {
        type: "calc",
        lots: "0.63",
        risk_amount: "£100.00",
        account: "£10,000.00",
        risk_pct: "1%",
        sl_pips: "20",
        verdict: "Size down first. Protect the downside before chasing the upside.",
      },
    });
  });

  it("returns structured coverage evidence (no card) when there is no match", async () => {
    const tools = createAskTools({
      lookupVerifiedEntityImpl: vi.fn().mockResolvedValue({
        found: false,
      }),
      getFcaStatusImpl: vi.fn().mockResolvedValue({ available: false }),
    });

    const result = await tools.verify_entity.execute?.(
      {
        name: "Unknown Alpha Broker",
      },
      {} as never,
    );

    // The tool hands the model facts, not a pre-written card: the queried name
    // plus any close candidates (none here). The model phrases the reply.
    expect(result).toEqual({
      coverage: {
        queriedName: "Unknown Alpha Broker",
        fromUrl: false,
        candidates: [],
      },
    });
  });

  it("normalizes URL inputs before entity lookup", async () => {
    const lookupVerifiedEntityImpl = vi.fn().mockResolvedValue({
      found: false,
    });
    const getFcaStatusImpl = vi.fn();
    const tools = createAskTools({
      lookupVerifiedEntityImpl,
      getFcaStatusImpl,
    });

    await tools.verify_entity.execute?.(
      {
        name: "https://tigerfunded.com/",
      },
      {} as never,
    );

    expect(lookupVerifiedEntityImpl).toHaveBeenCalledWith("tigerfunded");
    expect(getFcaStatusImpl).not.toHaveBeenCalled();
  });

  it("returns coverage evidence flagged fromUrl when a domain has no reviewed match", async () => {
    const tools = createAskTools({
      lookupVerifiedEntityImpl: vi.fn().mockResolvedValue({
        found: false,
      }),
      getFcaStatusImpl: vi.fn(),
    });

    const result = await tools.verify_entity.execute?.(
      {
        name: "https://tigerfunded.com/",
      },
      {} as never,
    );

    expect(result).toEqual({
      coverage: {
        queriedName: "Tiger Funded",
        fromUrl: true,
        candidates: [],
      },
    });
  });

  it("keeps prop firms out of the broker FCA path", async () => {
    const getFcaStatusImpl = vi.fn();
    const tools = createAskTools({
      getFcaStatusImpl,
      lookupVerifiedEntityImpl: vi.fn().mockResolvedValue({
        found: true,
        entity: {
          id: "ftmo",
          name: "FTMO",
          type: "propfirm",
          status: "legitimate",
          fcaRegistered: false,
          fcaReference: null,
          fcaWarning: false,
          trustScore: 9.1,
          notes: "Most trusted prop firm globally. Consistent payouts. Strong community reputation.",
          source: "verify.trading research",
          aliases: ["ftmo"],
        },
        propFirmCardHint: {
          name: "FTMO",
          score: "9.1",
          band: "Strongly Trusted",
          status: "LEGITIMATE",
          complaints: "Low",
          color: "green",
          notRated: false,
          closed: false,
          trustpilot: { rating: 4.8, count: 30000, date: null },
          founderNote: null,
        },
      }),
    });

    const result = await tools.verify_entity.execute?.(
      {
        name: "FTMO",
      },
      {} as never,
    );

    expect(getFcaStatusImpl).not.toHaveBeenCalled();
    // Not toEqual: the firm's own country list may come along (prop-firm-access.ts).
    expect(result).toMatchObject({
      card: {
        type: "broker",
        name: "FTMO",
        score: "9.1",
        status: "LEGITIMATE",
        fca: "No",
        complaints: "Low",
        verdict: "Most trusted prop firm globally. Consistent payouts. Strong community reputation.",
        color: "green",
      },
      uiMeta: {
        verificationKind: "propfirm",
        verificationSourceLabel: "Reviewed record",
        propFirm: {
          band: "Strongly Trusted",
          trustpilotRating: 4.8,
          trustpilotCount: 30000,
        },
      },
    });
  });

  it("uses the recent visible range for briefing levels", async () => {
    const tools = createAskTools({
      getMarketQuoteImpl: vi.fn().mockResolvedValue({
        asset: "GOLD / XAUUSD",
        symbol: "XAU/USD",
        price: 4658.75,
        changePercent: -0.38,
        direction: "down",
        isMarketOpen: true,
      }),
      getMarketSeriesImpl: vi.fn().mockResolvedValue({
        asset: "GOLD / XAUUSD",
        symbol: "XAU/USD",
        timeframe: "1W",
        closeValues: [4676.39, 4676.53, 4682.14],
        resistance: 4682.14,
        support: 4676.39,
      }),
    });

    const result = await tools.get_market_briefing.execute?.(
      {
        asset: "Gold",
        timeframe: "1W",
      },
      {} as never,
    );

    expect(result).toEqual({
      card: {
        type: "briefing",
        asset: "GOLD / XAUUSD",
        price: "4658.75",
        change: "-0.38%",
        direction: "down",
        level1: "4682.14",
        level2: "4676.39",
        event: null,
        verdict:
          "GOLD / XAUUSD is compressed inside the recent range. Wait for a clean break before choosing a side.",
      },
      uiMeta: {
        marketSeries: [4676.39, 4676.53, 4682.14],
        marketLevelScopeLabel: "Recent range",
      },
    });
  });

  it("fetches briefing quote and series in parallel", async () => {
    const quote = createDeferred<{
      asset: string;
      symbol: string;
      price: number;
      changePercent: number;
      direction: "up" | "down";
      isMarketOpen: boolean;
    }>();
    const getMarketQuoteImpl = vi.fn().mockReturnValue(quote.promise);
    const getMarketSeriesImpl = vi.fn().mockResolvedValue({
      asset: "GOLD / XAUUSD",
      symbol: "XAU/USD",
      timeframe: "1W",
      closeValues: [4676.39, 4676.53, 4682.14],
      resistance: 4682.14,
      support: 4676.39,
    });
    const tools = createAskTools({
      getMarketQuoteImpl,
      getMarketSeriesImpl,
    });

    const resultPromise = tools.get_market_briefing.execute?.(
      {
        asset: "Gold",
        timeframe: "1W",
      },
      {} as never,
    );

    await Promise.resolve();

    expect(getMarketQuoteImpl).toHaveBeenCalledWith("Gold");
    expect(getMarketSeriesImpl).toHaveBeenCalledWith("Gold", "1W");

    quote.resolve({
      asset: "GOLD / XAUUSD",
      symbol: "XAU/USD",
      price: 4658.75,
      changePercent: -0.38,
      direction: "down",
      isMarketOpen: true,
    });

    await expect(resultPromise).resolves.toMatchObject({
      card: {
        type: "briefing",
        asset: "GOLD / XAUUSD",
      },
    });
  });

  it("builds a live setup card for buy-entry questions", async () => {
    const tools = createAskTools({
      getMarketQuoteImpl: vi.fn().mockResolvedValue({
        asset: "GOLD / XAUUSD",
        symbol: "XAU/USD",
        price: 4645.1,
        changePercent: -0.1,
        direction: "down",
        isMarketOpen: true,
      }),
      getMarketSeriesImpl: vi.fn().mockResolvedValue({
        asset: "GOLD / XAUUSD",
        symbol: "XAU/USD",
        timeframe: "1W",
        closeValues: [4640.0, 4645.1, 4649.77],
        resistance: 4649.77,
        support: 4640.0,
      }),
    });

    const result = await tools.get_market_setup.execute?.(
      {
        asset: "Gold",
        timeframe: "1W",
        side: "buy",
      },
      {} as never,
    );

    expect(result).toEqual({
      card: {
        type: "setup",
        asset: "GOLD / XAUUSD",
        bias: "Bullish",
        entry: "4649.77",
        stop: "4640.00",
        target: "4669.31",
        rr: "2:1",
        rationale:
          "GOLD / XAUUSD is still leaning heavy. For a long, wait for a clean reclaim above resistance instead of catching the knife into support.",
        confidence: "Low",
        verdict: "Do not buy weakness here. Buy only if price reclaims 4649.77 and holds.",
      },
      uiMeta: {
        marketSeries: [4640.0, 4645.1, 4649.77],
        marketLevelScopeLabel: "Near-term levels",
      },
    });
  });

  it("uses the full visible range when price sits on the edge of the recent closes", async () => {
    const tools = createAskTools({
      getMarketQuoteImpl: vi.fn().mockResolvedValue({
        asset: "GOLD / XAUUSD",
        symbol: "XAU/USD",
        price: 4700.5,
        changePercent: 0.51,
        direction: "up",
        isMarketOpen: true,
      }),
      getMarketSeriesImpl: vi.fn().mockResolvedValue({
        asset: "GOLD / XAUUSD",
        symbol: "XAU/USD",
        timeframe: "1W",
        closeValues: [4689.2, 4694.85, 4700.5],
        resistance: 4700.5,
        support: 4689.2,
      }),
    });

    const result = await tools.get_market_briefing.execute?.(
      {
        asset: "Gold",
        timeframe: "1W",
      },
      {} as never,
    );

    expect(result).toEqual({
      card: {
        type: "briefing",
        asset: "GOLD / XAUUSD",
        price: "4700.50",
        change: "+0.51%",
        direction: "up",
        level1: "4700.50",
        level2: "4689.20",
        event: null,
        verdict:
          "GOLD / XAUUSD is pushing toward the recent range high. Watch for continuation if that breaks.",
      },
      uiMeta: {
        marketSeries: [4689.2, 4694.85, 4700.5],
        marketLevelScopeLabel: "Recent range",
      },
    });
  });

  it("uses a neutral compressed verdict when the live range is too tight", async () => {
    const tools = createAskTools({
      getMarketQuoteImpl: vi.fn().mockResolvedValue({
        asset: "EUR/USD",
        symbol: "EUR/USD",
        price: 1.1,
        changePercent: 0.04,
        direction: "up",
        isMarketOpen: true,
      }),
      getMarketSeriesImpl: vi.fn().mockResolvedValue({
        asset: "EUR/USD",
        symbol: "EUR/USD",
        timeframe: "1W",
        closeValues: [1.0995, 1.1005, 1.1002],
        resistance: 1.1005,
        support: 1.0995,
      }),
    });

    const result = await tools.get_market_briefing.execute?.(
      {
        asset: "EUR/USD",
        timeframe: "1W",
      },
      {} as never,
    );

    expect(result).toEqual({
      card: {
        type: "briefing",
        asset: "EUR/USD",
        price: "1.1000",
        change: "+0.04%",
        direction: "up",
        level1: "1.1005",
        level2: "1.0995",
        event: null,
        verdict: "EUR/USD is compressed inside the recent range. Wait for a clean break before choosing a side.",
      },
      uiMeta: {
        marketSeries: [1.0995, 1.1005, 1.1002],
        marketLevelScopeLabel: "Recent range",
      },
    });
  });

  it("describes a breakout when the live quote trades above the recent range high", async () => {
    const tools = createAskTools({
      getMarketQuoteImpl: vi.fn().mockResolvedValue({
        asset: "AUD/USD",
        symbol: "AUDUSD",
        price: 0.7175,
        changePercent: 0.69,
        direction: "up",
        isMarketOpen: true,
      }),
      getMarketSeriesImpl: vi.fn().mockResolvedValue({
        asset: "AUD/USD",
        symbol: "AUDUSD",
        timeframe: "1W",
        closeValues: [0.70425, 0.70797, 0.70549, 0.70199, 0.70932, 0.71255, 0.7174],
        resistance: 0.7174,
        support: 0.70199,
      }),
    });

    const result = await tools.get_market_briefing.execute?.(
      {
        asset: "AUD/USD",
        timeframe: "1W",
      },
      {} as never,
    );

    expect(result).toEqual({
      card: {
        type: "briefing",
        asset: "AUD/USD",
        price: "0.7175",
        change: "+0.69%",
        direction: "up",
        level1: "0.7174",
        level2: "0.7020",
        event: null,
        verdict:
          "AUD/USD is trading above the recent range high. Watch for acceptance above the breakout or a slip back inside the range.",
      },
      uiMeta: {
        marketSeries: [0.70425, 0.70797, 0.70549, 0.70199, 0.70932, 0.71255, 0.7174],
        marketLevelScopeLabel: "Recent range",
      },
    });
  });

  it("formats forex setup levels with pair precision instead of collapsing them to two decimals", async () => {
    const tools = createAskTools({
      getMarketQuoteImpl: vi.fn().mockResolvedValue({
        asset: "EUR/USD",
        symbol: "EUR/USD",
        price: 1.1002,
        changePercent: -0.12,
        direction: "down",
        isMarketOpen: true,
      }),
      getMarketSeriesImpl: vi.fn().mockResolvedValue({
        asset: "EUR/USD",
        symbol: "EUR/USD",
        timeframe: "1W",
        closeValues: [1.0995, 1.1002, 1.1005],
        resistance: 1.1005,
        support: 1.0995,
      }),
    });

    const result = await tools.get_market_setup.execute?.(
      {
        asset: "EUR/USD",
        timeframe: "1W",
        side: "buy",
      },
      {} as never,
    );

    expect(result).toEqual({
      card: {
        type: "setup",
        asset: "EUR/USD",
        bias: "Bullish",
        entry: "1.1005",
        stop: "1.0995",
        target: "1.1025",
        rr: "2:1",
        rationale:
          "EUR/USD is still leaning heavy. For a long, wait for a clean reclaim above resistance instead of catching the knife into support.",
        confidence: "Low",
        verdict: "Do not buy weakness here. Buy only if price reclaims 1.1005 and holds.",
      },
      uiMeta: {
        marketSeries: [1.0995, 1.1002, 1.1005],
        marketLevelScopeLabel: "Near-term levels",
      },
    });
  });

  it("search_news delegates to fetchNewsEverythingImpl", async () => {
    const fetchNewsEverythingImpl = vi.fn().mockResolvedValue({
      query: "iran oil",
      articles: [
        {
          title: "T",
          description:
            "This is a deliberately long description that should be trimmed before it goes back into the model because tool payload size matters for latency and token cost on synthesis turns.",
          source: "S",
          url: "https://example.com",
          publishedAt: "2026-04-01T00:00:00Z",
        },
        {
          title: "T2",
          description: "Second description",
          source: "S2",
          url: "https://example.com/2",
          publishedAt: "2026-04-01T00:00:00Z",
        },
        {
          title: "T3",
          description: "Third description",
          source: "S3",
          url: "https://example.com/3",
          publishedAt: "2026-04-01T00:00:00Z",
        },
        {
          title: "T4",
          description: "Fourth description",
          source: "S4",
          url: "https://example.com/4",
          publishedAt: "2026-04-01T00:00:00Z",
        },
        {
          title: "T5",
          description: "Fifth description should be dropped",
          source: "S5",
          url: "https://example.com/5",
          publishedAt: "2026-04-01T00:00:00Z",
        },
      ],
    });
    const tools = createAskTools({ fetchNewsEverythingImpl });

    const result = (await tools.search_news.execute?.(
      { query: "iran oil" },
      {} as never,
    )) as NewsSearchToolResult;

    expect(fetchNewsEverythingImpl).toHaveBeenCalledWith(
      expect.objectContaining({ query: "iran oil" }),
    );
    expect(result).toMatchObject({
      query: "iran oil",
      note: undefined,
    });
    expect(result?.articles).toHaveLength(4);
    expect(result?.articles[0]).toMatchObject({
      title: "T",
      source: "S",
    });
    expect(result?.articles[0]?.description?.endsWith("…")).toBe(true);
    expect(result?.articles[0]?.description?.length).toBeLessThanOrEqual(160);
    expect(result?.articles[3]).toMatchObject({
      title: "T4",
      source: "S4",
      description: "Fourth description",
    });
  });

  it("answers a real calendar scenario for high-impact USD events today", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T11:16:00.000Z"));
    try {
      const tools = createAskTools({
        getEconomicCalendarSnapshotImpl: vi.fn().mockResolvedValue(economicCalendarSnapshot),
      });

      const result = (await tools.get_economic_calendar.execute?.(
        {
          scope: "today",
          impact: "high",
          currency: "USD",
          limit: 8,
        },
        {} as never,
      )) as CalendarToolResult;

      expect(result).toMatchObject({
        totalMatched: 2,
        nextHighImpactEvent: {
          event: "Nonfarm Payrolls",
          timeUntil: "2h 14m",
          currency: "USD",
          impact: "high",
        },
      });
      expect(result?.events).toEqual([
        expect.objectContaining({
          event: "Nonfarm Payrolls",
          forecast: "180K",
          previous: "165K",
          actual: null,
          status: "scheduled",
        }),
        expect.objectContaining({
          event: "Consumer Price Index",
          actual: "3.4%",
          forecast: "3.1%",
          status: "released",
        }),
      ]);
    } finally {
      vi.useRealTimers();
    }
  });

  it("handles next-major-event questions through the upcoming high-impact filter", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T14:00:00.000Z"));
    try {
      const tools = createAskTools({
        getEconomicCalendarSnapshotImpl: vi.fn().mockResolvedValue(economicCalendarSnapshot),
      });

      const result = (await tools.get_economic_calendar.execute?.(
        {
          scope: "upcoming",
          impact: "high",
          limit: 1,
        },
        {} as never,
      )) as CalendarToolResult;

      expect(result?.events).toEqual([
        expect.objectContaining({
          event: "Consumer Price Index",
          timeUntil: "1h 0m",
          actual: "3.4%",
        }),
      ]);
      expect(result?.nextHighImpactEvent).toMatchObject({
        event: "Consumer Price Index",
        timeUntil: "1h 0m",
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("supports trader shorthand like CPI when filtering calendar events", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-05-08T11:16:00.000Z"));
    try {
      const tools = createAskTools({
        getEconomicCalendarSnapshotImpl: vi.fn().mockResolvedValue(economicCalendarSnapshot),
      });

      const result = (await tools.get_economic_calendar.execute?.(
        {
          scope: "week",
          impact: "all",
          query: "CPI",
          limit: 5,
        },
        {} as never,
      )) as CalendarToolResult;

      expect(result).toMatchObject({
        totalMatched: 1,
        events: [
          expect.objectContaining({
            event: "Consumer Price Index",
            actual: "3.4%",
            forecast: "3.1%",
          }),
        ],
      });
    } finally {
      vi.useRealTimers();
    }
  });

  it("returns a clear empty-cache result instead of failing calendar questions", async () => {
    const tools = createAskTools({
      getEconomicCalendarSnapshotImpl: vi.fn().mockResolvedValue(null),
    });

    const result = await tools.get_economic_calendar.execute?.(
      {
        scope: "today",
        impact: "high",
        currency: "USD",
        limit: 8,
      },
      {} as never,
    );

    expect(result).toMatchObject({
      events: [],
      totalMatched: 0,
      nextHighImpactEvent: null,
      note: expect.stringContaining("cache is empty"),
    });
  });

  it("builds a growth plan card for account target requests", async () => {
    const tools = createAskTools({});

    const result = (await tools.generate_growth_plan.execute?.(
      {
        startBalance: 500,
        monthlyAdd: 100,
        currencySymbol: "$",
        projectionMonths: 12,
      },
      {} as never,
    )) as { card: { type: string; dailyTarget?: string } };

    expect(result?.card).toMatchObject({
      type: "plan",
      startBalance: 500,
      monthlyAdd: 100,
      currencySymbol: "$",
      projectionMonths: 12,
    });
    expect(result.card.type === "plan" ? result.card.dailyTarget : "").toContain("$");
  });

  it("submit_ask_card parses card_json and returns validated card", async () => {
    const tools = createAskTools({});
    const card = {
      type: "insight" as const,
      headline: "Iran Oil Themes",
      body: "Themes here.",
      verdict: "Angle one with source.",
    };

    const result = await tools.submit_ask_card.execute?.(
      { card_json: JSON.stringify(card) },
      {} as never,
    );

    expect(result).toEqual({ card });
  });

  it("submit_ask_card infers briefing direction from the change sign when missing", async () => {
    const tools = createAskTools({});

    const result = await tools.submit_ask_card.execute?.(
      {
        card_json: JSON.stringify({
          type: "briefing",
          asset: "GOLD / XAUUSD",
          price: "4749.80",
          change: "-0.57%",
          level1: "4753.60 resistance",
          level2: "4745.10 support",
          event: null,
          verdict: "Gold is leaning heavy into the open.",
        }),
      },
      {} as never,
    );

    expect(result).toEqual({
      card: {
        type: "briefing",
        asset: "GOLD / XAUUSD",
        price: "4749.80",
        change: "-0.57%",
        direction: "down",
        level1: "4753.60 resistance",
        level2: "4745.10 support",
        event: null,
        verdict: "Gold is leaning heavy into the open.",
      },
    });
  });
});


it("blocks broker searches without requirements and uses remembered country and instruments", async () => {
  const listBtsRankedImpl = vi.fn().mockResolvedValue({ country: "South Africa (ZA)", firms: [] });
  const options = { toolCallId: "discovery", messages: [] };
  const blocked = await createAskTools({ listBtsRankedImpl }).list_verified_entities.execute?.({ type: "broker" }, options);
  expect(blocked).toMatchObject({ clarificationRequired: true });
  expect(listBtsRankedImpl).not.toHaveBeenCalled();
  await createAskTools({ listBtsRankedImpl, brokerPreferences: { kind: "broker", country: "ZA", instruments: ["Forex", "Gold"], requirements: ["Scalping on MT5"] } }).list_verified_entities.execute?.({ type: "broker" }, options);
  expect(listBtsRankedImpl).toHaveBeenCalledWith("broker", 12, "ZA", ["Forex", "Gold"]);
});


it("refuses to publish a ranked candidate before its individual firm check", async () => {
  const tools = createAskTools({ listBtsRankedImpl: vi.fn().mockResolvedValue({ country: "South Africa (ZA)", firms: [{ name: "Example Broker" }] }) });
  const options = { toolCallId: "discovery", messages: [] };
  await tools.list_verified_entities.execute?.({ type: "broker", country: "ZA", instruments: ["Forex"] }, options);
  const output = await tools.submit_ask_card.execute?.({ card_json: JSON.stringify({ type: "insight", headline: "Candidates", body: "Compare Example Broker for MT5.", verdict: "Check eligibility." }) }, options);
  expect(output).toMatchObject({ verificationRequired: ["example broker"] });
  expect(output).not.toHaveProperty("card");
  const { stopAfterFinalToolResult } = await import("@/lib/ask/pipeline");
  expect(stopAfterFinalToolResult({ steps: [{ toolResults: [{ toolName: "submit_ask_card", output }] }] })).toBe(false);
});
