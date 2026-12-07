import type { Metadata } from "next";
import Link from "next/link";
import { ExternalLink } from "lucide-react";

import { JsonLd } from "@/components/seo/json-ld";
import { Breadcrumbs, Byline, CtaBand, FaqSection, PageHero, Section } from "@/components/marketing/primitives";
import { pageMetadata, webPageSchema } from "@/lib/marketing/seo";
import { faqPageSchema } from "@/lib/seo/schema";
import { cn } from "@/lib/utils";

const path = "/tradervue-vs-verify-trading";
/** When the facts on this page were last verified against the cited sources. The sitemap and the TL;DR both read this. */
export const REVIEWED = "2026-11-30";
const REVIEWED_LABEL = `Reviewed ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(REVIEWED))}`;

const description =
  "Compare Tradervue and Verify.Trading across trade imports, performance analysis, journaling, AI insights and prop firm challenge tracking.";

export const metadata: Metadata = pageMetadata({
  title: "Tradervue Alternative: Tradervue vs Verify.Trading",
  description,
  path,
});

/*
 * Factual comparison, no scandal angle: every Tradervue claim comes from its own
 * public documentation and pricing page as reviewed on the REVIEWED date, and a
 * feature we could not confirm is written as "not confirmed", never as absent.
 */

const TRADERVUE = "https://www.tradervue.com";
// Tradervue's pricing lives at /site/pricing/ — the bare /pricing path 404s (checked 30 Nov 2026).
const TRADERVUE_PRICING = "https://www.tradervue.com/site/pricing/";

/** At-a-glance comparison rows. Neutral: no good/bad markers — the platforms do different jobs. */
const GLANCE: Array<{ dimension: string; tv: string; vt: string }> = [
  { dimension: "Primary focus", tv: "Trade journaling and detailed performance analytics", vt: "Trading intelligence and session journaling" },
  { dimension: "Trading journal", tv: "Individual trade records and daily notes", vt: "Calendar-based session diary" },
  { dimension: "Trade imports", tv: "File imports and compatible broker integrations", vt: "Supported broker connections and CSV imports" },
  { dimension: "Performance review", tv: "Detailed statistical reports and chart-based analysis", vt: "Session results, performance calendars and weekly summaries" },
  { dimension: "Trading psychology", tv: "Trade notes and customizable tags", vt: "Mood tracking, session lessons and Mind psychology coaching" },
  { dimension: "Weekly review", tv: "Weekly performance reports", vt: "AI-generated insights based on recorded sessions" },
  { dimension: "Prop firm evaluation tracking", tv: "Dedicated challenge tracker not confirmed", vt: "Challenge Mode" },
  { dimension: "Broker and prop firm checks", tv: "Not established in the documentation reviewed", vt: "Evidence-based entity checks" },
  { dimension: "Economic calendar", tv: "Not established in the documentation reviewed", vt: "Scheduled economic releases and impact information" },
  { dimension: "Free access", tv: "Limited free journaling plan", vt: "Free platform tools; new journal entries require Pro" },
  { dimension: "Monthly paid plans", tv: "Silver: $29.95; Gold: $49.95", vt: "Pro: £19.99" },
];

const FAQS = [
  {
    q: "Is Verify.Trading a Tradervue alternative?",
    a: "Yes. Verify.Trading is an alternative for traders looking to combine journaling, session reviews, AI insights and broader trading intelligence tools. Traders requiring specialized trade-level statistical reports should compare the platforms' specific analytical features before switching.",
  },
  {
    q: "What is the main difference between Tradervue and Verify.Trading?",
    a: "Tradervue primarily specializes in historical trade analytics and detailed performance reporting. Verify.Trading combines journaling and behavioral review with market research, prop firm challenge tracking and entity verification.",
  },
  {
    q: "Can I import my trades into Verify.Trading?",
    a: "Verify.Trading supports closed-trade imports through compatible broker connections and CSV files. Check whether your broker and export format are supported before importing your trading history.",
  },
  {
    q: "Can I transfer my trading history from Tradervue to Verify.Trading?",
    a: "This depends on the available export format and its compatibility with Verify.Trading's import requirements. A direct Tradervue migration feature has not been confirmed.",
  },
  {
    q: "Is the Verify.Trading journal free?",
    a: "The Trading Journal is included with Pro. Existing entries remain readable if a subscription ends, but adding new sessions requires Pro. Other tools, including entity checks and risk calculators, are available for free.",
  },
  {
    q: "Can Verify.Trading verify my personal trading performance?",
    a: "Imported journal records are not independently verified trading performance. Verify.Trading's entity verification tools assess brokers, prop firms and trading educators separately from personal journal activity.",
  },
  {
    q: "Which trading journal is better for prop firm challenges?",
    a: "Verify.Trading offers a dedicated Challenge Mode for monitoring progress against entered evaluation targets and trading-day conditions. Traders should compare this functionality with their own reporting needs and their prop firm's current rules.",
  },
];

/** The platform toolkit cards in "More than a trading journal". */
const TOOLKIT: Array<{ title: string; body: string; href: string; label: string }> = [
  {
    title: "Trading Journal",
    body: "Maintain a structured record of trading sessions, personal observations and lessons learned.",
    href: "/journal",
    label: "Explore Trading Journal",
  },
  {
    title: "Broker and prop firm verification",
    body: "Research trading providers using available records, cited sources and documented assessment criteria.",
    href: "/verify",
    label: "Explore Verify",
  },
  {
    title: "Economic Calendar",
    body: "Monitor scheduled macroeconomic announcements that may influence market volatility.",
    href: "/economic-calendar",
    label: "Explore Economic Calendar",
  },
  {
    title: "Market Intelligence",
    body: "Review daily market context across covered assets before your trading session.",
    href: "/intelligence",
    label: "Explore Intelligence",
  },
  {
    title: "Trading psychology",
    body: "Develop greater awareness of discipline, emotional reactions and recurring behavioral patterns.",
    href: "/mind",
    label: "Explore Mind",
  },
];

function ExternalCite({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 text-[var(--vt-blue)] hover:underline">
      {children}
      <ExternalLink className="size-3" aria-hidden />
    </a>
  );
}

export default function TradervueVsVerifyTradingPage() {
  return (
    <>
      <Breadcrumbs crumbs={[{ name: "Tradervue vs Verify Trading", path }]} />
      <JsonLd data={faqPageSchema(FAQS)} />
      <JsonLd
        data={webPageSchema({
          name: "Tradervue vs Verify.Trading: Which Trading Journal Fits Your Needs?",
          description,
          path,
          dateModified: REVIEWED,
        })}
      />

      <PageHero
        eyebrow="Compare"
        title="Tradervue vs Verify.Trading: Which Trading Journal Fits Your Needs?"
        lede="Looking for a Tradervue alternative? Tradervue focuses on detailed trade reporting and historical performance analysis, while Verify.Trading combines trading journals, AI-powered session insights, prop firm challenge tracking and broader trading intelligence tools. The right platform depends on how you review your trades, manage risk and prepare for your next trading session."
        tldr={[
          "Tradervue offers detailed trade analytics, chart-based reviews and performance reports.",
          "Verify.Trading combines session journaling with AI-generated weekly insights and Challenge Mode.",
          "Both platforms support importing trading records from compatible sources.",
          "Verify.Trading also provides broker and prop firm checks, market intelligence and trading risk calculators.",
          "Your choice should depend on whether you prioritize specialized historical trade analytics or a broader trading workflow.",
        ]}
        tldrNote={REVIEWED_LABEL}
        primary={{ label: "Explore the Trading Journal", href: "/journal" }}
        secondary={{ label: "Compare Pro plans", href: "/pricing", event: "pricing" }}
        location="tradervue_vs_verify_trading"
      />

      <Section
        eyebrow="At a glance"
        title="Tradervue vs Verify.Trading"
        intro="Both platforms help traders review their trading activity, but their features and overall purposes differ."
        tight
      >
        <div className="overflow-x-auto rounded-2xl border border-white/[0.08] bg-white/[0.015]">
          <table className="w-full min-w-[680px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-white/[0.1] text-xs uppercase tracking-wider text-[var(--vt-muted)]">
                <th scope="col" className="w-[24%] px-4 py-3.5 font-semibold sm:px-5">Feature</th>
                <th scope="col" className="w-[38%] px-4 py-3.5 font-semibold sm:px-5">Tradervue</th>
                <th scope="col" className="w-[38%] border-l border-[var(--vt-blue)]/25 bg-[var(--vt-blue)]/[0.08] px-4 py-3.5 font-semibold text-white sm:px-5">
                  Verify.Trading
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/[0.06]">
              {GLANCE.map((row, i) => (
                <tr key={row.dimension} className={cn("align-top text-slate-300", i % 2 === 1 && "bg-white/[0.015]")}>
                  <th scope="row" className="px-4 py-4 text-left align-top font-medium leading-snug text-white sm:px-5">
                    {row.dimension}
                  </th>
                  <td className="px-4 py-4 leading-relaxed sm:px-5">{row.tv}</td>
                  <td className="border-l border-[var(--vt-blue)]/25 bg-[var(--vt-blue)]/[0.06] px-4 py-4 leading-relaxed text-slate-100 sm:px-5">{row.vt}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="mt-4 max-w-3xl text-sm leading-7 text-slate-400">
          Prices are shown in their original currencies and reflect the official pricing pages reviewed on 30 November 2026. Features may vary by
          subscription plan. An unconfirmed feature should not be interpreted as evidence that it is unavailable. Sources:{" "}
          <ExternalCite href={TRADERVUE_PRICING}>Tradervue pricing</ExternalCite>,{" "}
          <ExternalCite href={TRADERVUE}>Tradervue</ExternalCite> and our{" "}
          <Link href="/pricing" className="text-[var(--vt-blue)] hover:underline">pricing page</Link>.
        </p>
        <div className="mt-4">
          <Byline updated={REVIEWED} extra="Sources cited in-page" />
        </div>
      </Section>

      <Section
        eyebrow="The platforms"
        title="What each platform is"
        summary="Tradervue is a dedicated trade journaling and analytics platform. Verify.Trading is a trading intelligence platform whose journal sits alongside verification, market context and psychology tools."
        narrow
        band
        tight
      >
        <div className="space-y-4 text-[15px] leading-7 text-slate-300">
          <h3 className="text-lg font-semibold tracking-tight text-white">What is Tradervue?</h3>
          <p>
            Tradervue is a dedicated trading journal and analytics platform supporting stocks, options, futures and forex. Its tools allow traders
            to examine historical transactions, organize trades using tags and assess results through statistical reports. Chart-based reviews can
            help traders understand how their entries and exits relate to historical price movements.
          </p>
          <p>
            Tradervue may be particularly suitable for active traders who require detailed analysis across instruments, strategies and trading
            sessions.
          </p>
          <h3 className="pt-2 text-lg font-semibold tracking-tight text-white">What is Verify.Trading?</h3>
          <p>
            Verify.Trading is a trading intelligence platform designed to support market research, risk planning and performance review. Its{" "}
            <Link href="/journal" className="text-[var(--vt-blue)] hover:underline">Trading Journal</Link> brings session results and personal
            observations together. Other platform features include AI-assisted analysis, market information, economic announcements and broker and
            prop firm verification tools.
          </p>
          <p>
            The platform is designed for traders who want to combine their journaling routine with research and preparation in a single
            environment. Discover <Link href="/how-it-works" className="text-[var(--vt-blue)] hover:underline">how Verify.Trading works</Link>.
          </p>
        </div>
      </Section>

      <Section
        eyebrow="Performance review"
        title="Trading journal and performance analysis"
        intro="Tradervue and Verify.Trading approach performance reviews from different perspectives."
        narrow
        tight
      >
        <div className="space-y-4 text-[15px] leading-7 text-slate-300">
          <h3 className="text-lg font-semibold tracking-tight text-white">Tradervue: detailed trade-level analytics</h3>
          <p>
            Tradervue offers reporting tools that allow traders to investigate performance across different instruments, trading times and strategy
            tags. Its documented analytics include:
          </p>
          <ul className="list-disc space-y-2 pl-6 marker:text-[var(--vt-coral)]">
            <li>Profit and loss reports.</li>
            <li>Performance by instrument and trading period.</li>
            <li>Trade setup comparisons using tags.</li>
            <li>Maximum favorable and adverse excursion statistics.</li>
            <li>Entry and exit analysis, depending on the subscription.</li>
          </ul>
          <p>These features can be valuable for traders who want to investigate the statistical characteristics of their historical trades.</p>
          <h3 className="pt-2 text-lg font-semibold tracking-tight text-white">Verify.Trading: session-based performance review</h3>
          <p>
            Verify.Trading emphasizes the relationship between session outcomes and trading behavior. Traders can review results alongside
            emotional observations and lessons from each session, rather than relying exclusively on financial metrics.
          </p>
          <p>
            For example, a trader who repeatedly records frustration after a losing session can revisit those entries to evaluate whether
            subsequent decisions followed the original trading plan. The journal is designed to support a consistent review process without
            requiring every session to become a lengthy analytical exercise.
          </p>
          <p>
            Explore the <Link href="/journal" className="text-[var(--vt-blue)] hover:underline">Verify.Trading Trading Journal</Link>.
          </p>
        </div>
      </Section>

      <Section
        eyebrow="Imports"
        title="Broker connections and trade imports"
        summary="Both platforms import trading records rather than requiring manual entry; coverage depends on the broker, platform and file format."
        narrow
        band
        tight
      >
        <div className="space-y-4 text-[15px] leading-7 text-slate-300">
          <p>
            Tradervue offers standard file imports and automated connections with supported brokers. Compatibility depends on the trading platform,
            asset class and import method.
          </p>
          <p>
            Verify.Trading supports importing closed trades through compatible broker connections or CSV files, allowing traders to use those
            records alongside their session notes.
          </p>
          <p>
            Before choosing either platform, confirm that your broker, account type and preferred trading instruments are supported. Imported
            transaction records are not independently verified trading performance.
          </p>
        </div>
      </Section>

      <Section
        eyebrow="Reflection"
        title="AI insights and trading psychology"
        intro="Reviewing historical results is only one part of developing a structured trading process. Understanding the decisions behind those results can provide additional context."
        narrow
        tight
      >
        <div className="space-y-4 text-[15px] leading-7 text-slate-300">
          <p>
            Verify.Trading generates weekly AI-written summaries using recorded journal sessions. These summaries can highlight recurring themes
            worth reviewing, such as inconsistencies in discipline or repeated observations about emotional decision-making.
          </p>
          <p>
            The platform also offers <Link href="/mind" className="text-[var(--vt-blue)] hover:underline">Mind</Link>, a dedicated trading
            psychology feature focused on discipline, emotional awareness and focus.
          </p>
          <p>
            These tools support reflection and self-assessment. They do not predict future performance or provide instructions to buy or sell
            financial instruments.
          </p>
        </div>
      </Section>

      <Section
        eyebrow="Evaluations"
        title="Trading journals for prop firm traders"
        summary="Prop firm evaluations add targets and trading-day conditions on top of ordinary journaling; Verify.Trading's Challenge Mode tracks progress against them."
        narrow
        band
        tight
      >
        <div className="space-y-4 text-[15px] leading-7 text-slate-300">
          <p>
            Prop firm evaluations introduce additional requirements beyond recording individual trade outcomes. Traders may need to monitor
            cumulative results, profit targets and minimum or maximum trading-day conditions.
          </p>
          <p>
            Verify.Trading includes Challenge Mode, which allows traders to enter relevant evaluation requirements and review their progress based
            on their recorded sessions. Challenge Mode should be used as a supplementary tracking tool. Traders should always confirm their current
            requirements and account status directly with their prop firm.
          </p>
          <p>
            For traders researching an evaluation provider, Verify.Trading also offers dedicated{" "}
            <Link href="/compare/prop-firms" className="text-[var(--vt-blue)] hover:underline">prop firm records and comparisons</Link>.
          </p>
        </div>
      </Section>

      <Section
        eyebrow="Pricing"
        title="Tradervue vs Verify.Trading: pricing"
        intro="Both platforms offer free access to selected features, with paid subscriptions unlocking additional functionality."
        narrow
        tight
      >
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 sm:p-6">
            <h3 className="text-lg font-semibold tracking-tight text-white">Tradervue</h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-7 text-slate-300 marker:text-[var(--vt-coral)]">
              <li>Silver: $29.95 per month.</li>
              <li>Gold: $49.95 per month.</li>
            </ul>
            <p className="mt-3 text-[15px] leading-7 text-slate-400">
              Paid subscriptions include unlimited trade imports and additional reporting functionality. Gold provides further analytical features,
              including more detailed exit and cost analysis.
            </p>
            <p className="mt-3 text-sm">
              <ExternalCite href={TRADERVUE_PRICING}>View Tradervue pricing</ExternalCite>
            </p>
          </div>
          <div className="rounded-2xl border border-[var(--vt-blue)]/25 bg-[var(--vt-blue)]/[0.06] p-5 sm:p-6">
            <h3 className="text-lg font-semibold tracking-tight text-white">Verify.Trading</h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-7 text-slate-200 marker:text-[var(--vt-coral)]">
              <li>Free: access to selected platform tools, including entity checks and risk calculators.</li>
              <li>Pro: £19.99 per month on the monthly billing plan.</li>
            </ul>
            <p className="mt-3 text-[15px] leading-7 text-slate-300">
              Pro includes the Trading Journal, Challenge Mode, weekly journal insights and additional market intelligence and psychology tools.
            </p>
            <p className="mt-3 text-sm">
              <Link href="/pricing" className="text-[var(--vt-blue)] hover:underline">View Verify.Trading pricing</Link>
            </p>
          </div>
        </div>
        <p className="mt-4 max-w-3xl text-sm leading-7 text-slate-400">
          Prices were reviewed on 30 November 2026. Subscription terms, taxes and regional pricing may change.
        </p>
      </Section>

      <Section eyebrow="Decision" title="Which platform is right for you?" narrow band tight>
        <div className="grid gap-4 sm:grid-cols-2 sm:gap-5">
          <div className="rounded-2xl border border-white/[0.08] bg-white/[0.02] p-5 sm:p-6">
            <h3 className="text-lg font-semibold tracking-tight text-white">Consider Tradervue if:</h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-7 text-slate-300 marker:text-[var(--vt-coral)]">
              <li>Detailed historical trade analytics are your main priority.</li>
              <li>You require specialized statistical reports.</li>
              <li>You want to examine performance using trade tags and historical charts.</li>
              <li>Its documented broker and instrument coverage meets your requirements.</li>
            </ul>
          </div>
          <div className="rounded-2xl border border-[var(--vt-blue)]/25 bg-[var(--vt-blue)]/[0.06] p-5 sm:p-6">
            <h3 className="text-lg font-semibold tracking-tight text-white">Consider Verify.Trading if:</h3>
            <ul className="mt-3 list-disc space-y-2 pl-5 text-[15px] leading-7 text-slate-200 marker:text-[var(--vt-coral)]">
              <li>You want to review trading behavior alongside session outcomes.</li>
              <li>You prefer AI-assisted weekly reflections.</li>
              <li>You participate in prop firm evaluations and need progress tracking.</li>
              <li>You want journaling, market preparation and provider research within the same platform.</li>
            </ul>
          </div>
        </div>
        <p className="mt-4 max-w-3xl text-[15px] leading-7 text-slate-400">
          Neither platform can guarantee improved trading results. The most suitable choice depends on your workflow, preferred markets and
          analytical requirements.
        </p>
      </Section>

      <Section
        eyebrow="Beyond the journal"
        title="More than a trading journal"
        intro="Verify.Trading brings several parts of the trading process together, from researching a provider to preparing for a session and reviewing your results afterward."
        tight
      >
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3 sm:gap-5">
          {TOOLKIT.map((card) => (
            <div key={card.title} className="flex flex-col rounded-2xl border border-white/[0.08] bg-[linear-gradient(160deg,rgba(76,110,245,0.09),rgba(255,255,255,0.015)_55%)] p-5 sm:p-6">
              <h3 className="text-lg font-semibold tracking-tight text-white">{card.title}</h3>
              <p className="mt-2 text-[15px] leading-7 text-slate-400">{card.body}</p>
              <Link href={card.href} className="mt-auto inline-flex items-center gap-1 pt-3 text-sm font-medium text-slate-300 transition-colors hover:text-white">
                {card.label}
              </Link>
            </div>
          ))}
        </div>
      </Section>

      {/* max matches FAQS.length: the page-level FAQPage schema names all seven, so all seven must be visible. */}
      <FaqSection items={FAQS} title="Tradervue vs Verify.Trading, answered" schema={false} tight max={FAQS.length} />

      <CtaBand
        title="Bring Your Trading Workflow Together"
        body="Research your broker or prop firm, prepare for upcoming market events and review your sessions with Verify.Trading."
        primary={{ label: "Explore the Trading Journal", href: "/journal" }}
        secondary={{ label: "View Pro plans", href: "/pricing", event: "pricing" }}
        location="tradervue_vs_verify_trading"
        tight
      />

      <div className="mx-auto w-full max-w-6xl px-4 pb-10 sm:px-6">
        <p className="text-xs leading-relaxed text-[var(--vt-muted)]">
          This comparison is published by Verify.Trading and is based on publicly available product documentation:{" "}
          <ExternalCite href={TRADERVUE}>Tradervue official website</ExternalCite> and{" "}
          <ExternalCite href={TRADERVUE_PRICING}>Tradervue pricing</ExternalCite>, alongside the{" "}
          <Link href="/journal" className="underline hover:text-slate-300">Verify.Trading Trading Journal</Link>,{" "}
          <Link href="/pricing" className="underline hover:text-slate-300">pricing</Link> and{" "}
          <Link href="/how-it-works" className="underline hover:text-slate-300">platform overview</Link> pages. Product information reviewed 30
          November 2026. This comparison is for informational purposes and does not constitute investment advice. Tradervue is a third-party brand
          and is not affiliated with this comparison.
        </p>
      </div>
    </>
  );
}
