// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import { FaqSection } from "@/components/marketing/primitives";

afterEach(cleanup);

const faqs = (n: number) => Array.from({ length: n }, (_, i) => ({ q: `Question ${i + 1}?`, a: `Answer ${i + 1}.` }));

describe("FaqSection", () => {
  it("defaults to six visible questions", () => {
    const { container } = render(<FaqSection items={faqs(8)} schema={false} />);
    expect(container.querySelectorAll("details")).toHaveLength(6);
  });

  it("renders every question up to max, so a page-level FAQPage schema never names a hidden one", () => {
    // Regression: the inner accordion used to re-cap at 6, leaving the seventh question markup-only.
    const items = faqs(7);
    const { container } = render(<FaqSection items={items} schema={false} max={items.length} />);
    const shown = Array.from(container.querySelectorAll("details summary")).map((s) => s.textContent);
    expect(shown).toHaveLength(7);
    expect(shown[6]).toContain("Question 7?");
  });

  it("emits its own FAQPage schema only for the visible questions", () => {
    const { container } = render(<FaqSection items={faqs(8)} />);
    const schema = JSON.parse(container.querySelector('script[type="application/ld+json"]')!.textContent!) as {
      mainEntity: unknown[];
    };
    expect(schema.mainEntity).toHaveLength(6);
  });
});
