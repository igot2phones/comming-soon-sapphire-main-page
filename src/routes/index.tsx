import { createFileRoute } from "@tanstack/react-router";
import { StageCanvas } from "@/components/StageCanvas";
import { About } from "@/components/site/About";
import { Rail, SiteHeader } from "@/components/site/Chrome";
import { Curtain } from "@/components/site/Curtain";
import { Footer } from "@/components/site/Footer";
import { Hero } from "@/components/site/Hero";
import { Orbit } from "@/components/site/Orbit";
import { Pillars } from "@/components/site/Pillars";
import { Signal } from "@/components/site/Signal";
import { siteOrigin } from "@/lib/origin";

const TITLE = "Sapphire Servers — Coming Soon";
const DESCRIPTION =
  "A new era of hosting is being rewritten from the ground up. Join the Sapphire Servers waitlist.";

export const Route = createFileRoute("/")({
  component: ComingSoon,
  head: () => ({
    meta: [
      { title: TITLE },
      { name: "description", content: DESCRIPTION },
      // How the link looks when someone shares it.
      { property: "og:title", content: TITLE },
      { property: "og:description", content: DESCRIPTION },
      { property: "og:url", content: `${siteOrigin()}/` },
      { property: "og:image", content: `${siteOrigin()}/og.jpg` },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Coming soon, beside a glowing sapphire." },
    ],
  }),
});

/**
 * One take, no cuts. A single canvas behind the page holds the whole scene;
 * the sections above it carry the words and mark out where the stone goes
 * (see src/stage/director.ts).
 */
function ComingSoon() {
  return (
    <>
      <StageCanvas />
      <SiteHeader />
      <Rail />
      <main id="top">
        <Hero />
        <About />
        <Pillars />
        <Orbit />
        <Signal />
      </main>
      <Footer />
      <Curtain />
    </>
  );
}
