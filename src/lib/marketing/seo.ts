import type { Metadata } from "next";

import type { SchemaOrgObject } from "@/lib/seo/schema";
import { getAppName, getSiteUrl } from "@/lib/site-config";

/**
 * Shared og:image + twitter:image for every page that uses pageMetadata().
 * Next replaces (not merges) the `openGraph` object, so the root
 * src/app/opengraph-image.tsx is NOT inherited once a child route sets
 * `openGraph` of its own. We re-attach it here so every page carries the
 * site OG card. `/opengraph-image` is the route Next exposes for that file.
 */
const OG_IMAGE = {
  url: "/opengraph-image",
  width: 1200,
  height: 630,
  alt: `${getAppName()} — Verify before you trade.`,
};

/**
 * Per-page metadata for the marketing routes. The root layout only sets site-wide
 * OG fields; each page states its own title/description/url + the shared OG image here.
 */
export function pageMetadata(input: {
  title: string;
  description: string;
  path: string;
  type?: "website" | "article";
  publishedTime?: string;
  /** Emit the full title as-is instead of through the layout template (homepage only). */
  absoluteTitle?: boolean;
  /** Emit `title` exactly as given, with no " | verify.trading" suffix (hand-set SEO titles that would pass 60 chars with it). */
  noSuffix?: boolean;
}): Metadata {
  const { title, description, path, type = "website", publishedTime } = input;
  const fullTitle = input.noSuffix ? title : `${title} | ${getAppName()}`;
  return {
    title: input.absoluteTitle || input.noSuffix ? { absolute: fullTitle } : title,
    description,
    alternates: { canonical: path },
    openGraph: {
      type,
      siteName: getAppName(),
      title: fullTitle,
      description,
      url: path,
      images: [OG_IMAGE],
      ...(publishedTime ? { publishedTime } : {}),
    },
    twitter: {
      card: "summary_large_image",
      title: fullTitle,
      description,
      images: [OG_IMAGE.url],
    },
  };
}

const abs = (path: string) => `${getSiteUrl()}${path}`;

export type Crumb = { name: string; path: string };

export function breadcrumbSchema(crumbs: Crumb[]): SchemaOrgObject {
  return {
    "@context": "https://schema.org",
    "@type": "BreadcrumbList",
    itemListElement: crumbs.map((crumb, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: crumb.name,
      item: abs(crumb.path),
    })),
  };
}

/** Latest of the given ISO date strings, or undefined when none is set. Never invents a date. */
export const latestDate = (...dates: Array<string | null | undefined>): string | undefined => {
  const set = dates.filter((d): d is string => Boolean(d));
  return set.length ? set.reduce((a, b) => (a > b ? a : b)) : undefined;
};

export function webPageSchema(input: {
  name: string;
  description: string;
  path: string;
  /** Real review/update dates only — omit rather than fabricate. */
  datePublished?: string | null;
  dateModified?: string | null;
}): SchemaOrgObject {
  return {
    "@context": "https://schema.org",
    "@type": "WebPage",
    name: input.name,
    description: input.description,
    url: abs(input.path),
    ...(input.datePublished ? { datePublished: input.datePublished } : {}),
    ...(input.dateModified ? { dateModified: input.dateModified } : {}),
    isPartOf: { "@type": "WebSite", name: getAppName(), url: getSiteUrl() },
  };
}

/** Free products only: `offers.price` 0 must be literally true. No ratings (none exist). */
export function freeSoftwareSchema(input: { name: string; description: string; path: string }): SchemaOrgObject {
  return {
    "@context": "https://schema.org",
    "@type": "SoftwareApplication",
    name: input.name,
    description: input.description,
    url: abs(input.path),
    applicationCategory: "FinanceApplication",
    operatingSystem: "Web, iOS, Android",
    offers: { "@type": "Offer", price: "0", priceCurrency: "GBP" },
  };
}

export function itemListSchema(input: {
  name: string;
  items: Array<{ name: string; path: string }>;
}): SchemaOrgObject {
  return {
    "@context": "https://schema.org",
    "@type": "ItemList",
    name: input.name,
    numberOfItems: input.items.length,
    itemListElement: input.items.map((item, i) => ({
      "@type": "ListItem",
      position: i + 1,
      name: item.name,
      url: abs(item.path),
    })),
  };
}

/**
 * Shared "last reviewed" date for pages that don't carry their own.
 * Keep this in sync with major site refreshes so Article's dateModified
 * doesn't go stale. Pages with their own REVIEWED (compare categories, tools)
 * pass that explicitly and override this fallback.
 */
export const SITE_REVIEWED = "2026-10-21";

export function articleSchema(input: {
  headline: string;
  description: string;
  path: string;
  datePublished: string;
  dateModified?: string;
  /** Narrower sub-type: "TechArticle" for how-tos / guides, "NewsArticle" for the daily brief. */
  articleType?: "Article" | "TechArticle" | "NewsArticle";
}): SchemaOrgObject {
  const siteUrl = getSiteUrl();
  const org = {
    "@type": "Organization",
    name: getAppName(),
    url: siteUrl,
    logo: { "@type": "ImageObject", url: `${siteUrl}/favicon.svg` },
  };
  return {
    "@context": "https://schema.org",
    "@type": input.articleType ?? "Article",
    headline: input.headline,
    description: input.description,
    mainEntityOfPage: { "@type": "WebPage", "@id": abs(input.path) },
    url: abs(input.path),
    image: [`${siteUrl}/opengraph-image`],
    datePublished: input.datePublished,
    dateModified: input.dateModified ?? input.datePublished,
    author: org,
    publisher: org,
    inLanguage: "en",
    isAccessibleForFree: true,
  };
}

/** Step-by-step setup instructions. Steps are the same text the page shows, never extra. */
export function howToSchema(input: {
  name: string;
  description: string;
  path: string;
  steps: ReadonlyArray<{ title: string; body: string }>;
  totalTime?: string;
}): SchemaOrgObject {
  return {
    "@context": "https://schema.org",
    "@type": "HowTo",
    name: input.name,
    description: input.description,
    url: abs(input.path),
    ...(input.totalTime ? { totalTime: input.totalTime } : {}),
    step: input.steps.map((s, i) => ({
      "@type": "HowToStep",
      position: i + 1,
      name: s.title,
      text: s.body,
    })),
  };
}

const GLOSSARY_PATH = "/glossary";

export function definedTermSetSchema(input: { terms: Array<{ term: string; slug: string }> }): SchemaOrgObject {
  return {
    "@context": "https://schema.org",
    "@type": "DefinedTermSet",
    "@id": abs(GLOSSARY_PATH),
    name: `${getAppName()} trading glossary`,
    url: abs(GLOSSARY_PATH),
    hasDefinedTerm: input.terms.map((t) => ({ "@type": "DefinedTerm", name: t.term, url: abs(`${GLOSSARY_PATH}/${t.slug}`) })),
  };
}

export function definedTermSchema(input: { term: string; slug: string; description: string }): SchemaOrgObject {
  return {
    "@context": "https://schema.org",
    "@type": "DefinedTerm",
    name: input.term,
    description: input.description,
    url: abs(`${GLOSSARY_PATH}/${input.slug}`),
    inDefinedTermSet: abs(GLOSSARY_PATH),
  };
}

/** Free in-browser calculator. `offers.price` 0 is literally true; no ratings. */
export function toolSchema(input: { name: string; description: string; path: string }): SchemaOrgObject {
  return {
    "@context": "https://schema.org",
    "@type": "WebApplication",
    name: input.name,
    description: input.description,
    url: abs(input.path),
    applicationCategory: "FinanceApplication",
    operatingSystem: "Any (runs in the browser)",
    isAccessibleForFree: true,
    offers: { "@type": "Offer", price: "0", priceCurrency: "GBP" },
  };
}

/**
 * Review of a broker, prop firm or trader. The reviewed entity is typed by what
 * it actually is (FinancialService / Organization / Person), NOT as a Product:
 * Google's Product rich-result check requires offers/review/aggregateRating on
 * the Product node, which a reviewed third party does not carry, so a dual
 * ["Product", …] type flagged "Either 'offers', 'review' or 'aggregateRating'
 * should be specified" in the Rich Results Test. The review stars come from the
 * Review + reviewRating markup below. Rating is on a 0–10 scale (our trust
 * score); when the record is unrated we skip reviewRating rather than fabricate it.
 */
export function entityReviewSchema(input: {
  name: string;
  path: string;
  description: string;
  verdict: string;
  /** Must match the page's visible H1 — crawlers flag a Review.headline the page doesn't show. */
  headline: string;
  score: number | null;
  updatedAt: string | null;
  regulators: string[];
  foundingDate: string | null;
  itemType: "FinancialService" | "Organization" | "Person";
}): SchemaOrgObject {
  const siteUrl = getSiteUrl();
  const org = { "@type": "Organization", name: getAppName(), url: siteUrl };
  const itemReviewed: Record<string, unknown> = {
    "@type": input.itemType,
    "@id": `${abs(input.path)}#item`,
    name: input.name,
    description: input.description,
    // No `category`: schema.org does not define it for Organization/Person and GSC warns on it.
    brand: { "@type": "Brand", name: input.name },
    ...(input.foundingDate ? { foundingDate: input.foundingDate } : {}),
    ...(input.regulators.length ? { award: `Listed with ${input.regulators.join(", ")}` } : {}),
  };
  return {
    "@context": "https://schema.org",
    "@type": "Review",
    "@id": `${abs(input.path)}#review`,
    name: `${input.name} verdict: ${input.verdict}`,
    headline: input.headline,
    reviewBody: input.description,
    url: abs(input.path),
    author: org,
    publisher: org,
    ...(input.updatedAt ? { datePublished: input.updatedAt, dateModified: input.updatedAt } : {}),
    ...(input.score !== null
      ? {
          reviewRating: {
            "@type": "Rating",
            ratingValue: String(input.score),
            bestRating: "100",
            worstRating: "0",
            alternateName: input.verdict,
          },
        }
      : {}),
    itemReviewed,
  };
}

export function collectionPageSchema(input: {
  name: string;
  description: string;
  path: string;
  /** Real review/update dates only — omit rather than fabricate. */
  datePublished?: string | null;
  dateModified?: string | null;
}): SchemaOrgObject {
  return {
    "@context": "https://schema.org",
    "@type": "CollectionPage",
    name: input.name,
    description: input.description,
    url: abs(input.path),
    ...(input.datePublished ? { datePublished: input.datePublished } : {}),
    ...(input.dateModified ? { dateModified: input.dateModified } : {}),
    isPartOf: { "@type": "WebSite", name: getAppName(), url: getSiteUrl() },
  };
}

/**
 * VideoObject for a short calculator walkthrough. Follows Google's video
 * structured-data requirements:
 *   - name, description, thumbnailUrl, uploadDate are required.
 *   - thumbnailUrl must be an image URL (jpg/png/webp), never the .mp4.
 *   - duration is ISO 8601 (e.g. "PT26S").
 *   - embedUrl is the page where the video is embedded.
 *   - publisher Organization matches the rest of the site's JSON-LD.
 */
export function videoObjectSchema(input: {
  name: string;
  description: string;
  /** Direct media URL for a self-hosted video. A YouTube embed passes embedUrl instead. */
  contentUrl?: string;
  thumbnailUrl: string;
  uploadDate: string;
  duration?: string;
  embedUrl?: string;
  inLanguage?: string;
}): SchemaOrgObject {
  const siteUrl = getSiteUrl();
  const resolve = (u: string) => (u.startsWith("http") ? u : abs(u));
  return {
    "@context": "https://schema.org",
    "@type": "VideoObject",
    name: input.name,
    description: input.description,
    thumbnailUrl: resolve(input.thumbnailUrl),
    ...(input.contentUrl ? { contentUrl: resolve(input.contentUrl) } : {}),
    ...(input.embedUrl ? { embedUrl: resolve(input.embedUrl) } : {}),
    // Google's video rich-result check wants a full datetime with a timezone, not a bare date.
    uploadDate: /^\d{4}-\d{2}-\d{2}$/.test(input.uploadDate) ? `${input.uploadDate}T00:00:00+00:00` : input.uploadDate,
    ...(input.duration ? { duration: input.duration } : {}),
    inLanguage: input.inLanguage ?? "en",
    isFamilyFriendly: true,
    publisher: {
      "@type": "Organization",
      name: getAppName(),
      url: siteUrl,
      logo: {
        "@type": "ImageObject",
        url: `${siteUrl}/favicon.svg`,
      },
    },
  };
}
