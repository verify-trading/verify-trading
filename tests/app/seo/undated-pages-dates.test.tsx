// @vitest-environment jsdom

import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";

import BrokersPage, { UPDATED as BROKERS_UPDATED } from "@/app/(marketing)/brokers/page";
import PropFirmsPage, { UPDATED as PROP_FIRMS_UPDATED } from "@/app/(marketing)/prop-firms/page";
import RiskDisclosurePage, { UPDATED as RISK_UPDATED } from "@/app/(legal)/risk-disclosure/page";

afterEach(cleanup);

function webPageNode(container: HTMLElement) {
  return Array.from(container.querySelectorAll('script[type="application/ld+json"]'))
    .map((s) => JSON.parse(s.textContent ?? "{}"))
    .find((d) => d["@type"] === "WebPage");
}

describe("WebPage dateModified on pages Ahrefs reads as articles", () => {
  it.each([
    ["/brokers", BrokersPage, BROKERS_UPDATED],
    ["/prop-firms", PropFirmsPage, PROP_FIRMS_UPDATED],
    ["/risk-disclosure", RiskDisclosurePage, RISK_UPDATED],
  ])("%s carries its real last-changed date", (_path, Page, updated) => {
    expect(/^\d{4}-\d{2}-\d{2}$/.test(updated)).toBe(true);
    expect(Date.parse(updated)).toBeLessThanOrEqual(Date.now());
    const { container } = render(<Page />);
    expect(webPageNode(container)?.dateModified).toBe(updated);
  });
});
