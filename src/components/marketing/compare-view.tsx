import Link from "next/link";
import { AlertTriangle, ArrowRight, ChevronLeft, ChevronRight, SearchX, ShieldCheck, X } from "lucide-react";

import { CATEGORY_VIDEOS, CategoryVideo } from "@/components/marketing/category-video";
import { SearchSuggest } from "@/components/marketing/search-suggest";

import { Breadcrumbs } from "@/components/marketing/primitives";
import { askCheckHref, EntityAvatar, formatRecordDate, ScoreBar, VerdictBadge } from "@/components/marketing/entity-ui";
import { FaqBlock, VerdictBands } from "@/components/marketing/entity-sections";
import { entityPath, isListed, isSeoWorthy, listableEntities, pairsForType, regulatorHubs, vsPath } from "@/lib/compare/insights";
import { btsWebsiteIdentity } from "@/lib/compare/bts-research";
import { getRegulator } from "@/lib/compare/regulators";
import { FilterMenu } from "@/components/marketing/filter-menu";
import { surface } from "@/components/landing/section-primitives";
import { JsonLd } from "@/components/seo/json-ld";
import { CountryPicker } from "@/components/marketing/country-verdict";
import { getCountryRows, getRequestCountry } from "@/lib/compare/bts-data";
import { getSiteOfficialScores } from "@/lib/compare/bts-l2";
import {
  filterEntities,
  forCountry,
  getPublicEntities,
  PAGE_SIZE,
  topRegulators,
  VERDICTS,
  type EntityFilters,
  type PublicEntity,
  type PublicEntityType,
} from "@/lib/compare/entities";
import { INDEPENDENCE_STATEMENT, NOT_ADVICE_STATEMENT } from "@/lib/marketing/copy";
import { collectionPageSchema, itemListSchema, latestDate } from "@/lib/marketing/seo";
import { cn } from "@/lib/utils";

const CONFIG = {
  broker: {
    path: "/compare/brokers",
    crumb: "Compare Brokers",
    plural: "brokers",
    h1: "Compare brokers",
    intro: "Independent verdicts for every broker in our register. Search by name, filter by verdict or regulator, and open a record for what each regulator means, how to verify the licence yourself and comparable brokers.",
  },
  propfirm: {
    path: "/compare/prop-firms",
    crumb: "Compare Prop Firms",
    plural: "prop firms",
    h1: "Compare prop firms",
    intro: "Independent verdicts for every prop firm in our register. Search by name, filter by verdict or status, and open a record for its score, status, how to verify the firm yourself and comparable firms.",
  },
  guru: {
    path: "/compare/traders",
    crumb: "Verify Traders",
    plural: "traders",
    h1: "Verify traders",
    intro: "Independent records for traders and educators we have reviewed. Verified means we have confirmed a public track record; Caution flags a documented regulator or court action with the source cited; Unverified is the neutral default. We never score a person on a 10-point scale.",
  },
} as const;

const GURU_VERDICTS = ["Verified", "Unverified", "Caution"] as const;

const LIST_FAQS: Record<PublicEntityType, Array<{ q: string; a: string }>> = {
  broker: [
    { q: "How do you decide a broker's verdict?", a: "A fixed scoring method gives every broker a score out of 100 from five pillars: regulation, client protection, regulatory conduct, track record and transparency. Verified needs 75 or more, complete research and an active tier 1 or 2 licence. The same evidence always gives the same result." },
    { q: "Why is the verdict different in my country?", a: "We also check whether a broker is licensed where you are. Without a local licence, your own country's protections may not apply, so the country score can be lower. Some brokers do not accept clients from your country at all; they show as Not available and are left out of the list." },
    { q: "Can a broker pay to change its verdict?", a: "No. Nothing commercial ever affects a score, a verdict or the order of a list." },
    { q: "Why do some brokers show no licence?", a: "Our research has not verified an active licence for them on a regulator's register. That does not prove a firm is unlicensed, but we have no licence to point to." },
    { q: "How often are records updated?", a: "Scores change when new research is approved. Each record shows the date it was last checked." },
  ],
  propfirm: [
    { q: "How is a prop firm scored?", a: "Out of 100, from five pillars: identity, transparency, dispute record, regulatory conduct and rule disclosure. Firms that are no longer active, or that are being re-checked, show no score and are left out of the list." },
    { q: "Are prop firms regulated?", a: "Many prop firms sell evaluations on simulated accounts and are not regulated brokers. Read each firm's terms, and check who the legal entity behind the brand is." },
    { q: "Can a prop firm pay to change its verdict?", a: "No. Nothing commercial ever affects a score, a verdict or the order of a list." },
    { q: "How often are records updated?", a: "Scores change when new research is approved. Each record shows the date it was last checked." },
  ],
  guru: [
    { q: "Why only three tiers for a trader?", a: "Because a numeric score on a person implies a precision we cannot defend. Three plain tiers — Verified, Unverified, Caution — map directly to the evidence we hold, and only to that evidence." },
    { q: "What stops a Caution from being defamation?", a: "A Caution is only published when the record carries a cited regulator or court action; the resolver drops a Caution to Unverified if the citation URL is missing or malformed. Identity has to be confirmed before any row is listed." },
    { q: "Is Unverified an accusation?", a: "No. Unverified is the neutral default when we hold a record but have not confirmed a public track record. It is not a negative judgement and should not be read as one." },
    { q: "How often are records updated?", a: "Records are updated as new research is checked. Each record shows the date it was last checked." },
  ],
};

const SORTS = [
  { key: "name", label: "Name A-Z" },
  { key: "score", label: "Score, high to low" },
  { key: "updated", label: "Recently updated" },
] as const;
type SortKey = (typeof SORTS)[number]["key"];

export type CompareSearchParams = Record<string, string | string[] | undefined>;
type View = EntityFilters & { sort: SortKey };

const first = (v: string | string[] | undefined) => (Array.isArray(v) ? v[0] : v)?.trim() || undefined;

function parseCompareParams(sp: CompareSearchParams): EntityFilters {
  const page = Number.parseInt(first(sp.page) ?? "1", 10);
  return {
    q: first(sp.q)?.slice(0, 80),
    verdict: first(sp.verdict),
    regulator: first(sp.regulator),
    status: first(sp.status),
    page: Number.isFinite(page) && page > 0 ? page : 1,
  };
}

/** Brokers and prop firms rank by score by default (country score for brokers); people by name. */
const defaultSort = (type: PublicEntityType): SortKey => (type === "guru" ? "name" : "score");

const parseSort = (sp: CompareSearchParams, type: PublicEntityType): SortKey => {
  const s = first(sp.sort);
  return SORTS.some((o) => o.key === s) ? (s as SortKey) : defaultSort(type);
};

/** Builds a shareable URL. `patch` overrides filters; page resets unless given. */
function hrefWith(path: string, v: View, patch: Partial<View> = {}, sortDefault: SortKey = "name") {
  const f = { ...v, page: 1, ...patch };
  const params = new URLSearchParams();
  if (f.q) params.set("q", f.q);
  if (f.verdict) params.set("verdict", f.verdict);
  if (f.regulator) params.set("regulator", f.regulator);
  if (f.status) params.set("status", f.status);
  if (f.sort !== sortDefault) params.set("sort", f.sort);
  if ((f.page ?? 1) > 1) params.set("page", String(f.page));
  const qs = params.toString();
  return qs ? `${path}?${qs}` : path;
}

function sortEntities(list: PublicEntity[], sort: SortKey): PublicEntity[] {
  if (sort === "name") return list;
  const out = [...list];
  if (sort === "score") out.sort((a, b) => (b.score ?? -1) - (a.score ?? -1) || a.name.localeCompare(b.name));
  else out.sort((a, b) => (b.updatedAt ?? "").localeCompare(a.updatedAt ?? "") || a.name.localeCompare(b.name));
  return out;
}

/** 1 … 4 5 [6] 7 8 … 20 */
function pageWindow(page: number, pages: number): Array<number | "gap"> {
  const keep = new Set([1, pages, page - 1, page, page + 1]);
  const nums = [...keep].filter((n) => n >= 1 && n <= pages).sort((a, b) => a - b);
  return nums.flatMap((n, i) => (i > 0 && n - nums[i - 1] > 1 ? (["gap", n] as const) : [n]));
}

const chip =
  "inline-flex h-8 shrink-0 items-center gap-1.5 whitespace-nowrap rounded-full border px-3 text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60";
const chipOn = "border-[var(--vt-coral)]/50 bg-[var(--vt-coral)]/15 text-white";
const chipOff = "border-white/10 bg-white/[0.03] text-slate-400 hover:bg-white/[0.07] hover:text-white";

function RegulatorTags({ e }: { e: PublicEntity }) {
  if (e.type === "guru") {
    return (
      <span className="text-sm text-slate-400">{e.reviewed ? "Identity confirmed" : "Identity pending"}</span>
    );
  }
  if (e.type === "propfirm") {
    return (
      <span className="text-sm text-slate-400">
        {e.closed ? "Not active" : e.yearFounded ? `Founded ${e.yearFounded}` : "Operating"}
      </span>
    );
  }
  if (!e.regulatorDetails.length && !e.fcaWarning) return <span className="text-sm text-slate-500">No licence verified</span>;
  // Tier 1 ("Major onshore") regulators first, each with the green shield.
  const isMajor = (r: PublicEntity["regulatorDetails"][number]) => Boolean(r.slug && getRegulator(r.slug)?.standing === "major");
  const refs = [...e.regulatorDetails].sort((a, b) => Number(isMajor(b)) - Number(isMajor(a)));
  const shown = refs.slice(0, 3);
  return (
    <span className="flex flex-wrap items-center gap-1.5">
      {e.fcaWarning ? (
        <span className="inline-flex items-center gap-1 rounded-md border border-[var(--vt-coral)]/40 bg-[var(--vt-coral)]/10 px-1.5 py-0.5 text-[11px] font-semibold text-[var(--vt-coral)]">
          <AlertTriangle className="size-3" aria-hidden /> FCA warning
        </span>
      ) : null}
      {shown.map((r) => (
        <span
          key={`${r.code}-${r.country}`}
          title={isMajor(r) ? "Tier 1 regulator" : undefined}
          className={cn(
            "inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[11px] font-medium",
            isMajor(r) ? "border-[var(--vt-green)]/35 bg-[var(--vt-green)]/10 text-[var(--vt-green)]" : "border-white/10 bg-white/[0.04] text-slate-300",
          )}
        >
          {isMajor(r) ? <ShieldCheck className="size-3" aria-hidden /> : null}
          {r.code}
        </span>
      ))}
      {refs.length > shown.length ? <span className="text-[11px] text-slate-500">+{refs.length - shown.length}</span> : null}
    </span>
  );
}

/**
 * Plain-link directory of every record, grouped A–Z. The table above is
 * paginated, and paginated/filtered views are noindex and canonicalise to the
 * base page — so without this block most record pages have no internal link
 * from an indexable page (site crawls flagged them as orphans). <details>
 * keeps the UI compact; the links are still in the server-rendered HTML.
 */
function AtoZDirectory({ entities, plural }: { entities: PublicEntity[]; plural: string }) {
  const sorted = [...entities].sort((a, b) => a.name.localeCompare(b.name, "en"));
  const groups = new Map<string, PublicEntity[]>();
  for (const e of sorted) {
    const c = (e.name[0] ?? "#").toUpperCase();
    const key = c >= "A" && c <= "Z" ? c : "0–9";
    const group = groups.get(key);
    if (group) group.push(e);
    else groups.set(key, [e]);
  }
  const letters = [...groups.keys()].sort((a, b) => (a === "0–9" ? 1 : b === "0–9" ? -1 : a.localeCompare(b)));
  return (
    <nav aria-label={`All ${plural}, A to Z`}>
      <h2 className="text-2xl font-bold tracking-[-0.03em] text-white sm:text-3xl">All {sorted.length} {plural}, A to Z</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">Every record in the register as a direct link, including firms that are under review or not active. Open a letter to browse.</p>
      <div className="mt-5 space-y-2">
        {letters.map((letter) => {
          const group = groups.get(letter)!;
          return (
            <details key={letter} className="rounded-xl border border-white/[0.08] bg-white/[0.02]">
              <summary className="cursor-pointer select-none px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:text-white">
                {letter} <span className="font-normal text-slate-500">· {group.length}</span>
              </summary>
              <ul className="columns-2 gap-x-6 px-4 pb-4 pt-1 sm:columns-3 lg:columns-4">
                {group.map((e) => (
                  <li key={e.slug} className="break-inside-avoid py-0.5">
                    <Link href={entityPath(e)} prefetch={false} className="text-sm text-slate-300 hover:text-white hover:underline">{e.name}</Link>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
      </div>
    </nav>
  );
}

/** Every curated side-by-side page as a plain link, so none of them is an orphan. */
function ComparisonsDirectory({ pairs, plural }: { pairs: Array<[PublicEntity, PublicEntity]>; plural: string }) {
  if (!pairs.length) return null;
  return (
    <nav aria-label="Side-by-side comparisons">
      <h2 className="text-2xl font-bold tracking-[-0.03em] text-white sm:text-3xl">Side-by-side comparisons</h2>
      <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">Curated head-to-head pages that put two {plural} through the same method, line by line.</p>
      <details className="mt-5 rounded-xl border border-white/[0.08] bg-white/[0.02]">
        <summary className="cursor-pointer select-none px-4 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:text-white">
          All {pairs.length} comparison pages
        </summary>
        <ul className="columns-1 gap-x-6 px-4 pb-4 pt-1 sm:columns-2 lg:columns-3">
          {pairs.map(([a, b]) => (
            <li key={`${a.slug}-${b.slug}`} className="break-inside-avoid py-0.5">
              <Link href={vsPath(a.type, a.slug, b.slug)} prefetch={false} className="text-sm text-slate-300 hover:text-white hover:underline">{a.name} vs {b.name}</Link>
            </li>
          ))}
        </ul>
      </details>
    </nav>
  );
}

const COLS = "lg:grid-cols-[minmax(0,1.5fr)_9rem_7rem_minmax(0,1fr)_6.5rem_8.5rem]";

export async function CompareView({ type, searchParams }: { type: PublicEntityType; searchParams: CompareSearchParams }) {
  const cfg = CONFIG[type];
  const filters = parseCompareParams(searchParams);
  const view: View = { ...filters, sort: parseSort(searchParams, type) };
  // Brokers and prop firms show what Ask shows a visitor in this country; people have no score.
  const country = type === "guru" ? "XX" : await getRequestCountry();
  const [global, official, countryRows] = await Promise.all([
    getPublicEntities(type),
    country === "XX" ? {} : getSiteOfficialScores().catch(() => ({})),
    type === "broker" && country !== "XX" ? getCountryRows(country).catch(() => ({})) : {},
  ]);
  const all = forCountry(global, country, official, countryRows);
  // Lists leave out Under review, Not active and Not available; a name search still finds them.
  // One row per firm: duplicate records of the same engine firm ("Saxo", "Saxo Bank") keep the shortest name.
  const byFirm = new Map<string, PublicEntity>();
  // A named alias must remain searchable even when its display row is deduplicated.
  for (const e of filters.q ? filterEntities(all, { q: filters.q }) : all) {
    const key = e.bts?.entityId ?? e.slug;
    const prev = byFirm.get(key);
    if (!prev || e.name.length < prev.name.length) byFirm.set(key, e);
  }
  const seenWebsites = new Set<string>();
  const unique = [...byFirm.values()].filter((entity) => {
    const identity = btsWebsiteIdentity(entity.name, entity.bts?.research);
    if (!identity) return true;
    const key = `${entity.type}:${identity}`;
    if (seenWebsites.has(key)) return false;
    seenWebsites.add(key);
    return true;
  });
  const listed = filters.q ? unique : unique.filter(isListed);
  const matches = sortEntities(filterEntities(listed, filters), view.sort);
  const pages = Math.max(1, Math.ceil(matches.length / PAGE_SIZE));
  const page = Math.min(filters.page ?? 1, pages);
  const rows = matches.slice((page - 1) * PAGE_SIZE, page * PAGE_SIZE);
  const regulators = type === "broker" ? topRegulators(all) : [];
  const filtered = Boolean(filters.q || filters.verdict || filters.regulator || filters.status);
  // Brokers and prop firms: the latest research date; people: the latest record update.
  const newest = all.map((e) => (e.bts ? e.bts.researchDate : e.type === "guru" ? e.updatedAt : null)).filter(Boolean).sort().at(-1) ?? null;
  const faqs = LIST_FAQS[type];
  const href = (patch: Partial<View> = {}) => hrefWith(cfg.path, view, patch, defaultSort(type));

  // Verdict chips carry counts for the other active filters, so a chip never leads to an empty list by surprise.
  const scoped = filterEntities(listed, { ...filters, verdict: undefined });
  const verdicts: readonly string[] = type === "guru" ? GURU_VERDICTS : VERDICTS.filter((v) => isListed({ verdict: v }) && v !== "Unverified" && v !== (type === "propfirm" ? "Verified" : "Record reviewed"));
  const start = (page - 1) * PAGE_SIZE;
  const sortLabel = SORTS.find((s) => s.key === view.sort)?.label ?? "";
  const th = (label: string, key: SortKey | null, className?: string) =>
    key ? (
      <Link
        href={href({ sort: key })}
        scroll={false}
        aria-label={`Sort by ${label}`}
        className={cn("inline-flex items-center gap-1 whitespace-nowrap rounded transition-colors hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60", view.sort === key && "text-white", className)}
      >
        {label}
        {view.sort === key ? <span aria-hidden> ↓</span> : null}
      </Link>
    ) : (
      <span className={className}>{label}</span>
    );

  return (
    <>
      <Breadcrumbs crumbs={[{ name: cfg.crumb, path: cfg.path }]} />
      <JsonLd
        data={itemListSchema({
          name: `${cfg.crumb}: verification records`,
          items: rows.filter(isSeoWorthy).map((e) => ({ name: e.name, path: `${cfg.path}/${e.slug}` })),
        })}
      />
      {/* A register is a directory, not an article: CollectionPage, never TechArticle. */}
      <JsonLd data={collectionPageSchema({ name: cfg.h1, description: cfg.intro, path: cfg.path, dateModified: latestDate(...rows.map((e) => e.updatedAt)) })} />

      <section className="mx-auto w-full max-w-6xl px-4 pb-10 pt-4 sm:px-6">
        <header className="flex flex-col gap-2 lg:flex-row lg:items-end lg:justify-between lg:gap-8">
          <div className="min-w-0">
            <h1 className="text-2xl font-bold tracking-[-0.03em] text-white sm:text-3xl">{cfg.h1}</h1>
            <p className="mt-1.5 max-w-2xl text-sm leading-relaxed text-slate-400">{cfg.intro}</p>
            {type !== "guru" ? <div className="mt-1.5"><CountryPicker country={country} refresh /></div> : null}
          </div>
          <p className="flex shrink-0 flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-400">
            <span className="font-semibold text-white">{listed.length.toLocaleString("en-GB")} {cfg.plural}</span>
            <span aria-hidden>·</span>
            <span>Last checked {formatRecordDate(newest)}</span>
            <span aria-hidden>·</span>
            <span>Independent, not for sale</span>
          </p>
        </header>
        <div className={cn(surface, "mt-5 p-3 sm:p-4")}>
          <div className="flex flex-col gap-3 md:flex-row md:items-center">
            <form method="get" action={cfg.path} role="search" className="relative min-w-0 flex-1">
              {view.verdict ? <input type="hidden" name="verdict" value={view.verdict} /> : null}
              {view.regulator ? <input type="hidden" name="regulator" value={view.regulator} /> : null}
              {view.status ? <input type="hidden" name="status" value={view.status} /> : null}
              {view.sort !== "name" ? <input type="hidden" name="sort" value={view.sort} /> : null}
              <label htmlFor="compare-q" className="sr-only">Search {cfg.plural} by name</label>
              <SearchSuggest
                type={type}
                path={cfg.path}
                plural={cfg.plural}
                defaultValue={filters.q}
                placeholder={`Search ${cfg.plural} by name`}
              />
              <span className="absolute right-1.5 top-1/2 flex -translate-y-1/2 items-center gap-1">
                {filters.q ? (
                  <Link href={href({ q: undefined })} aria-label="Clear search" className="flex size-7 items-center justify-center rounded-md text-slate-400 hover:bg-white/10 hover:text-white focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60">
                    <X className="size-4" aria-hidden />
                  </Link>
                ) : null}
                <button type="submit" className="h-7 rounded-md bg-[var(--vt-coral)] px-2.5 text-xs font-semibold text-white transition hover:brightness-110 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-white/60">
                  Search
                </button>
              </span>
            </form>
            <div className="flex flex-wrap items-center gap-2">
              {type === "broker" ? (
                <FilterMenu
                  label="Regulator"
                  value={filters.regulator ?? "Any"}
                  active={Boolean(filters.regulator)}
                  options={[
                    { label: "Any regulator", href: href({ regulator: undefined }), active: !filters.regulator },
                    ...regulators.map((r) => ({ label: r, href: href({ regulator: r }), active: filters.regulator === r })),
                  ]}
                />
              ) : null}
              <FilterMenu
                label="Sort"
                value={sortLabel.split(",")[0]}
                align="right"
                options={SORTS.filter((s) => s.key !== "score" || type !== "guru").map((s) => ({ label: s.label, href: href({ sort: s.key }), active: view.sort === s.key }))}
              />
            </div>
          </div>

          <nav aria-label="Filter by verdict" className="-mx-3 mt-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] sm:mx-0 sm:flex-wrap sm:px-0 sm:pb-0 [&::-webkit-scrollbar]:hidden">
            <Link href={href({ verdict: undefined })} scroll={false} aria-current={!filters.verdict ? "true" : undefined} className={cn(chip, !filters.verdict ? chipOn : chipOff)}>
              All <span className="text-slate-500">{scoped.length.toLocaleString("en-GB")}</span>
            </Link>
            {verdicts.map((v) => {
              const n = scoped.filter((e) => e.verdict === v).length;
              const on = filters.verdict === v;
              return (
                <Link key={v} href={href({ verdict: v })} scroll={false} aria-current={on ? "true" : undefined} className={cn(chip, on ? chipOn : chipOff, !on && n === 0 && "opacity-50")}>
                  {v} <span className="text-slate-500">{n.toLocaleString("en-GB")}</span>
                </Link>
              );
            })}
          </nav>
        </div>

        <div className="mt-5 flex items-center justify-between gap-3 text-sm" aria-live="polite">
          <p className="text-slate-400">
            {matches.length === 0
              ? `No ${cfg.plural} match`
              : `Showing ${start + 1}–${start + rows.length} of ${matches.length.toLocaleString("en-GB")} ${cfg.plural}`}
          </p>
          {filtered ? (
            <Link href={cfg.path} className="inline-flex items-center gap-1 text-xs font-medium text-[var(--vt-blue)] hover:underline">
              <X className="size-3.5" aria-hidden /> Clear all filters
            </Link>
          ) : null}
        </div>

        {rows.length > 0 ? (
          <div className="mt-3">
            <div className={cn("sticky top-[57px] z-20 hidden gap-x-4 rounded-t-xl border border-white/[0.08] bg-[#0c1035] px-5 py-2.5 text-[11px] font-semibold uppercase tracking-wider text-slate-500 lg:grid", COLS)} role="presentation">
              {th("Name", "name")}
              {th("Verdict", null)}
              {th(type === "guru" ? "Basis" : "Stored score", type === "guru" ? null : "score")}
              {th(type === "broker" ? "Regulators" : type === "propfirm" ? "Status" : "Identity", null)}
              {th(type === "guru" ? "Updated" : "Last checked", "updated")}
              <span className="sr-only">Actions</span>
            </div>
            <ul className="divide-y divide-white/[0.06] rounded-xl border border-white/[0.08] bg-white/[0.02] lg:rounded-t-none lg:border-t-0">
              {rows.map((e) => (
                <li key={e.slug} className={cn("group grid grid-cols-2 gap-x-4 gap-y-3 px-4 py-4 transition-colors hover:bg-white/[0.035] sm:px-5 lg:items-center lg:py-3", COLS)}>
                  <div className="col-span-2 flex min-w-0 items-center gap-3 lg:col-span-1">
                    <EntityAvatar name={e.name} verdict={e.verdict} />
                    <div className="min-w-0 flex-1">
                      {isSeoWorthy(e) ? (
                        <Link href={`${cfg.path}/${e.slug}`} prefetch={false} className="block truncate rounded text-[15px] font-semibold text-white hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60">
                          {e.name}
                        </Link>
                      ) : (
                        <p className="truncate text-[15px] font-semibold text-white">{e.name}</p>
                      )}
                      <p className="mt-0.5 text-xs text-[var(--vt-muted)] lg:hidden">Updated {formatRecordDate(e.updatedAt)}</p>
                    </div>
                    <VerdictBadge verdict={e.verdict} className="shrink-0 lg:hidden" />
                  </div>
                  <div className="hidden lg:block"><VerdictBadge verdict={e.verdict} /></div>
                  <ScoreBar entity={e} className="max-w-32 lg:max-w-none" />
                  <RegulatorTags e={e} />
                  <p className="hidden text-xs text-slate-400 lg:block">{formatRecordDate(e.updatedAt)}</p>
                  <div className="col-span-2 flex items-center gap-2 lg:col-span-1 lg:justify-end">
                    {isSeoWorthy(e) ? (
                      <Link href={`${cfg.path}/${e.slug}`} prefetch={false} className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-white/12 px-3 text-xs font-medium text-white transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60 lg:flex-none">
                        View record
                      </Link>
                    ) : (
                      <Link href={askCheckHref(e.name)} prefetch={false} rel="nofollow" aria-label={`Check ${e.name} in Ask AI`} className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg border border-white/12 px-3 text-xs font-medium text-white transition-colors hover:bg-white/[0.08] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60 lg:flex-none">
                        Check in Ask AI
                      </Link>
                    )}
                    {isSeoWorthy(e) ? (
                      <Link href={askCheckHref(e.name)} prefetch={false} aria-label={`Run full check on ${e.name}`} title="Run full check" className="inline-flex h-8 flex-1 items-center justify-center gap-1 rounded-lg px-2 text-xs font-medium text-[var(--vt-blue)] transition-colors hover:bg-[var(--vt-blue)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60 lg:hidden">
                        Run full check <ArrowRight className="size-3.5" aria-hidden />
                      </Link>
                    ) : null}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <div className={cn(surface, "mt-3 flex flex-col items-center px-6 py-14 text-center")}>
            <span className="flex size-11 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-slate-400"><SearchX className="size-5" aria-hidden /></span>
            <h2 className="mt-4 text-base font-semibold text-white">No {cfg.plural} match{filters.q ? ` "${filters.q}"` : ""}</h2>
            <p className="mt-1.5 max-w-sm text-sm text-slate-400">
              Try a shorter name or fewer filters. If we may not hold a record yet, run a check in Ask.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              {filtered ? (
                <Link href={cfg.path} className="inline-flex h-9 items-center rounded-lg bg-[var(--vt-coral)] px-4 text-sm font-semibold text-white hover:brightness-110">Clear filters</Link>
              ) : null}
              {filters.q ? (
                <Link href={askCheckHref(filters.q)} prefetch={false} className="inline-flex h-9 items-center gap-1 rounded-lg border border-white/15 px-4 text-sm text-white hover:bg-white/5">
                  Run a check on &ldquo;{filters.q}&rdquo; <ArrowRight className="size-3.5" aria-hidden />
                </Link>
              ) : null}
            </div>
          </div>
        )}

        {pages > 1 ? (
          <nav aria-label="Pagination" className="mt-5 flex flex-col items-center gap-3 sm:flex-row sm:justify-between">
            <p className="text-xs text-slate-500">Page {page} of {pages}</p>
            <ul className="flex items-center gap-1">
              <li>
                {page > 1 ? (
                  <Link rel="prev" href={href({ page: page - 1 })} aria-label="Previous page" className="flex size-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60"><ChevronLeft className="size-4" aria-hidden /></Link>
                ) : (
                  <span aria-hidden className="flex size-9 items-center justify-center rounded-lg border border-white/[0.05] text-slate-600"><ChevronLeft className="size-4" /></span>
                )}
              </li>
              {pageWindow(page, pages).map((n, i) => (
                <li key={`${n}-${i}`} className={n !== "gap" && Math.abs(n - page) > 1 && n !== 1 && n !== pages ? "hidden sm:block" : undefined}>
                  {n === "gap" ? (
                    <span aria-hidden className="px-1 text-slate-600">…</span>
                  ) : (
                    <Link
                      href={href({ page: n })}
                      aria-label={`Page ${n}`}
                      aria-current={n === page ? "page" : undefined}
                      className={cn(
                        "flex size-9 items-center justify-center rounded-lg border text-sm transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60",
                        n === page ? "border-[var(--vt-coral)]/50 bg-[var(--vt-coral)]/15 font-semibold text-white" : "border-white/10 text-slate-300 hover:bg-white/[0.07]",
                      )}
                    >
                      {n}
                    </Link>
                  )}
                </li>
              ))}
              <li>
                {page < pages ? (
                  <Link rel="next" href={href({ page: page + 1 })} aria-label="Next page" className="flex size-9 items-center justify-center rounded-lg border border-white/10 text-slate-300 hover:bg-white/[0.07] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--vt-blue)]/60"><ChevronRight className="size-4" aria-hidden /></Link>
                ) : (
                  <span aria-hidden className="flex size-9 items-center justify-center rounded-lg border border-white/[0.05] text-slate-600"><ChevronRight className="size-4" /></span>
                )}
              </li>
            </ul>
          </nav>
        ) : null}
      </section>

      <div className="border-t border-white/[0.06] bg-black/15">
        <div className="mx-auto w-full max-w-6xl space-y-14 px-4 py-10 sm:px-6 sm:py-14">
          <div className="grid gap-8 lg:grid-cols-[1fr_1.1fr] lg:gap-12">
            <div>
              <h2 className="text-2xl font-bold tracking-[-0.03em] text-white sm:text-3xl">How verdicts work</h2>
              <div className="mt-4 space-y-4 text-sm leading-relaxed text-slate-400">
                <p>
                  {type === "broker"
                    ? "Each broker gets a score out of 100 from a fixed method: regulation, client protection, regulatory conduct, track record and transparency. Pillars we have not checked yet are left out rather than counted against the firm."
                    : type === "propfirm"
                      ? "Each prop firm gets a score out of 100 from a fixed method: identity, transparency, dispute record, regulatory conduct and rule disclosure. Pillars we have not checked yet are left out rather than counted against the firm."
                      : "A person is never given a numeric score. Each trader or educator sits in one of three tiers: Verified means we have confirmed a public track record; Unverified is the neutral default; Caution is only ever published when a documented regulator or court action backs it, with the source cited."}{" "}
                  Read <Link href="/methodology" className="text-[var(--vt-blue)] hover:underline">how we verify</Link> for the sources and limits.
                  {newest ? ` Last checked ${formatRecordDate(newest)}.` : null}
                </p>
                <p>{INDEPENDENCE_STATEMENT}</p>
                <p>
                  A record can be out of date. Check the primary source before acting, and{" "}
                  <Link href="/contact" className="text-[var(--vt-blue)] hover:underline">tell us</Link> if something is wrong.
                </p>
              </div>
            </div>
            <VerdictBands
              counts={Object.fromEntries(VERDICTS.map((v) => [v, all.filter((e) => e.verdict === v).length]))}
              gurus={type === "guru"}
              propFirms={type === "propfirm"}
            />
          </div>

          {type === "broker" ? (
            <div>
              <h2 className="text-2xl font-bold tracking-[-0.03em] text-white sm:text-3xl">Browse by regulator</h2>
              <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">What each regulator protects, how to check its register, and every broker in our data that lists it.</p>
              <div className="mt-5 flex flex-wrap gap-2">
                {regulatorHubs(listableEntities(all)).filter((h) => h.entities.length > 0).sort((a, b) => b.entities.length - a.entities.length).slice(0, 12).map((h) => (
                  <Link key={h.regulator.slug} href={`/regulators/${h.regulator.slug}`} className="rounded-full border border-white/10 bg-white/[0.03] px-3.5 py-1.5 text-sm font-medium text-slate-200 transition-colors hover:bg-white/[0.08] hover:text-white">
                    {h.regulator.code}
                    {h.regulator.code === "FSC" || h.regulator.code === "FSA" ? <span className="text-slate-500"> {h.regulator.country.replace("British Virgin Islands", "BVI")}</span> : null}
                    <span className="ml-1.5 text-slate-500">{h.entities.length}</span>
                  </Link>
                ))}
                <Link href="/regulators" className="inline-flex items-center gap-1 rounded-full px-3 py-1.5 text-sm font-medium text-[var(--vt-blue)] hover:underline">All regulators <ArrowRight className="size-3.5" aria-hidden /></Link>
              </div>
            </div>
          ) : null}

          {/* `all`, not `unique`: deduplicated alias records still have their own indexed pages, which need a link too. */}
          <AtoZDirectory entities={all} plural={cfg.plural} />
          {type !== "guru" ? <ComparisonsDirectory pairs={pairsForType(type, all)} plural={cfg.plural} /> : null}

          <CategoryVideo
            video={CATEGORY_VIDEOS[type]}
            heading={type === "broker" ? "Watch: how brokers actually work" : type === "propfirm" ? "Watch: how prop firms actually work" : "Watch: how to judge trading educators"}
            lede={
              type === "broker"
                ? "Market makers versus agency execution, spreads, commissions and what regulation protects — in one short explainer."
                : type === "propfirm"
                  ? "Challenges, drawdown rules, payouts and the business model behind funded accounts — in one short explainer."
                  : "Why screenshots are not proof, what a verified track record looks like, and the red flags to check before you pay."
            }
          />

          <div className="mx-auto max-w-3xl">
            <h2 className="text-center text-2xl font-bold tracking-[-0.03em] text-white sm:text-3xl">Common questions</h2>
            <div className="mt-5"><FaqBlock items={faqs} /></div>
            <p className="mt-6 text-xs leading-relaxed text-[var(--vt-muted)]">{NOT_ADVICE_STATEMENT}</p>
          </div>
        </div>
      </div>
    </>
  );
}
