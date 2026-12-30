import { unstable_cache } from "next/cache";
import { NextResponse } from "next/server";

import { buildStarterPool, isAskable, STARTER_BROKERS, STARTER_LOCAL_BROKERS, STARTER_PROP_FIRMS, starterLicence, type StarterFirm } from "@/lib/ask/starters";
import { countryName, normalizeCountry } from "@/lib/compare/bts";
import { getCountryRows } from "@/lib/compare/bts-data";
import { propFirmAccess } from "@/lib/compare/prop-firm-access";
import { OFFICIAL_NEWS_CACHE_KEY, type OfficialNews } from "@/lib/markets/official-news";
import type { EconomicCalendarSnapshot } from "@/lib/markets/economic-calendar";
import { ECONOMIC_CALENDAR_CACHE_KEY } from "@/lib/markets/rapidapi-economic-calendar";
import { isCacheFresh, readCacheRow, type TwelveDataQuote } from "@/lib/markets/twelve-data-adapter";
import { getSupabaseAdminClient } from "@/lib/supabase/admin";

const HOUR_MS = 3_600_000;

/** Which of the well-known firms we hold a record for. Rebuilt every 48 hours. */
const getStarterFirms = unstable_cache(
  async () => {
    const client = getSupabaseAdminClient();
    if (!client) throw new Error("Supabase admin client not available");
    const { data, error } = await client
      .from("verified_entities")
      .select("name, entity_type, bts_entity_id, bts:bts_scores(verdict)")
      .in("name", [...STARTER_BROKERS, ...STARTER_LOCAL_BROKERS, ...STARTER_PROP_FIRMS])
      .not("bts_entity_id", "is", null);
    if (error) throw error;
    return data as unknown as Array<{ name: string; entity_type: string; bts_entity_id: string; bts: { verdict: string } | null }>;
  },
  ["ask-starter-firms-v5"],
  { revalidate: 48 * 3600, tags: ["bts"] },
);

/**
 * The question pool for one country. Public facts only, so the CDN may share it between users;
 * each device picks its own six. The apps have no cookie, so they may leave the country out and get
 * the one the request came from; that answer is theirs alone and is not shared.
 * A failed source drops its questions, never the whole row.
 */
export async function GET(request: Request) {
  const asked = new URL(request.url).searchParams.get("country");
  const country = normalizeCountry(asked ?? request.headers.get("x-vercel-ip-country"));
  const [firms, rows, calendar, quotes, news] = await Promise.all([
    getStarterFirms().catch(() => []),
    country === "XX" ? {} : getCountryRows(country).catch(() => ({})),
    readCacheRow<EconomicCalendarSnapshot>(ECONOMIC_CALENDAR_CACHE_KEY).catch(() => null),
    readCacheRow<{ quotes?: Record<string, TwelveDataQuote> }>("quotes:all").catch(() => null),
    readCacheRow<OfficialNews>(OFFICIAL_NEWS_CACHE_KEY).catch(() => null),
  ]);
  const fits = rows as Record<string, { fit: string | null; licences: string | null }>;
  const ofType = (type: string): StarterFirm[] =>
    firms
      .filter((f) => f.entity_type === type && isAskable(f.bts?.verdict, fits[f.bts_entity_id]?.fit))
      .map((f) => ({ name: f.name, licence: starterLicence(country, fits[f.bts_entity_id]) }));

  const pool = buildStarterPool({
    countryName: country === "XX" ? null : countryName(country),
    events: isCacheFresh(calendar?.fetchedAt, 36 * HOUR_MS) ? (calendar?.payload.items ?? []) : [],
    quotes: isCacheFresh(quotes?.fetchedAt, 3 * HOUR_MS) ? (quotes?.payload.quotes ?? {}) : {},
    brokers: ofType("broker"),
    propFirms: ofType("propfirm").map(({ name }) => ({ name, accessKnown: propFirmAccess(name, country) !== null })),
    // Not refreshed lately means a withdrawn story could still be here, so show none.
    news: isCacheFresh(news?.fetchedAt, 2 * HOUR_MS) ? Object.values(news?.payload.bySource ?? {}).flat() : [],
  });
  return NextResponse.json({ country, pool }, { headers: { "Cache-Control": asked ? "public, s-maxage=60, stale-while-revalidate=3600" : "private, no-store" } });
}
