import { fetchWithRetry } from "@/lib/http/fetch-with-retry";

/**
 * Confirmed stories for the starter questions, straight from the institutions that publish them.
 * Only titles we recognise become a question, and the question is a fixed template: nothing from a
 * feed is ever shown to a user.
 */
export const OFFICIAL_NEWS_CACHE_KEY = "starters:official-news";
/** A story older than this is no longer news. */
export const NEWS_LIFETIME_MS = 12 * 3_600_000;

export type OfficialStory = {
  /** Shared with calendar results ("US:gdp-data"), so the same release is asked about once. */
  key: string;
  text: string;
  publishedAt: string;
  title: string;
};
export type OfficialNews = { bySource: Record<string, OfficialStory[]> };

type Rule = [pattern: RegExp, key: string, text: string];
const figure = (name: string, asset: string) => `What does the new **${name}** figure mean for ${asset}?`;
const decision = (bank: string, asset: string) => `What does the latest **${bank} decision** mean for ${asset}?`;

const SOURCES: Array<{ id: string; url: string; rules: Rule[] }> = [
  {
    id: "fed",
    url: "https://www.federalreserve.gov/feeds/press_all.xml",
    rules: [[/issues FOMC statement/i, "US:interest-rate-decision", decision("Fed", "**gold**")]],
  },
  {
    id: "ecb",
    url: "https://www.ecb.europa.eu/rss/press.html",
    rules: [[/^Monetary policy decisions$/i, "EU:interest-rate-decision", decision("ECB", "the euro")]],
  },
  {
    id: "boe",
    url: "https://www.bankofengland.co.uk/rss/news",
    rules: [[/^Bank Rate (maintained|held|increased|raised|reduced|cut|lowered)/i, "GB:interest-rate-decision", decision("Bank of England", "the pound")]],
  },
  {
    id: "bea",
    url: "https://apps.bea.gov/rss/rss.xml",
    rules: [
      [/^(GDP \(|Gross Domestic Product[, (])/i, "US:gdp-data", figure("US GDP", "**gold**")],
      [/^Personal Income and Outlays,/i, "US:inflation-data", figure("US PCE inflation", "**gold**")],
      [/^U\.S\. International Trade in Goods and Services,/i, "US:trade-data", figure("US trade balance", "the dollar")],
    ],
  },
  {
    id: "ons",
    url: "https://www.ons.gov.uk/releasecalendar?rss",
    rules: [
      [/^Consumer price inflation, UK/i, "GB:inflation-data", figure("UK inflation", "the pound")],
      [/^GDP (monthly estimate|first quarterly estimate|quarterly national accounts), UK/i, "GB:gdp-data", figure("UK GDP", "the pound")],
      [/^Labour market overview, UK/i, "GB:unemployment-data", figure("UK unemployment", "the pound")],
      [/^Retail sales, Great Britain/i, "GB:retail-sales", figure("UK retail sales", "the pound")],
    ],
  },
  {
    id: "ustr",
    url: "https://ustr.gov/rss.xml",
    rules: [
      [/\btariffs?\b|\bsection (232|301)\b/i, "US:tariffs", "How might the latest **US tariff news** affect **EUR/USD**?"],
      [/\btrade (deal|agreement)\b.*\b(China|EU|European Union|Japan|United Kingdom|Canada|Mexico)\b|\b(China|EU|European Union|Japan|United Kingdom|Canada|Mexico)\b.*\btrade (deal|agreement)\b/i, "US:trade-deal", "How might the latest **US trade deal news** affect the dollar?"],
    ],
  },
];

const tag = (item: string, name: string) =>
  (item.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, "i"))?.[1] ?? "")
    .replace(/^\s*<!\[CDATA\[|\]\]>\s*$/g, "")
    .replace(/&amp;/g, "&")
    .trim();

export function parseStories(xml: string, rules: Rule[], now: number): OfficialStory[] {
  const stories = new Map<string, OfficialStory>();
  for (const [item] of xml.matchAll(/<item[\s>][\s\S]*?<\/item>/gi)) {
    const title = tag(item, "title");
    const published = Date.parse(tag(item, "pubDate"));
    const rule = rules.find(([pattern]) => pattern.test(title));
    // Release calendars also list what is still to come.
    if (!rule || !Number.isFinite(published) || published > now || now - published > NEWS_LIFETIME_MS) continue;
    const [, key, text] = rule;
    const known = stories.get(key);
    if (!known || Date.parse(known.publishedAt) < published) stories.set(key, { key, text, title, publishedAt: new Date(published).toISOString() });
  }
  return [...stories.values()];
}

/**
 * Every feed, read afresh: a story its publisher has taken down is gone on the next run. A feed that
 * could not be read keeps its previous stories, which still expire on time.
 */
export async function fetchOfficialNews(previous: OfficialNews | null, now = Date.now()): Promise<OfficialNews & { failed: string[] }> {
  const failed: string[] = [];
  const entries = await Promise.all(
    SOURCES.map(async ({ id, url, rules }) => {
      try {
        // No Accept header: BEA answers 406 to an RSS one.
        const response = await fetchWithRetry(url, { cache: "no-store" }, { attempts: 1, timeoutMs: 8_000 });
        const xml = response.ok ? await response.text() : "";
        if (!/<(rss|rdf|feed)[\s:>]/i.test(xml)) throw new Error(`Feed answered ${response.status}`);
        return [id, parseStories(xml, rules, now)] as const;
      } catch {
        failed.push(id);
        return [id, previous?.bySource?.[id] ?? []] as const;
      }
    }),
  );
  return { bySource: Object.fromEntries(entries), failed };
}
