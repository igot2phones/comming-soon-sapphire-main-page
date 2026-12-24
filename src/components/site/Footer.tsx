import { useRef } from "react";
import { useFrame } from "@/hooks/useFrame";
import { ramp } from "@/lib/motion";
import { bus } from "@/stage/bus";
import { Lit, type Vars } from "./text";

/** The wordmark, with a dotless i: the stone lands there as its dot. */
const LETTERS = Array.from("Sapphıre Servers", (ch) => (ch === " " ? "\u00a0" : ch));
const I = LETTERS.indexOf("ı");

/**
 * The closing line, then a wordmark the width of the page whose letters
 * climb into place as the page runs out. When the stone touches down on the
 * i, a wave of light runs out from it. The wordmark repeats the brand name
 * purely as decoration, so assistive tech only hears the sentence.
 */
export function Footer() {
  const mark = useRef<HTMLDivElement>(null);
  const letters = useRef<(HTMLSpanElement | null)[]>([]);
  const last = useRef({ p: -1, landed: false });

  useFrame((m) => {
    const s = last.current;
    if (bus.landed !== s.landed) {
      s.landed = bus.landed;
      mark.current?.classList.toggle("is-lit", s.landed);
    }
    const p = m.reduced ? 1 : 1 - ramp(0, 0.62, (m.max - m.y) / m.vh);
    if (Math.abs(p - s.p) < 0.001) return;
    s.p = p;
    letters.current.forEach((el, i) => {
      if (!el) return;
      // Outer letters lag the middle ones, like a wave settling.
      const far = Math.abs(i - I) / LETTERS.length;
      const t = Math.min(1, Math.max(0, p * (1 + far * 0.9) - far * 0.9));
      const e = 1 - Math.pow(1 - t, 3);
      el.style.transform = `translate3d(0,${((1 - e) * 78).toFixed(2)}%,0)`;
    });
  });

  return (
    <footer className="footer">
      <Lit
        className="display footer-line"
        text="Sapphire Servers — Rewriting everything to bring you more power, more features, and more control."
        accent={["power,", "features,", "control."]}
        from={1}
        to={0.62}
      />
      <div ref={mark} className="wordmark" aria-hidden>
        {LETTERS.map((ch, i) => (
          <span
            key={i}
            ref={(el) => {
              letters.current[i] = el;
            }}
            data-ch={ch}
            style={{ "--far": Math.abs(i - I) } as Vars}
          >
            {ch}
            {i === I && <i data-gem="footer" className="footer-mark" />}
          </span>
        ))}
      </div>
    </footer>
  );
}
