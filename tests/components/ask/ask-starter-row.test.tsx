// @vitest-environment jsdom

import "@testing-library/jest-dom/vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AskStarterRow } from "@/components/ask/ask-starter-row";
import type { Starter } from "@/lib/ask/starters";

const STARTERS: Starter[] = [
  { id: "asset:gold:levels", category: "asset", text: "Which **gold** levels matter this week?" },
  { id: "event:US:gdp:next", category: "event", text: "Old event?", validUntil: "2020-01-01T00:00:00Z" },
];

describe("AskStarterRow", () => {
  let frames: FrameRequestCallback[] = [];
  let now = 0;
  const advance = (ms: number) => {
    for (const end = now + ms; now < end; ) {
      now += 50;
      const due = frames;
      frames = [];
      act(() => due.forEach((frame) => frame(now)));
    }
  };

  beforeEach(() => {
    frames = [];
    now = 0;
    vi.spyOn(performance, "now").mockImplementation(() => now);
    vi.stubGlobal("requestAnimationFrame", (frame: FrameRequestCallback) => frames.push(frame));
    vi.stubGlobal("cancelAnimationFrame", () => {
      frames = [];
    });
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  function setup() {
    const onSelect = vi.fn();
    const onExpired = vi.fn();
    render(<AskStarterRow starters={STARTERS} country="GB" onSelect={onSelect} onExpired={onExpired} />);
    const scroller = screen.getAllByRole("list")[0].parentElement!.parentElement!;
    Object.defineProperty(scroller, "scrollWidth", { value: 200 });
    return { scroller, onSelect, onExpired };
  }

  it("holds the first question 1.5s, then moves about 24px a second and loops", () => {
    const { scroller } = setup();
    advance(1_400);
    expect(scroller.scrollLeft).toBe(0);
    advance(1_100);
    expect(scroller.scrollLeft).toBeGreaterThan(20);
    expect(scroller.scrollLeft).toBeLessThan(28);
    advance(4_000);
    expect(scroller.scrollLeft).toBeLessThan(100);
  });

  it("stops while touched, then carries on", () => {
    const { scroller } = setup();
    advance(2_500);
    fireEvent.touchStart(scroller);
    const held = scroller.scrollLeft;
    advance(1_000);
    expect(scroller.scrollLeft).toBe(held);
    fireEvent.touchEnd(scroller);
    advance(1_000);
    expect(scroller.scrollLeft).toBe(held);
    advance(2_000);
    expect(scroller.scrollLeft).toBeGreaterThan(held);
  });

  it("stops on Pause and moves again on Play", () => {
    const { scroller } = setup();
    advance(2_500);
    fireEvent.click(screen.getByRole("button", { name: "Pause" }));
    const held = scroller.scrollLeft;
    advance(3_000);
    expect(scroller.scrollLeft).toBe(held);
    fireEvent.click(screen.getByRole("button", { name: "Play" }));
    advance(2_500);
    expect(scroller.scrollLeft).toBeGreaterThan(held);
  });

  it("changes country from the menu and saves the choice", () => {
    vi.stubGlobal("ResizeObserver", class { observe() {} unobserve() {} disconnect() {} });
    setup();
    fireEvent.keyDown(screen.getByRole("button", { name: "Country for these questions: United Kingdom" }), { key: "Enter" });
    expect(screen.getAllByRole("menuitemradio")).toHaveLength(67);
    expect(screen.getByRole("menuitemradio", { name: "United Kingdom" })).toBeChecked();
    fireEvent.click(screen.getByRole("menuitemradio", { name: "Australia" }));
    expect(document.cookie).toContain("vt_country=AU");
    document.cookie = "vt_country=; max-age=0; path=/";
  });

  it("gives the plain question on tap, and refuses one that has expired", () => {
    const { onSelect, onExpired } = setup();
    fireEvent.click(screen.getByRole("button", { name: "Which gold levels matter this week?" }));
    expect(onSelect).toHaveBeenCalledWith("Which gold levels matter this week?");
    fireEvent.click(screen.getByRole("button", { name: "Old event?" }));
    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onExpired).toHaveBeenCalledTimes(1);
  });
});
