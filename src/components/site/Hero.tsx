import { useEffect, useRef } from "react";
import { useFrame } from "@/hooks/useFrame";
import { useMagnetic } from "@/hooks/useMagnetic";
import { motion, smoothstep } from "@/lib/motion";
import { goTo } from "@/lib/site";
import { typefaces } from "@/lib/typefaces";
import { bus } from "@/stage/bus";
import { ArrowDown } from "./icons";
import { Label, Roll, type Vars } from "./text";

/**
 * Draw the headline into a texture exactly where the browser laid it out,
 * glyph by glyph, one colour channel per line. The DOM stays the source of
 * truth for size, position and kerning; the stage only adds light.
 */
function makePlate(pin: HTMLElement, lines: HTMLElement[]) {
  const { vw, vh } = motion;
  const origin = pin.getBoundingClientRect();
  const dpr = Math.min(window.devicePixelRatio || 1, 2);
  const glyphs: { ch: string; x: number; y: number; h: number; line: number }[] = [];
  let x0 = Infinity;
  let y0 = Infinity;
  let x1 = -Infinity;
  let y1 = -Infinity;
  const range = document.createRange();
  lines.forEach((el, line) => {
    const node = el.firstChild;
    if (!node) return;
    const text = node.textContent ?? "";
    for (let i = 0; i < text.length; i++) {
      range.setStart(node, i);
      range.setEnd(node, i + 1);
      const r = range.getBoundingClientRect();
      const x = r.left - origin.left;
      const y = r.top - origin.top;
      glyphs.push({ ch: text[i], x, y, h: r.height, line });
      // Italics and swashes overhang their boxes; leave room.
      const pad = r.height * 0.22;
      x0 = Math.min(x0, x - pad);
      y0 = Math.min(y0, y - pad * 0.4);
      x1 = Math.max(x1, x + r.width + pad);
      y1 = Math.max(y1, y + r.height + pad * 0.4);
    }
  });
  if (!glyphs.length) return null;
  x0 = Math.floor(x0 * dpr) / dpr;
  y0 = Math.floor(y0 * dpr) / dpr;

  const canvas = document.createElement("canvas");
  canvas.width = Math.ceil((x1 - x0) * dpr);
  canvas.height = Math.ceil((y1 - y0) * dpr);
  const g = canvas.getContext("2d", { willReadFrequently: true });
  if (!g) return null;
  g.fillStyle = "#000";
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.globalCompositeOperation = "lighter";
  for (const { ch, x, y, h, line } of glyphs) {
    const cs = getComputedStyle(lines[line]);
    g.font = `${cs.fontStyle} ${cs.fontWeight} ${parseFloat(cs.fontSize) * dpr}px ${cs.fontFamily}`;
    g.fillStyle = line === 0 ? "#f00" : "#0f0";
    const m = g.measureText(ch);
    const up = m.fontBoundingBoxAscent;
    const share = up / (up + m.fontBoundingBoxDescent);
    g.fillText(ch, (x - x0) * dpr, (y - y0 + h * share) * dpr);
  }

  const right = x0 + canvas.width / dpr;
  const bottom = y0 + canvas.height / dpr;
  const sx = (x: number) => (x - vw / 2) / vh;
  const sy = (y: number) => (vh / 2 - y) / vh;
  return {
    canvas,
    rect: [sx(x0), sy(bottom), sx(right), sy(y0)] as [number, number, number, number],
    /** Random points inside the letters: where each grain of dust starts. */
    sample(count: number) {
      const { width, height } = canvas;
      const data = g.getImageData(0, 0, width, height).data;
      const ink: number[] = [];
      const stride = Math.max(1, Math.round(dpr));
      for (let y = 0; y < height; y += stride)
        for (let x = 0; x < width; x += stride) {
          const o = (y * width + x) * 4;
          if (data[o] + data[o + 1] > 128) ink.push(x, y);
        }
      const out = new Float32Array(count * 3);
      const n = ink.length / 2;
      for (let i = 0; i < count && n; i++) {
        const k = Math.floor(Math.random() * n) * 2;
        out[i * 3] = sx(x0 + (ink[k] + Math.random() * stride) / dpr);
        out[i * 3 + 1] = sy(y0 + (ink[k + 1] + Math.random() * stride) / dpr);
        out[i * 3 + 2] = 1;
      }
      return out;
    },
  };
}

/**
 * The opening scene. A tall track with a pinned screen inside: scrolling it
 * is what drives the camera into the stone. The stage draws the headline;
 * the <h1> underneath stays real, selectable text.
 */
export function Hero() {
  const track = useRef<HTMLElement>(null);
  const pin = useRef<HTMLDivElement>(null);
  const one = useRef<HTMLSpanElement>(null);
  const two = useRef<HTMLSpanElement>(null);
  const ui = useRef<HTMLDivElement>(null);
  const cta = useMagnetic<HTMLButtonElement>(0.2);
  const top = useRef(0);
  const shown = useRef(-1);

  useFrame(
    (m) => {
      const el = ui.current;
      if (!el || m.reduced) return;
      // The words step aside before the dive begins.
      const o = 1 - smoothstep(0.015, 0.34, -top.current / m.vh);
      if (Math.abs(o - shown.current) < 0.002) return;
      shown.current = o;
      el.style.opacity = o.toFixed(3);
      el.style.transform = `translate3d(0,${((1 - o) * -5).toFixed(2)}vh,0)`;
      el.style.visibility = o < 0.01 ? "hidden" : "visible";
    },
    () => {
      top.current = track.current?.getBoundingClientRect().top ?? 0;
    },
  );

  useEffect(() => {
    let timer = 0;
    let alive = true;
    let drawn = "";
    const draw = () => {
      if (!alive || !pin.current || !one.current || !two.current) return;
      // Phones fire "resize" whenever the address bar moves; ignore those.
      const key = [motion.vw, motion.vh, window.devicePixelRatio].join();
      if (key === drawn) return;
      const plate = makePlate(pin.current, [one.current, two.current]);
      if (!plate) return;
      drawn = key;
      bus.setPlate(plate);
    };
    const soon = () => {
      window.clearTimeout(timer);
      timer = window.setTimeout(draw, 90);
    };
    typefaces().then(() => requestAnimationFrame(draw));
    window.addEventListener("resize", soon, { passive: true });
    return () => {
      alive = false;
      window.clearTimeout(timer);
      window.removeEventListener("resize", soon);
    };
  }, []);

  return (
    <section id="hero" ref={track} className="hero" aria-label="Coming soon">
      <div ref={pin} className="hero-pin">
        <div data-gem="hero" className="hero-mark">
          <i className="still-gem" />
        </div>

        <h1 className="hero-title">
          <span ref={one} className="hero-line">
            Coming
          </span>{" "}
          <span ref={two} className="hero-line hero-line-2">
            soon.
          </span>
        </h1>

        <div ref={ui} className="hero-ui">
          <div className="hero-label" data-enter>
            <Label>Sapphire Servers</Label>
          </div>
          <div className="hero-foot">
            <div className="hero-words">
              <p className="hero-copy" data-enter style={{ "--d": "0.1s" } as Vars}>
                A new era of hosting is being rewritten from the ground up — quieter, faster, and
                built for what comes next.
              </p>
              <div data-enter style={{ "--d": "0.2s" } as Vars}>
                <button
                  ref={cta}
                  type="button"
                  className="btn btn-ice"
                  onClick={() => goTo("signup")}
                >
                  <Roll>Sign up for the newsletter</Roll>
                  <ArrowDown className="btn-icon" />
                </button>
              </div>
            </div>
            <div className="hero-scroll" aria-hidden data-enter style={{ "--d": "0.35s" } as Vars}>
              scroll
              <i />
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
