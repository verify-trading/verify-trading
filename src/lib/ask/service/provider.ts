import { createAnthropic } from "@ai-sdk/anthropic";
import { createOpenAI } from "@ai-sdk/openai";
import {
  defaultSettingsMiddleware,
  wrapLanguageModel,
  type LanguageModelMiddleware,
} from "ai";

// Claude runs on the Anthropic API unless ANTHROPIC_BASE_URL/OPENAI_BASE_URL points at a gateway.
// The GPT notes below are about that gateway. Smoke: tests/manual/provider-tools-smoke.test.ts.

// The SDK appends "/responses", so the base URL must carry the version segment or every
// request 404s. Unset means the real OpenAI API, which fails loudly on a gateway key.
function resolveBaseURL(value = process.env.OPENAI_BASE_URL) {
  const raw = value?.trim();
  if (!raw) return undefined;
  const trimmed = raw.replace(/\/+$/, "");
  return /\/v\d+$/.test(trimmed) ? trimmed : `${trimmed}/v1`;
}

// Kept for explicit GPT overrides. Its gateway upstream is currently unavailable.
const codexProvider = createOpenAI({ baseURL: resolveBaseURL() });

// Native Claude messages support our client tools and live web research. Pikachu omits
// native search traces; verify against fresh page facts, not just providerExecuted events.
const anthropicProvider = createAnthropic({
  baseURL: resolveBaseURL(process.env.ANTHROPIC_BASE_URL ?? process.env.OPENAI_BASE_URL),
  apiKey: process.env.ANTHROPIC_API_KEY,
});

/** Temporary Claude default while the GPT gateway upstream is unavailable. */
export const DEFAULT_ASK_MODEL = "claude-sonnet-5-5";

const isClaude = (modelId: string) => modelId.startsWith("claude-");

/** Model for the non-conversational writers (journal insight, challenge status). */
const DEFAULT_ASK_SIMPLE_MODEL = "claude-sonnet-5-5";

// The Mind coach only. Not ASK_SIMPLE_MODEL: that one also feeds the journal/challenge
// writers, which are not voice and should not follow the coach's tradeoffs. Same model as
// Ask; GPT overrides pin reasoning low because on a voice call the thinking is dead air.
const DEFAULT_COACH_MODEL = "claude-sonnet-5-5";

export function getAskPrimaryModelId() {
  return process.env.ASK_MODEL ?? DEFAULT_ASK_MODEL;
}

function getAskSimpleModelId() {
  return process.env.ASK_SIMPLE_MODEL ?? DEFAULT_ASK_SIMPLE_MODEL;
}

function getPsychologyCoachModelId() {
  return process.env.ASK_COACH_MODEL ?? DEFAULT_COACH_MODEL;
}

// `store: false` on every call: the gateway does not store responses, so the Responses API's
// default `item_reference` pointers dangle and the SECOND step of any tool call dies with
// "Upstream request failed". First step always succeeds, which makes it look like a tool bug.
const gatewayDefaults = (openai: Record<string, string | boolean>) =>
  defaultSettingsMiddleware({
    settings: { providerOptions: { openai: { store: false, ...openai } } },
  });

/**
 * The gateway rejects `max_output_tokens` outright (measured 2500/8000/16000, all fail;
 * same request without it succeeds). Scoped to the gateway on purpose — each caller's
 * ceiling is a real guard, so a provider that honours the field must not keep losing them.
 *
 * ponytail: those ceilings are unenforceable while this gateway is in front; anything that
 * must be bounded bounds itself at the call site (see SPOKEN_CHAR_BUDGET in the coach route).
 */
const dropUnsupportedParams: LanguageModelMiddleware = {
  specificationVersion: "v3",
  transformParams: async ({ params }) => {
    const { maxOutputTokens: _unsupported, ...rest } = params;
    return rest;
  },
};

function askModel(modelId: string, openaiOptions: Record<string, string | boolean> = {}) {
  return wrapLanguageModel({
    model: codexProvider(modelId),
    middleware: [
      gatewayDefaults(openaiOptions),
      // A bare OPENAI_BASE_URL means the real OpenAI API, which takes the field.
      ...(process.env.OPENAI_BASE_URL?.trim() ? [dropUnsupportedParams] : []),
    ],
  });
}

/** Room for thinking on top of a caller's reply ceiling. */
export const THINKING_HEADROOM_TOKENS = 4000;

/**
 * Current Claude models think by default, and thinking is spent from max_tokens: a 240-token
 * ceiling can be used up before the first word, and a JSON reply is cut off mid-object. Callers
 * set the size of the REPLY, so the thinking allowance is added here, once, for all of them.
 */
const reserveThinkingTokens: LanguageModelMiddleware = {
  specificationVersion: "v3",
  transformParams: async ({ params }) =>
    params.maxOutputTokens === undefined
      ? params
      : { ...params, maxOutputTokens: params.maxOutputTokens + THINKING_HEADROOM_TOKENS },
};

function claudeModel(modelId: string, effort?: string | boolean) {
  return wrapLanguageModel({
    model: anthropicProvider(modelId),
    middleware: [
      reserveThinkingTokens,
      ...(typeof effort === "string"
        ? [defaultSettingsMiddleware({ settings: { providerOptions: { anthropic: { effort } } } })]
        : []),
    ],
  });
}

export function getAskModel(modelId = getAskPrimaryModelId(), openaiOptions: Record<string, string | boolean> = {}) {
  return isClaude(modelId) ? claudeModel(modelId, openaiOptions.reasoningEffort) : askModel(modelId, openaiOptions);
}

/** Match the server-side web tool to the selected model's API. */
export function getAskWebSearchTool(modelId = getAskPrimaryModelId()) {
  if (isClaude(modelId)) {
    return anthropicProvider.tools.webSearch_20250305({ maxUses: 5, userLocation: { type: "approximate", country: "GB" } });
  }
  return codexProvider.tools.webSearch({ searchContextSize: "medium", userLocation: { type: "approximate", country: "GB" } });
}

// GPT overrides use chat completions for writers that need no server-side tools.
export function getAskSimpleModel() {
  const modelId = getAskSimpleModelId();
  if (isClaude(modelId)) return claudeModel(modelId, "low");
  return wrapLanguageModel({
    model: codexProvider.chat(modelId),
    middleware: process.env.OPENAI_BASE_URL?.trim() ? [dropUnsupportedParams] : [],
  });
}

/**
 * Low effort either way: thinking is dead air on a voice call. The spoken length is capped in the
 * coach route (SPOKEN_CHAR_BUDGET), not by maxOutputTokens.
 */
export function getPsychologyCoachModel() {
  const modelId = getPsychologyCoachModelId();
  if (!isClaude(modelId)) {
    // Reasoning tokens are dead air on a voice call: "low" roughly halves time to first
    // token, and the coach's replies are short and empathetic rather than analytical, so
    // little is lost. NOT "minimal": on this gateway that returns an EMPTY text stream —
    // the call succeeds, streams no chunks, and the trader hears silence.
    return askModel(modelId, { reasoningEffort: "low" });
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    throw new Error("ANTHROPIC_API_KEY is not set; the Mind coach cannot reach Claude.");
  }
  return claudeModel(modelId, "low");
}

/**
 * The static instructions. The cache mark covers them and the tools sent before them, so every later
 * step, and any question within five minutes, reads them at a fraction of the price. It only works
 * while both stay byte-stable, which is why volatile context goes in separate messages after this one.
 * OpenAI caches long prefixes on its own and ignores the mark.
 */
export function createSystemMessage(content: string) {
  return {
    role: "system" as const,
    content,
    providerOptions: { anthropic: { cacheControl: { type: "ephemeral" as const } } },
  };
}

export function getAskRouterModelId() {
  return process.env.ASK_ROUTER_MODEL ?? "claude-sonnet-5";
}
