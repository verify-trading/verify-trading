import type { LanguageModelV3StreamPart } from "@ai-sdk/provider";
import { MockLanguageModelV3 } from "ai/test";
import { afterEach, describe, expect, it, vi } from "vitest";

import { generateAskResponse, mergeMarketCard } from "@/lib/ask/pipeline";
import { createCardDraftReader } from "@/lib/ask/service/card-draft";
import * as provider from "@/lib/ask/service/provider";
import type { AskCardDraft } from "@/lib/ask/stream";

vi.mock("@/lib/observability/logger", () => ({ logger: { info: vi.fn(), warn: vi.fn() } }));
afterEach(() => vi.restoreAllMocks());

const toolName = "submit_ask_card";
const id = "answer";
const card = {
  type: "insight",
  headline: "Watch the range",
  body: 'Wait for a "break" above 1,234.56 before entering.',
  verdict: "Stay patient.",
};
const input = JSON.stringify({ card_json: JSON.stringify(card), followups: ["Private followup"] });

describe("Ask card drafts", () => {
  it("renders a partial headline before the model finishes and runs the real submission tool", async () => {
    const stream = new TransformStream<LanguageModelV3StreamPart>();
    const writer = stream.writable.getWriter();
    vi.spyOn(provider, "getAskModel").mockReturnValue(new MockLanguageModelV3({ doStream: { stream: stream.readable } }));
    const onDraft = vi.fn();
    const result = generateAskResponse(
      { message: "Explain the range", history: [] },
      { route: { kind: "model" }, retrieveAskKnowledgeImpl: async () => ({ entityCandidates: [], chunks: [] }) },
      { onDraft },
    );

    const split = input.indexOf("range");
    await writer.write({ type: "tool-input-start", id, toolName });
    await writer.write({ type: "tool-input-delta", id, delta: input.slice(0, split) });
    await vi.waitFor(() => expect(onDraft).toHaveBeenCalledWith({ card: { type: "insight", headline: "Watch the" } }));
    await writer.write({ type: "tool-input-delta", id, delta: input.slice(split) });
    await writer.write({ type: "tool-input-end", id });
    await writer.write({ type: "tool-call", toolCallId: id, toolName, input });
    await writer.write({
      type: "finish",
      finishReason: { unified: "tool-calls", raw: "tool_use" },
      usage: {
        inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
        outputTokens: { total: 10, text: 10, reasoning: 0 },
      },
    });
    await writer.close();
    expect((await result).data).toEqual(card);
    expect(onDraft).toHaveBeenLastCalledWith({ card });
  });

  it("never forwards the model's own levels, at any point while they are written", async () => {
    const drafts: (AskCardDraft | null)[] = [];
    const read = createCardDraftReader(draft => drafts.push(draft));
    await read({ type: "tool-input-start", id, toolName });
    await read({ type: "tool-input-delta", id: "other", delta: input });
    const setup = { type: "setup", asset: "US100", entry: "777.77", confidence: "High", rationale: "Risk ٢% or two lots.\nWait for \"support\" at 0.95" };
    for (const delta of JSON.stringify({ card_json: JSON.stringify(setup) })) {
      await read({ type: "tool-input-delta", id, delta });
    }
    expect(drafts.at(-1)).toEqual({ card: { type: "setup", asset: "US100", confidence: "High", rationale: setup.rationale } });
    expect(JSON.stringify(drafts)).not.toMatch(/777|range/);
  });

  it("opens a market card with the prices of the asset it is about", async () => {
    const quote = (asset: string, price: string) => ({
      type: "tool-result" as const, toolCallId: asset, toolName: "get_market_briefing", input: {}, dynamic: true as const,
      output: { uiMeta: { marketSeries: [0, Number(price)] }, card: { type: "briefing", asset, price, change: "+0.1%", direction: "up", level1: `${price}1`, level2: `${price}2`, event: null, verdict: "Tool." } },
    });
    const drafts: (AskCardDraft | null)[] = [];
    const read = createCardDraftReader(
      draft => drafts.push(draft),
      mergeMarketCard,
    );
    await read(quote("SILVER / XAGUSD", "40"));
    await read(quote("GOLD / XAUUSD", "3550"));
    await read({ type: "tool-input-start", id, toolName });
    const written = { type: "briefing", asset: "Silver / XAGUSD", price: "9999", change: "-9%", level1: "9998", level2: "9997", event: null, verdict: "Wait for 41." };
    for (const delta of JSON.stringify({ card_json: JSON.stringify(written) })) await read({ type: "tool-input-delta", id, delta });
    expect(drafts.every(draft => draft && "price" in draft.card && draft.card.price === "40")).toBe(true);
    expect(drafts.at(-1)?.card).toMatchObject({ asset: "SILVER / XAGUSD", level1: "401", level2: "402", verdict: "Wait for 41." });
    expect(drafts.at(-1)?.uiMeta?.marketSeries).toEqual([0, 40]);
    expect(JSON.stringify(drafts)).not.toMatch(/999|3550/);
  });

  it.each(["list_verified_entities", "verify_entity", "persist_discovered_prop_firm"])("withholds insights after %s across attempts", async name => {
    const emit = vi.fn();
    const read = createCardDraftReader(emit);
    await read({ type: "tool-input-start", id: "check", toolName: name });
    for (const attempt of ["a", "b"]) {
      await read({ type: "tool-input-start", id: attempt, toolName });
      await read({ type: "tool-input-delta", id: attempt, delta: input });
    }
    expect(emit).not.toHaveBeenCalled();
  });

  it("keeps shortlist turns on the non-streaming path even for an insight", async () => {
    const onDraft = vi.fn();
    const model = new MockLanguageModelV3({
      doGenerate: {
        content: [{ type: "tool-call", toolCallId: id, toolName, input }],
        finishReason: { unified: "tool-calls", raw: "tool_use" },
        usage: {
          inputTokens: { total: 10, noCache: 10, cacheRead: 0, cacheWrite: 0 },
          outputTokens: { total: 10, text: 10, reasoning: 0 },
        },
        warnings: [],
      },
    });
    vi.spyOn(provider, "getAskModel").mockReturnValue(model);
    const result = await generateAskResponse(
      { message: "Which should I pick?", history: [] },
      { route: { kind: "model", pick: true }, retrieveAskKnowledgeImpl: async () => ({ entityCandidates: [], chunks: [] }) },
      { onDraft },
    );
    expect(result.data).toEqual(card);
    expect(model.doStreamCalls).toHaveLength(0);
    expect(onDraft).not.toHaveBeenCalled();
  });

  it("ignores broker and discovery cards", async () => {
    const emit = vi.fn();
    const read = createCardDraftReader(emit);
    for (const item of [{ type: "broker", name: "Firm" }, { ...card, variant: "broker_discovery" }]) {
      await read({ type: "tool-input-start", id, toolName });
      await read({ type: "tool-input-delta", id, delta: JSON.stringify({ card_json: JSON.stringify(item) }) });
    }
    expect(emit).not.toHaveBeenCalled();
  });
});
