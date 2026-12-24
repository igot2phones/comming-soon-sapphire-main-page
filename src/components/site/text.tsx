import { useEffect, useRef, useState } from "react";
import { useFrame } from "@/hooks/useFrame";
import { clamp, damp, ramp } from "@/lib/motion";

export type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

/** Words that rise out of their own baseline once revealed. */
export function Rise({ text, accent = [] }: { text: string; accent?: string[] }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((word, i) => (
        <span key={i}>
          <span className="rise">
            <span
              className={accent.includes(word) ? "accent" : undefined}
              style={{ "--i": i } as Vars}
            >
              {word}
            </span>
          </span>
          {i < words.length - 1 ? " " : null}
        </span>
      ))}
    </>
  );
}

/**
 * A paragraph that lights up word by word as it is read up the screen:
 * unlit when its top is `from` down the viewport, fully lit at `to`. In a
 * section that pins (`data-track`) the paragraph itself stands still, so
 * there it follows how far the section has been scrolled instead.
 */
export function Lit({
  text,
  className,
  accent = [],
  from = 0.9,
  to = 0.42,
}: {
  text: string;
  className?: string;
  accent?: string[];
  from?: number;
  to?: number;
}) {
  const [words] = useState(() => text.split(" "));
  const ref = useRef<HTMLParagraphElement>(null);
  const spans = useRef<(HTMLSpanElement | null)[]>([]);
  const state = useRef({ top: 1e5, track: { top: 1e5, h: 0 }, p: 0, shown: [] as number[] });

  useFrame(
    (m) => {
      const s = state.current;
      // Whatever is on the last screen has to be lit by the time it ends.
      const left = (m.max - m.y) / m.vh;
      const pinned = s.track.h / m.vh - 1;
      const read =
        pinned > 0.4 ? ramp(0.3, pinned * -0.7, s.track.top / m.vh) : ramp(from, to, s.top / m.vh);
      const goal = Math.max(read, ramp(0.24, 0.03, left));
      const p = m.reduced ? 1 : damp(s.p, goal, 10, m.dt);
      if (Math.abs(p - s.p) < 0.0004 && s.shown.length) return;
      s.p = p;
      const REACH = 7;
      words.forEach((_, i) => {
        const o = clamp((p * (words.length + REACH) - i) / REACH, 0.16, 1);
        const el = spans.current[i];
        if (!el || Math.abs(o - (s.shown[i] ?? -1)) < 0.012) return;
        s.shown[i] = o;
        el.style.opacity = o.toFixed(2);
      });
    },
    () => {
      const el = ref.current;
      if (!el) return;
      state.current.top = el.getBoundingClientRect().top;
      const track = el.closest("[data-track]")?.getBoundingClientRect();
      if (track) state.current.track = { top: track.top, h: track.height };
    },
  );

  return (
    <p ref={ref} className={className}>
      {words.map((w, i) => (
        <span
          key={i}
          ref={(el) => {
            spans.current[i] = el;
          }}
          className={accent.includes(w) ? "accent" : undefined}
        >
          {w}
          {i < words.length - 1 ? " " : null}
        </span>
      ))}
    </p>
  );
}

/** Button text that rolls over on hover. */
export function Roll({ children }: { children: string }) {
  return (
    <span className="roll">
      <span>{children}</span>
      <span aria-hidden>{children}</span>
    </span>
  );
}

const NOISE = "/\\|<>*+=-_#%&$@01";

/**
 * A label that resolves out of noise the first time it is seen. Monospace,
 * so nothing shifts; the real text is always there for assistive tech.
 */
export function Label({ children, className = "" }: { children: string; className?: string }) {
  const live = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = live.current;
    if (!el || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    let raf = 0;
    const run = () => {
      const t0 = performance.now();
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / 900);
        const done = Math.floor(p * (children.length + 5)) - 5;
        el.textContent = Array.from(children, (ch, i) =>
          ch === " " || i <= done ? ch : NOISE[Math.floor(Math.random() * NOISE.length)],
        ).join("");
        if (p < 1) raf = requestAnimationFrame(step);
      };
      raf = requestAnimationFrame(step);
    };
    const io = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting || !document.documentElement.classList.contains("is-ready"))
          return;
        io.disconnect();
        run();
      },
      { threshold: 0.6 },
    );
    // The first label is on screen before the curtain is up: start it after.
    const ready = window.setInterval(() => {
      if (!document.documentElement.classList.contains("is-ready")) return;
      window.clearInterval(ready);
      io.observe(el);
    }, 120);
    return () => {
      window.clearInterval(ready);
      io.disconnect();
      cancelAnimationFrame(raf);
      el.textContent = children;
    };
  }, [children]);

  return (
    <p className={`label ${className}`}>
      <span className="sr-only">{children}</span>
      <span ref={live} aria-hidden>
        {children}
      </span>
    </p>
  );
}
