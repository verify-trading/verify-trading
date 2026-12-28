import Link from "next/link";
import { ArrowRight, ExternalLink, Info } from "lucide-react";
import type { ReactNode } from "react";

import { Breadcrumbs, CtaBand } from "@/components/marketing/primitives";
import { CtaLink } from "@/components/marketing/cta-link";
import { askCheckHref, EntityAvatar, formatRecordDate, ScoreBar, scoreLabel, VerdictBadge } from "@/components/marketing/entity-ui";
import { Block, EntityMiniCard, FaqBlock, RegulatorCard, TocNav, VerdictBands, VerifySteps, WarningBanner } from "@/components/marketing/entity-sections";
import { surface } from "@/components/landing/section-primitives";
import { JsonLd } from "@/components/seo/json-ld";
import { pillarDisplay, type CountryFitRow } from "@/lib/compare/bts";
import type { L2Result, OfficialScore } from "@/lib/compare/bts-l2";
import { CountryVerdict } from "@/components/marketing/country-verdict";
import type { PublicEntity } from "@/lib/compare/entities";
import { entityFaqs, entityPath, pickAlternatives, vsPartners, vsPath } from "@/lib/compare/insights";
import { getRegulator, regulatorForEngineCode } from "@/lib/compare/regulators";
import { INDEPENDENCE_STATEMENT, NOT_ADVICE_STATEMENT } from "@/lib/marketing/copy";
import { entityReviewSchema, webPageSchema } from "@/lib/marketing/seo";

const ENTITY_LIST_PATH = { broker: "/compare/brokers", propfirm: "/compare/prop-firms", guru: "/compare/traders" } as const;
const LIST_CRUMB = { broker: "Compare Brokers", propfirm: "Compare Prop Firms", guru: "Verify Traders" } as const;

/** Search engines truncate meta descriptions past ~155 characters. */
const DESCRIPTION_LIMIT = 155;

/** Fits the description by dropping whole tail sentences first; a mid-sentence cut is the last resort. */
const fitDescription = (lead: string, tail: string[]): string => {
  let out = lead;
  for (const sentence of tail) {
    if (`${out} ${sentence}`.length > DESCRIPTION_LIMIT) break;
    out = `${out} ${sentence}`;
  }
  return out.length <= DESCRIPTION_LIMIT ? out : `${out.slice(0, DESCRIPTION_LIMIT - 3).trimEnd()}...`;
};

/**
 * Hand-set title/H1 for records whose brand exists in BOTH registers: the templated
 * "Is X safe?" title would be identical on the two pages and flag as a duplicate.
 * Keyed by `type:slug` so no other record is affected.
 */
const ENTITY_HEADING_OVERRIDES: Record<string, { title: string; h1?: string; description?: string }> = {
  "broker:seacrestmarkets": { title: "Seacrest Markets Broker Safety Check", h1: "Seacrest Markets: Broker Safety Check" },
  "propfirm:seacrestmarkets-propfirm": { title: "Seacrest Markets Prop Firm Status", h1: "Seacrest Markets: Prop Firm Status" },
  "propfirm:ftmo": {
    title: "Is FTMO Legit, Safe and Regulated?",
    description: "Is FTMO legit and regulated? Explore its independent verification score, regulatory records, payout credibility and potential risks.",
  },
};


/** Short readable label for a source link ("fca.org.uk/news/…"), so a list of sources doesn't read as a run of bare URLs. */
export function sourceLabel(url: string): string {
  try {
    const u = new URL(url);
    const host = u.hostname.replace(/^www\./, "");
    const path = decodeURIComponent(u.pathname).replace(/\/+$/, "");
    const label = path ? `${host}${path}` : host;
    return label.length > 70 ? `${label.slice(0, 69)}…` : label;
  } catch {
    return url;
  }
}

export const entityHeadingOverride = (e: { type: string; slug: string }) => ENTITY_HEADING_OVERRIDES[`${e.type}:${e.slug}`];

export function entityDescription(e: PublicEntity): string {
  const override = entityHeadingOverride(e)?.description;
  if (override) return override;
  if (e.type === "guru") {
    return fitDescription(`Independent trader and educator check for ${e.name}: verdict ${e.verdict}.`, [
      "See the record, its basis and last update.",
      "Sourced from public records, not paid placement.",
    ]);
  }
  const noun = e.type === "broker" ? "broker" : "prop firm";
  return fitDescription(`Independent ${noun} check for ${e.name}: verdict ${e.verdict}.`, [
    ...(e.regulators.length ? [`Listed regulators: ${e.regulators.slice(0, 3).join(", ")}.`] : []),
    "See the record, its basis and last update.",
    "Sourced from public records, not paid placement.",
  ]);
}

/** How the rating is described: the official independent check, or the baseline while that is pending. */
const ratingSource = (e: PublicEntity) => (e.scoreBasis === "official" ? "Our independently verified rating" : e.scoreBasis === "baseline" ? "Our baseline rating (independent verification pending)" : "Our stored research rating");

function lede(e: PublicEntity): string {
  if (e.verdict === "Under review") return e.bts ? `We're reviewing new evidence about ${e.name} before publishing a score. Until then, check the regulator's register yourself before depositing.` : "We're still verifying this firm.";
  if (e.bts?.research?.operatingStatus === "unknown") return `We haven't confirmed whether ${e.name} is operating. Its identity and current service need verification.`;
  const rating = e.score !== null ? `${e.verdict}, ${e.score} out of 100` : e.verdict;
  if (e.type === "propfirm") {
    const state = e.closed ? "is recorded as not active" : "is recorded as operating";
    return `${e.name} ${state}. ${ratingSource(e)} is ${rating}. Sourced from public operating records and published terms.`;
  }
  const regs = e.regulators.length ? `licensed by ${e.regulators.slice(0, 3).join(", ")} (verified on the register)` : "without a licence verified on a regulator register in our research";
  return `${e.name} is a broker ${regs}. ${ratingSource(e)} is ${rating}. Below: why it scores this way, what each regulator means for client protection, and how to verify.`;
}

const LIMITED_EVIDENCE = 50;

function QuickAnswers({ items }: { items: Array<{ q: string; a: string }> }) {
  if (!items.length) return null;
  return (
    <dl className="mt-4 max-w-2xl space-y-2 border-l-2 border-[var(--vt-coral)]/70 pl-4 text-[14px] leading-6">
      {items.map((f) => (
        <div key={f.q}>
          <dt className="font-semibold text-white">{f.q}</dt>
          <dd className="text-slate-300">{f.a}</dd>
        </div>
      ))}
    </dl>
  );
}

function SummaryStats({ items }: { items: Array<[string, string]> }) {
  return (
    <dl className="mt-6 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-white/[0.06] bg-white/[0.06] sm:grid-cols-4">
      {items.map(([k, v]) => (
        <div key={k} className="bg-[#0b0f36] px-3.5 py-3">
          <dt className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">{k}</dt>
          <dd className="mt-0.5 truncate text-sm font-semibold text-slate-100" title={v}>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function EntityDetail({ entity: e, all, official = null, countryScores = {}, countryRows = {} }: { entity: PublicEntity; all: PublicEntity[]; official?: L2Result | null; countryScores?: Record<string, OfficialScore>; countryRows?: Record<string, CountryFitRow> }) {
  if (e.type === "guru") return <GuruDetail entity={e} />;
  const description = entityDescription(e);
  const listPath = ENTITY_LIST_PATH[e.type];
  const path = entityPath(e);
  const isBroker = e.type === "broker";
  const alternatives = pickAlternatives(e, all).slice(0, 4);
  const partners = vsPartners(e, all).slice(0, 3);
  const faqs = entityFaqs(e).slice(0, 5);
  // The two questions people search most ("is X legit", "is X regulated"), answered at the top in the FAQ's own words.
  const quickAnswers = faqs.filter((f) => f.q === `Is ${e.name} legit?` || f.q === `Is ${e.name} regulated?`);
  const refs = e.regulatorDetails;
  const primary = refs.map((r) => (r.slug ? getRegulator(r.slug) : null)).find((r) => r?.registerUrl) ?? null;
  const hubLinks = refs.flatMap((r) => (r.slug ? [getRegulator(r.slug)!] : [])).slice(0, 3);

  const bts = e.bts;
  const toc = [
    { id: "why", label: "Why this score" },
    { id: "verdict", label: "What the verdict means" },
    ...(isBroker ? [{ id: "regulation", label: "Who regulates it" }] : []),
    { id: "verify", label: "How to verify" },
    ...(alternatives.length ? [{ id: "alternatives", label: "Alternatives" }] : []),
    { id: "record", label: "The record" },
    { id: "faq", label: "FAQ" },
  ];

  const highlights: Array<[string, string]> = isBroker
    ? [
        ["Licences verified", e.regulators.length ? e.regulators.slice(0, 3).join(", ") : "None verified"],
        ["Global score", scoreLabel(e)],
        official ? ["Source reliability", `${official.confidence}/100`] : ["Research coverage", e.score !== null && bts?.coverage != null ? `${bts.coverage}%` : "Not recorded"],
        ["Last checked", formatRecordDate(e.updatedAt)],
      ]
    : [
        ["Status", e.closed ? "Not active" : "Operating"],
        ["Global score", scoreLabel(e)],
        official ? ["Source reliability", `${official.confidence}/100`] : ["Research coverage", e.score !== null && bts?.coverage != null ? `${bts.coverage}%` : "Not recorded"],
        ["Last checked", formatRecordDate(e.updatedAt)],
      ];

  const facts: Array<[string, string]> = [
    ["Global verdict", e.verdict],
    ["Global score", scoreLabel(e)],
    ...(isBroker
      ? ([
          ["Licences verified", bts?.licences.length ? bts.licences.map((l) => `${regulatorForEngineCode(l.code).code}${l.number ? ` ${l.number}` : ""}`).join(", ") : "None verified on a register"],
          ["FCA warning", e.fcaWarning ? "On the FCA warning list" : "None recorded"],
        ] as Array<[string, string]>)
      : ([
          ["Status", e.closed ? "Not active" : "Operating"],
          ...(e.yearFounded ? [["Founded", String(e.yearFounded)]] : []),
        ] as Array<[string, string]>)),
    ["Last checked", formatRecordDate(e.updatedAt)],
  ];

  const steps = isBroker
    ? [
        primary
          ? `Open the ${primary.registerLabel}${primary.registerUrl ? ` at ${new URL(primary.registerUrl).host}` : ""}.`
          : "Find the official register of the regulator listed above. Use the regulator's own site, not a link from the broker.",
        primary ? `Search for ${primary.lookupHint}.${e.fcaReference && primary.code === "FCA" ? ` Our record shows reference ${e.fcaReference}.` : ""}` : "Search for the firm's name or licence number.",
        `Check that the licensed legal entity matches ${e.name}'s account terms and that status is current.`,
        "Check permissions cover the instruments you plan to trade.",
      ]
    : [
        "Read the firm's current rules, fees and payout terms on its own site and save a copy before paying.",
        "Confirm the legal company name, jurisdiction and registered address behind the brand.",
        "Look for independent evidence of payouts; treat site testimonials as marketing.",
        "Check whether the firm is regulated. Prop firms selling simulated challenges are rarely regulated brokers.",
      ];

  return (
    <>
      <JsonLd data={webPageSchema({ name: `${e.name} verification record`, description, path, dateModified: e.updatedAt })} />
      {/* Google requires a rating on a Review: an unscored record emits no Review markup rather than an incomplete one. */}
      {e.score !== null ? (
        <JsonLd
          data={entityReviewSchema({
            name: e.name,
            path,
            description,
            verdict: e.verdict,
            headline: entityHeadingOverride(e)?.h1 ?? `Is ${e.name} safe?`,
            score: e.score,
            updatedAt: e.updatedAt,
            regulators: e.regulators,
            foundingDate: e.yearFounded ? String(e.yearFounded) : null,
            itemType: isBroker ? "FinancialService" : "Organization",
          })}
        />
      ) : null}
      <Breadcrumbs crumbs={[{ name: LIST_CRUMB[e.type], path: listPath }, { name: e.name, path }]} />

      <section className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
        <div className={`${surface} overflow-hidden rounded-2xl`}>
          <div className="bg-[radial-gradient(ellipse_70%_100%_at_0%_0%,rgba(76,110,245,0.10),transparent_60%)] p-6 sm:p-8">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between lg:gap-10">
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-4">
                  <EntityAvatar name={e.name} verdict={e.verdict} className="size-14 text-lg" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--vt-coral)]">{isBroker ? "Broker check" : "Prop firm check"}</p>
                    <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl lg:text-4xl">{entityHeadingOverride(e)?.h1 ?? `Is ${e.name} safe?`}</h1>
                  </div>
                </div>
                <p className="mt-4 max-w-2xl text-[15px] leading-7 text-slate-300">{lede(e)}</p>
                <QuickAnswers items={quickAnswers} />
              </div>
              <div className="flex shrink-0 flex-col gap-3 rounded-xl border border-white/[0.08] bg-black/25 px-5 py-4">
                {bts && e.scoreBasis !== undefined ? (
                  <CountryVerdict verdict={e.verdict} score={e.score} basis={e.scoreBasis ?? null} checkedAt={e.updatedAt} countryScores={countryScores} countryRows={countryRows} />
                ) : (
                  <div className="flex items-center gap-4">
                    <VerdictBadge verdict={e.verdict} className="px-3 py-1 text-xs" />
                    <ScoreBar entity={e} className="w-32" />
                  </div>
                )}
              </div>
            </div>
            <SummaryStats items={highlights} />
            {e.fcaWarning ? (
              <div className="mt-5">
                <WarningBanner title="FCA warning on record">
                  Our record shows the FCA has published a warning about this firm. Read the warning on the FCA&apos;s own site before you deposit.
                  {" "}<a href="https://www.fca.org.uk/scamsmart/warning-list" target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1 font-medium text-[var(--vt-coral)] hover:underline">FCA warning list <ExternalLink className="size-3.5" aria-hidden /></a>
                </WarningBanner>
              </div>
            ) : null}
            {bts?.cloneAlert ? (
              <Notice title="Scammers have impersonated this brand">
                Fake sites and apps have used the {e.name} name. This is not a warning about {e.name} itself. Only use its official website, and check the domain against the regulator&apos;s register before you log in or deposit.
                {bts.research?.cloneNoticeSource ? <> <a href={bts.research.cloneNoticeSource} target="_blank" rel="noopener noreferrer nofollow" className="text-[var(--vt-blue)] underline">Read the regulator&apos;s clone notice</a>.</> : null}
              </Notice>
            ) : null}
            {bts && !official && e.score !== null && bts.confidence !== null && bts.confidence < LIMITED_EVIDENCE ? (
              <Notice title="Limited verified evidence">
                Only part of the research has been completed so far. Check the regulator&apos;s register yourself before you deposit.
              </Notice>
            ) : null}
            {!bts ? <Notice title="Under review">Our researchers have not finished scoring {e.name}, so no score is shown yet.</Notice> : null}
            <div className="mt-6 flex flex-wrap gap-3">
              <CtaLink href={askCheckHref(e.name)} event="ask" location={`entity_${e.type}_summary`} className="h-10">
                Run full check <ArrowRight aria-hidden />
              </CtaLink>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-12 lg:py-16">
        <div className="min-w-0 space-y-12">
          {/* 1. Why this score */}
          <Block
            id="why"
            title="Why this score"
            intro={
              official
                ? `Global rating, independently verified: ${e.score} out of 100, ${e.verdict}. Checked ${formatRecordDate(official.checkedAt)}. The same assessment Ask explains; a country score above comes with its own assessment in Ask.`
                : bts
                  ? `Baseline rating ${e.score !== null ? `${e.score} out of 100, ` : ""}${e.verdict}. Independent verification is pending. Last researched ${formatRecordDate(bts.researchDate)}.`
                  : `${e.name} has not been scored yet.`
            }
          >
            {official ? <OfficialWhy official={official} /> : bts ? (
              <>
                <dl className={`${surface} divide-y divide-white/[0.06] overflow-hidden rounded-xl`}>
                  {bts.reason ? <Row k="Reason" v={bts.reason.charAt(0).toUpperCase() + bts.reason.slice(1)} /> : null}
                  {/* Under review and Not active show no score, so no cap or pillar points either. */}
                  {e.score !== null ? (
                    <>
                      {bts.cap ? <Row k="Cap applied" v={`Score capped at ${bts.cap}`} /> : null}
                      {bts.pillars.map((p) => <Row key={p.label} k={p.label} v={pillarDisplay(p)} muted={/not checked/i.test(p.value)} />)}
                      {bts.coverage != null ? <Row k="Research coverage" v={`${bts.coverage}%`} /> : null}
                    </>
                  ) : null}
                </dl>
                {bts.research?.actions ? (
                  <div className="mt-4 space-y-2 text-sm leading-relaxed text-slate-300">
                    <p className="font-semibold text-white">Recorded regulatory history</p>
                    <p>{bts.research.actions}</p>
                    {bts.cap ? <p className="text-xs text-slate-400">The stored score applies the original scoring policy. The legal entity, jurisdiction and final outcome determine what a warning establishes; it does not by itself prove fraud worldwide.</p> : null}
                  </div>
                ) : null}
                {bts.research?.sources.length ? (
                  <details className="mt-4 rounded-xl border border-white/10 p-4 text-sm">
                    <summary className="cursor-pointer font-semibold text-white">Historical research sources</summary>
                    <p className="mt-2 text-xs leading-relaxed text-slate-400">Research dated {formatRecordDate(bts.research.researchDate)}. These are the original source links; listing them does not claim a fresh check.</p>
                    <ul className="mt-3 space-y-2">
                      {bts.research.sources.map((source) => (
                        <li key={source.url}><a href={source.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-[var(--vt-blue)] underline underline-offset-2">{sourceLabel(source.url)}</a></li>
                      ))}
                    </ul>
                  </details>
                ) : null}
                <p className="mt-3 text-xs leading-relaxed text-slate-400">
                  Pillars marked &ldquo;Not yet checked&rdquo; are left out of the score rather than counted as zero; they reduce research coverage instead. Coverage measures completed research, not source reliability. Run full check for a current assessment with source-based confidence. Nothing commercial affects a score, verdict or ranking.
                </p>
              </>
            ) : null}
          </Block>

          {/* 2. What the verdict means */}
          <Block id="verdict" title="What the verdict means" intro={`${e.name} is rated "${e.verdict}" globally. Verdicts come from a fixed, rule-based method applied identically to every firm.`}>
            <VerdictBands current={e.verdict} propFirms={!isBroker} />
            <p className="mt-3 text-xs text-slate-400">
              See the <Link href="/methodology" className="text-[var(--vt-blue)] hover:underline">methodology</Link> for how scores are built.
            </p>
          </Block>

          {/* 2. Who regulates it (compact list rows) */}
          {isBroker ? (
            <Block id="regulation" title={`Who regulates ${e.name}`} intro={refs.length ? "Active licences verified on the regulator's register in our latest research:" : undefined}>
              {refs.length ? (
                <div className="divide-y divide-white/10 border-y border-white/10">{refs.map((r) => <RegulatorCard key={`${r.code}-${r.country}`} r={r} entity={e} />)}</div>
              ) : (
                <WarningBanner title="No licence verified">
                  Our research has not verified an active licence for {e.name} on a regulator&apos;s register. That does not prove it is unlicensed, but without a licence there is usually no client-money segregation or compensation scheme. Check with the regulator directly before depositing.
                </WarningBanner>
              )}
            </Block>
          ) : refs.length ? (
            <Block id="regulation" title={`Regulators listed for ${e.name}`}>
              <div className="divide-y divide-white/10 border-y border-white/10">{refs.map((r) => <RegulatorCard key={`${r.code}-${r.country}`} r={r} entity={e} />)}</div>
            </Block>
          ) : null}

          {/* 3. How to verify */}
          <Block id="verify" title="How to verify this yourself" intro="Take a few minutes to check official registers directly:">
            <VerifySteps steps={steps} />
            {isBroker && primary?.registerUrl ? (
              <a href={primary.registerUrl} target="_blank" rel="noopener noreferrer nofollow" className="mt-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-300 transition-colors hover:text-white">
                Open the {primary.registerLabel} <ExternalLink className="size-3.5" aria-hidden />
              </a>
            ) : null}
          </Block>

          {/* 4. Alternatives */}
          {alternatives.length ? (
            <Block
              id="alternatives"
              title={`Alternatives to ${e.name}`}
              intro={isBroker ? "Comparable brokers with an equal or higher score:" : "Comparable prop firms in our records:"}
            >
              <div className="divide-y divide-white/10 border-y border-white/10">{alternatives.map((a) => <EntityMiniCard key={a.slug} e={a} />)}</div>
              {partners.length ? (
                <p className="mt-3 text-xs text-slate-400">
                  Head to head:{" "}
                  {partners.map((p, i) => (
                    <span key={p.slug}>
                      {i > 0 ? ", " : ""}
                      <Link href={vsPath(e.type, e.slug, p.slug)} prefetch={false} className="text-[var(--vt-blue)] hover:underline">{e.name} vs {p.name}</Link>
                    </span>
                  ))}
                </p>
              ) : null}
            </Block>
          ) : null}

          {/* 5. The record table */}
          <Block id="record" title="The record" intro="Public verification fields held for this entity:">
            <dl className={`${surface} divide-y divide-white/[0.06] rounded-xl overflow-hidden`}>
              {facts.map(([k, v]) => <Row key={k} k={k} v={v} />)}
            </dl>
            <div className="mt-4 space-y-2 text-xs leading-relaxed text-slate-400">
              <p>Check the regulator&apos;s register before depositing. {INDEPENDENCE_STATEMENT}</p>
              <p className="text-[var(--vt-muted)]">{NOT_ADVICE_STATEMENT}</p>
            </div>
          </Block>

          {/* 6. FAQ (≤5) */}
          <Block id="faq" title={`${e.name}: questions answered`}>
            <FaqBlock items={faqs} />
          </Block>

          <nav aria-label="Related" className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/[0.06] pt-6 text-sm">
            <Link href={listPath} className="inline-flex items-center gap-1 font-medium text-[var(--vt-blue)] hover:underline">
              <ArrowRight className="size-3.5 rotate-180" aria-hidden /> {LIST_CRUMB[e.type]}
            </Link>
            {hubLinks.map((r) => (
              <Link key={r.slug} href={`/regulators/${r.slug}`} className="text-[var(--vt-blue)] hover:underline">{r.code} regulated brokers</Link>
            ))}
            <Link href="/methodology" className="text-[var(--vt-blue)] hover:underline">How we verify</Link>
          </nav>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <TocNav items={toc} />
          </div>
        </aside>
      </div>

      {/* 7. CTA */}
      <CtaBand
        title={`Run the full check on ${e.name}`}
        body="Ask answers from the verified registry with sources, and covers anything this record does not."
        primary={{ label: "Run full check", href: askCheckHref(e.name), event: "ask" }}
        secondary={{ label: "How we verify", href: "/methodology" }}
        location={`entity_${e.type}`}
      />
    </>
  );
}

/** The official score's evidence: points per pillar with the reason, the regulator findings, the sources. */
function OfficialWhy({ official }: { official: L2Result }) {
  return (
    <>
      {official.summary ? <p className="mb-4 text-sm leading-relaxed text-slate-300">{official.summary}</p> : null}
      <dl className={`${surface} divide-y divide-white/[0.06] overflow-hidden rounded-xl`}>
        {official.pillars.map((p) => (
          <Row key={p.key} k={p.label} v={`${p.awarded} / ${p.max}${p.sourced ? "" : " (no source found)"}. ${p.reason}`} />
        ))}
      </dl>
      {official.findings.length ? (
        <div className="mt-4 text-sm">
          <p className="font-semibold text-white">What regulators and records say</p>
          <ul className="mt-2 space-y-2 text-slate-300">
            {official.findings.map((f) => (
              <li key={`${f.authority}-${f.url}`}>
                <span className="font-medium text-slate-100">{f.authority}</span>
                {f.date ? ` (${formatRecordDate(f.date)})` : ""}: {f.finding}
                {f.outcome ? <span className="text-slate-400"> Outcome: {f.outcome}.</span> : null}{" "}
                <a href={f.url} target="_blank" rel="noopener noreferrer nofollow" className="text-[var(--vt-blue)] underline underline-offset-2">Source</a>
              </li>
            ))}
          </ul>
        </div>
      ) : null}
      {official.sources.length ? (
        <details className="mt-4 rounded-xl border border-white/10 p-4 text-sm">
          <summary className="cursor-pointer font-semibold text-white">Sources ({official.sources.length})</summary>
          <ul className="mt-3 space-y-2">
            {official.sources.map((s) => (
              <li key={s.url}><a href={s.url} target="_blank" rel="noopener noreferrer nofollow" className="break-all text-[var(--vt-blue)] underline underline-offset-2">{s.title || sourceLabel(s.url)}</a></li>
            ))}
          </ul>
        </details>
      ) : null}
      <p className="mt-3 text-xs leading-relaxed text-slate-400">
        Scored on rubric {official.rubricVersion} from sources retrieved on the check date. Our code checks every cited source and totals the points; nothing commercial affects a score, verdict or ranking.
      </p>
    </>
  );
}

function Row({ k, v, muted = false }: { k: string; v: string; muted?: boolean }) {
  return (
    <div className="grid gap-1 px-4 py-3 sm:grid-cols-[11rem_1fr] sm:gap-4">
      <dt className="text-xs uppercase tracking-wider text-slate-400">{k}</dt>
      <dd className={muted ? "text-sm text-slate-400" : "text-sm font-medium text-slate-100"}>{v}</dd>
    </div>
  );
}

/** Neutral notice: information, not a warning about the firm. */
function Notice({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div role="note" className="mt-5 flex gap-3 border-l-2 border-[var(--vt-blue)] bg-[var(--vt-blue)]/[0.06] p-4">
      <Info className="mt-0.5 size-5 shrink-0 text-[var(--vt-blue)]" aria-hidden />
      <div className="min-w-0">
        <p className="text-sm font-semibold text-white">{title}</p>
        <p className="mt-1 text-sm leading-relaxed text-slate-300">{children}</p>
      </div>
    </div>
  );
}

/**
 * Separate render path for people. Gurus never show a numeric score, a regulator table or
 * "alternatives": a person is not a comparable product. The verdict comes from the guru
 * resolver and a Caution only renders here if the citation URL made it onto the record
 * (belt and braces — the resolver already downgrades to Unverified when the URL is missing).
 */
function GuruDetail({ entity: e }: { entity: PublicEntity }) {
  const description = entityDescription(e);
  const path = entityPath(e);
  const listPath = ENTITY_LIST_PATH.guru;
  // Belt-and-braces: never render Caution without a citation.
  const safeVerdict = e.verdict === "Caution" && !e.citationUrl ? "Unverified" : e.verdict;
  const faqs = entityFaqs(e).slice(0, 5);

  const highlights: Array<[string, string]> = [
    ["Verdict", safeVerdict],
    ["Identity", e.reviewed ? "Confirmed" : "Pending"],
    ["Source", safeVerdict === "Caution" ? "Regulator or court" : safeVerdict === "Verified" ? "Public track record" : "Public records"],
    ["Updated", formatRecordDate(e.updatedAt)],
  ];

  const facts: Array<[string, string]> = [
    ["Verdict", safeVerdict],
    ["Numeric score", "No score (person)"],
    ["Identity", e.reviewed ? "Confirmed" : "Pending"],
    ...(safeVerdict === "Caution" && e.citationUrl ? ([["Citation", e.citationUrl]] as Array<[string, string]>) : []),
    ["Record updated", formatRecordDate(e.updatedAt)],
  ];

  const toc = [
    { id: "verdict", label: "What the verdict means" },
    ...(e.bioSummary ? [{ id: "about", label: `About ${e.name}` }] : []),
    { id: "verify", label: "How to verify" },
    ...(safeVerdict === "Caution" && e.citationUrl ? [{ id: "citation", label: "Cited source" }] : []),
    { id: "record", label: "The record" },
    { id: "faq", label: "FAQ" },
  ];

  return (
    <>
      <JsonLd data={webPageSchema({ name: `${e.name} verification record`, description, path, dateModified: e.updatedAt })} />
      {/* Guru records carry no numeric score, and a Review without a rating is invalid markup — so no Review here. */}
      <Breadcrumbs crumbs={[{ name: LIST_CRUMB.guru, path: listPath }, { name: e.name, path }]} />

      <section className="mx-auto w-full max-w-6xl px-4 pt-4 sm:px-6">
        <div className={`${surface} overflow-hidden rounded-2xl`}>
          <div className="bg-[radial-gradient(ellipse_70%_100%_at_0%_0%,rgba(76,110,245,0.10),transparent_60%)] p-6 sm:p-8">
            <div className="flex flex-col gap-6 lg:flex-row lg:items-start lg:justify-between lg:gap-10">
              <div className="min-w-0 flex-1">
                <div className="flex items-start gap-4">
                  <EntityAvatar name={e.name} verdict={safeVerdict} className="size-14 text-lg" />
                  <div className="min-w-0">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[var(--vt-coral)]">Trader and educator check</p>
                    <h1 className="mt-1 text-2xl font-semibold tracking-tight text-white sm:text-3xl lg:text-4xl">Is {e.name} legit?</h1>
                  </div>
                </div>
                <p className="mt-4 max-w-2xl text-[15px] leading-7 text-slate-300">
                  Our record rates {e.name} &quot;{safeVerdict}&quot;. No numeric score is published for a person. {safeVerdict === "Caution" ? "A Caution is only issued when backed by a documented regulator or court action with the source cited below." : safeVerdict === "Verified" ? "Verified means we have independently confirmed a public track record — not an endorsement of any strategy." : "Unverified is the neutral default where we hold a record but no verified track record is on file. It is not an accusation."}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-4 rounded-xl border border-white/[0.08] bg-black/25 px-5 py-4 lg:flex-col lg:items-start lg:gap-3">
                <VerdictBadge verdict={safeVerdict} className="px-3 py-1 text-xs" />
              </div>
            </div>
            <SummaryStats items={highlights} />
            <div className="mt-6 flex flex-wrap gap-3">
              <CtaLink href={askCheckHref(e.name)} event="ask" location="entity_guru_summary" className="h-10">
                Run full check <ArrowRight aria-hidden />
              </CtaLink>
            </div>
          </div>
        </div>
      </section>

      <div className="mx-auto grid w-full max-w-6xl gap-8 px-4 py-10 sm:px-6 lg:grid-cols-[minmax(0,1fr)_14rem] lg:gap-12 lg:py-16">
        <div className="min-w-0 space-y-12">
          <Block id="verdict" title="What the verdict means" intro={`${e.name} is rated "${safeVerdict}". Verdicts for people come from a fixed three-tier model applied identically to every record.`}>
            <VerdictBands current={safeVerdict} gurus />
            <p className="mt-3 text-xs text-slate-400">
              See the <Link href="/methodology" className="text-[var(--vt-blue)] hover:underline">methodology</Link> for the full gate on a Caution verdict.
            </p>
          </Block>

          {e.bioSummary ? (
            <Block id="about" title={`About ${e.name}`}>
              <p className="text-[15px] leading-7 text-slate-300">{e.bioSummary}</p>
            </Block>
          ) : null}

          <Block id="verify" title="How to verify this yourself" intro="Take a few minutes to check public sources directly:">
            <VerifySteps
              steps={[
                `Search the person's name on their own regulator's public register, if any (for example the FCA Financial Services Register for UK-authorised individuals).`,
                "Check court-record databases and official press releases for named enforcement actions, rather than relying on social-media summaries.",
                "Look for independent evidence of a track record on neutral platforms, not the person's own site or affiliate network.",
                "Confirm the person's identity matches the social profiles that promote them.",
              ]}
            />
          </Block>

          {safeVerdict === "Caution" && e.citationUrl ? (
            <Block id="citation" title="Cited source" intro="A Caution is only published with a documented regulator or court action. The source is cited here:">
              <a href={e.citationUrl} target="_blank" rel="noopener noreferrer nofollow" className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--vt-blue)] hover:underline">
                {e.citationUrl} <ExternalLink className="size-3.5" aria-hidden />
              </a>
            </Block>
          ) : null}

          <Block id="record" title="The record" intro="Public verification fields held for this person:">
            <dl className={`${surface} divide-y divide-white/[0.06] rounded-xl overflow-hidden`}>
              {facts.map(([k, v]) => <Row key={k} k={k} v={v} />)}
            </dl>
            <div className="mt-4 space-y-2 text-xs leading-relaxed text-slate-400">
              <p>{INDEPENDENCE_STATEMENT}</p>
              <p className="text-[var(--vt-muted)]">{NOT_ADVICE_STATEMENT}</p>
            </div>
          </Block>

          <Block id="faq" title={`${e.name}: questions answered`}>
            <FaqBlock items={faqs} />
          </Block>

          <nav aria-label="Related" className="flex flex-wrap gap-x-5 gap-y-2 border-t border-white/[0.06] pt-6 text-sm">
            <Link href={listPath} className="inline-flex items-center gap-1 font-medium text-[var(--vt-blue)] hover:underline">
              <ArrowRight className="size-3.5 rotate-180" aria-hidden /> {LIST_CRUMB.guru}
            </Link>
            <Link href="/methodology" className="text-[var(--vt-blue)] hover:underline">How we verify</Link>
          </nav>
        </div>

        <aside className="hidden lg:block">
          <div className="sticky top-24">
            <TocNav items={toc} />
          </div>
        </aside>
      </div>

      <CtaBand
        title={`Run the full check on ${e.name}`}
        body="Ask answers from the verified registry with sources, and covers anything this record does not."
        primary={{ label: "Run full check", href: askCheckHref(e.name), event: "ask" }}
        secondary={{ label: "How we verify", href: "/methodology" }}
        location="entity_guru"
      />
    </>
  );
}
