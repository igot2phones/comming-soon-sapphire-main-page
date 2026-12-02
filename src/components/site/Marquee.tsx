import { useRef } from "react";
import { useFrame } from "@/hooks/useFrame";
import { clamp, damp } from "@/lib/motion";
import { Star } from "./icons";

const REPEAT = 4;
const ROWS = [
  { items: ["More Power", "More Features", "More Control"], dir: 1, className: "is-outline" },
  { items: ["Coming soon", "Sapphire Servers"], dir: -1, className: "is-solid" },
] as const;

/**
 * Kinetic band made of the page's own words. Each row drifts on its own;
 * scrolling throws it faster (and leans it) in the direction of travel.
 * Decorative repetition, so it is hidden from assistive tech.
 */
export function Marquee() {
  const rootRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef<(HTMLDivElement | null)[]>([]);
  const st = useRef({ off: [0, 0], set: [0, 0], visible: false, skew: 0, tick: 0 });

  useFrame(
    (m) => {
      const s = st.current;
      if (!s.visible || m.reduced) return;
      const v = clamp(m.v, -4200, 4200);
      s.skew = damp(s.skew, clamp(v * -0.0035, -9, 9), 6, m.dt);
      ROWS.forEach((row, i) => {
        const el = rowRefs.current[i];
        const set = s.set[i];
        if (!el || set <= 0) return;
        s.off[i] += (46 + v * 0.3) * row.dir * m.dt;
        s.off[i] = ((s.off[i] % set) + set) % set;
        el.style.transform = `translate3d(${(-s.off[i]).toFixed(2)}px,0,0) skewX(${s.skew.toFixed(2)}deg)`;
      });
    },
    (m) => {
      const s = st.current;
      const root = rootRef.current;
      if (!root) return;
      const r = root.getBoundingClientRect();
      s.visible = r.bottom > -40 && r.top < m.vh + 40;
      // Row widths only change with layout; re-measure occasionally.
      if (s.visible && s.tick++ % 45 === 0) {
        rowRefs.current.forEach((el, i) => {
          if (el) s.set[i] = el.scrollWidth / REPEAT;
        });
      }
    },
  );

  return (
    <div ref={rootRef} className="marquee" aria-hidden>
      {ROWS.map((row, i) => (
        <div
          key={i}
          ref={(el) => {
            rowRefs.current[i] = el;
          }}
          className={`marquee-row ${row.className}`}
        >
          {Array.from({ length: REPEAT }).flatMap((_, rep) =>
            row.items.map((text) => (
              <span key={`${rep}-${text}`} className="marquee-item">
                <span>{text}</span>
                <Star className="marquee-star" />
              </span>
            )),
          )}
        </div>
      ))}
    </div>
  );
}
