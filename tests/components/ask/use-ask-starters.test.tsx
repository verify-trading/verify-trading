// @vitest-environment jsdom

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, renderHook, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { useAskStarters } from "@/components/ask/use-ask-starters";
import { STARTER_VISIT_GAP_MS, type Starter } from "@/lib/ask/starters";

const starter = (id: string, category: Starter["category"] = "asset"): Starter => ({ id, category, text: id });
const POOL = Array.from({ length: 14 }, (_, i) => starter(`asset:${i}:levels`));
const KEY = "vt_ask_starters:v2";

function open(country = "GB") {
  const client = new QueryClient();
  return renderHook((country: string) => useAskStarters({ country, enabled: true }), {
    initialProps: country,
    wrapper: ({ children }) => <QueryClientProvider client={client}>{children}</QueryClientProvider>,
  });
}
const loaded = async (view: ReturnType<typeof open>) => {
  await waitFor(() => expect(view.result.current.isPlaceholderData || !view.result.current.data).toBe(false));
  return view.result.current.data!.map((s) => s.id);
};

describe("useAskStarters", () => {
  beforeEach(() => {
    window.localStorage.clear();
    vi.stubGlobal("fetch", vi.fn(async () => Response.json({ pool: POOL })));
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("opens on the saved questions at once and keeps them when the check returns", async () => {
    const first = await loaded(open());
    cleanup();
    const again = open();
    expect(again.result.current.data?.map((s) => s.id)).toEqual(first);
    expect(await loaded(again)).toEqual(first);
  });

  it("opens a new visit on different questions, also at once", async () => {
    const first = await loaded(open());
    cleanup();
    const saved = JSON.parse(window.localStorage.getItem(KEY)!);
    window.localStorage.setItem(KEY, JSON.stringify({ ...saved, at: Date.now() - STARTER_VISIT_GAP_MS - 1 }));
    const again = open();
    const shown = again.result.current.data!.map((s) => s.id);
    expect(shown.filter((id) => first.includes(id))).toEqual([]);
    expect(await loaded(again)).toEqual(shown);
  });

  it("keeps the row on screen while another country loads", async () => {
    const view = open();
    const before = await loaded(view);
    view.rerender("US");
    expect(view.result.current.data?.map((s) => s.id)).toEqual(before);
    await loaded(view);
  });

  it("ignores a malformed saved visit", async () => {
    window.localStorage.setItem(KEY, JSON.stringify({ country: "GB", at: Date.now(), starters: [null] }));
    const view = open();
    expect(view.result.current.data).toBeUndefined();
    expect(await loaded(view)).toHaveLength(6);
  });

  it("never opens on another country's, expired or possibly withdrawn questions", () => {
    const starters = [starter("news:1", "news"), { ...starter("event:1", "event"), validUntil: "2020-01-01T00:00:00Z" }];
    window.localStorage.setItem(KEY, JSON.stringify({ starters, next: [], country: "GB", at: Date.now() }));
    expect(open("GB").result.current.data).toBeUndefined();
    cleanup();
    window.localStorage.setItem(KEY, JSON.stringify({ starters: POOL, next: [], country: "GB", at: Date.now() }));
    expect(open("US").result.current.data).toBeUndefined();
  });
});
