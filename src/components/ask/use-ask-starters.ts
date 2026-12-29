"use client";

import { keepPreviousData, useQuery } from "@tanstack/react-query";

import { FALLBACK_STARTERS, pickStarters, STARTER_VISIT_GAP_MS, type Starter } from "@/lib/ask/starters";

const STORAGE_PREFIX = "vt_ask_starters";
const REFRESH_MS = 60_000;

type Visit = { ids: string[]; country: string; at: number };

function readVisit(key: string): Visit | null {
  try {
    const value = JSON.parse(window.localStorage.getItem(key) ?? "null") as Visit | null;
    return Array.isArray(value?.ids) ? value : null;
  } catch {
    return null;
  }
}

async function loadStarters(country: string, userId: string | undefined): Promise<Starter[]> {
  const pool = await fetch(`/api/ask/starters?country=${country}`)
    .then((res) => (res.ok ? (res.json() as Promise<{ pool: Starter[] }>) : null))
    .then((body) => (body?.pool.length ? body.pool : null))
    .catch(() => null);

  const key = `${STORAGE_PREFIX}:${userId ?? "anonymous"}`;
  const last = readVisit(key);
  // While the screen is open this runs every minute, so an old timestamp means they were away.
  const sameVisit = last !== null && last.country === country && Date.now() - last.at < STARTER_VISIT_GAP_MS;
  const starters = pickStarters(pool ?? FALLBACK_STARTERS, last?.ids ?? [], sameVisit);
  if (pool) {
    try {
      window.localStorage.setItem(key, JSON.stringify({ ids: starters.map((s) => s.id), country, at: Date.now() } satisfies Visit));
    } catch {
      /* Storage blocked: questions may repeat between visits. */
    }
  }
  return starters;
}

/** The six questions for this visit. Rechecked every minute and on return; never delays typing. */
export function useAskStarters({ country, userId, enabled }: { country: string | null; userId: string | undefined; enabled: boolean }) {
  return useQuery({
    queryKey: ["ask-starters", userId ?? null, country],
    queryFn: () => loadStarters(country ?? "XX", userId),
    enabled: enabled && country !== null,
    // Offline still has to resolve, to the general questions.
    networkMode: "always",
    // Changing country keeps the row in place while the new questions load.
    placeholderData: keepPreviousData,
    refetchInterval: REFRESH_MS,
    refetchOnWindowFocus: true,
    staleTime: REFRESH_MS / 2,
  });
}
