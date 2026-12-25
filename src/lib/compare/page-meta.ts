import type { Metadata } from "next";

import { getPublicEntity, type PublicEntityType } from "@/lib/compare/entities";
import { entityPath, isSeoWorthy } from "@/lib/compare/insights";
import { entityDescription, entityHeadingOverride } from "@/components/marketing/entity-detail";
import { pageMetadata } from "@/lib/marketing/seo";
import { getAppName } from "@/lib/site-config";

/** Search engines truncate titles past ~60 characters (the " | app" suffix counts too). */
const TITLE_LIMIT = 60;

/**
 * The entity name always stays in the title — it is what makes each page's title unique —
 * so only the descriptive tail is shortened when a long name would push the full
 * <title> past the display limit.
 */
export function entityTitle(entity: { type: string; name: string; slug: string }): string {
  const override = entityHeadingOverride(entity);
  if (override) return override.title;
  // Tails match what people search for each record type ("X review", "is X legit", "is X safe / regulated").
  // Longest tail that fits wins; the last one is used even when the name alone pushes past the limit.
  const n = entity.name;
  const tails =
    entity.type === "guru"
      ? [`${n} Review: Is This Trader Legit?`, `${n} Review: Trader Record`, `${n} Review`]
      : entity.type === "propfirm"
        ? [`${n} Review: Is It Legit and Safe?`, `${n} Review: Legit or Not?`, `${n} Review`]
        : [`${n} Review: Is It Safe and Regulated?`, `${n} Review: Is It Safe?`, `${n} Review`];
  return tails.find((t) => `${t} | ${getAppName()}`.length <= TITLE_LIMIT) ?? tails[tails.length - 1];
}

/** Metadata for an entity page. Thin records stay reachable and canonical but are kept out of the index. */
export async function entityMetadata(type: PublicEntityType, slug: string): Promise<Metadata> {
  const entity = await getPublicEntity(type, slug);
  if (!entity) return { title: "Not found", robots: { index: false } };
  const meta = pageMetadata({ title: entityTitle(entity), description: entityDescription(entity), path: entityPath(entity) });
  return isSeoWorthy(entity) ? meta : { ...meta, robots: { index: false, follow: true } };
}
