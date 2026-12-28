import { describe, expect, it } from "vitest";

import { entityDescription } from "@/components/marketing/entity-detail";
import { entityTitle } from "@/lib/compare/page-meta";
import type { PublicEntity } from "@/lib/compare/entities";

const SUFFIX = " | verify.trading";

const broker = (over: Partial<PublicEntity>): PublicEntity =>
  ({ type: "broker", slug: "x", name: "X", verdict: "Verified", score: 88, regulators: [], updatedAt: null, bts: null, ...over }) as PublicEntity;

describe("entityTitle", () => {
  it("uses the longest intent-matched tail that fits in 60 chars", () => {
    expect(entityTitle({ type: "broker", name: "IG", slug: "ig" })).toBe("IG Review: Is It Safe and Regulated?");
    expect(entityTitle({ type: "propfirm", name: "Funded Squad", slug: "fundedsquad" })).toBe("Funded Squad Review: Is It Legit and Safe?");
    expect(entityTitle({ type: "guru", name: "Bob", slug: "bob" })).toBe("Bob Review: Is This Trader Legit?");
    expect(entityTitle({ type: "broker", name: "Pepperstone", slug: "pepperstone" })).toBe("Pepperstone Review: Is It Safe?");
  });

  it("keeps the name and shortens only the tail for long names", () => {
    const name = "Blackwell Global Investments (UK) Limited";
    for (const type of ["broker", "propfirm", "guru"]) {
      const title = entityTitle({ type, name, slug: "x" });
      expect(title).toBe(`${name} Review`);
      expect(title).toContain(name); // the name is what keeps each page's title unique
    }
  });

  it("gives cross-register name collisions their hand-set unique titles", () => {
    expect(entityTitle({ type: "broker", name: "Seacrest Markets", slug: "seacrestmarkets" })).toBe("Seacrest Markets Broker Safety Check");
    expect(entityTitle({ type: "propfirm", name: "Seacrest Markets", slug: "seacrestmarkets-propfirm" })).toBe("Seacrest Markets Prop Firm Status");
    expect(`Seacrest Markets Broker Safety Check${SUFFIX}`.length).toBeLessThanOrEqual(60);
    expect(`Seacrest Markets Prop Firm Status${SUFFIX}`.length).toBeLessThanOrEqual(60);
  });

  it("uses the hand-set FTMO title", () => {
    expect(`${entityTitle({ type: "propfirm", name: "FTMO", slug: "ftmo" })}${SUFFIX}`).toBe("Is FTMO Legit, Safe and Regulated? | verify.trading");
  });

  it("every title that can fit in 60 chars with the suffix does", () => {
    for (const name of ["IG", "Pepperstone", "A Much Longer Brokerage Name Ltd"]) {
      const full = `${entityTitle({ type: "broker", name, slug: "x" })}${SUFFIX}`;
      // Short names must fit; long names may exceed only because the name itself is long.
      if (`${name} Review${SUFFIX}`.length <= 60) expect(full.length).toBeLessThanOrEqual(60);
    }
  });
});

describe("entityDescription", () => {
  it("stays within 155 chars and drops whole sentences before cutting", () => {
    const short = entityDescription(broker({ name: "IG", regulators: ["FCA"] }));
    expect(short.length).toBeLessThanOrEqual(155);
    // Tail sentences are dropped whole, so the description always ends at a sentence boundary.
    expect(short.endsWith(".")).toBe(true);
    expect(short).toContain("Listed regulators: FCA.");

    const long = entityDescription(
      broker({
        name: "An Extremely Long Brokerage Company Name International Holdings Limited",
        verdict: "High risk",
        regulators: ["FCA", "CySEC", "ASIC"],
      }),
    );
    expect(long.length).toBeLessThanOrEqual(155);
    expect(long).toContain("An Extremely Long Brokerage Company Name");
  });

  it("covers gurus and prop firms", () => {
    expect(entityDescription(broker({ type: "guru", name: "Some Trader" })).length).toBeLessThanOrEqual(155);
    expect(entityDescription(broker({ type: "propfirm", name: "FTMO" }))).toContain("prop firm check for FTMO");
  });
});

describe("google check fixes", () => {
  it("indexes CySEC and FSCA hubs alongside major regulators, not other regional ones", async () => {
    const { isIndexedRegulator } = await import("@/lib/compare/regulators");
    expect(isIndexedRegulator({ slug: "cysec", standing: "regional" })).toBe(true);
    expect(isIndexedRegulator({ slug: "fsca", standing: "regional" })).toBe(true);
    expect(isIndexedRegulator({ slug: "fca", standing: "major" })).toBe(true);
    expect(isIndexedRegulator({ slug: "vfsc", standing: "offshore" })).toBe(false);
  });

  it("labels source links by host and path instead of the bare URL", async () => {
    const { sourceLabel } = await import("@/components/marketing/entity-detail");
    expect(sourceLabel("https://www.fca.org.uk/news/warnings/x/")).toBe("fca.org.uk/news/warnings/x");
    expect(sourceLabel("https://4t.co.uk/")).toBe("4t.co.uk");
    expect(sourceLabel("not a url")).toBe("not a url");
  });
});
