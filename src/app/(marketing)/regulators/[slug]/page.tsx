import type { Metadata } from "next";
import { notFound } from "next/navigation";

import { isUniqueCode, RegulatorHub } from "@/components/marketing/regulator-views";
import { getPublicEntities } from "@/lib/compare/entities";
import { hubFor, listableEntities, regulatorHubs } from "@/lib/compare/insights";
import { getRegulator, isIndexedRegulator } from "@/lib/compare/regulators";
import { pageMetadata } from "@/lib/marketing/seo";

export const revalidate = 86400;
export function generateStaticParams() {
  return [];
}

type Props = { params: Promise<{ slug: string }> };

/** Longest title that fits Google's ~60-char display limit with the " | verify.trading" suffix. */
function regulatorTitle(code: string): string {
  const tails = [`${code} Regulated Brokers: List and Verdicts`, `${code} Regulated Brokers: Full List`, `${code} Regulated Brokers`];
  return tails.find((t) => t.length + " | verify.trading".length <= 60) ?? tails[tails.length - 1];
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const slug = (await params).slug;
  const reg = getRegulator(slug);
  if (!reg) return { title: "Not found", robots: { index: false } };
  const hub = hubFor(listableEntities(await getPublicEntities("broker")), slug);
  const n = hub?.entities.length ?? 0;
  const meta = pageMetadata({
    title: regulatorTitle(reg.code),
    description: `Check the ${n} brokers listed under ${reg.code}, what ${reg.name} protects and how to verify a broker's licence using official records.`.slice(0, 160),
    path: `/regulators/${slug}`,
  });
  const worthy = hub && isIndexedRegulator(reg) && hub.entities.length >= 3;
  return worthy ? meta : { ...meta, robots: { index: false, follow: true } };
}

export default async function Page({ params }: Props) {
  const slug = (await params).slug;
  const reg = getRegulator(slug);
  if (!reg) notFound();
  const hubs = regulatorHubs(listableEntities(await getPublicEntities("broker")));
  const hub = hubs.find((h) => h.regulator.slug === slug)!;
  const others = hubs.filter((h) => h.regulator.standing === reg.standing && h.regulator.slug !== slug && h.entities.length > 0).sort((a, b) => b.entities.length - a.entities.length).slice(0, 8);
  return <RegulatorHub hub={hub} uniqueCode={isUniqueCode(reg.code)} others={others} />;
}
