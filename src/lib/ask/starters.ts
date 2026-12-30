import type { EconomicEventItem } from "@/lib/markets/economic-calendar";
import { NEWS_LIFETIME_MS, type OfficialStory } from "@/lib/markets/official-news";

/**
 * Starter questions for the empty Ask screen: fixed templates filled from data we already hold
 * (calendar, quotes, firm records). No AI call. Shared by the web row and, later, the apps.
 */
export type StarterCategory = "event" | "news" | "asset" | "broker" | "propfirm" | "risk";
export type Starter = {
  /** Topic id: stable between refreshes, so a device can avoid repeats. */
  id: string;
  category: StarterCategory;
  /** `**word**` marks the bold words; use starterPlainText() for the question itself. */
  text: string;
  /** ISO. Past this moment the question no longer makes sense and must not be shown. */
  validUntil?: string;
  /** Shown before others in its category. */
  urgent?: boolean;
};

const HOUR_MS = 3_600_000;
export const STARTERS_PER_VISIT = 6;
/** Coming back after this long counts as a new visit, with new questions. */
export const STARTER_VISIT_GAP_MS = 30 * 60_000;

/** Well-known names only: ranking by score would put firms nobody has heard of in front of users. */
export const STARTER_BROKERS = ["IG", "Pepperstone", "IC Markets", "eToro", "Plus500", "CMC Markets", "XM", "Exness", "Oanda", "FxPro", "AvaTrade", "Tickmill", "Interactive Brokers", "XTB", "Trade Nation", "Trading212", "HFM"];
/** Names people know at home. Asked about only in countries where our record shows their licence. */
export const STARTER_LOCAL_BROKERS = [
  "Charles Schwab", "Fidelity Investments", "Robinhood", "E*TRADE", "TradeStation", "Vanguard", // US
  "Zerodha", "Groww", "Upstox", "Angel One", "ICICI Direct", // India
  "Trade Republic", "Scalable Capital", "DEGIRO", "flatex", "Consorsbank", // Germany
  "BoursoBank", "Fortuneo", "Bourse Direct", // France
  "Renta 4 Banco", "Self Bank", "iBroker", // Spain
  "EasyEquities", "Luno", "VALR", "Standard Bank Online Share Trading", // South Africa
  "GMO CLICK Securities", "DMM.com Securities", "SBI Securities", "Monex Securities", // Japan
  "MIFX", "DIDIMAX", "INDODAX", "Tokocrypto", // Indonesia
  "Binance", "OKX", "Bybit", "Crypto.com", // UAE and others
  "SSI Securities", "VNDIRECT", "VPS Securities", // Vietnam
  "IOL invertironline", "Bull Market Brokers", "Rava Bursátil", // Argentina
  "GBM", "Actinver Trade", "Finamex", // Mexico
  "EFG Hermes ONE", "CI Capital", "MubasherTrade", // Egypt
  "Yuanta Securities", "KGI Securities", "SinoPac Securities", // Taiwan
  "DBS Vickers", "UOB Kay Hian", "POEMS", "CGS International", "Maybank Securities", // Singapore
  "Al Rajhi Capital", "SNB Capital", "Derayah Financial", "Riyad Capital", "Alinma Capital", // Saudi Arabia
  "Mirae Asset Securities", "Samsung Securities", "Kiwoom Securities", "NH Investment & Securities", "KB Securities", // South Korea
  "CITIC Securities", "Huatai Securities", "Guotai Haitong Securities", "China Merchants Securities", "GF Securities", // China
  "BOOM Securities", "HashKey", "OSL", // Hong Kong
  "FXPesa", "Dyer & Blair", "SBG Securities", // Kenya
  "Questrade", // Canada
  "Bualuang Securities", "InnovestX", // Thailand
  "Afrinvest", "Meristem Securities", // Nigeria
  "COL Financial", "First Metro Securities", // Philippines
  "Hong Leong Investment Bank", // Malaysia
  "Capital.Com", "Nordnet", "Avanza", "Swissquote", "LarrainVial", "Credicorp Capital",
];
export const STARTER_PROP_FIRMS = ["FTMO", "FundedNext", "The5ers", "FundingPips", "Topstep", "Apex Trader Funding", "E8 Markets", "Alpha Capital Group", "Blue Guardian", "City Traders Imperium"];

const ECONOMIES: Record<string, { adjective: string; asset: string }> = {
  US: { adjective: "US", asset: "the dollar" },
  GB: { adjective: "UK", asset: "the pound" },
  DE: { adjective: "German", asset: "the euro" },
  CA: { adjective: "Canadian", asset: "the Canadian dollar" },
  JP: { adjective: "Japanese", asset: "the yen" },
  AU: { adjective: "Australian", asset: "the Aussie dollar" },
  NZ: { adjective: "New Zealand", asset: "the Kiwi dollar" },
  CN: { adjective: "Chinese", asset: "the Aussie dollar" },
};

/** Calendar names are written for a table. Anything not listed here is left out rather than shown raw. */
const TOPICS: Array<[RegExp, string]> = [
  [/speech|speaks|testi|minutes|press conference|auction|holiday/i, ""],
  [/interest rate|rate decision|cash rate/i, "interest rate decision"],
  [/nonfarm payrolls|employment change/i, "jobs data"],
  [/unemployment/i, "unemployment data"],
  [/jobless claims/i, "jobless claims"],
  [/JOLTS/i, "job openings data"],
  [/producer price/i, "producer price data"],
  [/consumer price|personal consumption expenditures.*price|\bCPI\b/i, "inflation data"],
  [/gross domestic product|\bGDP\b/i, "GDP data"],
  [/retail sales|retail trade/i, "retail sales"],
  [/consumer (confidence|sentiment)/i, "consumer confidence"],
  [/services PMI|non-manufacturing PMI/i, "services data"],
  [/manufacturing PMI/i, "factory data"],
  [/composite PMI/i, "business activity data"],
];

export const eventTopic = (name: string) => TOPICS.find(([pattern]) => pattern.test(name))?.[1] || null;

const ASSETS: Array<[symbol: string, name: string]> = [
  ["XAU/USD", "gold"],
  ["EUR/USD", "EUR/USD"],
  ["BTC/USD", "Bitcoin"],
  ["GBP/USD", "GBP/USD"],
  ["WTI/USD", "oil"],
  ["USD/JPY", "USD/JPY"],
  ["Nasdaq", "Nasdaq"],
  ["XAG/USD", "silver"],
  ["ETH/USD", "Ethereum"],
  ["FTSE", "FTSE 100"],
];
const MOVER_PERCENT = 1.5;

/** General questions that are always true. Also the whole row when our data can't be reached. */
export const FALLBACK_STARTERS: Starter[] = [
  { id: "risk:licence", category: "risk", text: "How do I check a broker's **licence**?" },
  { id: "risk:spreads", category: "risk", text: "Why can **spreads** widen around news?" },
  { id: "risk:size", category: "risk", text: "How do I size a trade with **1% risk**?" },
  { id: "risk:leverage", category: "risk", text: "How much **leverage** is too much?" },
  { id: "risk:clone", category: "risk", text: "How do I spot a **clone broker**?" },
  { id: "risk:drawdown", category: "risk", text: "How does **drawdown** work in prop firm rules?" },
  { id: "risk:stop", category: "risk", text: "Where should I place my **stop loss**?" },
  { id: "risk:slippage", category: "risk", text: "What causes **slippage**?" },
];

const THE = new Set(["United Kingdom", "United States", "United Arab Emirates", "Netherlands", "Philippines"]);
const SHORT: Record<string, string> = { "United Kingdom": "UK", "United States": "US", "United Arab Emirates": "UAE" };
const inCountry = (name: string) => `in ${THE.has(name) ? "the " : ""}${SHORT[name] ?? name}`;

const slug = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, "-");

function eventStarters(events: EconomicEventItem[], now: number): Starter[] {
  const seen = new Set<string>();
  const starters: Array<Starter & { high: boolean }> = [];
  for (const event of [...events].sort((a, b) => a.timeUtc.localeCompare(b.timeUtc))) {
    const economy = ECONOMIES[event.country];
    const topic = eventTopic(event.event);
    const at = Date.parse(event.timeUtc);
    if (!economy || !topic || event.impact === "low" || !Number.isFinite(at)) continue;
    const high = event.impact === "high";
    const subject = `**${economy.adjective} ${topic}**`;
    const isDecision = topic.endsWith("decision");
    // "US inflation data" before the release, "the new US inflation figure" after it.
    const result = isDecision ? subject : `**${economy.adjective} ${topic.replace(/ data$/, "")}** figure`;
    const key = `${event.country}:${slug(topic)}`;
    if (at > now) {
      if (seen.has(key)) continue;
      seen.add(key);
      starters.push({ id: `event:${key}:next`, category: "event", text: `How could ${isDecision ? "the " : ""}${subject} affect ${economy.asset}?`, validUntil: event.timeUtc, urgent: high && at - now <= 24 * HOUR_MS, high });
    } else if (now - at <= 6 * HOUR_MS && event.actual && !seen.has(`${key}:out`)) {
      // Only once the figure itself is in: a release that is out but not yet reported gets no question.
      seen.add(`${key}:out`);
      starters.push({ id: `event:${key}:out`, category: "event", text: `What does the new ${result} mean for ${event.country === "US" ? "**gold**" : economy.asset}?`, validUntil: new Date(at + 6 * HOUR_MS).toISOString(), urgent: high, high });
    }
  }
  return starters
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || Number(b.high) - Number(a.high))
    .map(({ id, category, text, validUntil, urgent }) => ({ id, category, text, validUntil, urgent }));
}

function assetStarters(quotes: Record<string, { percent_change?: number; is_market_open?: boolean }>, now: number): Starter[] {
  return ASSETS.filter(([symbol]) => quotes[symbol]).flatMap(([symbol, name]) => {
    const quote = quotes[symbol];
    const moving = quote.is_market_open === true && Math.abs(Number(quote.percent_change)) >= MOVER_PERCENT;
    return [
      ...(moving
        ? [{ id: `asset:${slug(name)}:move`, category: "asset" as const, text: `Why is **${name}** moving today?`, validUntil: new Date(now + 2 * HOUR_MS).toISOString(), urgent: true }]
        : []),
      { id: `asset:${slug(name)}:levels`, category: "asset" as const, text: `Which **${name}** levels matter this week?` },
    ];
  });
}

/** From our records: a firm is worth asking about only if we can answer, and it serves this country. */
export const isAskable = (verdict: string | null | undefined, fit: string | null | undefined) =>
  Boolean(verdict) && !/INSUFFICIENT DATA|UNDER REVIEW|NOT ACTIVE/i.test(verdict!) && fit !== "NOT AVAILABLE";

/** What our record shows for this country: a licence there, an EU licence that covers it, or neither. */
export type StarterLicence = "local" | "eu" | null;
export type StarterFirm = { name: string; licence: StarterLicence };

/**
 * Our data files these under "FINRA:n/a". The brokers are right, the label isn't: checked 29 Dec 2026
 * on the Nigerian SEC register and the Philippine Stock Exchange directory.
 */
const MISLABELLED = { NG: true, PH: true };
const UNNUMBERED_REGISTERS = /^(MAS|CMA_SA|FSS_KR|CSRC|FINMA|QFCRA|CIRO):/;

export function starterLicence(country: string, row: { fit: string | null; licences: string | null } | undefined): StarterLicence {
  if (!row?.licences) return null;
  // A licence without a number is one we can't point to, unless that register doesn't publish numbers.
  if (/:\s*n\/a/i.test(row.licences) && !UNNUMBERED_REGISTERS.test(row.licences) && !(country in MISLABELLED)) return null;
  // A UK licence in the name of an EU company is a leftover from before Brexit.
  if (country === "GB" && /\bEU\b/.test(row.licences)) return null;
  return row.fit === "LOCAL LICENCE VERIFIED" ? "local" : row.fit === "EEA PASSPORT POSSIBLE" ? "eu" : null;
}

export function buildStarterPool(input: {
  countryName: string | null;
  events: EconomicEventItem[];
  quotes: Record<string, { percent_change?: number; is_market_open?: boolean }>;
  brokers: StarterFirm[];
  /** `accessKnown`: we have the firm's own country list, so Ask can say who may join. */
  propFirms: Array<{ name: string; accessKnown?: boolean }>;
  news?: OfficialStory[];
  now?: number;
}): Starter[] {
  const now = input.now ?? Date.now();
  const known = input.brokers.filter((b) => b.licence === "local" || STARTER_BROKERS.includes(b.name));
  const licensed = known.filter((b) => b.licence);
  // With enough licensed names, only those are worth asking about in this country.
  const brokers = licensed.length >= 3 ? licensed : known;
  const events = eventStarters(input.events, now);
  return [
    ...events,
    ...(input.news ?? [])
      // The calendar already asks about this result.
      .filter((story) => !events.some((e) => e.id === `event:${story.key}:out`))
      .map((story): Starter => ({
        id: `news:${story.key}`,
        category: "news",
        text: story.text,
        validUntil: new Date(Date.parse(story.publishedAt) + NEWS_LIFETIME_MS).toISOString(),
        urgent: true,
      }))
      .filter((starter) => isStarterValid(starter, now)),
    ...assetStarters(input.quotes, now),
    ...brokers.map(({ name, licence }): Starter => ({
      id: `broker:${slug(name)}`,
      category: "broker",
      // "Regulated in X?" only where our record covers X.
      text:
        licence === "local" && input.countryName
          ? `Is **${name}** regulated ${inCountry(input.countryName)}?`
          : licence === "eu"
            ? `Is **${name}** regulated in the EU?`
            : `Is **${name}** a safe broker?`,
    })),
    ...input.propFirms.map(({ name, accessKnown }): Starter => ({
      id: `propfirm:${slug(name)}`,
      category: "propfirm",
      text: accessKnown && input.countryName ? `Can traders ${inCountry(input.countryName)} join **${name}**?` : `Is **${name}** a legit prop firm?`,
    })),
    ...FALLBACK_STARTERS,
  ];
}

/** The page preloads exactly this address, so the hook must ask for the same one. */
export const startersUrl = (country: string) => `/api/ask/starters?country=${country}`;

export const starterPlainText = (text: string) => text.replace(/\*\*/g, "");
export const isStarterValid = (starter: Starter, now = Date.now()) => !starter.validUntil || Date.parse(starter.validUntil) > now;

const ORDER: StarterCategory[] = ["event", "news", "broker", "asset", "propfirm", "risk"];

/**
 * The questions for one visit, one per category first. `keep` holds the current ones in place and
 * only replaces those no longer valid; otherwise topics in `previous` are avoided where possible.
 */
export function pickStarters(pool: Starter[], previous: string[], keep: boolean, random: () => number = Math.random): Starter[] {
  const valid = pool.filter((s) => isStarterValid(s));
  const byId = new Map(valid.map((s) => [s.id, s]));
  const used = new Set<string>();
  // "Why is gold moving?" and "Which gold levels matter?" are one topic for one visit.
  const topicOf = (id: string) => id.replace(/:(move|levels|next|out)$/, "");
  const take = (category?: StarterCategory): Starter | undefined => {
    const open = valid.filter((s) => !used.has(topicOf(s.id)) && (!category || s.category === category));
    const fresh = open.filter((s) => !previous.includes(s.id));
    const from = fresh.length ? fresh : open;
    // Urgent ones are listed first and win, unless this device has just seen them.
    const choice = from[0]?.urgent ? from[0] : from[Math.floor(random() * from.length)];
    if (choice) used.add(topicOf(choice.id));
    return choice;
  };
  if (keep && previous.length) {
    const kept = previous.map((id) => byId.get(id));
    kept.forEach((s) => s && used.add(topicOf(s.id)));
    return kept.map((s, i) => s ?? take(ORDER.find((c) => previous[i].startsWith(c))) ?? take()).filter((s): s is Starter => Boolean(s));
  }
  const picked = ORDER.map((category) => take(category));
  // No confirmed news right now: a second asset takes its place.
  if (!picked[1]) picked.splice(4, 0, take("asset"));
  const result = picked.filter((s): s is Starter => Boolean(s));
  while (result.length < STARTERS_PER_VISIT) {
    const extra = take();
    if (!extra) break;
    result.push(extra);
  }
  return result;
}
