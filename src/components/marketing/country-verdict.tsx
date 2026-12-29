"use client";

import { useRouter } from "next/navigation";

import { formatRecordDate, ScoreBar, VerdictBadge } from "@/components/marketing/entity-ui";
import type { OfficialScore } from "@/lib/compare/bts-l2";
import type { Verdict } from "@/lib/compare/entities";
import {
  countryFlag,
  countryName,
  countryView,
  type BtsVerdict,
  type CountryFitRow,
} from "@/lib/compare/bts";
import { COUNTRY_OPTIONS, saveVisitorCountry, useVisitorCountry } from "@/lib/compare/visitor-country";

/**
 * "Showing results for 🇬🇧 United Kingdom · Change". The choice is saved in a cookie and wins over the IP guess.
 * Server-rendered lists pass `refresh` so the server re-ranks for the new country.
 */
export function CountryPicker({ country, refresh = false }: { country: string; refresh?: boolean }) {
  const router = useRouter();
  return (
    <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-400">
      <span>
        Showing results for <span aria-hidden>{countryFlag(country)}</span> <span className="font-medium text-slate-200">{countryName(country)}</span>
      </span>
      <span aria-hidden>·</span>
      <span className="relative inline-flex">
        <span aria-hidden className="font-medium text-[var(--vt-blue)] underline-offset-2 hover:underline">Change</span>
        <select
          aria-label="Change country"
          value={country}
          onChange={(ev) => {
            saveVisitorCountry(ev.target.value);
            if (refresh) router.refresh();
          }}
          className="absolute inset-0 cursor-pointer opacity-0"
        >
          <option value="XX">Global (country unknown)</option>
          {COUNTRY_OPTIONS.map((c) => (
            <option key={c} value={c}>{countryName(c)}</option>
          ))}
        </select>
      </span>
    </p>
  );
}

/**
 * Firm hero badge. Server-rendered with the global rating (cached page, what search engines see),
 * then switched once mounted to what Ask shows a visitor in that country: the official country
 * score when one is published, else (baseline brokers only) the engine's country baseline.
 * Never computes a score.
 */
export function CountryVerdict({
  verdict,
  score,
  basis,
  checkedAt,
  countryScores,
  countryRows = {},
}: {
  verdict: Verdict;
  score: number | null;
  basis: "official" | "baseline" | null;
  checkedAt: string | null;
  countryScores: Record<string, OfficialScore>;
  /** The engine's country baselines for this broker; empty for prop firms. */
  countryRows?: Record<string, CountryFitRow>;
}) {
  const country = useVisitorCountry();
  const local = country ? countryScores[country] : undefined;
  const countryLabel = countryName(country ?? "XX");
  // A global official score outranks a country baseline, as in Ask.
  const fit = !local && basis === "baseline" && country ? countryView({ verdict: verdict as BtsVerdict, score }, countryRows[country], country) : null;
  const baseline = fit && !fit.global ? fit : null;
  const view = local ? { verdict: local.verdict, score: local.score } : baseline ? { verdict: baseline.verdict, score: baseline.score } : { verdict, score };
  const line = local
    ? local.score === null
      ? `Under review for ${countryLabel}: new evidence is being checked`
      : `Official score for ${countryLabel} · checked ${formatRecordDate(local.checkedAt)}`
    : baseline
      ? `Baseline score for ${countryLabel} · independent verification pending`
    : score === null && verdict === "Under review"
      ? "Under review: new evidence is being checked"
      : basis === "official"
      ? `Independently verified · checked ${formatRecordDate(checkedAt)}`
      : basis === "baseline"
        ? "Baseline score · independent verification pending"
        : null;
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-center gap-4">
        <VerdictBadge verdict={view.verdict} className="px-3 py-1 text-xs" />
        <ScoreBar entity={view} className="w-32" />
      </div>
      {line ? <p className="border-t border-white/[0.06] pt-2.5 text-xs text-slate-400">{line}</p> : null}
      <CountryPicker country={country ?? "XX"} />
    </div>
  );
}
