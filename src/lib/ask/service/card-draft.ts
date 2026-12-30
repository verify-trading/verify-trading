import { parsePartialJson, type TextStreamPart, type ToolSet } from "ai";

import { askCardDraftSchema, askCardWordsSchema, type AskCardDraft, type AskCardWords } from "@/lib/ask/stream";

// Discovery can produce an ordinary insight. Its variant is assigned only
// during finalization, so exclude the whole turn, including any repair step.
const FIRM_TOOLS = new Set(["verify_entity", "list_verified_entities", "persist_discovered_prop_firm"]);

type MarketWords = Extract<AskCardWords, { type: "briefing" | "setup" }>;
type ToolResult = { toolName: string; input: unknown; output: unknown };

export function createCardDraftReader(
  emit: (draft: AskCardDraft | null) => void,
  addLiveFigures: (card: MarketWords, toolResults: ToolResult[]) => object,
) {
  const toolResults: ToolResult[] = [];
  let blocked = false;
  let activeId: string | undefined;
  let input = "";
  let previous = "";

  function clear() {
    if (previous) emit(null);
    previous = "";
    activeId = undefined;
    input = "";
  }

  return async (part: TextStreamPart<ToolSet>) => {
    if (blocked) return;
    if (part.type === "start-step") return clear();
    if (part.type === "tool-result") {
      toolResults.push(part);
      return;
    }
    if (part.type === "tool-input-start" || part.type === "tool-call") {
      if (FIRM_TOOLS.has(part.toolName)) {
        blocked = true;
        clear();
      } else if (part.type === "tool-input-start" && part.toolName === "submit_ask_card") {
        clear();
        activeId = part.id;
      }
      return;
    }
    if (part.type !== "tool-input-delta" || part.id !== activeId) return;

    // card_json is itself a JSON string inside the streamed tool arguments.
    // Repair only for preview. The tool still parses the original input strictly.
    input += part.delta;
    if (input.length > 64_000) return clear();
    const { value } = await parsePartialJson(input);
    if (!value || typeof value !== "object" || !("card_json" in value) || typeof value.card_json !== "string") return;
    const card = await parsePartialJson(value.card_json);
    if (!card.value || typeof card.value !== "object") return;
    const parsed = askCardWordsSchema.safeParse(card.value);
    if (!parsed.success) return;
    const words = parsed.data;
    if (words.type === "insight" && !words.headline && !words.body && !words.verdict) return;

    let candidate: object = { card: words };
    if (words.type === "briefing" || words.type === "setup") {
      // A partial symbol can match the wrong quote. Wait for the next field or a complete card.
      if (!words.asset || (card.state !== "successful-parse" && Object.keys(card.value).at(-1) === "asset")) return;
      candidate = addLiveFigures(words, toolResults);
    }
    // A market card without its live figures would open half empty, so it waits for the finished one.
    const draft = askCardDraftSchema.safeParse(candidate).data;
    if (!draft) return;
    const snapshot = JSON.stringify(draft);
    if (snapshot !== previous) {
      previous = snapshot;
      emit(draft);
    }
  };
}
