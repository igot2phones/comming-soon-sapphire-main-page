import { useRef } from "react";
import { sapphire } from "@/components/sapphire/bus";
import { useFrame } from "@/hooks/useFrame";
import { useReveal } from "@/hooks/useReveal";
import { damp, easeOutCubic, ramp, smoothstep } from "@/lib/motion";
import { ControlGlyph, FeaturesGlyph, PowerGlyph } from "./Glyphs";
import { SectionLabel, Words } from "./text";

type Vars = React.CSSProperties & Record<`--${string}`, string | number>;

const LEDE =
  "We're developing a from-the-ground-up solution designed to go far beyond traditional game hosting — evolving into a powerful, scalable, next-generation platform.";

const PILLAR_GLYPHS = [PowerGlyph, FeaturesGlyph, ControlGlyph];

/** Each pillar nudges the gem's temperament while it is in focus. */
const PILLARS = [
  {
    word: "Power",
    desc: "Bare-metal performance, tuned for scale.",
    mood: { spin: 1.5, fire: 0.03, energy: 1.45, spark: 1.4 },
  },
  {
    word: "Features",
    desc: "A platform built for what comes next.",
    mood: { spin: 0.25, fire: 0.085, energy: 1.1, spark: 2.4 },
  },
  {
    word: "Control",
    desc: "Granular tools, transparent by design.",
    mood: { spin: -0.17, fire: 0.022, energy: 0.92, spark: 0.7 },
  },
] as const;

/** The spoilers, as shards of light around the stone. The first three pair
 * up with the pillars and come forward when theirs is in focus. */
const SHARDS = [
  "/assets/spoiler-2.png",
  "/assets/spoiler-1.png",
  "/assets/spoiler-3.png",
  "/assets/spoiler-4.png",
];

export function About() {
  const sectionRef = useReveal<HTMLElement>();
  const stageRef = useRef<HTMLDivElement>(null);
  const ledeRef = useRef<HTMLParagraphElement>(null);
  const pillarRefs = useRef<(HTMLElement | null)[]>([]);
  const read = useRef({ top: 1e5, bottom: 1e5, lede: 1e5, centers: [1e5, 1e5, 1e5] });
  const state = useRef({ emerge: 0, lede: 0, focus: [0, 0, 0], active: -1, moody: false });

  useFrame(
    (m) => {
      const stage = stageRef.current;
      const s = state.current;
      const r = read.current;
      if (!stage) return;
      const onScreen = r.top < m.vh * 1.2 && r.bottom > -m.vh * 0.2;

      // Shards unfold out of the gem as the stage arrives.
      const target = easeOutCubic(1 - ramp(0.1, 0.85, r.top / m.vh));
      const emerge = m.reduced ? (onScreen ? 1 : 0) : damp(s.emerge, target, 7, m.dt);
      if (Math.abs(emerge - s.emerge) > 0.0005 || emerge !== s.emerge) {
        s.emerge = emerge;
        stage.style.setProperty("--emerge", emerge.toFixed(4));
      }
      if (onScreen && m.fine && !m.reduced) {
        stage.style.setProperty("--mx", m.sx.toFixed(3));
        stage.style.setProperty("--my", m.sy.toFixed(3));
      }

      // The paragraph lights up word by word with scroll.
      const lede = ledeRef.current;
      if (lede) {
        const lp = m.reduced ? 1 : damp(s.lede, ramp(0.88, 0.34, r.lede / m.vh), 9, m.dt);
        if (Math.abs(lp - s.lede) > 0.0005) {
          s.lede = lp;
          lede.style.setProperty("--p", lp.toFixed(4));
        }
      }

      // Pillars: whichever sits nearest the middle of the screen has the
      // floor — it brightens, its glyph runs, its shard steps forward and
      // the gem takes on its mood.
      let best = -1;
      let bestF = 0.55;
      r.centers.forEach((cy, i) => {
        const el = pillarRefs.current[i];
        if (!el) return;
        const f = m.reduced ? 1 : 1 - smoothstep(0.17, 0.47, Math.abs(cy - m.vh * 0.5) / m.vh);
        if (Math.abs(f - s.focus[i]) > 0.003) {
          s.focus[i] = f;
          el.style.setProperty("--focus", f.toFixed(3));
        }
        if (f > bestF) {
          bestF = f;
          best = i;
        }
      });
      if (m.reduced) best = -1;
      if (best !== s.active) {
        s.active = best;
        pillarRefs.current.forEach((el, i) => el?.classList.toggle("is-active", i === best));
        if (best >= 0) stage.dataset.active = String(best);
        else delete stage.dataset.active;
      }
      if (best >= 0) {
        Object.assign(sapphire.mood, PILLARS[best].mood);
        s.moody = true;
      } else if (s.moody) {
        sapphire.resetMood();
        s.moody = false;
      }
    },
    () => {
      const el = sectionRef.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const r = read.current;
      r.top = rect.top;
      r.bottom = rect.bottom;
      r.lede = ledeRef.current?.getBoundingClientRect().top ?? 1e5;
      pillarRefs.current.forEach((p, i) => {
        if (!p) return;
        const pr = p.getBoundingClientRect();
        r.centers[i] = pr.top + pr.height / 2;
      });
    },
  );

  const ledeWords = LEDE.split(" ").length;

  return (
    <section id="about" ref={sectionRef} className="about">
      <div ref={stageRef} className="about-stage" aria-hidden>
        <div className="about-stage-inner">
          {SHARDS.map((src, i) => (
            <figure key={i} className={`shard shard-${i}`} data-i={i}>
              <div className="shard-body">
                <img src={src} alt="" loading="lazy" decoding="async" draggable={false} />
              </div>
            </figure>
          ))}
          {/* Light cones over the shards (screen-blended): the projection. */}
          {SHARDS.map((_, i) => (
            <span key={i} className={`beam shard-${i}`} />
          ))}
          <div data-gem-anchor="about" className="about-gem-anchor" />
        </div>
      </div>

      <div className="about-copy">
        <div data-reveal>
          <SectionLabel index="02">About the Redesign</SectionLabel>
        </div>
        <h2 className="display about-title rise-words">
          <Words text="Beyond traditional hosting." accent={["hosting."]} />
        </h2>
        <p
          ref={ledeRef}
          className="lede about-lede scrub-words"
          style={{ "--n": ledeWords } as Vars}
        >
          <Words text={LEDE} />
        </p>

        <div className="pillars">
          {PILLARS.map((p, i) => {
            const Glyph = PILLAR_GLYPHS[i];
            return (
              <article
                key={p.word}
                ref={(el) => {
                  pillarRefs.current[i] = el;
                }}
                className="pillar"
              >
                <div>
                  <span className="pillar-index" aria-hidden>
                    0{i + 1}
                  </span>
                  <h3 className="display pillar-title">
                    More <em>{p.word}</em>
                  </h3>
                  <p className="pillar-desc">{p.desc}</p>
                </div>
                <Glyph />
              </article>
            );
          })}
        </div>
      </div>
    </section>
  );
}
