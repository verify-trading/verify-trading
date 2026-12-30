import { z } from "zod";

import { askUiMetaSchema, stripAskInternalCitationMarkers, type AskStreamSession, type AskUiMeta } from "@/lib/ask/contracts";

export const ASK_DRAFT_HEADER = "x-ask-card-drafts";

const prose = z.string().transform(stripAskInternalCitationMarkers).optional();
const insight = z.object({ type: z.literal("insight"), variant: z.never().optional(), headline: prose, body: prose, verdict: prose });
const briefing = z.object({ type: z.literal("briefing"), asset: prose, event: prose.nullable(), verdict: prose });
const setup = z.object({
  type: z.literal("setup"),
  asset: prose,
  // Half a word ("Bul") counts as absent.
  bias: z.enum(["Bullish", "Bearish", "Neutral"]).optional().catch(undefined),
  confidence: z.enum(["Low", "Medium", "High"]).optional().catch(undefined),
  rationale: prose,
  verdict: prose,
});

/** What may be taken from a card the model is still writing: its words, never its own prices. */
export const askCardWordsSchema = z.discriminatedUnion("type", [insight, briefing, setup]);

/**
 * A card that can be shown while its text is still being written. Every figure is required, from this
 * turn's market tools, so nothing on it is ever blank or a stand-in. Other card types wait until done.
 */
export const askCardDraftSchema = z.object({
  card: z.discriminatedUnion("type", [
    insight,
    briefing.extend({
      asset: z.string(), price: z.string(), change: z.string(), direction: z.enum(["up", "down"]), level1: z.string(), level2: z.string(),
    }),
    setup.extend({
      asset: z.string(), bias: z.enum(["Bullish", "Bearish", "Neutral"]), entry: z.string(), stop: z.string(), target: z.string(), rr: z.string(),
    }),
  ]),
  uiMeta: askUiMetaSchema.optional(),
});

export type AskCardWords = z.infer<typeof askCardWordsSchema>;
export type AskCardDraft = z.infer<typeof askCardDraftSchema>;
export type AskDraftCard = AskCardDraft["card"];

export const askToolStatusSchema = z.object({
  id: z.string().min(1),
  label: z.string().min(1),
  detail: z.string().min(1).optional(),
  phase: z.enum(["thinking", "working", "finalizing"]),
  toolName: z.string().min(1).optional(),
});

export type AskToolStatus = z.infer<typeof askToolStatusSchema>;

export type AskStreamData = {
  "card-draft": AskCardDraft | null;
  "ui-meta": AskUiMeta;
  session: AskStreamSession;
  "tool-status": AskToolStatus;
};
