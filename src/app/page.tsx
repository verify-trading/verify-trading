import type { Metadata } from "next";

import { HomepageSections } from "@/components/landing/homepage-sections";
import { LandingPage } from "@/components/landing/landing-page";
import { JsonLd } from "@/components/seo/json-ld";
import { getHeroGoldBriefing } from "@/lib/landing/hero-gold";
import { pageMetadata } from "@/lib/marketing/seo";
import { softwareApplicationSchema } from "@/lib/seo/schema";

export const metadata: Metadata = pageMetadata({
  title: "Broker & Prop Firm Checks. AI Tools",
  description:
    "Look beyond the promises. Check brokers and prop firms with independent, sourced records. Explore AI trade analysis, market insights and risk tools.",
  path: "/",
  absoluteTitle: true,
});

export default async function Home() {
  const liveGold = await getHeroGoldBriefing();
  return (
    <>
      <JsonLd data={softwareApplicationSchema()} />
      <LandingPage liveGold={liveGold}>
        <HomepageSections />
      </LandingPage>
    </>
  );
}
