import { eventTopic } from "@/lib/ask/starters";
import type { EconomicEventItem } from "@/lib/markets/economic-calendar";

/**
 * The calendar plan allows 50 requests a month and the daily refresh uses up to 31. The rest go on
 * fetching results soon after the biggest releases, so "What does the new US inflation figure
 * mean?" can appear the same day.
 */
export const RESULT_FETCH_CACHE_KEY = "events:economic:result-fetches";
export const MAX_RESULT_FETCHES_PER_MONTH = 15;
export type ResultFetchCount = { month: string; count: number };

const COUNTRIES = new Set(["US", "GB"]);
const MINUTE_MS = 60_000;
/** Tried shortly after a release, and once more if the figure was not there yet. */
const TRY_AFTER_MS = [5 * MINUTE_MS, 90 * MINUTE_MS];
const RESULT_LIFETIME_MS = 6 * 60 * MINUTE_MS;

export function needsResultFetch(events: EconomicEventItem[], fetchedAt: string | null | undefined, now: number): boolean {
  const fetched = Date.parse(fetchedAt ?? "");
  if (!Number.isFinite(fetched)) return false;
  return events.some((event) => {
    const age = now - Date.parse(event.timeUtc);
    if (event.impact !== "high" || event.actual || !COUNTRIES.has(event.country) || !eventTopic(event.event) || !(age < RESULT_LIFETIME_MS)) return false;
    return TRY_AFTER_MS.some((delay) => age >= delay && fetched < Date.parse(event.timeUtc) + delay);
  });
}

/** This month's count with one more fetch, or null once the allowance is used. */
export function takeResultFetch(used: ResultFetchCount | null | undefined, now: number): ResultFetchCount | null {
  const month = new Date(now).toISOString().slice(0, 7);
  const count = used?.month === month ? used.count : 0;
  return count >= MAX_RESULT_FETCHES_PER_MONTH ? null : { month, count: count + 1 };
}
