"use client";

import { ChevronDown, Globe, Pause, Play } from "lucide-react";
import { useEffect, useRef, useState } from "react";

import { isStarterValid, starterPlainText, type Starter } from "@/lib/ask/starters";
import { countryName } from "@/lib/compare/bts";
import { COUNTRY_OPTIONS, saveVisitorCountry } from "@/lib/compare/visitor-country";

const SPEED_PX_PER_S = 24;
const FIRST_HOLD_MS = 1_500;
/** After a swipe, let the glide finish before moving again. */
const AFTER_TOUCH_MS = 1_500;

const prefersReducedMotion = () => window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;

function StarterText({ text }: { text: string }) {
  return text.split("**").map((part, i) =>
    i % 2 ? (
      <strong key={i} className="font-semibold text-white">
        {part}
      </strong>
    ) : (
      part
    ),
  );
}

/**
 * One row of questions drifting right to left above the composer. It is a real scroll container that
 * we nudge, so swiping, trackpads and "a swipe is not a tap" all come from the browser.
 * The list is drawn twice; jumping back by one copy is invisible, which makes the loop.
 */
export function AskStarterRow({
  starters,
  country,
  onSelect,
  onExpired,
}: {
  starters: Starter[];
  country: string;
  onSelect: (question: string) => void;
  /** A question went out of date between refreshes and was tapped. */
  onExpired: () => void;
}) {
  const scrollerRef = useRef<HTMLDivElement | null>(null);
  const holdUntilRef = useRef(0);
  const hoverRef = useRef(false);
  const touchRef = useRef(false);
  const focusRef = useRef(false);
  const [paused, setPaused] = useState(prefersReducedMotion);

  useEffect(() => {
    const scroller = scrollerRef.current;
    if (!scroller || paused) return;
    holdUntilRef.current = performance.now() + FIRST_HOLD_MS;
    // Browsers round scrollLeft, so the exact position is kept here.
    let position = scroller.scrollLeft;
    let last = performance.now();
    let frame = 0;
    const step = (now: number) => {
      const elapsed = Math.min(now - last, 100);
      last = now;
      const loop = scroller.scrollWidth / 2;
      if (hoverRef.current || touchRef.current || focusRef.current || now < holdUntilRef.current) {
        position = scroller.scrollLeft;
      } else if (loop > 0) {
        // Moved by the user since the last frame: carry on from there.
        if (Math.abs(scroller.scrollLeft - position) > 2) position = scroller.scrollLeft;
        position += (elapsed / 1000) * SPEED_PX_PER_S;
        if (position >= loop) position -= loop;
        scroller.scrollLeft = position;
      }
      frame = requestAnimationFrame(step);
    };
    frame = requestAnimationFrame(step);
    return () => cancelAnimationFrame(frame);
  }, [paused]);

  const releaseTouch = () => {
    touchRef.current = false;
    holdUntilRef.current = performance.now() + AFTER_TOUCH_MS;
  };

  return (
    // Same side padding as the composer below, so their edges line up from tablet up.
    <section aria-label="Suggested questions" className="w-full pb-2 sm:px-6 sm:pb-1">
      <div className="mx-auto w-full max-w-4xl">
      <div className="flex items-center justify-between px-4 pb-2 text-xs text-white/60 sm:px-1">
        <span className="relative inline-flex min-h-8 items-center gap-1.5 rounded-md focus-within:ring-1 focus-within:ring-white/40">
          <Globe className="size-3.5" aria-hidden />
          <span aria-hidden>{countryName(country)}</span>
          <ChevronDown className="size-3.5" aria-hidden />
          <select
            aria-label="Country for these questions"
            value={country}
            onChange={(event) => saveVisitorCountry(event.target.value)}
            className="absolute inset-0 cursor-pointer opacity-0"
          >
            <option value="XX">Global</option>
            {COUNTRY_OPTIONS.map((code) => (
              <option key={code} value={code}>
                {countryName(code)}
              </option>
            ))}
          </select>
        </span>
        <button
          type="button"
          onClick={() => setPaused((value) => !value)}
          // The ::after makes the tap area 44px tall without moving anything.
          className="relative inline-flex min-h-8 cursor-pointer items-center gap-1.5 rounded-md transition after:absolute after:-inset-x-2 after:-inset-y-1.5 hover:text-white"
        >
          {paused ? <Play className="size-3.5" aria-hidden /> : <Pause className="size-3.5" aria-hidden />}
          {paused ? "Play" : "Pause"}
        </button>
      </div>
      <div
        ref={scrollerRef}
        className="hide-scrollbar overflow-x-auto overscroll-x-contain [mask-image:linear-gradient(to_right,transparent,black_1.25rem,black_calc(100%-1.25rem),transparent)]"
        onPointerEnter={(event) => {
          if (event.pointerType === "mouse") hoverRef.current = true;
        }}
        onPointerLeave={() => {
          hoverRef.current = false;
        }}
        onTouchStart={() => {
          touchRef.current = true;
        }}
        onTouchEnd={releaseTouch}
        onTouchCancel={releaseTouch}
        onFocus={(event) => {
          focusRef.current = event.target.matches(":focus-visible");
        }}
        onBlur={() => {
          focusRef.current = false;
        }}
      >
        <div className="flex w-max">
          {[0, 1].map((copy) => (
            <ul key={copy} aria-hidden={copy === 1} className="flex gap-2.5 pl-2.5">
              {starters.map((starter) => (
                <li key={starter.id} className="shrink-0">
                  <button
                    type="button"
                    tabIndex={copy === 1 ? -1 : undefined}
                    onClick={() => (isStarterValid(starter) ? onSelect(starterPlainText(starter.text)) : onExpired())}
                    className="min-h-11 cursor-pointer whitespace-nowrap rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-2.5 text-sm font-medium text-white/85 transition hover:border-[rgba(76,110,245,0.35)] hover:bg-[rgba(76,110,245,0.08)] hover:text-white"
                  >
                    <StarterText text={starter.text} />
                  </button>
                </li>
              ))}
            </ul>
          ))}
        </div>
      </div>
      </div>
    </section>
  );
}
