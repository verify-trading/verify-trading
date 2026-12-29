import { beforeEach, describe, expect, it, vi } from "vitest";
import type { generateText } from "ai";

vi.mock("@/lib/observability/logger", () => ({
  logger: {
    info: vi.fn(),
    warn: vi.fn(),
  },
}));

import {
  generateAskResponse as generateResponse,
  mergeToolOwnedNumbers,
  statedTrade,
  stopAfterFinalToolResult,
} from "@/lib/ask/pipeline";
import { fallbackInsightCard, imageFallbackInsightCard } from "@/lib/ask/contracts";
import { DEFAULT_ASK_MODEL } from "@/lib/ask/service/provider";
import { logger } from "@/lib/observability/logger";

import { routeAskMessage } from "@/lib/ask/routing";

async function generateAskResponse(input: Parameters<typeof generateResponse>[0], deps: Parameters<typeof generateResponse>[1] = {}, callbacks?: Parameters<typeof generateResponse>[2]) {
  const route = deps.route ?? await routeAskMessage(input, {
    classify: async () => ({ intent: "other" }),
    lookupExact: async name => {
      const knowledge = await deps.retrieveAskKnowledgeImpl?.(name);
      const exact = knowledge?.entityCandidates.filter(candidate => candidate.matchType === "exact") ?? [];
      return exact.length === 1 ? exact[0].title : null;
    },
  });
  return generateResponse(input, { ...deps, route }, callbacks);
}

const insightCard = {
  type: "insight" as const,
  headline: "Pepperstone Checks Out",
  body: "Pepperstone is FCA registered with a strong record.",
  verdict: "Safe to use for UK retail trading.",
};

const setupCard = {
  type: "setup" as const,
  asset: "GOLD / XAUUSD",
  bias: "Bullish" as const,
  entry: "4650.00",
  stop: "4638.00",
  target: "4674.00",
  rr: "2:1",
  rationale: "Buy the reclaim only.",
  confidence: "Low" as const,
  verdict: "Wait for the reclaim before buying.",
};

const briefingToolCard = {
  type: "briefing" as const,
  asset: "BTC / USD",
  price: "66194.00",
  change: "-0.8%",
  direction: "down" as const,
  level1: "68500",
  level2: "64200",
  event: null,
  verdict: "Tool verdict.",
};

const chartCard = {
  type: "chart" as const,
  pattern: "Descending channel",
  bias: "Bearish" as const,
  entry: "4045.00",
  stop: "4060.00",
  target: "4000.00",
  rr: "3:1",
  confidence: "Medium" as const,
  verdict: "Short the rejection of channel resistance; do not chase weakness.",
};

/** Smallest valid 1x1 PNG, enough to pass the image decode/MIME gate. */
const TINY_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==";

function submitResult(card: unknown) {
  return { toolName: "submit_ask_card", output: { card } };
}

function textOnlyResult(text: string) {
  return { text, toolResults: [] };
}

function imageRequest(message: string) {
  return {
    message,
    image: TINY_PNG_DATA_URL,
    sessionId: crypto.randomUUID(),
    history: [],
  };
}

function textResult(toolResults: unknown[]) {
  return { text: "", toolResults };
}

function getCallModelId(mock: ReturnType<typeof vi.fn>, callIndex = 0): string | undefined {
  const model = vi.mocked(mock).mock.calls[callIndex]?.[0]?.model as
    | { modelId?: string }
    | undefined;
  return model?.modelId;
}

function getCallTools(mock: ReturnType<typeof vi.fn>, callIndex = 0): string[] {
  return Object.keys(vi.mocked(mock).mock.calls[callIndex]?.[0]?.tools ?? {});
}

function getCallMessages(mock: ReturnType<typeof vi.fn>, callIndex = 0) {
  return (vi.mocked(mock).mock.calls[callIndex]?.[0]?.messages ?? []) as Array<{
    role: string;
    content: unknown;
  }>;
}

const emptyKnowledge = { entityCandidates: [], chunks: [] };

function baseRequest(message: string) {
  return {
    message,
    sessionId: crypto.randomUUID(),
    history: [],
  };
}

describe("generateAskResponse", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("reports local tools before execution finishes and logs separate timings", async () => {
    const onToolCall = vi.fn();
    const clock = vi.spyOn(Date, "now").mockReturnValue(1000);
    const toolCall = {
      toolCallId: "market-1",
      toolName: "get_market_briefing",
      input: { asset: "Gold", timeframe: "1D" },
    };
    const generateTextImpl = vi.fn(async (options: Parameters<typeof generateText>[0]) => {
      clock.mockReturnValue(1200);
      await options.experimental_onStepStart?.({ stepNumber: 0 } as never);
      clock.mockReturnValue(2200);
      await options.experimental_onToolCallStart?.({ toolCall } as never);
      expect(onToolCall).toHaveBeenCalledExactlyOnceWith({
        toolName: toolCall.toolName,
        input: toolCall.input,
      });
      clock.mockReturnValue(2500);
      await options.experimental_onToolCallFinish?.({
        stepNumber: 0, toolCall, durationMs: 300, success: true,
      } as never);
      await options.onStepFinish?.({
        stepNumber: 0,
        toolCalls: [toolCall],
        toolResults: [],
        finishReason: "tool-calls",
        usage: {},
      } as never);
      expect(onToolCall).toHaveBeenCalledTimes(1);
      // Server tools lack local execution hooks, so retain their step-finish status.
      await options.onStepFinish?.({
        stepNumber: 1,
        toolCalls: [{ toolName: "web_search", input: {}, providerExecuted: true }],
        toolResults: [],
        finishReason: "tool-calls",
        usage: {},
      } as never);
      return textResult([submitResult(insightCard)]);
    }) as never;

    try {
      await generateAskResponse(baseRequest("Gold: key levels before London open"), {
        generateTextImpl,
        retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
      }, { onToolCall });

      expect(onToolCall).toHaveBeenCalledTimes(2);
      expect(logger.info).toHaveBeenCalledWith("Ask context prepared.", expect.objectContaining({ durationMs: 0 }));
      expect(logger.info).toHaveBeenCalledWith("Ask tool finished.", expect.objectContaining({ toolName: "get_market_briefing", durationMs: 300, success: true }));
      expect(logger.info).toHaveBeenCalledWith("Ask step finished.", expect.objectContaining({ stepNumber: 0, durationMs: 1300 }));
      expect(logger.info).toHaveBeenCalledWith("Ask generation completed.", expect.objectContaining({ durationMs: 1500 }));
    } finally {
      clock.mockRestore();
    }
  });

  it("answers queries with a single Sonnet model call", async () => {
    const generateTextImpl = vi
      .fn()
      .mockResolvedValue(textResult([submitResult(insightCard)])) as never;

    const response = await generateAskResponse(baseRequest("Is Pepperstone legit?"), {
      generateTextImpl,
      retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
    });

    expect(generateTextImpl).toHaveBeenCalledTimes(1);
    expect(getCallModelId(generateTextImpl)).toBe(DEFAULT_ASK_MODEL);
    expect(getCallTools(generateTextImpl)).not.toContain("escalate");
    expect(response.data).toEqual(insightCard);
  });

  it("handles setup cards in a single Sonnet pass", async () => {
    const generateTextImpl = vi
      .fn()
      .mockResolvedValue(textResult([submitResult(setupCard)])) as never;

    const response = await generateAskResponse(
      baseRequest("Best trade right now across gold and BTC?"),
      {
        generateTextImpl,
        retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
      },
    );

    expect(generateTextImpl).toHaveBeenCalledTimes(1);
    expect(getCallModelId(generateTextImpl)).toBe(DEFAULT_ASK_MODEL);
    expect(response.data).toEqual(setupCard);
  });

  it("returns setup card with tool-owned numbers merged", async () => {
    const marketSetupResult = {
      toolName: "get_market_setup",
      output: { card: setupCard },
    };
    const generateTextImpl = vi
      .fn()
      .mockResolvedValue(
        textResult([marketSetupResult, submitResult({ ...setupCard, verdict: "Sonnet verdict." })]),
      ) as never;

    const response = await generateAskResponse(baseRequest("Set up a gold long"), {
      generateTextImpl,
      retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
    });

    expect(generateTextImpl).toHaveBeenCalledTimes(1);
    expect(getCallModelId(generateTextImpl)).toBe(DEFAULT_ASK_MODEL);
    expect(response.data).toMatchObject({ type: "setup", verdict: "Sonnet verdict." });
  });

  it("injects retrieved knowledge as an uncached system message", async () => {
    const generateTextImpl = vi
      .fn()
      .mockResolvedValue(textResult([submitResult(insightCard)])) as never;
    const retrieveAskKnowledgeImpl = vi.fn().mockResolvedValue({
      entityCandidates: [
        {
          id: "1",
          title: "FTMO",
          tags: { entity_type: "propfirm", status: "legitimate" },
          sourceId: "ftmo",
          matchType: "exact",
          similarity: 1,
        },
      ],
      chunks: [],
    });

    await generateAskResponse(baseRequest("Is FTMO worth it?"), {
      generateTextImpl,
      retrieveAskKnowledgeImpl,
    });

    expect(retrieveAskKnowledgeImpl).toHaveBeenCalledWith("Is FTMO worth it?");
    const messages = getCallMessages(generateTextImpl);
    const knowledgeMessage = messages.find(
      (message) =>
        message.role === "system" &&
        typeof message.content === "string" &&
        message.content.startsWith("RETRIEVED CONTEXT"),
    );
    expect(knowledgeMessage).toBeDefined();
    expect(String(knowledgeMessage?.content)).toContain("FTMO");
    expect(knowledgeMessage).not.toHaveProperty("providerOptions");
  });

  it("returns an exact reviewed entity without waiting for the model", async () => {
    const generateTextImpl = vi.fn() as never;
    const lookupVerifiedEntityImpl = vi.fn().mockResolvedValue({
      found: true,
      entity: {
        id: "pepperstone",
        name: "Pepperstone",
        type: "broker",
        status: "legitimate",
        fcaRegistered: true,
        fcaReference: "684312",
        fcaWarning: false,
        trustScore: 7.7,
        notes: "Reviewed broker.",
        source: "verify.trading research",
        aliases: ["pepperstone"],
      },
      brokerCardHint: {
        name: "Pepperstone",
        score: "7.7",
        status: "LEGITIMATE",
        fca: "Yes",
        complaints: "Low",
        color: "green",
        provisional: false,
        band: "Trusted",
        founderNote: "Reviewed broker.",
      },
    });
    const getFcaStatusImpl = vi.fn().mockResolvedValue({
      available: true,
      queriedName: "Pepperstone",
      frn: "684312",
      authorised: true,
      warning: false,
      statusText: "Authorised",
      source: "FCA live lookup",
      note: null,
    });
    const retrieveAskKnowledgeImpl = vi.fn().mockResolvedValue({
      entityCandidates: [{
        id: "pepperstone",
        title: "Pepperstone",
        tags: { entity_type: "broker", status: "legitimate" },
        sourceId: "pepperstone",
        matchType: "exact",
        similarity: 1,
      }],
      chunks: [],
    });

    const response = await generateAskResponse(
      baseRequest("Is Pepperstone safe?"),
      { generateTextImpl, retrieveAskKnowledgeImpl, lookupVerifiedEntityImpl, getFcaStatusImpl },
    );

    expect(generateTextImpl).not.toHaveBeenCalled();
    expect(lookupVerifiedEntityImpl).toHaveBeenCalledWith("Pepperstone");
    expect(response.data).toMatchObject({
      type: "broker",
      name: "Pepperstone",
      score: "7.7",
      status: "LEGITIMATE",
      fca: "Yes",
    });
    expect(response.uiMeta).toMatchObject({
      verificationKind: "broker",
      verificationSourceLabel: "Live FCA confirmed",
    });
  });

  it("keeps fuzzy entity matches on the model path", async () => {
    const generateTextImpl = vi
      .fn()
      .mockResolvedValue(textResult([submitResult(insightCard)])) as never;
    const retrieveAskKnowledgeImpl = vi.fn().mockResolvedValue({
      entityCandidates: [{
        id: "pepperstone",
        title: "Pepperstone",
        tags: { entity_type: "broker", status: "legitimate" },
        sourceId: "pepperstone",
        matchType: "fuzzy",
        similarity: 0.82,
      }],
      chunks: [],
    });

    await generateAskResponse(baseRequest("Is Pepper Stone safe?"), {
      generateTextImpl,
      retrieveAskKnowledgeImpl,
    });

    expect(generateTextImpl).toHaveBeenCalledTimes(1);
  });

  it("keeps tool-owned numbers when the model rewrites a briefing", async () => {
    const generateTextImpl = vi
      .fn()
      .mockResolvedValue(
        textResult([
          { toolName: "get_market_briefing", output: { card: briefingToolCard } },
          submitResult({
            ...briefingToolCard,
            price: "65000.00",
            level1: "70000",
            verdict: "Model verdict in trader words.",
          }),
        ]),
      ) as never;

    const response = await generateAskResponse(
      baseRequest("What is Bitcoin doing today and should I care?"),
      {
        generateTextImpl,
        retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
      },
    );

    expect(response.data).toMatchObject({
      type: "briefing",
      price: "66194.00",
      level1: "68500",
      verdict: "Model verdict in trader words.",
    });
  });

  it("throws when the single Sonnet call fails", async () => {
    const generateTextImpl = vi
      .fn()
      .mockRejectedValue(new Error("overloaded")) as never;

    await expect(
      generateAskResponse(baseRequest("tricky question"), {
        generateTextImpl,
        retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
      }),
    ).rejects.toThrow("overloaded");
  });

  it("salvages a chart card the model returned as text instead of submit_ask_card", async () => {
    const generateTextImpl = vi
      .fn()
      .mockResolvedValue(textOnlyResult(JSON.stringify(chartCard))) as never;

    const response = await generateAskResponse(imageRequest("analyse this chart"), {
      generateTextImpl,
      retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
      getActiveAnalysisRulesImpl: vi.fn().mockResolvedValue([]),
    });

    // Images skip the Haiku tier and go straight to Sonnet.
    expect(generateTextImpl).toHaveBeenCalledTimes(1);
    expect(getCallModelId(generateTextImpl)).toBe(DEFAULT_ASK_MODEL);
    expect(response.data).toMatchObject({
      type: "chart",
      pattern: "Descending channel",
      bias: "Bearish",
    });
  });

  it("returns the image-specific fallback when an image yields no card", async () => {
    const generateTextImpl = vi.fn().mockResolvedValue(textOnlyResult("")) as never;

    const response = await generateAskResponse(imageRequest("analyse this chart"), {
      generateTextImpl,
      retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
      getActiveAnalysisRulesImpl: vi.fn().mockResolvedValue([]),
    });

    expect(response.data).toEqual(imageFallbackInsightCard);
  });

  it("wraps a prose answer into an insight instead of the generic fallback", async () => {
    const prose =
      "Gold is heavy here and momentum is against longs. Wait for a clean reclaim before buying.";
    const generateTextImpl = vi.fn().mockResolvedValue(textOnlyResult(prose)) as never;

    const response = await generateAskResponse(baseRequest("should I buy gold now?"), {
      generateTextImpl,
      retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
    });

    expect(response.data.type).toBe("insight");
    expect(response.data).not.toEqual(fallbackInsightCard);
    expect(String((response.data as { body?: string }).body)).toContain("Gold is heavy");
  });

  it("keeps the static system prompt first and volatile context in later messages", async () => {
    const generateTextImpl = vi
      .fn()
      .mockResolvedValue(textResult([submitResult(insightCard)])) as never;

    await generateAskResponse(
      {
        ...baseRequest("quick question"),
        sessionMemory: {
          activeAsset: "GOLD / XAUUSD",
          lastCardType: "setup" as const,
        },
      },
      {
        generateTextImpl,
        retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
      },
    );

    // The Responses API caches long prefixes automatically, so there is no
    // explicit breakpoint to count. What still matters is the shape that makes
    // the cache hit: the big static prompt first and byte-stable, with the
    // volatile per-turn context appended as separate messages after it.
    const messages = getCallMessages(generateTextImpl) as Array<{
      role: string;
      content: unknown;
    }>;
    expect(messages[0].role).toBe("system");
    expect(String(messages[0].content)).toContain("verify.trading");

    const memoryIndex = messages.findIndex(
      (message) =>
        message.role === "system" && String(message.content).startsWith("SESSION MEMORY"),
    );
    expect(memoryIndex).toBeGreaterThan(0);
  });
});

const calcCard = {
  type: "calc" as const,
  lots: "0.50",
  risk_amount: "£100.00",
  account: "£10,000.00",
  risk_pct: "1%",
  sl_pips: "20",
  verdict: "Size down first. Protect the downside before chasing the upside.",
};

function step(toolResults: Array<{ toolName?: string; output?: unknown }>) {
  return { steps: [{ toolResults }] };
}

describe("stopAfterFinalToolResult", () => {
  it("stops on submit_ask_card", () => {
    expect(stopAfterFinalToolResult(step([submitResult(insightCard)]))).toBe(true);
  });

  it("stops when a deterministic tool returns a complete card", () => {
    expect(
      stopAfterFinalToolResult(
        step([{ toolName: "calculate_position_size", output: { card: calcCard } }]),
      ),
    ).toBe(true);
  });

  it("does not stop on verify_entity evidence — the model must still synthesize", () => {
    expect(
      stopAfterFinalToolResult(
        step([{ toolName: "verify_entity", output: { card: insightCard } }]),
      ),
    ).toBe(false);
  });

  it("does not stop on get_market_setup — the model rewrites it in trader language", () => {
    expect(
      stopAfterFinalToolResult(
        step([{ toolName: "get_market_setup", output: { card: setupCard } }]),
      ),
    ).toBe(false);
  });

  it("does not stop when a deterministic tool result is missing a valid card", () => {
    expect(
      stopAfterFinalToolResult(
        step([{ toolName: "calculate_position_size", output: { error: "missing input" } }]),
      ),
    ).toBe(false);
  });

  it("only inspects the last step", () => {
    expect(
      stopAfterFinalToolResult({
        steps: [
          { toolResults: [{ toolName: "calculate_position_size", output: { card: calcCard } }] },
          { toolResults: [{ toolName: "verify_entity", output: { card: insightCard } }] },
        ],
      }),
    ).toBe(false);
  });
});

describe("generateAskResponse short-circuit", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uses a deterministic tool card as the final answer without a submit_ask_card", async () => {
    const generateTextImpl = vi
      .fn()
      .mockResolvedValue(
        textResult([{ toolName: "calculate_position_size", output: { card: calcCard } }]),
      ) as never;

    const response = await generateAskResponse(baseRequest("size a 1% trade on a 20 pip stop"), {
      generateTextImpl,
      retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge),
    });

    expect(response.data).toEqual(calcCard);
    expect(response.uiMeta?.followups ?? []).toEqual([]);
  });
});

describe("calculator answers", () => {
  it("asks the model once to put a prose answer into a card", async () => {
    const card = { type: "insight", headline: "Position Size Check", body: "About 0.0025 lots.", verdict: "Use 0.01 only if you accept more risk." };
    const generateTextImpl = vi.fn()
      .mockResolvedValueOnce({ text: "About 0.0025 lots. Most brokers start at 0.01.", toolResults: [] })
      .mockResolvedValueOnce(textResult([submitResult(card)])) as never;
    const response = await generateAskResponse(baseRequest("what lot size for 2 pounds risk with a 10 dollar stop on gold?"), { generateTextImpl, retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge), route: { kind: "model" } });
    expect(vi.mocked(generateTextImpl as never as ReturnType<typeof vi.fn>)).toHaveBeenCalledTimes(2);
    expect(response.data).toMatchObject({ headline: "Position Size Check" });
  });

  it("reads the side and levels a user states", () => {
    expect(statedTrade("I'm buying gold at 4000 with stop 4020 and target 3960")).toEqual({ side: "long", entry: 4000, stop: 4020, target: 3960 });
    expect(statedTrade("I am short GBP/USD at 1.3000, stop 1.3040, target 1.2920")).toEqual({ side: "short", entry: 1.3, stop: 1.304, target: 1.292 });
    expect(statedTrade("risk £2 on gold, my stop is $10 away")).toBeNull();
  });

  it("corrects a stated trade whose levels contradict its side, whatever the model sent", async () => {
    const generateTextImpl = vi.fn().mockResolvedValue(textResult([submitResult({ type: "insight", headline: "Risk Reward", body: "Risk is 20. Reward is 40.", verdict: "Fine." })])) as never;
    const response = await generateAskResponse(baseRequest("I'm buying gold at 4000 with stop 4020 and target 3960. Good trade?"), { generateTextImpl, retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge), route: { kind: "model" } });
    expect(response.data).toMatchObject({ type: "insight", headline: "Those Levels Don't Match the Side" });
  });

  it("prefers a calculator's finished card over a market card from the same step", async () => {
    const calcInsight = { type: "insight", headline: "Those Levels Don't Match the Side", body: "b.", verdict: "Buy or sell?" };
    const generateTextImpl = vi.fn().mockResolvedValue(textResult([
      { toolName: "calculate_risk_reward", output: { card: calcInsight } },
      { toolName: "get_market_briefing", output: { card: briefingToolCard } },
    ])) as never;
    const response = await generateAskResponse(baseRequest("buying gold at 4000, stop 4020, target 3960 valid?"), { generateTextImpl, retrieveAskKnowledgeImpl: vi.fn().mockResolvedValue(emptyKnowledge), route: { kind: "model" } });
    expect(response.data).toMatchObject({ type: "insight", headline: calcInsight.headline });
  });
});

describe("mergeToolOwnedNumbers", () => {
  it("takes the numbers from the asset the card is about, not the last one looked up", () => {
    const briefing = (asset: string, price: string) => ({ type: "briefing" as const, asset, price, change: "+1.00%", direction: "up" as const, level1: `${price}1`, level2: `${price}2`, event: "None", verdict: "v" });
    const read = (asset: string, price: string) => ({ toolName: "get_market_briefing", output: { card: briefing(asset, price) } });
    const results = [read("SILVER", "42.52"), read("GOLD", "3592.32")];
    expect(mergeToolOwnedNumbers(briefing("Silver", "1"), results)).toMatchObject({ asset: "SILVER", price: "42.52" });
    expect(mergeToolOwnedNumbers(briefing("Silver (XAG/USD)", "1"), results)).toMatchObject({ asset: "SILVER", price: "42.52" });
    expect(mergeToolOwnedNumbers(briefing("GOLD", "1"), results)).toMatchObject({ asset: "GOLD", price: "3592.32" });
    // Named some other way: the first one read is the subject.
    expect(mergeToolOwnedNumbers(briefing("XAG", "1"), results)).toMatchObject({ asset: "SILVER", price: "42.52" });
    expect(mergeToolOwnedNumbers(briefing("SILVER", "1"), [...results, read("SILVER", "42.60")])).toMatchObject({ price: "42.60" });
  });

  it("returns the model card untouched when no matching tool card exists", () => {
    expect(mergeToolOwnedNumbers(insightCard, [])).toEqual(insightCard);
  });

  it("matches the verified firm when the model adds an abbreviation to the name", () => {
    const reviewed = { type: "broker" as const, name: "Trademax Global Markets", score: "62/100", status: "CAUTION" as const, fca: "No" as const, complaints: "On record" as const, verdict: "Reviewed.", color: "amber" as const };
    const model = { ...reviewed, name: "Trademax Global Markets (TMGM)", score: "N/A", verdict: "Model words." };
    expect(mergeToolOwnedNumbers(model, [{ toolName: "verify_entity", output: { card: reviewed } }]))
      .toMatchObject({ score: "62/100", status: "CAUTION", color: "amber" });
  });

  it("matches the firm by the name it was looked up by", () => {
    const reviewed = { type: "broker" as const, name: "Trademax Global Markets", score: "62/100", status: "CAUTION" as const, fca: "No" as const, complaints: "On record" as const, verdict: "Reviewed.", color: "amber" as const };
    const model = { ...reviewed, name: "TMGM", score: "N/A", verdict: "Model words." };
    expect(mergeToolOwnedNumbers(model, [{ toolName: "verify_entity", input: { name: "TMGM" }, output: { card: reviewed } } as never]))
      .toMatchObject({ score: "62/100", status: "CAUTION" });
  });

  it("copies setup levels from the tool card", () => {
    const modelCard = { ...setupCard, entry: "9999", verdict: "Model words." };
    const merged = mergeToolOwnedNumbers(modelCard, [
      { toolName: "get_market_setup", output: { card: setupCard } },
    ]);

    expect(merged).toMatchObject({ entry: "4650.00", verdict: "Model words." });
  });
});
