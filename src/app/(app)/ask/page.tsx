import type { Metadata } from "next";
import { Suspense } from "react";
import { preload } from "react-dom";

import { AskWorkspace } from "@/components/ask/ask-workspace";
import { startersUrl } from "@/lib/ask/starters";
import { requireSession } from "@/lib/auth/session";
import { getRequestCountry } from "@/lib/compare/bts-data";

export const metadata: Metadata = {
  alternates: { canonical: "/ask" },
  robots: { index: false, follow: false },
};

function AskSuspenseFallback() {
  return (
    <output
      className="flex h-full min-h-0 flex-1 flex-col items-center justify-center overflow-hidden py-24"
      aria-busy="true"
      aria-live="polite"
    >
      <span className="sr-only">Loading…</span>
      <div
        className="size-8 shrink-0 animate-spin rounded-full border-2 border-white/15 border-t-(--vt-blue)"
        aria-hidden
      />
    </output>
  );
}

export default function AskPage({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  return (
    <Suspense fallback={<AskSuspenseFallback />}>
      <AskPageContent searchParams={searchParams} />
    </Suspense>
  );
}

function loginNextPathForAsk(
  resolvedSearchParams: Record<string, string | string[] | undefined>,
): string {
  const qs = new URLSearchParams();
  for (const [key, value] of Object.entries(resolvedSearchParams)) {
    if (value === undefined) continue;
    if (Array.isArray(value)) {
      for (const item of value) {
        if (item !== undefined) qs.append(key, item);
      }
    } else {
      qs.set(key, value);
    }
  }
  const q = qs.toString();
  return q ? `/ask?${q}` : "/ask";
}

async function AskPageContent({
  searchParams,
}: {
  searchParams?: Promise<Record<string, string | string[] | undefined>>;
}) {
  const resolvedSearchParams = searchParams ? await searchParams : {};
  const rawSession = resolvedSearchParams.session;
  const initialSessionId = Array.isArray(rawSession) ? rawSession[0] : rawSession ?? null;

  // An empty chat opens on the moving questions: fetch them while the page's scripts are still loading.
  if (!initialSessionId) preload(startersUrl(await getRequestCountry()), { as: "fetch", crossOrigin: "anonymous" });

  await requireSession(loginNextPathForAsk(resolvedSearchParams));

  return (
    <div className="flex h-full min-h-0 flex-1 overflow-hidden">
      <AskWorkspace initialUrlSessionId={initialSessionId} />
    </div>
  );
}
