import { getRegulator, REGULATORS, type Regulator } from "@/lib/compare/regulators";
import { SCORELESS, type BtsVerdict } from "@/lib/compare/bts";
import type { PublicEntity, PublicEntityType, Verdict } from "@/lib/compare/entities";

/** Best first. Used to say which record rates higher. */
export const VERDICT_RANK: Record<Verdict, number> = {
  Strong: 0,
  "Generally positive": 0,
  Verified: 0,
  "Record reviewed": 0,
  Caution: 1,
  "Insufficient data": 2,
  "High risk": 3,
  "Under review": 4,
  "Not available": 5,
  "Not active": 6,
  // Guru-only tier.
  Unverified: 0.5,
};

/** Shown in lists and rankings: not Under review, Not active or Not available. */
export const isListed = (e: { verdict: Verdict }) => !SCORELESS.has(e.verdict as BtsVerdict);

/**
 * Thin-page rule. A record is indexable only when it has something beyond a name and a verdict:
 * brokers need a listed regulator, an FCA registration or an FCA warning, and a real (non-provisional) rating;
 * prop firms need a score. Everything else stays reachable (linked, canonical) but noindex.
 */
export function isIndexable(e: PublicEntity): boolean {
  if (e.type === "guru") {
    // Only publishable guru rows reach the register, and the three tiers are each substantive
    // (Verified = confirmed track record; Unverified = neutral default; Caution = cited action).
    return true;
  }
  return e.score !== null;
}

/**
 * Sitemap and robots index tag.
 *
 * Every broker and prop firm gets a reachable, indexed detail page — even "Under review"
 * records. Brand-name queries ("[firm] review", "is [firm] legit") have high intent and we are
 * often the only independent source, so an honest "here is what the record says, rated or not"
 * page is useful content, not thin. The "look before you deposit" promise also depends on every
 * name on the list resolving to a record rather than a dead end.
 */
export function isSeoWorthy(_e: PublicEntity): boolean {
  return true;
}

/**
 * SEO PAGE GATE, not a visibility filter. Records that pass isSeoWorthy get a detail page;
 * the rest 404 and are dropped from regulator hubs and alternatives.
 *
 * Never use this to filter the Compare directory (/compare/brokers, /compare/prop-firms): that
 * lists every record in Supabase and only links these. Filtering it here once made the directory
 * fall from 777 brokers to 20; tests/components/site/compare-view.test.tsx guards against it.
 */
export const listableEntities = (entities: PublicEntity[]): PublicEntity[] => entities.filter(isSeoWorthy);

export const entityPath = (e: Pick<PublicEntity, "type" | "slug">) => {
  const base = e.type === "broker" ? "/compare/brokers" : e.type === "guru" ? "/compare/traders" : "/compare/prop-firms";
  return `${base}/${e.slug}`;
};

const hubSlugs = (e: PublicEntity) => e.regulatorDetails.flatMap((r) => (r.slug ? [r.slug] : []));

/** Same-type entities that share a regulator (brokers) and rate at least as well, best evidence first. */
export function pickAlternatives(entity: PublicEntity, all: PublicEntity[], limit = 4): PublicEntity[] {
  // Gurus are people; "alternatives" is a shopping metaphor that does not fit — no cross-recommendations.
  if (entity.type === "guru") return [];
  const mine = new Set(hubSlugs(entity));
  const floor = entity.score ?? -1;
  return all
    .filter((o) => o.slug !== entity.slug && o.type === entity.type && isIndexable(o) && isListed(o) && !o.fcaWarning && o.score !== null && o.score >= floor)
    .map((o) => ({ o, shared: hubSlugs(o).filter((s) => mine.has(s)).length }))
    .filter(({ shared }) => entity.type === "propfirm" || shared > 0 || mine.size === 0)
    .sort((a, b) => b.shared - a.shared || (b.o.score ?? 0) - (a.o.score ?? 0) || a.o.name.localeCompare(b.o.name))
    .slice(0, limit)
    .map(({ o }) => o);
}

export type HubStats = { regulator: Regulator; entities: PublicEntity[]; verdicts: Partial<Record<Verdict, number>> };

/** Brokers with an active licence from each regulator in the engine data, best score first. Unlisted verdicts are left out. */
export function regulatorHubs(brokers: PublicEntity[]): HubStats[] {
  return REGULATORS.map((regulator) => {
    const entities = brokers
      .filter((b) => isListed(b) && b.bts?.licences.some((l) => regulator.engine.includes(l.code)))
      .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name));
    const verdicts: HubStats["verdicts"] = {};
    for (const e of entities) verdicts[e.verdict] = (verdicts[e.verdict] ?? 0) + 1;
    return { regulator, entities, verdicts };
  });
}

export const hubFor = (brokers: PublicEntity[], slug: string): HubStats | null => {
  const regulator = getRegulator(slug);
  return regulator ? (regulatorHubs(brokers).find((h) => h.regulator.slug === slug) ?? null) : null;
};

/** Canonical order of a pair: alphabetical by slug. */
export const pairKey = (a: string, b: string) => (a < b ? [a, b] : [b, a]) as [string, string];

const canonicalPair = (a: PublicEntity, b: PublicEntity): [PublicEntity, PublicEntity] => (a.slug < b.slug ? [a, b] : [b, a]);

/** The one place the "X vs Y" URL shape lives: /compare/<type>/<a>-vs-<b>, slugs sorted. */
const vsBasePath = (type: PublicEntityType) => (type === "propfirm" ? "/compare/prop-firms" : "/compare/brokers");
export const vsPath = (type: PublicEntityType, aSlug: string, bSlug: string) => {
  const [x, y] = pairKey(aSlug, bSlug);
  return `${vsBasePath(type)}/${x}-vs-${y}`;
};

/** Split a "<a>-vs-<b>" segment into its two slugs (first "-vs-" wins). Null when malformed or self-pair. */
export function parseVsPair(segment: string): [string, string] | null {
  const i = segment.indexOf("-vs-");
  if (i <= 0) return null;
  const a = segment.slice(0, i);
  const b = segment.slice(i + "-vs-".length);
  if (!a || !b || a === b) return null;
  return [a, b];
}

const VS_PER_REGULATOR = 6;
/** Overall cap on indexed broker vs pages. The rest of a real pairing still renders, but noindex. */
const VS_CAP = 80;
/** Prop firms have no regulators, so the indexed set is the top-scoring firms paired with each other. */
const PROP_VS_TOP = 12;
const PROP_VS_CAP = 60;

/**
 * Bounded set of broker "X vs Y" pages worth indexing: for each regulator with a reference entry, the
 * top-scoring indexable brokers that hold it, paired with each other. Capped overall.
 */
export function vsPairs(brokers: PublicEntity[]): Array<[PublicEntity, PublicEntity]> {
  const seen = new Set<string>();
  const out: Array<[PublicEntity, PublicEntity]> = [];
  for (const hub of regulatorHubs(brokers)) {
    const top = hub.entities.filter((e) => isIndexable(e) && !e.fcaWarning).slice(0, VS_PER_REGULATOR);
    for (let i = 0; i < top.length; i++) {
      for (let j = i + 1; j < top.length; j++) {
        if (out.length >= VS_CAP) return out;
        const pair = canonicalPair(top[i], top[j]);
        const key = `${pair[0].slug}|${pair[1].slug}`;
        if (seen.has(key)) continue;
        seen.add(key);
        out.push(pair);
      }
    }
  }
  return out;
}

/** Prop-firm indexed pairs: the top firms by score, paired with each other. No regulator dimension. */
export function propVsPairs(propFirms: PublicEntity[]): Array<[PublicEntity, PublicEntity]> {
  const top = propFirms
    .filter((e) => isIndexable(e) && isListed(e))
    .sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name))
    .slice(0, PROP_VS_TOP);
  const out: Array<[PublicEntity, PublicEntity]> = [];
  for (let i = 0; i < top.length; i++) {
    for (let j = i + 1; j < top.length; j++) {
      if (out.length >= PROP_VS_CAP) return out;
      out.push(canonicalPair(top[i], top[j]));
    }
  }
  return out;
}

/**
 * Names traders actually search for (founder's Ask-usage data, 2026-11-11). Every pairing among
 * them is indexed on top of the automatic score-based set, so indexing follows real demand.
 * Matched against record names case-insensitively ignoring punctuation; names without a record,
 * or whose record is not indexable/listed (e.g. High risk), drop out silently.
 */
const DEMAND_VS_NAMES: Record<"broker" | "propfirm", string[]> = {
  broker: ["Pepperstone", "FxPro", "Exness", "IC Markets", "FXCM", "XM"],
  propfirm: ["FTMO", "Tradeify", "Alpha Capital"],
};

const nameKey = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

export function demandPairs(type: PublicEntityType, entities: PublicEntity[]): Array<[PublicEntity, PublicEntity]> {
  if (type === "guru") return [];
  const wanted = new Set(DEMAND_VS_NAMES[type].map(nameKey));
  const found = entities.filter((e) => wanted.has(nameKey(e.name)) && isIndexable(e) && isListed(e) && !e.fcaWarning);
  const out: Array<[PublicEntity, PublicEntity]> = [];
  for (let i = 0; i < found.length; i++) {
    for (let j = i + 1; j < found.length; j++) out.push(canonicalPair(found[i], found[j]));
  }
  return out;
}

/** The indexed pair set for a register type: demand-driven pairs plus the automatic set, deduplicated. */
export function pairsForType(type: PublicEntityType, entities: PublicEntity[]): Array<[PublicEntity, PublicEntity]> {
  const auto = type === "propfirm" ? propVsPairs(entities) : vsPairs(entities);
  const seen = new Set<string>();
  const out: Array<[PublicEntity, PublicEntity]> = [];
  for (const pair of [...demandPairs(type, entities), ...auto]) {
    const key = `${pair[0].slug}|${pair[1].slug}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(pair);
  }
  return out;
}

export const isIndexedVsPair = (type: PublicEntityType, entities: PublicEntity[], a: string, b: string) => {
  const [x, y] = pairKey(a, b);
  return pairsForType(type, entities).some(([p, q]) => p.slug === x && q.slug === y);
};

/** Top comparison partners for an entity, taken from its type's indexed pair set. */
export function vsPartners(entity: PublicEntity, entities: PublicEntity[], limit = 3): PublicEntity[] {
  return pairsForType(entity.type, entities)
    .filter(([a, b]) => a.slug === entity.slug || b.slug === entity.slug)
    .map(([a, b]) => (a.slug === entity.slug ? b : a))
    .slice(0, limit);
}

/* ─── FAQ (every answer is derived from the record) ─── */

const list = (xs: string[]) => (xs.length <= 1 ? xs.join("") : `${xs.slice(0, -1).join(", ")} and ${xs.at(-1)}`);
const fmt = (iso: string | null) => (iso && Number.isFinite(Date.parse(iso)) ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }) : null);

export function entityFaqs(e: PublicEntity): Array<{ q: string; a: string }> {
  const updated = fmt(e.updatedAt);
  const updatedQ = { q: `When was the ${e.name} record last checked?`, a: updated ? `The ${e.name} record was last checked on ${updated}. Scores are updated when new research is approved.` : `We do not have a recorded update date for ${e.name}.` };
  const verdictQ = {
    q: `What is the verdict for ${e.name}?`,
    a: `Our record gives ${e.name} a verdict of "${e.verdict}"${e.score !== null ? ` with a global score of ${e.score} out of 100` : ""}${e.bts?.reason ? ` (${e.bts.reason})` : ""}. Verdicts come from a fixed scoring method applied to every firm, never from payment, and are not a guarantee about the future.`,
  };

  const research = e.bts?.research ?? null;
  const legal = research?.legalEntity ?? null;
  const country = research?.registeredCountry ?? null;
  const status = research?.operatingStatus ?? null;

  if (e.type === "propfirm") {
    const realQ = {
      q: `Is ${e.name} a real company?`,
      a: e.closed
        ? `Our record marks ${e.name} as not active (inactive, redirected or merged).`
        : status === "unknown"
          ? `We have not confirmed whether ${e.name} is operating. Check the company behind the brand before you pay.`
          : legal
            ? `Our record links ${e.name} to the legal entity ${legal}${country ? `, registered in ${country}` : ""}, and records it as operating.`
            : `Our record shows ${e.name} as operating, but we hold no confirmed legal company name for it. Check the company behind the brand before you pay.`,
    };
    return [
      { q: `Is ${e.name} legit?`, a: e.closed ? `Our record marks ${e.name} as not active (inactive, redirected or merged), so no score is shown. Check the firm's own site and public sources before acting.` : `Our record rates ${e.name} "${e.verdict}"${e.score !== null ? ` (${e.score} / 100)` : ""}. A rating is not a guarantee: read the firm's rules and payout terms before you buy an evaluation.` },
      realQ,
      { q: `Is ${e.name} regulated?`, a: e.regulators.length ? `Our record lists these regulators for ${e.name}: ${list(e.regulators)}.` : `Our record lists no regulator for ${e.name}. Many prop firms sell evaluations on simulated accounts and are not regulated brokers, so the firm's own terms matter more.` },
      verdictQ,
      ...(e.yearFounded ? [{ q: `When was ${e.name} founded?`, a: `Our record gives ${e.yearFounded} as the founding year of ${e.name}.` }] : []),
      updatedQ,
    ];
  }

  if (e.type === "guru") {
    const tierExplainer: Record<string, string> = {
      Verified: `We have confirmed a public track record for ${e.name}. Verified is not an endorsement of any strategy — it means the evidence we hold is defensible, not that any trade or signal is a good idea.`,
      Unverified: `Unverified is the neutral default when we hold a record but have not confirmed a public track record. It is not an accusation, and it does not mean a person is a scammer.`,
      Caution: `A Caution is only issued when a documented regulator or court action backs it, with the source cited. ${e.citationUrl ? `See the source on our record.` : ""}`.trim(),
    };
    return [
      { q: `Is ${e.name} legit?`, a: `Our record rates ${e.name} "${e.verdict}". ${tierExplainer[e.verdict] ?? ""} Read the methodology for how a Caution has to be cited to be published.`.trim() },
      { q: `What does the ${e.verdict} verdict mean?`, a: tierExplainer[e.verdict] ?? `Our record gives ${e.name} a verdict of "${e.verdict}".` },
      { q: `Do you give ${e.name} a numeric score?`, a: `No. We never put a numeric score on a person. A number implies a precision we cannot defend about an individual's conduct or results. Only brokers, prop firms and tools carry a score out of 100.` },
      { q: `Has ${e.name}'s identity been checked?`, a: e.reviewed ? `Yes — our record is only listed once a person's public identity has been confirmed. Everything else published about ${e.name} is derived from public sources.` : `Our record for ${e.name} is listed once identity has been confirmed and research is complete; otherwise the row is held back from the register.` },
      updatedQ,
    ];
  }

  const where = e.regulatorDetails.map((r) => (r.country ? `${r.code} (${r.country})` : r.code));
  const rating = e.score !== null ? `"${e.verdict}" with a score of ${e.score} out of 100` : `"${e.verdict}"`;
  const legitQ = {
    q: `Is ${e.name} legit?`,
    a: e.closed
      ? `Our record marks ${e.name} as not active (inactive, redirected or merged), so no score is shown.`
      : e.verdict === "Under review"
        ? `We are reviewing new evidence about ${e.name} before publishing a score. Check its licence on the regulator's register before you deposit.`
        : `${e.name} is ${e.regulators.length ? `licensed by ${list(e.regulators)} (verified on the register)` : "not shown with a licence verified on any regulator register in our research"}. Our verdict is ${rating}.${e.fcaWarning ? ` The FCA has published a warning about ${e.name}.` : ""}`,
  };
  return [
    legitQ,
    { q: `Is ${e.name} regulated?`, a: e.regulators.length ? `Our record lists ${e.name} as regulated by ${list(where)}. Confirm each licence on the regulator's own register, because a listing here is a pointer and not proof.` : `Our record lists no regulator for ${e.name}. That does not prove it is unlicensed, but we cannot point to a licence to check.` },
    { q: `Is ${e.name} FCA regulated?`, a: e.fcaWarning ? `The FCA has published a warning about ${e.name} in our record. Do not deposit before you read the warning on the FCA's own site.` : e.fcaRegistered ? `Yes, our record shows ${e.name} on the FCA register${e.fcaReference ? ` with reference ${e.fcaReference}` : ""}. Check the current status on register.fca.org.uk.` : `Our record does not show ${e.name} on the FCA register. Check register.fca.org.uk directly if you need to be sure.` },
    { q: `Where is ${e.name} regulated?`, a: where.length ? `${e.name} is listed with ${list(where)}.` : `Our record has no regulator location for ${e.name}.` },
    { q: `Is ${e.name} safe?`, a: `${verdictQ.a} Safety also depends on the entity you open an account with, so check the licence on the register before you deposit.` },
  ];
}
