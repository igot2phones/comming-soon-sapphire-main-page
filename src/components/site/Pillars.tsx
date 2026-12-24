import { useRef } from "react";
import { useFrame } from "@/hooks/useFrame";
import { smoothstep } from "@/lib/motion";
import { bus } from "@/stage/bus";
import type { Vars } from "./text";

const PILLARS = [
  { word: "Power", desc: "Bare-metal performance, tuned for scale." },
  { word: "Features", desc: "A platform built for what comes next." },
  { word: "Control", desc: "Granular tools, transparent by design." },
];

/**
 * Three statements, one screen. The page holds still while scroll moves
 * between them: "More" stays, the word after it rolls over, and the stone
 * re-cuts itself to match (the director watches `bus.pillar`).
 *
 * The change itself runs on its own clock once triggered, so stopping
 * half-way never leaves a word half-rolled. Without the live layout these
 * are simply three stacked articles.
 */
export function Pillars() {
  const track = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const items = useRef<(HTMLElement | null)[]>([]);
  const bars = useRef<(HTMLElement | null)[]>([]);
  const box = useRef({ top: 1e5, h: 1 });
  const at = useRef({ index: -2, shown: -1, fill: [-1, -1, -1] });

  useFrame(
    (m) => {
      const { top, h } = box.current;
      const s = at.current;
      const live = !m.reduced && document.documentElement.classList.contains("is-live");
      if (!live) {
        if (s.index !== -2) {
          s.index = -2;
          bus.pillar = -1;
          if (pin.current) pin.current.style.opacity = "";
        }
        return;
      }
      const run = Math.max(1, h - m.vh);
      const p = -top / run;
      const present = top < m.vh * 0.62 && top + h > m.vh * 0.42;
      const index = present ? Math.min(2, Math.max(0, Math.floor(p * 3))) : -1;
      if (index !== s.index) {
        s.index = index;
        bus.pillar = index;
        items.current.forEach((el, i) => {
          if (!el) return;
          const passed = index < 0 ? top < 0 : i < index;
          el.dataset.state = i === index ? "on" : passed ? "after" : "before";
        });
      }
      // The frame around the words eases in and out with the scene.
      const o = smoothstep(0.7, 0.25, top / m.vh) * smoothstep(0.35, 0.8, (top + h) / m.vh);
      if (pin.current && Math.abs(o - s.shown) > 0.004) {
        s.shown = o;
        pin.current.style.opacity = o.toFixed(3);
      }
      bars.current.forEach((el, i) => {
        const f = Math.min(1, Math.max(0, p * 3 - i));
        if (!el || Math.abs(f - s.fill[i]) < 0.002) return;
        s.fill[i] = f;
        el.style.transform = `scaleX(${f.toFixed(3)})`;
      });
    },
    () => {
      const r = track.current?.getBoundingClientRect();
      if (r) box.current = { top: r.top, h: r.height };
    },
  );

  return (
    <section id="pillars" ref={track} className="pillars">
      <div ref={pin} className="pillars-pin">
        <div data-gem="pillars" className="pillars-mark" aria-hidden />
        {PILLARS.map(({ word, desc }, i) => (
          <article
            key={word}
            ref={(el) => {
              items.current[i] = el;
            }}
            className="pillar"
            data-state="before"
          >
            <h3 className="display pillar-title">
              <span className="sr-only">More {word}</span>
              <span aria-hidden className="pillar-more">
                More
              </span>{" "}
              <span aria-hidden className="pillar-word">
                {Array.from(word, (ch, k) => (
                  <span key={k} style={{ "--i": k } as Vars}>
                    {ch}
                  </span>
                ))}
              </span>
            </h3>
            <p className="pillar-desc">
              <span>{desc}</span>
            </p>
          </article>
        ))}
        <div className="pillars-bars" aria-hidden>
          {PILLARS.map(({ word }, i) => (
            <i key={word}>
              <b
                ref={(el) => {
                  bars.current[i] = el;
                }}
              />
            </i>
          ))}
        </div>
      </div>
    </section>
  );
}
