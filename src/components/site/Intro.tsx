import { useEffect, useRef } from "react";
import { sapphire } from "@/components/sapphire/bus";
import { GemMark } from "./icons";

const SEEN_KEY = "sapphire:intro";

/**
 * Ignition sequence. A dark curtain is part of the server-rendered HTML;
 * once the client is up it counts to 100 (holding near the end until the
 * typefaces are actually loaded), then opens as an iris growing out of the
 * gem's position — at which point the stone flares into existence and the
 * hero cascades in (`html.is-ready`).
 *
 * Shortened on repeat visits within a session, skipped entirely under
 * prefers-reduced-motion, and backed by a CSS failsafe so a dead script can
 * never leave the curtain down.
 */
export function Intro() {
  const rootRef = useRef<HTMLDivElement>(null);
  const countRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = rootRef.current;
    if (!el) return;
    const html = document.documentElement;

    const ready = () => {
      html.classList.add("is-ready");
      sapphire.ignited = true;
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      el.classList.add("is-gone");
      ready();
      return;
    }

    let seen = false;
    try {
      seen = window.sessionStorage.getItem(SEEN_KEY) === "1";
    } catch {
      /* storage unavailable — play the full intro */
    }
    const DURATION = seen ? 450 : 1500;

    // Open the iris from wherever the gem is going to appear.
    const anchor = document.querySelector<HTMLElement>('[data-gem-anchor="hero"]');
    if (anchor && window.scrollY < window.innerHeight * 0.5) {
      const r = anchor.getBoundingClientRect();
      el.style.setProperty("--ix", `${(r.left + r.width / 2).toFixed(1)}px`);
      el.style.setProperty("--iy", `${(r.top + r.height / 2).toFixed(1)}px`);
    }

    let fontsIn = false;
    const fontCap = window.setTimeout(() => {
      fontsIn = true;
    }, 2600);
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        fontsIn = true;
      });
    } else {
      fontsIn = true;
    }

    let raf = 0;
    let goneTimer = 0;
    const t0 = performance.now();
    const loop = (now: number) => {
      const linear = Math.min(1, (now - t0) / DURATION);
      const eased = 1 - Math.pow(1 - linear, 3);
      const shown = fontsIn ? eased : Math.min(eased, 0.92);
      if (countRef.current) {
        countRef.current.textContent = String(Math.round(shown * 100)).padStart(3, "0");
      }
      el.style.setProperty("--load", shown.toFixed(3));
      if (linear >= 1 && fontsIn) {
        el.classList.add("is-open");
        ready();
        try {
          window.sessionStorage.setItem(SEEN_KEY, "1");
        } catch {
          /* ignore */
        }
        goneTimer = window.setTimeout(() => el.classList.add("is-gone"), 1500);
        return;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    return () => {
      cancelAnimationFrame(raf);
      window.clearTimeout(fontCap);
      window.clearTimeout(goneTimer);
    };
  }, []);

  return (
    <div ref={rootRef} className="intro" aria-hidden>
      <div className="intro-core">
        <GemMark className="intro-mark" />
        <span className="intro-bar">
          <i />
        </span>
        <span ref={countRef} className="intro-count">
          000
        </span>
      </div>
    </div>
  );
}
