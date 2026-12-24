import { useEffect, useRef } from "react";
import { motion, onFrame, onMeasure, settle } from "@/lib/motion";
import { typefaces } from "@/lib/typefaces";
import { bus } from "@/stage/bus";
import { LiveCut } from "@/stage/cuts";
import { Director } from "@/stage/director";
import { Governor } from "@/stage/quality";
import { Stage, type Tier } from "@/stage/stage";

const PREVIEWS = [2, 1, 3, 4].map((n) => `/assets/spoiler-${n}.png`);
const ORBIT_WORDS = [
  ["More Power", "More Features", "More Control"],
  ["Coming soon", "Sapphire Servers"],
];

/** Development hook for tests: force a render scale, skip easing, look inside. */
type Lab = { scale?: number; settle?: typeof settle; director?: Director };
declare global {
  interface Window {
    __lab?: Lab;
  }
}

function pickTier(): Tier {
  const nav = navigator as Navigator & { deviceMemory?: number };
  const modest = (nav.deviceMemory ?? 8) <= 4 || (nav.hardwareConcurrency ?? 8) <= 4;
  const touch = !window.matchMedia("(pointer: fine)").matches;
  if (touch) return modest ? "low" : "mid";
  return modest ? "mid" : "high";
}

/** Loaded *and* decoded, so drawing it later doesn't hold up a frame. */
const loadImage = async (src: string) => {
  const img = new Image();
  img.src = src;
  try {
    await img.decode();
    return img;
  } catch {
    return null;
  }
};

/** One seamless loop of words, with a cut stone between them. */
function setBand(words: string[]) {
  const h = 192;
  const font = `400 ${h * 0.8}px "Instrument Serif"`;
  const gap = h * 0.62;
  const canvas = document.createElement("canvas");
  const measure = canvas.getContext("2d");
  if (!measure) return null;
  measure.font = font;
  const widths = words.map((w) => measure.measureText(w).width);
  canvas.width = Math.ceil(widths.reduce((a, b) => a + b, 0) + gap * words.length);
  canvas.height = h;
  const g = canvas.getContext("2d");
  if (!g) return null;
  g.font = font;
  g.fillStyle = "#fff";
  let x = gap / 2;
  words.forEach((word, i) => {
    g.fillText(word, x, h * 0.73);
    x += widths[i];
    const cx = x + gap / 2;
    const cy = h * 0.52;
    const r = h * 0.085;
    g.beginPath();
    g.moveTo(cx, cy - r * 1.35);
    g.lineTo(cx + r, cy);
    g.lineTo(cx, cy + r * 1.35);
    g.lineTo(cx - r, cy);
    g.fill();
    x += gap;
  });
  return canvas;
}

/** Remembers what the last page view in this tab learned about the GPU. */
const memory = {
  key: "sapphire:quality",
  read() {
    try {
      const q = parseFloat(window.sessionStorage.getItem(this.key) ?? "");
      return Number.isFinite(q) ? q : null;
    } catch {
      return null;
    }
  },
  write(q: number) {
    try {
      window.sessionStorage.setItem(this.key, q.toFixed(3));
    } catch {
      /* private mode: measure again next time */
    }
  },
};

/**
 * Mounts the stage and keeps it running. One of these classes on <html> tells
 * CSS what it is dealing with; the first two are chosen before first paint:
 *
 *   is-live   everything: pinned scenes, the dive, moving light
 *   is-still  reduced motion: the stone is there, but nothing moves by itself
 *   no-gl     no usable GPU: a static illustration takes over
 *
 * plus `is-on` once the app has mounted, and `is-set` once the stage is
 * drawing (or has given up).
 */
export function StageCanvas() {
  const ref = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = ref.current;
    if (!canvas) return;
    const html = document.documentElement;
    const tier = pickTier();

    let stage: Stage | null = null;
    let governor: Governor | null = null;
    let alive = true;
    let plateVersion = -1;
    const art = {
      previews: [] as HTMLImageElement[],
      bands: [] as (HTMLCanvasElement | null)[],
    };
    const director = new Director();
    director.attach();
    if (import.meta.env.DEV) window.__lab = { ...window.__lab, settle, director };

    // The script came so late that the static page is already up: leave it.
    html.classList.add("is-on");
    if (html.classList.contains("no-gl")) {
      html.classList.add("is-set");
      return;
    }

    const giveUp = () => {
      stage?.dispose();
      stage = null;
      html.classList.remove("is-live", "is-still");
      html.classList.add("no-gl", "is-set");
    };
    const boot = () => {
      governor = null;
      try {
        stage = Stage.create(canvas, tier);
      } catch (err) {
        console.warn("[stage]", err);
        stage = null;
      }
      if (!stage) return giveUp();
      if (art.previews.length === 4) stage.setShots(art.previews);
      art.bands.forEach((b, i) => b && stage?.setType(i as 0 | 1, b));
      plateVersion = -1;
    };
    boot();

    /** Frame times while shaders compile: the display's own rhythm. */
    const idle: number[] = [];
    /** First frame with every shader ready: find out what this GPU can do. */
    const tune = (s: Stage) => {
      const known = memory.read();
      if (known !== null) s.quality = Math.min(s.cap, known);
      else if (window.__lab?.scale === undefined) {
        if (!s.calibrate(new LiveCut(director.cuts.brilliant), motion.vw, motion.vh)) return false;
        memory.write(s.quality);
      }
      governor = new Governor(s.quality, s.cap, idle);
      return true;
    };

    Promise.all(PREVIEWS.map(loadImage)).then((images) => {
      if (!alive || images.some((i) => !i)) return;
      art.previews = images as HTMLImageElement[];
      stage?.setShots(art.previews);
    });
    typefaces().then(() => {
      if (!alive) return;
      art.bands = ORBIT_WORDS.map(setBand);
      art.bands.forEach((b, i) => b && stage?.setType(i as 0 | 1, b));
    });

    let stillKey = "";
    const offMeasure = onMeasure(() => director.measure());
    const offFrame = onFrame((m) => {
      if (!stage) return;
      try {
        if (!stage.ready()) {
          idle.push(m.gap);
          return;
        }
        if (!governor) {
          if (!tune(stage)) return giveUp();
          // The curtain didn't wait for us: skip the ceremony and fade in.
          if (bus.ignited) bus.brisk = true;
        }
      } catch (err) {
        console.warn("[stage]", err);
        return giveUp();
      }
      if (bus.plate && plateVersion !== bus.plateVersion) {
        plateVersion = bus.plateVersion;
        stage.setPlate(bus.plate.canvas, bus.plate.rect, bus.plate.sample(stage.dustCount));
      }
      const view = director.update(m);
      if (m.reduced) {
        // Nothing moves on its own, so only draw when something changed.
        const key = [m.y, m.vw, m.vh, m.max, bus.ignited, art.previews.length].join();
        if (key === stillKey) return;
        stillKey = key;
      } else if (governor) stage.quality = governor.update(m.gap, stage.quality, stage.strain);
      stage.render(view, director.cut, window.__lab?.scale);
      // From here on the stage draws the headline. (A late one fades in over
      // the page's own first, so nothing blinks.)
      if (!bus.ignited || view.post.fade > 0.98) html.classList.add("is-set");
    });

    // The stone can be grabbed, thrown and tapped wherever it is on the page.
    const grip = { id: -1, x: 0, y: 0, far: 0 };
    const CONTROLS = "a, button, input, label, iframe, .panel";
    const over = (e: PointerEvent) =>
      !motion.reduced &&
      !(e.target as Element | null)?.closest?.(CONTROLS) &&
      director.hit(e.clientX, e.clientY);
    const onDown = (e: PointerEvent) => {
      if (e.button !== 0 || !over(e)) return;
      Object.assign(grip, { id: e.pointerId, x: e.clientX, y: e.clientY, far: 0 });
      bus.dragging = true;
      html.classList.add("is-gripping");
      // Dragging the stone shouldn't also select the words around it.
      if (e.pointerType === "mouse") e.preventDefault();
    };
    const onMove = (e: PointerEvent) => {
      if (e.pointerId !== grip.id) {
        if (e.pointerType === "mouse") html.classList.toggle("is-near", over(e));
        return;
      }
      const dx = e.clientX - grip.x;
      const dy = e.clientY - grip.y;
      bus.drag += dx;
      bus.tip += dy;
      grip.far += Math.hypot(dx, dy);
      grip.x = e.clientX;
      grip.y = e.clientY;
    };
    const onUp = (e: PointerEvent) => {
      if (e.pointerId !== grip.id) return;
      // A tap rather than a throw: send a ring of light through the scene.
      if (e.type === "pointerup" && grip.far < 7) bus.pulse(1);
      grip.id = -1;
      bus.dragging = false;
      html.classList.remove("is-gripping");
    };
    window.addEventListener("pointerdown", onDown);
    window.addEventListener("pointermove", onMove, { passive: true });
    window.addEventListener("pointerup", onUp);
    window.addEventListener("pointercancel", onUp);

    // The GPU can be taken away (driver update, too many tabs). Until it is
    // back, the page's own headline and panels show instead.
    const onLost = (e: Event) => {
      e.preventDefault();
      stage = null;
      html.classList.remove("is-set");
    };
    canvas.addEventListener("webglcontextlost", onLost);
    canvas.addEventListener("webglcontextrestored", boot);

    // Someone may switch "reduce motion" on or off while they are here.
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
    const onReduce = () => {
      if (html.classList.contains("no-gl")) return;
      html.classList.toggle("is-still", reduce.matches);
      html.classList.toggle("is-live", !reduce.matches);
      stillKey = "";
    };
    reduce.addEventListener("change", onReduce);

    return () => {
      alive = false;
      offMeasure();
      offFrame();
      window.removeEventListener("pointerdown", onDown);
      window.removeEventListener("pointermove", onMove);
      window.removeEventListener("pointerup", onUp);
      window.removeEventListener("pointercancel", onUp);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", boot);
      reduce.removeEventListener("change", onReduce);
      stage?.dispose();
      html.classList.remove("is-set", "is-near", "is-gripping");
    };
  }, []);

  return <canvas ref={ref} id="stage" className="stage" aria-hidden />;
}
