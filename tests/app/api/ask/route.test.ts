import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/ask/routing", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@/lib/ask/routing")>();
  return {
    ...actual,
    routeAskMessage: vi.fn((input) => actual.routeAskMessage(input, {
      classify: async () => ({ intent: input.message === "I need a broker" ? "pick_firm" : "other" }),
      lookupExact: async () => null,
    })),
  };
});

vi.mock("@/lib/ask/pipeline", () => ({
  generateAskResponse: vi.fn(),
}));

vi.mock("@/lib/ask/persistence", () => ({
  getAskPersistence: vi.fn(),
}));

vi.mock("@/lib/auth/session", () => ({
  getSessionUser: vi.fn(),
}));

vi.mock("@/lib/rate-limit/reserve-ask-query", () => ({
  reserveAskQuery: vi.fn(),
}));

vi.mock("@/lib/markets/ask-context", () => ({
  loadIntelligenceContext: vi.fn(async () => "the brief"),
}));

import { routeAskMessage } from "@/lib/ask/routing";

import { POST } from "@/app/api/ask/route";
import { fallbackInsightCard } from "@/lib/ask/contracts";
import { getAskPersistence } from "@/lib/ask/persistence";
import { getSessionUser } from "@/lib/auth/session";
import { defaultAskImagePrompt } from "@/lib/ask/prompt";
import { reserveAskQuery } from "@/lib/rate-limit/reserve-ask-query";
import { FREE_DAILY_ASK_LIMIT, PRO_DAILY_ASK_LIMIT } from "@/lib/rate-limit/usage";
import { generateAskResponse } from "@/lib/ask/pipeline";

async function readResponseJson(response: Response) {
  return await response.json();
}

describe("POST /api/ask", () => {
  const listSessions = vi.fn();
  const loadHistory = vi.fn();
  const loadSessionMemory = vi.fn();
  const loadThreadPage = vi.fn();
  const saveExchange = vi.fn();

  beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(getSessionUser).mockResolvedValue({
      user: { id: "00000000-0000-0000-0000-000000000001" } as never,
      supabase: {} as never,
    });
    vi.mocked(reserveAskQuery).mockResolvedValue({
      ok: true,
      tier: "free",
      remaining: FREE_DAILY_ASK_LIMIT - 1,
    });
    vi.mocked(getAskPersistence).mockReturnValue({
      listSessions,
      deleteSession: vi.fn(),
      loadHistory,
      loadSessionMemory,
      loadThreadPage,
      saveExchange,
    });
    loadHistory.mockResolvedValue([]);
    loadSessionMemory.mockResolvedValue(null);
    loadThreadPage.mockResolvedValue({ messages: [], nextCursor: null });
    saveExchange.mockResolvedValue(undefined);
  });

  it.each([true, false])("sends transient drafts only to opted-in clients (opt-in %s)", async optedIn => {
    vi.mocked(generateAskResponse).mockImplementationOnce(async (_, __, callbacks) => {
      callbacks?.onDraft?.({ card: { type: "insight", headline: "Partial headline" } });
      return { data: fallbackInsightCard, sessionId: crypto.randomUUID(), messageId: crypto.randomUUID() };
    });
    const response = await POST(new Request("http://localhost/api/ask", {
      method: "POST",
      headers: optedIn ? { "x-ask-card-drafts": "1" } : {},
      body: JSON.stringify({ message: "Explain leverage" }),
    }));
    const events = (await response.text()).split("\n")
      .filter(line => line.startsWith("data: {"))
      .map(line => JSON.parse(line.slice(6)));
    expect(events.filter(event => event.type === "data-card-draft")).toEqual(optedIn ? [{
      type: "data-card-draft",
      data: { card: { type: "insight", headline: "Partial headline" } },
      transient: true,
    }] : []);
    expect(events.filter(event => event.type === "text-delta")).toEqual([
      { type: "text-delta", id: "card-1", delta: JSON.stringify(fallbackInsightCard) },
    ]);
    expect(saveExchange).toHaveBeenCalledTimes(1);
    expect(saveExchange).toHaveBeenCalledWith(expect.objectContaining({ assistantCard: fallbackInsightCard }));
  });

  it("keeps clarification free even after the daily allowance is exhausted", async () => {
    vi.mocked(reserveAskQuery).mockResolvedValue({ ok: false, reason: "daily_limit", remaining: 0 });
    const response = await POST(new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify({ message: "I need a broker" }), headers: { "Content-Type": "application/json" } }));
    expect(response.status).toBe(200);
    const body = await response.text();
    expect(body).toContain("Which country are you based in?");
    expect(reserveAskQuery).not.toHaveBeenCalled();
    expect(routeAskMessage).toHaveBeenCalledTimes(1);
    expect(generateAskResponse).not.toHaveBeenCalled();
    expect(saveExchange).toHaveBeenCalledTimes(1);
  });

  it.each([["pro", "the brief"], ["free", null]] as const)("passes the daily brief to Ask for %s users only when it is theirs", async (tier, intelligenceContext) => {
    vi.mocked(reserveAskQuery).mockResolvedValue({ ok: true, tier, remaining: 1 });
    vi.mocked(generateAskResponse).mockResolvedValue({ data: fallbackInsightCard, sessionId: crypto.randomUUID(), messageId: crypto.randomUUID() });
    const response = await POST(new Request("http://localhost/api/ask", { method: "POST", body: JSON.stringify({ message: "What does the daily brief say?" }), headers: { "Content-Type": "application/json" } }));
    await response.text();
    expect(vi.mocked(generateAskResponse).mock.calls.at(-1)?.[1]).toMatchObject({ intelligenceContext });
  });

  it("returns a generated card response", async () => {
    vi.mocked(generateAskResponse).mockResolvedValue({
      data: fallbackInsightCard,
      uiMeta: {
        marketSeries: [1, 2, 3],
      },
      sessionId: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
    });

    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "Why am I overtrading?",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const body = await response.text();
    expect(body).toContain('"type":"text-delta"');
    expect(body).toContain("Need More Detail");
    expect(body).toContain('"type":"data-ui-meta"');
    expect(loadHistory).toHaveBeenCalledTimes(1);
    expect(saveExchange).toHaveBeenCalledTimes(1);
  });

  it("returns 400 for an invalid request body", async () => {
    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(400);
    await expect(readResponseJson(response)).resolves.toEqual({
      error: "invalid_request",
      message: "The Ask request body is invalid.",
    });
    expect(reserveAskQuery).not.toHaveBeenCalled();
  });

  it("returns 400 when the request body is not valid JSON", async () => {
    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: "{broken",
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(400);
    await expect(readResponseJson(response)).resolves.toEqual({
      error: "invalid_request",
      message: "The Ask request body is invalid.",
    });
    expect(reserveAskQuery).not.toHaveBeenCalled();
  });

  it("uses persisted history when it exists", async () => {
    loadHistory.mockResolvedValue([
      { role: "user", content: "Previous question" },
      { role: "assistant", content: JSON.stringify(fallbackInsightCard) },
    ]);
    vi.mocked(generateAskResponse).mockResolvedValue({
      data: fallbackInsightCard,
      sessionId: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
    });

    await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "Follow-up question",
          history: [{ role: "user", content: "Local fallback history" }],
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(generateAskResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        history: [
          { role: "user", content: "Previous question" },
          { role: "assistant", content: JSON.stringify(fallbackInsightCard) },
        ],
      }),
      { route: { kind: "model" }, intelligenceContext: null },
      expect.objectContaining({ onToolCall: expect.any(Function) }),
    );
  });

  it("loads persisted session memory and saves an updated summary", async () => {
    loadSessionMemory.mockResolvedValue({
      activeAsset: "GOLD / XAUUSD",
      lastCardType: "setup",
      activeSide: "buy",
      recentUserGoals: ["What price should I buy gold at?"],
    });
    vi.mocked(generateAskResponse).mockResolvedValue({
      data: fallbackInsightCard,
      sessionId: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
    });

    await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "Should I wait for confirmation?",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(generateAskResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionMemory: expect.objectContaining({
          activeAsset: "GOLD / XAUUSD",
          activeSide: "buy",
        }),
      }),
      { route: { kind: "model" }, intelligenceContext: null },
      expect.objectContaining({ onToolCall: expect.any(Function) }),
    );
    expect(saveExchange).toHaveBeenCalledWith(
      expect.objectContaining({
        sessionMemory: expect.objectContaining({
          activeAsset: "GOLD / XAUUSD",
          recentUserGoals: expect.arrayContaining(["Should I wait for confirmation?"]),
        }),
      }),
    );
  });

  it("uses request history when persisted history loading fails", async () => {
    loadHistory.mockRejectedValue(new Error("db unavailable"));
    vi.mocked(generateAskResponse).mockResolvedValue({
      data: fallbackInsightCard,
      sessionId: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
    });

    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "Follow-up question",
          history: [{ role: "user", content: "Local fallback history" }],
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(generateAskResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        history: [{ role: "user", content: "Local fallback history" }],
      }),
      { route: { kind: "model" }, intelligenceContext: null },
      expect.objectContaining({ onToolCall: expect.any(Function) }),
    );
  });

  it("still streams a response when persistence save fails", async () => {
    saveExchange.mockRejectedValue(new Error("write failed"));
    vi.mocked(generateAskResponse).mockResolvedValue({
      data: fallbackInsightCard,
      sessionId: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
    });

    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "Persist this",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(saveExchange).toHaveBeenCalledTimes(1);
  });

  it("uses the default image prompt internally without persisting it as the user message", async () => {
    vi.mocked(generateAskResponse).mockResolvedValue({
      data: fallbackInsightCard,
      sessionId: crypto.randomUUID(),
      messageId: crypto.randomUUID(),
    });

    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "",
          image: "data:image/png;base64,Zm9v",
          attachmentMeta: {
            fileName: "chart.png",
            mimeType: "image/png",
            size: 512,
          },
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(generateAskResponse).toHaveBeenCalledWith(
      expect.objectContaining({
        message: defaultAskImagePrompt,
      }),
      { route: { kind: "model" }, intelligenceContext: null },
      expect.objectContaining({ onToolCall: expect.any(Function) }),
    );
    expect(saveExchange).toHaveBeenCalledWith(
      expect.objectContaining({
        userMessage: "",
      }),
    );
  });

  it("returns 401 when there is no session", async () => {
    vi.mocked(getSessionUser).mockResolvedValue(null);

    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "Hello",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(401);
    await expect(readResponseJson(response)).resolves.toEqual({
      error: "unauthorized",
      message: "Sign in to use Ask.",
    });
  });

  it("returns 429 when the daily free limit is reached", async () => {
    vi.mocked(reserveAskQuery).mockResolvedValue({
      ok: false,
      reason: "daily_limit",
      remaining: 0,
    });

    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "Another ask",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(429);
    const json = await readResponseJson(response);
    expect(json.error).toBe("rate_limited");
    expect(json.message).toBe(`You have used today’s ${FREE_DAILY_ASK_LIMIT} free chats.`);
    expect(json.remaining).toBe(0);
  });

  it("returns 429 when the Pro fair-use limit is reached", async () => {
    vi.mocked(reserveAskQuery).mockResolvedValue({
      ok: false,
      reason: "pro_fair_use_limit",
      remaining: 0,
    });

    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "Another ask",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(429);
    const json = await readResponseJson(response);
    expect(json.error).toBe("rate_limited");
    expect(json.message).toBe(`You have reached today’s ${PRO_DAILY_ASK_LIMIT} Pro fair-use chats.`);
    expect(json.remaining).toBe(0);
  });

  it("returns a stream when the service throws inside the stream (error is surfaced in SSE)", async () => {
    vi.mocked(generateAskResponse).mockRejectedValue(new Error("boom"));

    const response = await POST(
      new Request("http://localhost/api/ask", {
        method: "POST",
        body: JSON.stringify({
          message: "Break it",
        }),
        headers: {
          "Content-Type": "application/json",
        },
      }),
    );

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("text/event-stream");
    const body = await response.text();
    // The raw internal error must NOT leak to the client; a safe message is sent.
    expect(body).not.toContain("boom");
    expect(body).toContain("Could not get an answer");
  });
});
