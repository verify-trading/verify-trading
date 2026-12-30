import { routeAskMessage, type AskRoute } from "@/lib/ask/routing";
import { generateText, streamText, stepCountIs, type ModelMessage } from "ai";

import { isValidTradeGeometry } from "@/lib/ask/calculators";

import {
  buildAnalysisRulesPrompt,
  getActiveAnalysisRules,
} from "@/lib/ask/analysis-rules";
import {
  askCardSchema,
  askRequestSchema,
  askResponseSchema,
  fallbackInsightCard,
  imageFallbackInsightCard,
  sanitizeCard,
  sanitizeUiMeta,
  type AskCard,
  type AskRequest,
  type AskResponse,
} from "@/lib/ask/contracts";
import {
  buildKnowledgeContextBlock,
  retrieveAskKnowledge,
} from "@/lib/ask/knowledge/retrieve";
import { logger } from "@/lib/observability/logger";
import { askSystemPrompt } from "@/lib/ask/system-prompt";
import { itveVerificationFramework } from "@/lib/ask/itve-prompt";
import { askImageResponseGuide, defaultAskImagePrompt } from "@/lib/ask/prompt";
import {
  extractSubmitAskCard,
  extractToolCard,
  extractUiMeta,
  parseImageDataUrl,
  withFollowups,
} from "@/lib/ask/service/context";
import { createCardDraftReader } from "@/lib/ask/service/card-draft";
import type { AskCardWords } from "@/lib/ask/stream";
import { salvageCardFromText } from "@/lib/ask/service/card-output";
import {
  createSystemMessage,
  getAskModel,
  getAskPrimaryModelId,
} from "@/lib/ask/service/provider";
import { createAskTools } from "@/lib/ask/service/tools";
import { resolveVerificationToolResult } from "@/lib/ask/service/verification";
import { btsVerificationGate } from "@/lib/compare/bts-research";
import { cardStatus, statusColor } from "@/lib/compare/bts";
import type { BtsAskContext } from "@/lib/compare/bts-data";
import type {
  AskGenerationCallbacks,
  AskServiceDependencies,
} from "@/lib/ask/service/types";
import {
  buildSessionMemoryMessage,
  deriveAskSessionMemory,
} from "@/lib/ask/session-memory";
import { expandPromptTemplate } from "@/lib/site-config";

const ASK_MAX_OUTPUT_TOKENS = 2500;
const ASK_MODEL_MAX_RETRIES = 2;
/**
 * Step budget for one Ask turn — headroom to chain a few tools (verify + web
 * search + a market tool) and still reach submit_ask_card.
 */
const ASK_MAX_STEPS = 10;

/** Recent turns kept verbatim; older context is carried by session memory. */
const MAX_HISTORY_TURNS = 12;

type ToolResultRecord = { toolName?: string; input?: unknown; output?: unknown };

/** The name the model looked the firm up by ("TMGM"), which can differ from the record's name. */
const lookedUpName = (result: ToolResultRecord) => {
  const name = (result.input as { name?: unknown } | undefined)?.name;
  return typeof name === "string" ? name : "";
};
type AskStep = { toolResults?: ToolResultRecord[] };

type AskGenerationDependencies = AskServiceDependencies & {
  retrieveAskKnowledgeImpl?: typeof retrieveAskKnowledge;
  route?: AskRoute;
  /** The daily brief or headline the question refers to. */
  intelligenceContext?: string | null;
};

/**
 * Tools whose result IS the final card — deterministic calc/plan/projection
 * cards the model would otherwise just echo into submit_ask_card at the cost of
 * a full second round-trip. Excludes verify_entity (evidence, must synthesize),
 * get_market_setup (the model rewrites it in trader language), and the market/
 * news tools whose numbers still need folding into a synthesized answer.
 */
const DETERMINISTIC_CARD_TOOLS = new Set([
  "calculate_position_size",
  "calculate_risk_reward",
  "calculate_pip_value",
  "calculate_margin_required",
  "calculate_profit_loss",
  "generate_projection",
  "generate_growth_plan",
]);

function parseToolCard(toolResult: ToolResultRecord): AskCard | null {
  const output =
    toolResult.output && typeof toolResult.output === "object"
      ? (toolResult.output as { card?: unknown })
      : null;
  const parsed = askCardSchema.safeParse(output?.card);
  return parsed.success ? parsed.data : null;
}

function lastStepToolResults(steps: AskStep[]): ToolResultRecord[] {
  return steps[steps.length - 1]?.toolResults ?? [];
}

function finalCardIn(toolResults: ToolResultRecord[]): boolean {
  return toolResults.some((toolResult) => {
    const endsTurn =
      toolResult.toolName === "submit_ask_card" ||
      Boolean(toolResult.toolName && DETERMINISTIC_CARD_TOOLS.has(toolResult.toolName));
    return endsTurn && Boolean(parseToolCard(toolResult));
  });
}

export function stopAfterFinalToolResult({ steps }: { steps: AskStep[] }): boolean {
  return finalCardIn(lastStepToolResults(steps));
}

/** Advice questions ("is £200 enough?") need the numbers explained, so a calculator card can't end the turn. */
const ADVICE_QUESTION = /\b(?:enough|worth|should i|is it (?:ok|okay|good|wise|safe)|can i|good idea|realistic|beginner|new to)\b/i;

function stopAfterSubmittedCard({ steps }: { steps: AskStep[] }) {
  return lastStepToolResults(steps).some(
    (toolResult) => toolResult.toolName === "submit_ask_card" && Boolean(parseToolCard(toolResult)),
  );
}

function plainSystemMessage(content: string): ModelMessage {
  return { role: "system", content };
}

function buildAskMessages({
  route,
  request,
  normalizedMessage,
  image,
  analysisRulesMessage,
  knowledgeContextBlock,
  intelligenceContext,
}: {
  request: AskRequest;
  route: AskRoute;
  normalizedMessage: string;
  image: ReturnType<typeof parseImageDataUrl>;
  analysisRulesMessage: string | null;
  knowledgeContextBlock: string | null;
  intelligenceContext?: string | null;
}): ModelMessage[] {
  const profile = route.kind !== "safety" ? route.profile : undefined;
  const memory = deriveAskSessionMemory(request.history, request.sessionMemory ?? null);
  const sessionMemoryMessage = buildSessionMemoryMessage(profile ? { ...memory, brokerPreferences: profile } : memory);

  // Keep external news and brief text out of the system instructions.
  const question = intelligenceContext ? `${intelligenceContext}\n\n${normalizedMessage}` : normalizedMessage;
  const userMessage: ModelMessage = image
    ? {
        role: "user",
        content: [
          { type: "file" as const, data: image.base64, mediaType: image.mediaType },
          { type: "text" as const, text: question },
        ],
      }
    : { role: "user", content: question };

  return [
    // Single cached static block — one stable cache breakpoint.
    createSystemMessage(expandPromptTemplate(askSystemPrompt)),
    // Volatile context stays uncached so it never invalidates the prefix.
    ...(sessionMemoryMessage ? [plainSystemMessage(sessionMemoryMessage)] : []),
    ...(image ? [plainSystemMessage(askImageResponseGuide)] : []),
    // Chart present => trade-verification mode: the ITVE engine framework with
    // the analysis rules (Engine 5's reference data) appended in the same block.
    ...(image
      ? [
          plainSystemMessage(
            analysisRulesMessage
              ? `${itveVerificationFramework}\n\n${analysisRulesMessage}`
              : itveVerificationFramework,
          ),
        ]
      : []),
    ...(knowledgeContextBlock ? [plainSystemMessage(knowledgeContextBlock)] : []),
    ...(request.history ?? []).slice(-MAX_HISTORY_TURNS).map((message) => ({
      role: message.role,
      content: message.content,
    })),
    userMessage,
  ];
}

/** The engine context verify_entity returned for this card's firm (exact name match only), if any. */
/** "Trademax Global Markets (TMGM)" and "Trademax Global Markets" are the same firm. */
const firmKey = (name: string) => name.replace(/\s*\([^)]*\)\s*$/, "").trim().toLowerCase();

function findEngineVerdict(toolResults: ToolResultRecord[], cardName: string): BtsAskContext | null {
  const name = firmKey(cardName);
  for (let index = toolResults.length - 1; index >= 0; index -= 1) {
    const toolResult = toolResults[index];
    if (toolResult.toolName !== "verify_entity" || !toolResult.output || typeof toolResult.output !== "object") continue;
    const bts = (toolResult.output as { bts?: BtsAskContext }).bts;
    if (bts && (firmKey(bts.firm) === name || firmKey(lookedUpName(toolResult)) === name)) return bts;
  }
  return null;
}

type MarketCard = Extract<AskCard | AskCardWords, { type: "briefing" | "setup" }>;

// Keep the chart and figures from the same read, even when the model compares assets.
export function mergeMarketCard<T extends MarketCard>(card: T, results: ToolResultRecord[]) {
  const toolName = card.type === "briefing" ? "get_market_briefing" : "get_market_setup";
  const key = (asset: string) => asset.toLowerCase().replace(/[^a-z0-9]/g, "");
  const wanted = key(card.asset ?? "");
  const reads = results.flatMap((result) => {
    if (result.toolName !== toolName) return [];
    const quote = parseToolCard(result);
    return quote?.type === card.type ? [{ result, quote, asset: key(quote.asset) }] : [];
  });
  // Prefer the latest matching read. The first market read is the fallback subject.
  const match = reads.findLast(({ asset }) => asset === wanted)
    ?? reads.findLast(({ asset }) => wanted && asset && (wanted.includes(asset) || asset.includes(wanted)))
    ?? reads[0];
  if (!match) return { card, uiMeta: undefined };

  const { quote, result } = match;
  const figures = quote.type === "briefing"
    ? { price: quote.price, change: quote.change, direction: quote.direction, level1: quote.level1, level2: quote.level2 }
    : { entry: quote.entry, stop: quote.stop, target: quote.target, rr: quote.rr };
  return { card: { ...card, asset: quote.asset, ...figures }, uiMeta: extractUiMeta(quote, [result]) };
}

/**
 * Tool results own the numbers; the model owns the words. When the model's
 * final card matches the type of a card produced by a market/data tool this
 * turn, the live numeric fields are copied from the tool card.
 */
export function mergeToolOwnedNumbers(
  card: AskCard,
  toolResults: ToolResultRecord[],
): AskCard {
  const findToolCard = (toolName: string, type: AskCard["type"]) => {
    for (let index = toolResults.length - 1; index >= 0; index -= 1) {
      const toolResult = toolResults[index];
      if (toolResult.toolName !== toolName) {
        continue;
      }
      const card = parseToolCard(toolResult);
      if (card?.type === type) {
        return card;
      }
    }
    return null;
  };

  if (card.type === "briefing" || card.type === "setup") {
    return mergeMarketCard(card, toolResults).card;
  }

  if (card.type === "broker") {
    // A numeric trust score is only ours to show when verify_entity matched a
    // reviewed record: copy that exact score from the tool card. With no DB
    // match (coverage miss, FCA-only, or a web-researched firm), the number is
    // not ours — force "N/A" so a model-assembled score never reads as a rating.
    const verifiedDbCard = findToolCard("verify_entity", "broker");
    const verifiedDbCardCount = toolResults.filter((result) => result.toolName === "verify_entity" && parseToolCard(result)?.type === "broker").length;
    const gated = findEngineVerdict(toolResults, card.name);
    // Names the firm was looked up by this turn ("TMGM" for Trademax Global Markets).
    const lookedUp = new Set(toolResults.filter((result) => result.toolName === "verify_entity").map((result) => firmKey(lookedUpName(result))));
    const sameFirm = (candidate: AskCard | null): candidate is Extract<AskCard, { type: "broker" }> =>
      candidate?.type === "broker" && (firmKey(candidate.name) === firmKey(card.name) || (verifiedDbCardCount === 1 && lookedUp.has(firmKey(card.name))));

    if (sameFirm(verifiedDbCard) && gated && btsVerificationGate(gated.operatingStatus, gated.researchStatus)) return verifiedDbCard;
    if (sameFirm(verifiedDbCard)) {
      return { ...card, score: verifiedDbCard.score, status: verifiedDbCard.status, fca: verifiedDbCard.fca, complaints: verifiedDbCard.complaints, color: verifiedDbCard.color };
    }
    // A firm the engine scored but the site has no page for: the engine's number and verdict, verbatim.
    if (gated) {
      const { verdict, score } = gated.shown;
      const status = cardStatus(verdict);
      return { ...card, score: score === null ? "No score" : `${score}/100`, status, complaints: gated.conductRecord, color: statusColor(status) };
    }
    return { ...card, score: "N/A" };
  }

  return card;
}

type AskRunResult = {
  toolResults: ToolResultRecord[];
  card: AskCard | null;
  /** The model's final free text, kept so a non-tool answer can still be salvaged. */
  text: string;
};

async function runAskGeneration({
  messages,
  tools,
  maxSteps,
  generateTextImpl,
  sessionId,
  messageId,
  callbacks,
  readDraft,
  explain = false,
}: {
  messages: ModelMessage[];
  tools: Record<string, unknown>;
  maxSteps: number;
  explain?: boolean;
  generateTextImpl: typeof generateText;
  sessionId: string;
  messageId: string;
  callbacks: AskGenerationCallbacks;
  readDraft?: ReturnType<typeof createCardDraftReader>;
}): Promise<AskRunResult> {
  const modelId = getAskPrimaryModelId();
  const collectedToolResults: ToolResultRecord[] = [];
  let stepStartedAt = Date.now();

  const options = {
    model: getAskModel(),
    maxOutputTokens: ASK_MAX_OUTPUT_TOKENS,
    maxRetries: ASK_MODEL_MAX_RETRIES,
    stopWhen: [stepCountIs(maxSteps), explain ? stopAfterSubmittedCard : stopAfterFinalToolResult],
    messages,
    tools: tools as Parameters<typeof generateText>[0]["tools"],
    experimental_onStepStart({ stepNumber }) {
      stepStartedAt = Date.now();
      logger.info("Ask model step started.", { sessionId, messageId, modelId, stepNumber });
    },
    experimental_onToolCallStart({ toolCall }) {
      callbacks.onToolCall?.({ toolName: toolCall.toolName, input: toolCall.input });
    },
    experimental_onToolCallFinish({ stepNumber, toolCall, durationMs, success }) {
      logger.info("Ask tool finished.", {
        sessionId,
        messageId,
        stepNumber,
        toolName: toolCall.toolName,
        durationMs,
        success,
      });
    },
    onStepFinish({ stepNumber, toolCalls, toolResults, finishReason, usage }) {
      collectedToolResults.push(...(toolResults as ToolResultRecord[]));

      logger.info("Ask step finished.", {
        sessionId,
        messageId,
        modelId,
        stepNumber,
        durationMs: Date.now() - stepStartedAt,
        finishReason,
        toolCalls: toolCalls.map((toolCall) => ({
          toolName: toolCall.toolName,
          input: toolCall.input,
        })),
        usage,
      });

      toolCalls.forEach((toolCall) => {
        // Provider-run tools do not invoke the local execution hooks above.
        if (toolCall.providerExecuted) {
          callbacks.onToolCall?.({ toolName: toolCall.toolName, input: toolCall.input });
        }
      });
    },
  } satisfies Parameters<typeof generateText>[0];

  let text: string;
  if (readDraft) {
    const stream = streamText(options);
    for await (const part of stream.fullStream) {
      if (part.type === "error") throw part.error;
      await readDraft(part);
    }
    text = await stream.text;
  } else {
    const result = await generateTextImpl(options);
    const finalToolResults = Array.isArray(result.toolResults)
      ? (result.toolResults as ToolResultRecord[])
      : [];
    for (const toolResult of finalToolResults) {
      if (!collectedToolResults.includes(toolResult)) {
        collectedToolResults.push(toolResult);
      }
    }
    text = typeof result.text === "string" ? result.text : "";
  }

  return {
    toolResults: collectedToolResults,
    card: extractSubmitAskCard(collectedToolResults, askCardSchema),
    text,
  };
}

/** Side, entry, stop and target the user stated ("buying gold at 4000 with stop 4020 and target 3960"). */
export function statedTrade(message: string) {
  const text = message.toLowerCase().replace(/(?<=\d),(?=\d)/g, "");
  const long = /\b(?:buy|buying|bought|long)\b/.test(text);
  const short = /\b(?:sell|selling|sold|short|shorting)\b/.test(text);
  const price = (pattern: RegExp) => Number(text.match(pattern)?.[1] ?? Number.NaN);
  const entry = price(/\b(?:at|entry(?: at| of)?|entered at)\s*\$?(\d+(?:\.\d+)?)/);
  const stop = price(/\b(?:stop(?: loss)?|sl)\s*(?:at|of|is|=)?\s*\$?(\d+(?:\.\d+)?)/);
  const target = price(/\b(?:target|tp|take profit)\s*(?:at|of|is|=)?\s*\$?(\d+(?:\.\d+)?)/);
  if (long === short || ![entry, stop, target].every((value) => Number.isFinite(value) && value > 0)) return null;
  return { side: long ? "long" as const : "short" as const, entry, stop, target };
}

const WRONG_SIDE_CARD: AskCard = {
  type: "insight",
  headline: "Those Levels Don't Match the Side",
  body: "A buy needs the stop below entry and the target above it; a sell needs the stop above entry and the target below it.",
  verdict: "Did you mean to buy or sell, or are the stop and target swapped? Confirm that before placing the order.",
};

function resolveRunCard(run: AskRunResult): AskCard | null {
  // With no submitted card, a calculator's finished card is the answer; a market or verify
  // card from the same step is only evidence.
  const finished = run.toolResults.filter((result) => Boolean(result.toolName && DETERMINISTIC_CARD_TOOLS.has(result.toolName)) && Boolean(parseToolCard(result)));
  return run.card ?? extractToolCard(finished.length ? finished : run.toolResults, askCardSchema);
}

/**
 * Ask pipeline: retrieve knowledge (RAG) → one model pass with the full
 * toolset → tool-owned numeric merge → final card.
 */
export async function generateAskResponse(
  input: AskRequest,
  dependencies: AskGenerationDependencies = {},
  callbacks: AskGenerationCallbacks = {},
): Promise<AskResponse> {
  const request = askRequestSchema.parse(input);
  const generateTextImpl = dependencies.generateTextImpl ?? generateText;
  const retrieveAskKnowledgeImpl =
    dependencies.retrieveAskKnowledgeImpl ?? retrieveAskKnowledge;
  const getActiveAnalysisRulesImpl =
    dependencies.getActiveAnalysisRulesImpl ?? getActiveAnalysisRules;

  const sessionId = request.sessionId ?? request.chatSessionId ?? crypto.randomUUID();
  const messageId = crypto.randomUUID();
  const image = parseImageDataUrl(request.image);
  const normalizedMessage = request.message || (image ? defaultAskImagePrompt : "");
  const route = dependencies.route ?? await routeAskMessage(request);
  if (route.kind === "questionnaire") return askResponseSchema.parse({ data: route.clarification, sessionId, messageId });
  const profile = route.kind === "model" ? route.profile : undefined;
  const generationStartedAt = Date.now();

  logger.info("Ask generation started.", {
    sessionId,
    messageId,
    hasImage: Boolean(image),
    historyCount: request.history.length,
    promptPreview: normalizedMessage.slice(0, 160),
  });

  const [knowledge, analysisRulesMessage] = await Promise.all([
    retrieveAskKnowledgeImpl(normalizedMessage).catch((error: unknown) => {
      logger.warn("Ask knowledge retrieval failed.", {
        sessionId,
        messageId,
        error: error instanceof Error ? error.message : String(error),
      });
      return { entityCandidates: [], chunks: [] };
    }),
    image
      ? getActiveAnalysisRulesImpl().then(buildAnalysisRulesPrompt)
      : Promise.resolve(null),
  ]);

  logger.info("Ask context prepared.", {
    sessionId,
    messageId,
    durationMs: Date.now() - generationStartedAt,
  });

  const knowledgeContextBlock = buildKnowledgeContextBlock(knowledge);
  const messages = buildAskMessages({
    route,
    request,
    normalizedMessage,
    image,
    analysisRulesMessage,
    knowledgeContextBlock,
    intelligenceContext: dependencies.intelligenceContext,
  });

  // A shortlist checks several firms at once; a shorter live-check wait keeps the reply inside the app timeout.
  const baseTools = createAskTools({ ...dependencies, brokerPreferences: profile ?? request.sessionMemory?.brokerPreferences, ...(route.kind === "model" && route.pick ? { liveCheckWaitMs: 60_000 } : {}) });
  // The user's own levels decide the side check; the model sometimes passes distances instead.
  const trade = image ? null : statedTrade(normalizedMessage);
  const wrongSide = trade && !isValidTradeGeometry(trade.side, trade.entry, trade.stop, trade.target);
  const finalize = (
    card: AskCard,
    source: string,
    toolResults: ToolResultRecord[],
  ) => {
    const answer = wrongSide ? WRONG_SIDE_CARD : card;
    const market = answer.type === "briefing" || answer.type === "setup"
      ? mergeMarketCard(answer, toolResults)
      : null;
    const resolved = market?.card ?? mergeToolOwnedNumbers(answer, toolResults);
    const comparison = resolved.type === "insight" && (toolResults.some(result => result.toolName === "list_verified_entities" && result.output && typeof result.output === "object" && "bts" in result.output));
    const merged: AskCard = comparison ? { ...resolved, variant: "broker_discovery" } : resolved;

    logger.info("Ask generation completed.", {
      sessionId,
      messageId,
      durationMs: Date.now() - generationStartedAt,
      cardSource: source,
      finalCardType: merged.type,
      toolNames: toolResults.map((toolResult) => toolResult.toolName ?? "unknown"),
    });

    const extracted = market ? market.uiMeta : extractUiMeta(merged, toolResults);
    // The engine scores software too; its card shows the type instead of a regulator.
    const isTool = merged.type === "broker" && findEngineVerdict(toolResults, merged.name)?.type === "tool";
    const uiMeta = withFollowups(isTool ? { ...extracted, verificationKind: "tool" as const } : extracted, toolResults);
    // A card that asks the user something wants their answer, not a suggestion chip.
    if (uiMeta?.followups?.length && /\?\s*$/.test(merged.verdict)) uiMeta.followups = [];

    return askResponseSchema.parse({
      data: sanitizeCard(merged),
      ...(uiMeta ? { uiMeta: sanitizeUiMeta(uiMeta) } : {}),
      sessionId,
      messageId,
    });
  };

  // A reviewed exact match already has a complete, deterministic card. Serving it here
  // avoids two slow gateway model turns (select verify_entity, then submit_ask_card) while
  // keeping fuzzy/unknown names on the model path where clarification and research matter.
  // A question about a place ("is IG safe in South Africa") goes to the model, which picks the country.
  if (route.kind === "safety") {
    const verification = await resolveVerificationToolResult(route.firm, dependencies, dependencies.country);
    if ("card" in verification) {
      const c = verification.card;
      // The direct path skips the model, so it brings its own next questions for a scored firm.
      const followups = c.type === "broker" && /\/100$/.test(c.score)
        ? c.status === "AVOID"
          ? [`Why is ${c.name} rated so low?`, "Show me safer alternatives", `What if I already deposited?`]
          : [`What should I ask ${c.name} first?`, `How does ${c.name} compare to others?`, "Show me alternatives for my country"]
        : [];
      return finalize(
        c,
        "exact_verified_entity",
        [{ toolName: "verify_entity", output: verification }, ...(followups.length ? [{ toolName: "submit_ask_card", output: { card: c, followups } }] : [])],
      );
    }
  }

  const firmContext =
    route.kind !== "model" || route.pick || profile ||
    request.sessionMemory?.lastCardType === "broker" ||
    knowledge.entityCandidates.some(candidate => candidate.matchType === "exact" && candidate.tags.entity_type !== "guru") ||
    /\b(?:brokers?|prop[ -]?firms?|firms?|funded|shortlist|legit|regulated|scam)\b/i.test(normalizedMessage);
  const readDraft = callbacks.onDraft && !firmContext && !wrongSide
    ? createCardDraftReader(callbacks.onDraft, mergeMarketCard)
    : undefined;

  let result = await runAskGeneration({
    messages,
    tools: baseTools,
    maxSteps: ASK_MAX_STEPS,
    explain: ADVICE_QUESTION.test(normalizedMessage),
    generateTextImpl,
    readDraft,
    sessionId,
    messageId,
    callbacks,
  });

  // The model sometimes ends with prose or nothing instead of a card (more often after card
  // history). One cheap step with only submit_ask_card turns that answer into a real card.
  if (!resolveRunCard(result) && !/^\s*[{[]/.test(result.text)) {
    const prose = result.text.trim();
    const retry = await runAskGeneration({
      messages: [
        ...messages,
        ...(prose ? [{ role: "assistant" as const, content: prose }] : []),
        { role: "user", content: prose ? "Submit your answer above as one submit_ask_card call. Same meaning, plain prose, no markdown." : "Answer my last message with one submit_ask_card call." },
      ],
      tools: { submit_ask_card: baseTools.submit_ask_card },
      maxSteps: 1,
      generateTextImpl,
      readDraft,
      sessionId,
      messageId,
      callbacks,
    }).catch(() => null);
    if (retry?.card) result = { ...retry, toolResults: [...result.toolResults, ...retry.toolResults] };
  }

  const toolCard = resolveRunCard(result);
  const card = toolCard ?? salvageCardFromText(result.text);
  if (card) {
    const source = result.card
      ? "submit_ask_card"
      : toolCard
        ? "tool_result"
        : "model_text";
    return finalize(card, source, result.toolResults);
  }

  logger.warn("Ask produced no card; returning fallback insight.", {
    sessionId,
    messageId,
    hasImage: Boolean(image),
  });
  return finalize(
    image ? imageFallbackInsightCard : fallbackInsightCard,
    "fallback",
    result.toolResults,
  );
}
