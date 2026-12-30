import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/markets/twelve-data-adapter", () => ({ readCacheRow: vi.fn() }));

import { loadIntelligenceContext } from "@/lib/markets/ask-context";
import { readCacheRow } from "@/lib/markets/twelve-data-adapter";

const asset = (level: string) => ({ level, bias: "Neutral", verdict: `Watch ${level}.` });
const brief = {
  date: "2026-12-29",
  generatedAt: "2026-12-29T07:00:00Z",
  overview: "Geopolitics is the main risk driver.",
  gold: asset("3591.70"),
  oil: asset("79.97"),
  eurusd: asset("1.0674"),
  gbpusd: asset("1.2793"),
  session_tone: "Cautious and risk-aware.",
};
const item = { id: "1", title: "China Shifts Exposure", source: "Reuters", publishedAt: "2026-12-29T06:00:00Z", summary: "Capital is moving to equity." };
const ASK_BRIEF = "Based on the Daily Market Brief for Dec 29, 2026 — what should I focus on first?";
const ASK_HEADLINE = `${item.title} — what does this mean for my trades today?`;

describe("loadIntelligenceContext", () => {
  beforeEach(() => {
    vi.mocked(readCacheRow).mockReset().mockImplementation(async (key) => ({
      payload: (key === "intelligence:news" ? { updatedAt: "", items: [item] } : brief) as never,
      fetchedAt: null,
    }));
  });

  it("gives Ask the whole brief when the question names it", async () => {
    const context = await loadIntelligenceContext(ASK_BRIEF);
    for (const text of [brief.date, brief.overview, "Gold: 3591.70, Neutral. Watch 3591.70.", brief.session_tone]) {
      expect(context).toContain(text);
    }
    expect(context).not.toContain("DXY"); // absent from this brief
  });

  it("gives the latest brief, with its date, when the page was open since an older one", async () => {
    expect(await loadIntelligenceContext(ASK_BRIEF.replace("Dec 29", "Dec 28"))).toContain(`dated ${brief.date}`);
  });

  it("uses the same fallback brief as the Intelligence tab", async () => {
    vi.mocked(readCacheRow).mockResolvedValueOnce(null).mockResolvedValueOnce({
      payload: { dailyBrief: brief }, fetchedAt: null,
    });
    expect(await loadIntelligenceContext(ASK_BRIEF)).toContain(brief.overview);
  });

  it("gives Ask the summary behind a radar headline", async () => {
    expect(await loadIntelligenceContext(ASK_HEADLINE)).toContain(item.summary);
  });

  it("keeps the brief for a follow-up, and the newest subject wins", async () => {
    const history = [{ role: "user", content: ASK_BRIEF }, { role: "assistant", content: "Gold." }];
    expect(await loadIntelligenceContext("and the euro?", history)).toContain(brief.overview);
    expect(await loadIntelligenceContext(ASK_HEADLINE, history)).toContain(item.summary);
  });

  it("reads nothing for unrelated questions", async () => {
    expect(await loadIntelligenceContext("Brief me on Gold: what's driving it today?")).toBeNull();
    expect(readCacheRow).not.toHaveBeenCalled();
  });

  it("never fails the answer when the read fails", async () => {
    vi.mocked(readCacheRow).mockRejectedValue(new Error("down"));
    expect(await loadIntelligenceContext(ASK_BRIEF)).toBeNull();
  });
});
