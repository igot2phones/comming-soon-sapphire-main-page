import { useEffect, useRef } from "react";
import { sapphire } from "@/components/sapphire/bus";
import { useFrame } from "@/hooks/useFrame";
import { useMagnetic } from "@/hooks/useMagnetic";
import { clamp, smoothstep } from "@/lib/motion";
import { scrollToId } from "@/lib/site";
import { ArrowDown, GemMark } from "./icons";
import { SectionLabel, SplitLetters } from "./text";

/**
 * Rasterize the headline exactly where the DOM renders it (glyph by glyph,
 * in viewport pixels) so the gem can refract a pixel-aligned twin of the
 * real text. The DOM stays the source of truth: positions, font and colour
 * are all read back from computed styles.
 */
function drawPlate(title: HTMLElement, canvas: HTMLCanvasElement) {
  const vw = window.innerWidth;
  const vh = window.innerHeight;
  const scale = Math.min(2, Math.max(0.5, 2048 / vw));
  canvas.width = Math.round(vw * scale);
  canvas.height = Math.round(vh * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return false;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  ctx.clearRect(0, 0, vw, vh);
  ctx.textBaseline = "alphabetic";

  for (const el of Array.from(title.querySelectorAll<HTMLElement>("[data-plate]"))) {
    const text = el.textContent ?? "";
    const r = el.getBoundingClientRect();
    if (!text || r.width === 0) continue;
    const cs = getComputedStyle(el);
    ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
    (ctx as CanvasRenderingContext2D & { letterSpacing?: string }).letterSpacing =
      cs.letterSpacing === "normal" ? "0px" : cs.letterSpacing;
    const padL = parseFloat(cs.paddingLeft) || 0;
    const padT = parseFloat(cs.paddingTop) || 0;
    const padB = parseFloat(cs.paddingBottom) || 0;
    const m = ctx.measureText(text);
    const asc = m.fontBoundingBoxAscent ?? m.actualBoundingBoxAscent;
    const desc = m.fontBoundingBoxDescent ?? m.actualBoundingBoxDescent;
    // Line box → baseline: half-leading above the font's ascent.
    const lineH = r.height - padT - padB;
    const baseline = r.top + padT + (lineH - (asc + desc)) / 2 + asc;
    if (el.dataset.plate === "gradient") {
      const g = ctx.createLinearGradient(r.left, 0, r.right, 0);
      g.addColorStop(0, "#4f79ff");
      g.addColorStop(0.5, "#cfe6ff");
      g.addColorStop(1, "#8088ff");
      ctx.fillStyle = g;
    } else {
      ctx.fillStyle = cs.color;
    }
    ctx.fillText(text, r.left + padL, baseline);
  }
  return true;
}

/**
 * Hero: a tall, empty scroll track with two fixed layers. The headline sits
 * beneath the gem canvas (so the stone passes in front of it and refracts
 * it); label, copy and call-to-action float above. Scrolling the track
 * drives the dive — here that just means getting the DOM out of the way.
 */
export function Hero() {
  const sectionRef = useRef<HTMLElement>(null);
  const plateRef = useRef<HTMLDivElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const uiRef = useRef<HTMLDivElement>(null);
  const ctaMagnet = useMagnetic<HTMLButtonElement>(0.22);
  const progress = useRef(0);
  const last = useRef({ t: -1, u: -1 });

  useFrame(
    (m) => {
      const plate = plateRef.current;
      const ui = uiRef.current;
      if (!plate || !ui) return;
      const p = progress.current;
      const calm = m.reduced || sapphire.fallback;
      const t = calm ? 1 - smoothstep(0.3, 0.5, p) : 1 - smoothstep(0.06, 0.4, p);
      const u = 1 - smoothstep(0, calm ? 0.25 : 0.16, p);
      if (Math.abs(t - last.current.t) > 0.002) {
        last.current.t = t;
        plate.style.opacity = t.toFixed(3);
        plate.style.visibility = t <= 0.002 ? "hidden" : "visible";
      }
      if (Math.abs(u - last.current.u) > 0.002) {
        last.current.u = u;
        ui.style.opacity = u.toFixed(3);
        ui.style.visibility = u <= 0.002 ? "hidden" : "visible";
        ui.style.translate = `0 ${(-(1 - u) * 60).toFixed(1)}px`;
      }
    },
    (m) => {
      const el = sectionRef.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      progress.current = clamp(-r.top / Math.max(1, r.height - m.vh));
    },
  );

  // The pinned/fixed layout is opt-in: only once this component is mounted
  // and driving the scene does the hero become a tall scroll track.
  useEffect(() => {
    const html = document.documentElement;
    html.classList.add("is-live");
    return () => html.classList.remove("is-live");
  }, []);

  // Hand the gem a rasterized copy of the headline once the entrance has
  // settled, and again whenever the layout changes.
  useEffect(() => {
    const title = titleRef.current;
    if (!title) return;
    const canvas = document.createElement("canvas");
    const html = document.documentElement;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let timer = 0;
    let alive = true;

    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      timer = window.setTimeout(() => {
        if (alive && drawPlate(title, canvas)) sapphire.setPlate(canvas);
      }, ms);
    };
    const settle = () => schedule(reduced ? 120 : 2350);

    let mo: MutationObserver | null = null;
    if (html.classList.contains("is-ready")) settle();
    else {
      mo = new MutationObserver(() => {
        if (html.classList.contains("is-ready")) {
          mo?.disconnect();
          settle();
        }
      });
      mo.observe(html, { attributes: true, attributeFilter: ["class"] });
    }
    const onResize = () => {
      if (html.classList.contains("is-ready")) schedule(260);
    };
    window.addEventListener("resize", onResize, { passive: true });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      mo?.disconnect();
      window.removeEventListener("resize", onResize);
    };
  }, []);

  return (
    <section id="hero" ref={sectionRef} className="hero" aria-label="Coming soon">
      <div ref={plateRef} className="hero-plate">
        <div data-gem-anchor="hero" className="hero-gem-anchor">
          {/* Only shown when WebGL is unavailable (html.no-webgl). */}
          <GemMark className="gem-fallback-mark" />
        </div>
        <h1 ref={titleRef} className="hero-title">
          <span className="hero-line">
            <SplitLetters text="Coming" />
          </span>{" "}
          <span className="hero-line hero-line-2">
            <span className="hero-soon" data-plate="gradient">
              soon.
            </span>
          </span>
        </h1>
      </div>

      <div ref={uiRef} className="hero-ui">
        <div className="hero-eyebrow" data-rise>
          <SectionLabel index="01">Sapphire Servers</SectionLabel>
        </div>
        <div className="hero-foot">
          <div>
            <p className="hero-copy" data-rise style={{ "--d": "0.12s" } as React.CSSProperties}>
              A new era of hosting is being rewritten from the ground up — quieter, faster, and
              built for what comes next.
            </p>
            <div className="hero-cta" data-rise style={{ "--d": "0.24s" } as React.CSSProperties}>
              <button
                ref={ctaMagnet}
                type="button"
                className="btn btn-sapphire"
                onClick={() => scrollToId("newsletter")}
              >
                Sign up for the newsletter
                <span className="btn-arrow btn-arrow-down">
                  <ArrowDown className="h-4 w-4" />
                </span>
              </button>
            </div>
          </div>
          <div
            className="scroll-hint"
            aria-hidden
            data-rise
            style={{ "--d": "0.4s" } as React.CSSProperties}
          >
            scroll
            <i />
          </div>
        </div>
      </div>
    </section>
  );
}
