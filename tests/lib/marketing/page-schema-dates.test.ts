import { describe, expect, it } from "vitest";

import { collectionPageSchema, latestDate, webPageSchema } from "@/lib/marketing/seo";

describe("page schema dates", () => {
  it("latestDate picks the most recent real date and never invents one", () => {
    expect(latestDate("2026-01-01", null, "2026-11-30", undefined)).toBe("2026-11-30");
    expect(latestDate("2026-11-30T10:00:00Z", "2026-11-30")).toBe("2026-11-30T10:00:00Z");
    expect(latestDate(null, undefined)).toBeUndefined();
    expect(latestDate()).toBeUndefined();
  });

  it("webPageSchema emits dates only when given", () => {
    const dated = webPageSchema({ name: "n", description: "d", path: "/p", dateModified: "2026-11-30" });
    expect(dated.dateModified).toBe("2026-11-30");
    expect(dated).not.toHaveProperty("datePublished");
    const undated = webPageSchema({ name: "n", description: "d", path: "/p", dateModified: null });
    expect(undated).not.toHaveProperty("dateModified");
  });

  it("collectionPageSchema emits dates only when given", () => {
    const dated = collectionPageSchema({ name: "n", description: "d", path: "/p", dateModified: "2026-10-20" });
    expect(dated.dateModified).toBe("2026-10-20");
    expect(collectionPageSchema({ name: "n", description: "d", path: "/p" })).not.toHaveProperty("dateModified");
  });
});
