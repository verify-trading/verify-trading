import type { Metadata } from "next";
import { notFound, permanentRedirect } from "next/navigation";

import { EntityDetail } from "@/components/marketing/entity-detail";
import { VsView, vsMetaDescription } from "@/components/marketing/vs-view";
import { getOfficialAssessment, getOfficialCountryScores } from "@/lib/compare/bts-l2";
import { getFirmCountryRows } from "@/lib/compare/bts-data";
import { getPublicEntities, getPublicEntityRecord } from "@/lib/compare/entities";
import { listableEntities, parseVsPair } from "@/lib/compare/insights";
import { entityMetadata } from "@/lib/compare/page-meta";
import { compareStaticParams } from "@/lib/compare/static-params";
import { resolveVsPage } from "@/lib/compare/vs-page";
import { pageMetadata } from "@/lib/marketing/seo";

// One dynamic segment serves both /compare/brokers/<slug> (entity record) and
// /compare/brokers/<a>-vs-<b> (side-by-side page): Next.js allows only one
// dynamic folder per level, so the "-vs-" shape decides which page renders.
// Prebuilt at production build time (every record + curated vs page) so a fresh deploy never
// serves the register cold; revalidated at most daily after that (hourly burned ISR writes). Preview/CI builds
// skip the prebuild and render on first request as before.
export const revalidate = 86400;
export const generateStaticParams = () => compareStaticParams("broker");

type Props = { params: Promise<{ slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { slug } = await params;
  if (parseVsPair(slug)) {
    const res = await resolveVsPage("broker", slug);
    if (res.kind !== "ok") return { title: "Not found", robots: { index: false } };
    const meta = pageMetadata({
      title: `${res.a.name} vs ${res.b.name}: verdicts compared`,
      description: vsMetaDescription(res.a, res.b),
      path: res.canonical,
    });
    return res.indexed ? meta : { ...meta, robots: { index: false, follow: true } };
  }
  return entityMetadata("broker", slug);
}

export default async function Page({ params }: Props) {
  const { slug } = await params;
  if (parseVsPair(slug)) {
    const res = await resolveVsPage("broker", slug);
    if (res.kind === "redirect") permanentRedirect(res.to);
    if (res.kind === "notFound") notFound();
    return <VsView a={res.a} b={res.b} />;
  }
  const entity = await getPublicEntityRecord("broker", slug);
  if (!entity) notFound();
  const official = entity.scoreBasis === "official" && entity.bts ? await getOfficialAssessment(entity.bts.entityId) : null;
  // Engine-gated firms (not active, being re-researched) never set scoreBasis: no country scores for them.
  const countryScores = entity.bts && entity.scoreBasis !== undefined ? await getOfficialCountryScores(entity.bts.entityId) : {};
  // Baseline brokers also carry the engine's country baselines, so the badge matches Ask in every country.
  const countryRows = entity.bts && entity.scoreBasis === "baseline" ? await getFirmCountryRows(entity.bts.entityId).catch(() => ({})) : {};
  return <EntityDetail entity={entity} all={listableEntities(await getPublicEntities("broker"))} official={official} countryScores={countryScores} countryRows={countryRows} />;
}
