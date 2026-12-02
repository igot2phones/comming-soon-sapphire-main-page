import { useEffect, useRef } from "react";
import {
  clamp,
  damp,
  lerp,
  onFrame,
  onMeasure,
  ramp,
  smoothstep,
  type MotionState,
} from "@/lib/motion";
import { sapphire } from "./bus";
import { FOCAL, gemRotation, SapphireRenderer, type GemFrame } from "./renderer";

/** Resting depth of the gem in world units (camera at origin, looking -Z). */
const REST_Z = -4;
/** Dive timeline, in hero-scroll progress. */
const ENTER = 0.55; // the camera passes through the table facet
const CUT = 0.82; // whiteout peak: the scene behind it changes
const SPOILERS = [
  "/assets/spoiler-2.png",
  "/assets/spoiler-3.png",
  "/assets/spoiler-1.png",
  "/assets/spoiler-4.png",
];
const INTERACTIVE = "a, button, input, textarea, select, label, [role='button']";

type Pose = { x: number; y: number; r: number };

/** Draw the four spoiler images into one 2x2 atlas (cover-fit per tile). */
async function buildVisionAtlas(): Promise<HTMLCanvasElement | null> {
  const TW = 512;
  const TH = 384;
  const atlas = document.createElement("canvas");
  atlas.width = TW * 2;
  atlas.height = TH * 2;
  const ctx = atlas.getContext("2d");
  if (!ctx) return null;
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, atlas.width, atlas.height);
  await Promise.all(
    SPOILERS.map(
      (src, i) =>
        new Promise<void>((resolve) => {
          const img = new Image();
          img.decoding = "async";
          img.onload = () => {
            const s = Math.max(TW / img.width, TH / img.height);
            const w = img.width * s;
            const h = img.height * s;
            // The texture is uploaded flipped, so shader tile row 0 is the
            // bottom row of this canvas.
            const tx = (i % 2) * TW;
            const ty = (1 - Math.floor(i / 2)) * TH;
            ctx.save();
            ctx.beginPath();
            ctx.rect(tx, ty, TW, TH);
            ctx.clip();
            ctx.drawImage(img, tx + (TW - w) / 2, ty + (TH - h) / 2, w, h);
            ctx.restore();
            resolve();
          };
          img.onerror = () => resolve();
          img.src = src;
        }),
    ),
  );
  return atlas;
}

/**
 * The sapphire: a fixed, transparent WebGL canvas plus the "director" that
 * turns scroll position into a performance.
 *
 *  - Hero: the gem hovers on its perch, refracting the headline plate.
 *  - Dive: scrolling pushes the camera through the table facet and down
 *    the pavilion; a whiteout at the far end hides the cut to what follows.
 *  - After: the gem flies between `[data-gem-anchor]` perches in the page
 *    (About stage, signup beacon, the dot of the footer's "i"), weighted by
 *    how close each is to the middle of the viewport.
 *
 * Marks <html> with `no-webgl` when WebGL2 is unavailable (a static mark
 * takes over in the hero), and holds still — no spin, no dive, no flash —
 * under prefers-reduced-motion.
 */
export function SapphireCanvas() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const flashRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const coarse = !window.matchMedia("(pointer: fine)").matches;
    const renderer = SapphireRenderer.create(canvas, { bounces: coarse ? 4 : 5 });
    if (!renderer) {
      sapphire.fallback = true;
      document.documentElement.classList.add("no-webgl");
      canvas.style.display = "none";
      return;
    }

    let disposed = false;
    buildVisionAtlas().then((atlas) => {
      if (atlas && !disposed) renderer.setVisions(atlas);
    });

    // ---- resolution management -------------------------------------------
    const fixedScale = (window as unknown as { __SAPPHIRE_SCALE?: number }).__SAPPHIRE_SCALE;
    const maxDpr = Math.min(window.devicePixelRatio || 1, coarse ? 2 : 1.75);
    let quality = 1; // adaptive multiplier, 0.5..1
    let slow = 0;
    let fast = 0;

    // ---- director state ---------------------------------------------------
    const rot = new Float32Array(9);
    const frame: GemFrame = {
      time: 0,
      pos: [0, 0, REST_Z],
      scale: 0,
      rot,
      pointer: [0, 0],
      flash: 0,
      pulse: 0,
      glow: 1,
      alpha: 0,
      fire: 0.034,
      spark: 1,
      energy: 1,
      plateMix: 0,
      plateZ: REST_Z - 1,
      visionMix: 0.55,
    };
    let yaw = 0.6;
    let spinKick = 0;
    let pulseT = -1; // seconds since the pulse began, <0 = idle
    let igniteT = -1; // seconds since ignition, <0 = still dark
    let plateVersion = -1;
    let plateIn = 0; // eases to 1 once a headline plate has been uploaded
    let heroP = 0;
    let heroPose: Pose | null = null;
    let perches: { pose: Pose; glow: number }[] = [];
    // Smoothed post-dive pose: the gem has inertia between perches.
    const cur = { x: 0, y: 0, r: 0, glow: 1, init: false };
    const mood = { spin: 0, fire: 0.034, energy: 1, spark: 1 };
    let flashOn = false;
    // Last known screen-space gem disc, for click hit-testing.
    const disc = { x: 0, y: 0, r: 0 };

    const heroEl = document.getElementById("hero");
    const anchorEls = Array.from(document.querySelectorAll<HTMLElement>("[data-gem-anchor]"));

    const offMeasure = onMeasure((m) => {
      if (heroEl) {
        const r = heroEl.getBoundingClientRect();
        heroP = clamp(-r.top / Math.max(1, r.height - m.vh));
      }
      heroPose = null;
      perches = [];
      for (const el of anchorEls) {
        const r = el.getBoundingClientRect();
        const pose = {
          x: r.left + r.width / 2,
          y: r.top + r.height / 2,
          r: Math.min(r.width, r.height) / 2,
        };
        if (el.dataset.gemAnchor === "hero") heroPose = pose;
        else if (pose.r > 1) perches.push({ pose, glow: Number(el.dataset.gemGlow ?? 1) });
      }
    });

    /** Put the gem at a screen position (px) with the given world depth.
     * `r` is its apparent radius in px *at the resting depth*. */
    const place = (m: MotionState, x: number, y: number, r: number, z: number) => {
      const k = -REST_Z / FOCAL / m.vh;
      // Keep the requested screen position as the gem comes closer.
      const depth = clamp(z / REST_Z);
      frame.pos[0] = (x - m.vw / 2) * k * depth;
      frame.pos[1] = -(y - m.vh / 2) * k * depth;
      frame.pos[2] = z;
      frame.scale = r * k;
      disc.x = x;
      disc.y = y;
      disc.r = z < -0.3 ? (r * REST_Z) / z : 1e5;
    };

    // Clicking the stone itself sends a shockwave through it.
    const onClick = (e: MouseEvent) => {
      if ((e.target as Element | null)?.closest?.(INTERACTIVE)) return;
      if (frame.alpha < 0.5) return;
      if (Math.hypot(e.clientX - disc.x, e.clientY - disc.y) < disc.r * 1.15) sapphire.pulse();
    };
    window.addEventListener("click", onClick);

    const offFrame = onFrame((m) => {
      const { dt } = m;

      // ---- drawing-buffer size (capped so a 4K display doesn't cook) ----
      if (fixedScale === undefined) {
        if (dt > 0.024) {
          slow++;
          fast = 0;
        } else if (dt < 0.0135) {
          fast++;
          slow = Math.max(0, slow - 1);
        }
        if (slow > 24 && quality > 0.5) {
          quality = Math.max(0.5, quality * 0.85);
          slow = 0;
        }
        if (fast > 240 && quality < 1) {
          quality = Math.min(1, quality / 0.92);
          fast = 0;
        }
      }
      const budget = Math.sqrt(2.4e6 / Math.max(1, m.vw * m.vh));
      renderer.resize(m.vw, m.vh, fixedScale ?? Math.min(maxDpr, budget) * quality);

      // ---- ignition: the stone snaps into being, then settles ----
      if (sapphire.ignited && igniteT < 0) {
        igniteT = 0;
        if (!m.reduced) spinKick += 5;
      }
      if (igniteT >= 0) igniteT += dt;
      const born = igniteT < 0 ? 0 : clamp(igniteT / 1.5);
      const c1 = 1.70158;
      const bornScale = m.reduced
        ? Math.ceil(born)
        : 1 + (c1 + 1) * Math.pow(born - 1, 3) + c1 * Math.pow(born - 1, 2);
      const bornBurst = m.reduced || igniteT < 0 ? 0 : Math.pow(1 - born, 2);

      // ---- pulse ----
      if (sapphire.pulseRequested) {
        sapphire.pulseRequested = false;
        pulseT = 0;
        if (!m.reduced) spinKick += 7;
      }
      if (pulseT >= 0) {
        pulseT += dt;
        if (pulseT > 1.2) pulseT = -1;
      }
      const pulse = pulseT < 0 ? 0 : clamp(pulseT / 1.2);

      // ---- mood (eased toward whatever the page asks for) ----
      mood.spin = damp(mood.spin, sapphire.mood.spin, 3, dt);
      mood.fire = damp(mood.fire, sapphire.mood.fire, 3, dt);
      mood.energy = damp(mood.energy, sapphire.mood.energy, 3, dt);
      mood.spark = damp(mood.spark, sapphire.mood.spark, 3, dt);

      // ---- rotation ----
      spinKick = damp(spinKick, 0, 2.2, dt);
      const scrollSpin = clamp(Math.abs(m.v) * 0.0007, 0, 2.2);
      if (!m.reduced) yaw += dt * (0.2 + mood.spin + scrollSpin + spinKick);

      // ---- post-dive target: blend of perches by proximity ----
      // Sharp falloff so a perch in view owns the gem outright (it has to
      // land exactly on the footer's "i"); a soft resting spot mid-screen
      // takes over only when no perch is anywhere near.
      let wSum = 0.5;
      let ax = m.vw * 0.5 * wSum;
      let ay = m.vh * 0.46 * wSum;
      let ar = Math.min(m.vw, m.vh) * 0.11 * wSum;
      let ag = 0.9 * wSum;
      let wMax = wSum;
      for (const { pose, glow } of perches) {
        const d = Math.abs(pose.y - m.vh / 2) / m.vh;
        const w = 1 / (0.0002 + Math.pow(d, 6));
        wSum += w;
        wMax = Math.max(wMax, w);
        ax += pose.x * w;
        ay += pose.y * w;
        ar += pose.r * w;
        ag += glow * w;
      }
      const tx = ax / wSum;
      const ty = ay / wSum;
      const tr = ar / wSum;
      const tg = ag / wSum;
      if (!cur.init) {
        cur.x = tx;
        cur.y = ty;
        cur.r = tr;
        cur.glow = tg;
        cur.init = true;
      } else {
        // Hug a perch tightly once it clearly owns the gem (it may be
        // scrolling with the page); glide when travelling between perches.
        const grip = lerp(7, 30, smoothstep(0.8, 0.98, wMax / wSum));
        cur.x = damp(cur.x, tx, grip, dt);
        cur.y = damp(cur.y, ty, grip, dt);
        cur.r = damp(cur.r, tr, 6, dt);
        cur.glow = damp(cur.glow, tg, 6, dt);
      }

      // ---- where is the gem right now? ----
      const hp = heroPose ?? { x: m.vw * 0.5, y: m.vh * 0.4, r: Math.min(m.vw, m.vh) * 0.2 };
      const p = heroP;
      let flash = 0;
      let pitch = 0.5 + m.sy * 0.16;
      let roll = -0.2 + m.sx * 0.12;
      let plateMix = 0;
      let glow = 1;
      let alpha = 1;

      if (m.reduced) {
        // No dive: sit on the hero perch, cross-fade to the page perches.
        const inHero = p < 0.5;
        alpha = inHero ? 1 - smoothstep(0.3, 0.5, p) : smoothstep(0.5, 0.7, p);
        if (inHero) {
          place(m, hp.x, hp.y, hp.r, REST_Z);
          plateMix = 1;
        } else {
          place(m, cur.x, cur.y, cur.r, REST_Z);
          glow = cur.glow;
        }
      } else if (p < CUT) {
        // Approach until the camera slips through the table facet, then
        // sink down the pavilion toward the culet.
        const approach = Math.pow(ramp(0, ENTER, p), 1.25);
        const sink = ramp(ENTER, CUT, p);
        const z = REST_Z + 3.78 * approach + 0.64 * sink;
        const center = smoothstep(0, 0.45, p);
        // A little pointer parallax while it hovers (gone once the dive starts).
        const sway = 1 - smoothstep(0, 0.2, p);
        place(
          m,
          lerp(hp.x + m.sx * 14 * sway, m.vw / 2, center),
          lerp(hp.y - m.sy * 10 * sway, m.vh / 2, center),
          hp.r,
          z,
        );
        // Tip the table toward the camera so we enter through the "window".
        const tip = smoothstep(0, 0.5, p);
        pitch = lerp(pitch, Math.PI / 2, tip);
        roll = lerp(roll, 0, tip);
        yaw += dt * p * 1.1;
        plateMix = 1 - smoothstep(0.06, 0.4, p);
        glow = 1 - smoothstep(0.08, 0.42, p);
        flash = smoothstep(0.7, CUT, p);
      } else {
        // Out the other side.
        place(m, cur.x, cur.y, cur.r, REST_Z);
        glow = cur.glow;
        flash = 1 - smoothstep(CUT, 1, p);
      }

      if (sapphire.plate && sapphire.plateVersion !== plateVersion) {
        plateVersion = sapphire.plateVersion;
        renderer.setPlate(sapphire.plate);
      }
      plateIn = damp(plateIn, plateVersion >= 0 ? 1 : 0, 2.5, dt);

      const lit = igniteT < 0 ? 0 : 1;
      frame.scale *= bornScale;
      frame.time = m.t;
      frame.pointer[0] = m.sx;
      frame.pointer[1] = m.sy;
      frame.flash = flash;
      frame.pulse = pulse;
      frame.glow = glow * lit * (0.5 + 0.5 * born + bornBurst * 2.2);
      frame.alpha = alpha * lit;
      frame.fire = mood.fire;
      frame.spark = mood.spark;
      frame.energy = mood.energy * (1 + (pulseT >= 0 ? (1 - pulse) * 0.9 : 0) + bornBurst * 0.8);
      frame.plateMix = plateMix * plateIn;
      // Just behind the culet: close enough that refracted letters stay
      // recognisably near where the real ones are.
      frame.plateZ = frame.pos[2] - frame.scale * 1.05;
      gemRotation(rot, yaw, pitch, roll);

      renderer.render(frame);

      // The burst itself is DOM (it has to cover page content above the
      // canvas too): a ball of light that swells out of the culet as we
      // fall toward it, then collapses back into the gem on the far side.
      const fl = flashRef.current;
      if (fl) {
        if (flash < 0.003) {
          if (flashOn) {
            flashOn = false;
            fl.style.opacity = "0";
          }
        } else {
          flashOn = true;
          const reach = Math.hypot(m.vw, m.vh) * 1.25;
          const after = p >= CUT;
          fl.style.setProperty("--fx", `${(after ? cur.x : m.vw / 2).toFixed(1)}px`);
          fl.style.setProperty("--fy", `${(after ? cur.y : m.vh / 2).toFixed(1)}px`);
          fl.style.setProperty("--fr", `${(Math.pow(flash, 0.8) * reach).toFixed(1)}px`);
          fl.style.opacity = Math.min(1, flash * 2.2).toFixed(3);
        }
      }
    });

    return () => {
      disposed = true;
      offMeasure();
      offFrame();
      window.removeEventListener("click", onClick);
      renderer.dispose();
    };
  }, []);

  return (
    <>
      <canvas ref={canvasRef} aria-hidden className="sapphire-canvas" />
      <div ref={flashRef} aria-hidden className="sapphire-flash" />
    </>
  );
}
