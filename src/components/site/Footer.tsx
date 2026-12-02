import { useRef } from "react";
import { useFrame } from "@/hooks/useFrame";
import { useReveal } from "@/hooks/useReveal";
import { damp, ramp } from "@/lib/motion";

/**
 * Footer: the closing line, then a wordmark as wide as the page rising out
 * of the fold. Its "i" is set dotless — the sapphire itself comes to rest
 * there as the tittle (the perch is a `data-gem-anchor`).
 * The wordmark is a decorative repeat of the brand name, so it is hidden
 * from assistive tech; the sentence above carries the content.
 */
export function Footer() {
  const ref = useReveal<HTMLElement>();
  const markRef = useRef<HTMLDivElement>(null);
  const cur = useRef(-1);

  useFrame((m) => {
    const el = markRef.current;
    if (!el) return;
    // The wordmark hugs the very end of the page, so measure progress
    // as distance to the bottom rather than position in the viewport.
    const target = m.reduced ? 1 : 1 - ramp(0, m.vh * 0.55, m.max - m.y);
    const p = cur.current < 0 ? target : damp(cur.current, target, 8, m.dt);
    if (Math.abs(p - cur.current) > 0.0005) {
      cur.current = p;
      el.style.setProperty("--p", p.toFixed(4));
    }
  });

  return (
    <footer ref={ref} className="footer">
      <span className="footer-rule" data-reveal aria-hidden />
      <p className="footer-line" data-reveal>
        Sapphire Servers — Rewriting everything to bring you more power, more features, and more
        control.
      </p>
      <div ref={markRef} className="wordmark" aria-hidden>
        <span className="wm">Sapph</span>
        <span className="wm wm-i">
          ı
          <span data-gem-anchor="footer" data-gem-glow="0.75" className="wm-perch" />
        </span>
        <span className="wm">re Servers</span>
      </div>
    </footer>
  );
}
