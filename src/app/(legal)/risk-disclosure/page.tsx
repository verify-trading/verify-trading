import type { Metadata } from "next";

import { LegalDocument } from "@/components/legal/legal-document";
import { JsonLd } from "@/components/seo/json-ld";
import { pageMetadata, webPageSchema } from "@/lib/marketing/seo";
import { getAppName } from "@/lib/site-config";

/** Last change to this page (meta copy rewritten in the Ahrefs round); drives WebPage dateModified. */
export const UPDATED = "2026-12-06";

const description =
  "Trading leveraged products such as forex and CFDs carries a high risk of losing money. Read the verify.trading risk disclosure before acting on any record.";

export const metadata: Metadata = pageMetadata({ title: "Risk Disclosure", description, path: "/risk-disclosure" });

export default function RiskDisclosurePage() {
  return (
    <>
    <JsonLd data={webPageSchema({ name: "Risk Disclosure", description, path: "/risk-disclosure", dateModified: UPDATED })} />
    <LegalDocument
      eyebrow="Risk"
      title="Risk Disclosure"
      summary="Trading and leveraged products carry significant risk. This page sets expectations for educational use of the product."
      sections={[
        {
          title: "Trading risk",
          paragraphs: [
            "Trading forex, CFDs, futures, crypto, and other leveraged products involves substantial risk and is not suitable for everyone. Losses can exceed deposits where leverage or margin applies.",
            "Past performance, chart examples, educational setups, and AI-generated analysis do not guarantee future results.",
          ],
        },
        {
          title: "Educational content only",
          paragraphs: [
            `Content in ${getAppName()} is for educational and informational purposes. It is not investment advice, a financial promotion, or a recommendation to enter any trade.`,
            "Users should obtain independent advice and make their own decisions based on their financial situation, experience, and risk tolerance.",
          ],
        },
        {
          title: "Your responsibility",
          paragraphs: [
            "Users remain responsible for position sizing, order execution, broker selection, tax obligations, and compliance with applicable laws and regulations.",
            "verify.trading does not provide trading signals, buy or sell recommendations, or trade instructions. When you submit your own analysis, the platform evaluates it and gives a second opinion; it does not endorse or issue a trade.",
          ],
        },
      ]}
    />
    </>
  );
}
