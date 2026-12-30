import { z } from "zod";

import { askUiMetaSchema, stripAskInternalCitationMarkers, type AskStreamSession, type AskUiMeta } from "@/lib/ask/contracts";

export const ASK_DRAFT_HEADER = "x-ask-card-drafts";

const prose = z.string().transform(stripAskInternalCitationMarkers).optional();
// Ignore incomplete enum values until the model finishes the word.
const bias = z.enum(["Bullish", "Bearish", "Neutral"]).optional().catch(undefined);
const confidence = z.enum(["Low", "Medium", "High"]).optional().catch(undefined);
const figure = z.string().optional();

const briefing = z.object({ type: z.literal("briefing"), asset: prose, event: prose.nullable(), verdict: prose });
const setup = z.object({ type: z.literal("setup"), asset: prose, bias, confidence, rationale: prose, verdict: prose });
const otherCards = [
  z.object({ type: z.literal("insight"), variant: z.never().optional(), headline: prose, body: prose, verdict: prose }),
  z.object({ type: z.literal("chart"), pattern: prose, bias, confidence, verdict: prose }),
  z.object({ type: z.literal("plan"), rationale: prose, verdict: prose }),
  z.object({ type: z.literal("projection"), verdict: prose }),
  z.object({ type: z.literal("calc"), verdict: prose }),
  z.object({ type: z.literal("guru"), name: prose, trackRecord: prose, verdict: prose }),
] as const;

/** Strip model-supplied numeric fields before adding tool results. */
export const askCardWordsSchema = z.discriminatedUnion("type", [briefing, setup, ...otherCards]);

export const askCardDraftSchema = z.object({
  card: z.discriminatedUnion("type", [
    briefing.extend({ price: figure, change: figure, direction: z.enum(["up", "down"]).optional(), level1: figure, level2: figure }),
    setup.extend({ entry: figure, stop: figure, target: figure, rr: figure }),
    ...otherCards,
  ]),
  uiMeta: askUiMetaSchema.optional(),
});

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
