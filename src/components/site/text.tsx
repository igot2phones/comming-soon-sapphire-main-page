import { useEffect, useRef } from "react";

type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

/**
 * Per-letter spans for the hero headline. Each letter cascades in on its
 * own (`--i` drives the stagger) and is tagged `data-plate` so the hero can
 * rasterize the exact glyph positions for the gem to refract. Screen
 * readers get the intact word.
 */
export function SplitLetters({ text, start = 0 }: { text: string; start?: number }) {
  return (
    <>
      <span className="sr-only">{text}</span>
      {Array.from(text).map((ch, i) => (
        <span key={i} aria-hidden data-plate className="ltr" style={{ "--i": start + i } as Vars}>
          {ch}
        </span>
      ))}
    </>
  );
}

/**
 * Word-level split. Used two ways via the parent's class:
 *  - `.rise-words`  → each word rises out of a clipping box when revealed
 *  - `.scrub-words` → each word lights up as scroll progress (--p) passes it
 * Words listed in `accent` get the italic sapphire gradient.
 */
export function Words({ text, accent = [] }: { text: string; accent?: string[] }) {
  const words = text.split(" ");
  return (
    <>
      {words.map((word, i) => {
        const hot = accent.includes(word);
        return (
          <span key={i}>
            <span className={`w ${hot ? "is-accent" : ""}`} style={{ "--i": i } as Vars}>
              <span className={`wi ${hot ? "grad" : ""}`} style={{ "--i": i } as Vars}>
                {word}
              </span>
            </span>
            {i < words.length - 1 ? " " : null}
          </span>
        );
      })}
    </>
  );
}

const GLYPHS = "/\\|<>*+=-_#%&$@01";

/**
 * Text that resolves out of noise the first time it scrolls into view —
 * a row of shifting glyphs that settles left to right into the real words.
 * Meant for monospace labels (constant glyph width, so nothing reflows).
 * The real text is always present for assistive tech and no-JS.
 */
export function Scramble({ text, className = "" }: { text: string; className?: string }) {
  const liveRef = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = liveRef.current;
    if (!el || typeof IntersectionObserver === "undefined") return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;

    let raf = 0;
    const run = () => {
      const t0 = performance.now();
      const DURATION = 950;
      const step = (now: number) => {
        const p = Math.min(1, (now - t0) / DURATION);
        const settled = Math.floor(p * (text.length + 4)) - 4;
        let out = "";
        for (let i = 0; i < text.length; i++) {
          const ch = text[i];
          if (ch === " " || i <= settled) out += ch;
          else out += GLYPHS[Math.floor(Math.random() * GLYPHS.length)];
        }
        el.textContent = out;
        if (p < 1) raf = requestAnimationFrame(step);
        else el.textContent = text;
      };
      raf = requestAnimationFrame(step);
    };

    const io = new IntersectionObserver(
      (entries) => {
        if (entries.some((e) => e.isIntersecting)) {
          io.disconnect();
          run();
        }
      },
      { threshold: 0.6 },
    );
    io.observe(el);
    return () => {
      io.disconnect();
      cancelAnimationFrame(raf);
      el.textContent = text;
    };
  }, [text]);

  return (
    <span className={className}>
      <span className="sr-only">{text}</span>
      <span ref={liveRef} aria-hidden>
        {text}
      </span>
    </span>
  );
}

/** Mono eyebrow: index · animated hairline · scrambling label. */
export function SectionLabel({
  index,
  children,
  className = "",
}: {
  index: string;
  children: string;
  className?: string;
}) {
  return (
    <p className={`label ${className}`}>
      <span className="label-index" aria-hidden>
        {index}
      </span>
      <span className="label-rule" aria-hidden />
      <Scramble text={children} />
    </p>
  );
}
