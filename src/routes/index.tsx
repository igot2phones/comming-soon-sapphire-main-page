import { createFileRoute } from "@tanstack/react-router";
import { useRef } from "react";
import { SapphireCanvas } from "@/components/sapphire/SapphireCanvas";
import { About } from "@/components/site/About";
import { Cursor, Progress, SiteHeader } from "@/components/site/Chrome";
import { Footer } from "@/components/site/Footer";
import { Hero } from "@/components/site/Hero";
import { Intro } from "@/components/site/Intro";
import { Marquee } from "@/components/site/Marquee";
import { Signal } from "@/components/site/Signal";
import { Starfield } from "@/components/Starfield";
import { useFrame } from "@/hooks/useFrame";
import { smoothstep } from "@/lib/motion";

export const Route = createFileRoute("/")({
  component: ComingSoon,
  head: () => ({
    meta: [
      { title: "Sapphire Servers — Coming Soon" },
      {
        name: "description",
        content:
          "A new era of hosting is being rewritten from the ground up. Join the Sapphire Servers waitlist.",
      },
    ],
  }),
});

/** The void: nebula backdrop plus a violet veil that rises with depth. */
function Backdrop() {
  const veilRef = useRef<HTMLDivElement>(null);
  const last = useRef(-1);

  useFrame((m) => {
    const el = veilRef.current;
    if (!el) return;
    const o = smoothstep(0.12, 1, m.max > 0 ? m.y / m.max : 0) * 0.9;
    if (Math.abs(o - last.current) > 0.004) {
      last.current = o;
      el.style.opacity = o.toFixed(3);
    }
  });

  return (
    <>
      <div className="backdrop" aria-hidden />
      <div ref={veilRef} className="descent" aria-hidden />
    </>
  );
}

/**
 * One page, one protagonist: a ray-traced sapphire on a fixed canvas that
 * the scroll position directs from scene to scene.
 *
 * Layering matters here. <main> and the sections deliberately create no
 * stacking context of their own, so individual pieces can sit either side
 * of the gem canvas (z 5): the hero headline and the About shards go
 * beneath it, copy and cards go above. See the layer map in styles.css.
 */
function ComingSoon() {
  return (
    <>
      <Backdrop />
      <Starfield />
      <SapphireCanvas />
      <SiteHeader />
      <Progress />
      <main id="top">
        <Hero />
        <About />
        <Marquee />
        <Signal />
      </main>
      <Footer />
      <Cursor />
      <div className="grain" aria-hidden />
      <Intro />
    </>
  );
}
