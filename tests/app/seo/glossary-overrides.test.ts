import { describe, expect, it } from "vitest";

import { generateMetadata } from "@/app/(marketing)/glossary/[term]/page";
import { GLOSSARY } from "@/lib/marketing/glossary";

describe("glossary hand-set SEO fields", () => {
  it("funded-account uses its hand-set title (no suffix), description and H1", async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ term: "funded-account" }) });
    expect(meta.title).toEqual({ absolute: "What Is a Funded Account? Meaning, Rules & Payouts" });
    expect(meta.description).toBe(
      "Learn what a funded account is in prop trading, how live and simulated accounts work, and how funding rules, profit splits and payouts differ.",
    );
    expect(GLOSSARY.find((t) => t.slug === "funded-account")?.h1).toBe("What Is a Funded Account?");
  });

  it("keeps hand-set titles within 60 chars and descriptions within 155", () => {
    for (const t of GLOSSARY) {
      if (t.seoTitle) expect(t.seoTitle.length, t.slug).toBeLessThanOrEqual(60);
      if (t.metaDescription) expect(t.metaDescription.length, t.slug).toBeLessThanOrEqual(155);
    }
  });

  it("other terms keep the templated title", async () => {
    const meta = await generateMetadata({ params: Promise.resolve({ term: "slippage" }) });
    expect(meta.title).toBe("What is Slippage? Definition & Example");
  });
});
