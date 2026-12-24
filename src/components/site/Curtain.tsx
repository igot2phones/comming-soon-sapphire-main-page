import { useEffect, useRef } from "react";
import { typefaces } from "@/lib/typefaces";
import { bus } from "@/stage/bus";

const SEEN = "sapphire:seen";

/**
 * The dark before the show. Part of the server-rendered HTML, so there is
 * never a flash of a half-built page; its hairline is animated by CSS on the
 * compositor and keeps moving while shaders compile. It lifts the moment
 * typefaces and stage are ready, straight into the first scene.
 *
 * Skipped for reduced motion, brief on repeat visits, and CSS removes it by
 * itself after a few seconds should the script never arrive.
 */
export function Curtain() {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const html = document.documentElement;
    let seen = false;
    try {
      seen = window.sessionStorage.getItem(SEEN) === "1";
      window.sessionStorage.setItem(SEEN, "1");
    } catch {
      /* private mode: just play it in full */
    }
    bus.brisk = seen || window.scrollY > window.innerHeight * 0.4;

    let fonts = false;
    typefaces().then(() => (fonts = true));

    let raf = 0;
    let gone = 0;
    let last = 0;
    let waited = 0;
    const wait = (now: number) => {
      // Only count time on screen: opened in a background tab, the show
      // starts when someone comes to look.
      if (last) waited += Math.min(now - last, 100);
      last = now;
      const set = html.classList.contains("is-set");
      const least = bus.brisk ? 0 : 420;
      if ((set && fonts && waited > least) || waited > 6000) {
        bus.ignited = true;
        html.classList.add("is-ready");
        if (bus.brisk) html.classList.add("is-brisk");
        el.classList.add("is-up");
        gone = window.setTimeout(() => (el.hidden = true), 900);
        return;
      }
      raf = requestAnimationFrame(wait);
    };
    raf = requestAnimationFrame(wait);
    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(gone);
    };
  }, []);

  return (
    <div ref={ref} className="curtain" aria-hidden>
      <i />
    </div>
  );
}
