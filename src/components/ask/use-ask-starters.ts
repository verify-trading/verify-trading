"use client";

import { useQuery } from "@tanstack/react-query";

import { FALLBACK_STARTERS, isStarterValid, pickStarters, STARTER_VISIT_GAP_MS, startersUrl, type Starter } from "@/lib/ask/starters";

const STORAGE_KEY = "vt_ask_starters:v2";
const REFRESH_MS = 60_000;

/** `next` is chosen ahead of time, so a new visit can open on fresh questions without waiting. */
type Visit = { starters: Starter[]; next: Starter[]; country: string; at: number };

function savedStarters(country: string): Starter[] {
  try {
    const visit = JSON.parse(window.localStorage.getItem(STORAGE_KEY) ?? "null") as Visit | null;
    if (visit?.country !== country) return [];
    // While the screen is open this is saved every minute, so an old timestamp means they were away.
    const saved = Date.now() - visit.at < STARTER_VISIT_GAP_MS ? visit.starters : visit.next;
    return Array.isArray(saved) && saved.every((s) => typeof s?.id === "string" && typeof s.text === "string") ? saved : [];
  } catch {
    return [];
  }
}

async function loadStarters(country: string): Promise<Starter[]> {
  const pool = await fetch(startersUrl(country))
    .then((res) => (res.ok ? (res.json() as Promise<{ pool: Starter[] }>) : null))
    .then((body) => (body?.pool.length ? body.pool : null))
    .catch(() => null);

  const starters = pickStarters(pool ?? FALLBACK_STARTERS, savedStarters(country).map((s) => s.id), true);
  if (pool) {
    try {
      const next = pickStarters(pool, starters.map((s) => s.id), false);
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify({ starters, next, country, at: Date.now() } satisfies Visit));
    } catch {
      /* Storage blocked: questions may repeat between visits. */
    }
  }
  return starters;
}

/** The six questions for this visit. Rechecked every minute and on return; never delays typing. */
export function useAskStarters({ country, enabled }: { country: string | null; enabled: boolean }) {
  return useQuery({
    queryKey: ["ask-starters", country],
    queryFn: () => loadStarters(country ?? "XX"),
    enabled: enabled && country !== null,
    // Offline still has to resolve, to the general questions.
    networkMode: "always",
    // Until the check returns: the saved questions, or after a country change the ones on screen.
    placeholderData: (previous: Starter[] | undefined) => {
      // A news story may have been withdrawn since it was saved, so those wait for the check.
      const saved = country === null ? [] : savedStarters(country).filter((s) => s.category !== "news" && isStarterValid(s));
      return saved.length ? saved : previous;
    },
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    staleTime: REFRESH_MS / 2,
  });
}
