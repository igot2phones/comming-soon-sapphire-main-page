/**
 * Motion engine: one shared requestAnimationFrame loop for the whole page.
 *
 * Everything that animates per frame (the WebGL sapphire, scroll-scrubbed
 * DOM choreography, the cursor follower, the marquee) subscribes here
 * instead of running its own loop, so the page reads scroll/pointer state
 * exactly once per frame and work is batched into two phases:
 *
 *   measure  → DOM reads only (getBoundingClientRect etc.)
 *   frame    → DOM/GL writes only
 *
 * Keeping reads and writes apart avoids layout thrash between subscribers.
 * The loop starts with the first subscriber and stops with the last one.
 * Client-only: nothing here touches `window` at import time (SSR-safe).
 */

export type MotionState = {
  /** Scroll position in px. */
  y: number;
  /** Smoothed scroll velocity in px/s (signed). */
  v: number;
  /** Viewport size in CSS px. */
  vw: number;
  vh: number;
  /** Maximum scroll position (document height - viewport height). */
  max: number;
  /** Raw pointer position in CSS px. */
  px: number;
  py: number;
  /** Smoothed pointer, normalized to -1..1 with +y up. */
  sx: number;
  sy: number;
  /** True once a fine pointer has moved (cursor effects stay idle until then). */
  pointerSeen: boolean;
  /** Seconds since the loop started. */
  t: number;
  /** Seconds since the previous frame (clamped). */
  dt: number;
  /** prefers-reduced-motion: reduce */
  reduced: boolean;
  /** pointer: fine */
  fine: boolean;
};

type FrameFn = (m: MotionState) => void;

export const motion: MotionState = {
  y: 0,
  v: 0,
  vw: 1,
  vh: 1,
  max: 0,
  px: 0,
  py: 0,
  sx: 0,
  sy: 0,
  pointerSeen: false,
  t: 0,
  dt: 0.016,
  reduced: false,
  fine: true,
};

const measurers = new Set<FrameFn>();
const framers = new Set<FrameFn>();
let raf = 0;
let last = 0;
let teardown: (() => void) | null = null;

function tick(now: number) {
  raf = requestAnimationFrame(tick);
  const dt = last ? Math.min((now - last) / 1000, 0.05) : 0.016;
  last = now;
  motion.dt = dt;
  motion.t += dt;

  const y = window.scrollY || 0;
  const inst = (y - motion.y) / Math.max(dt, 0.001);
  motion.v += (inst - motion.v) * (1 - Math.exp(-dt * 12));
  if (Math.abs(motion.v) < 0.5) motion.v = 0;
  motion.y = y;

  const nx = (motion.px / motion.vw) * 2 - 1;
  const ny = -((motion.py / motion.vh) * 2 - 1);
  const k = 1 - Math.exp(-dt * 6);
  motion.sx += (nx - motion.sx) * k;
  motion.sy += (ny - motion.sy) * k;

  for (const fn of measurers) fn(motion);
  for (const fn of framers) fn(motion);
}

function start() {
  if (raf || typeof window === "undefined") return;

  const mqReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const mqFine = window.matchMedia("(pointer: fine)");
  const syncMedia = () => {
    motion.reduced = mqReduce.matches;
    motion.fine = mqFine.matches;
  };
  const onResize = () => {
    motion.vw = window.innerWidth || 1;
    motion.vh = window.innerHeight || 1;
    motion.max = Math.max(0, document.documentElement.scrollHeight - motion.vh);
  };
  const onPointer = (e: PointerEvent) => {
    motion.px = e.clientX;
    motion.py = e.clientY;
    if (e.pointerType !== "touch") motion.pointerSeen = true;
  };

  syncMedia();
  onResize();
  motion.px = motion.vw / 2;
  motion.py = motion.vh / 2;
  motion.y = window.scrollY || 0;

  mqReduce.addEventListener("change", syncMedia);
  mqFine.addEventListener("change", syncMedia);
  window.addEventListener("resize", onResize, { passive: true });
  window.addEventListener("pointermove", onPointer, { passive: true });
  window.addEventListener("pointerdown", onPointer, { passive: true });
  // Document height changes without a window resize (fonts, images, form
  // states) — keep `max` honest.
  const ro = new ResizeObserver(onResize);
  ro.observe(document.documentElement);

  teardown = () => {
    mqReduce.removeEventListener("change", syncMedia);
    mqFine.removeEventListener("change", syncMedia);
    window.removeEventListener("resize", onResize);
    window.removeEventListener("pointermove", onPointer);
    window.removeEventListener("pointerdown", onPointer);
    ro.disconnect();
  };

  last = 0;
  raf = requestAnimationFrame(tick);
}

function stopIfIdle() {
  if (measurers.size || framers.size) return;
  if (raf) cancelAnimationFrame(raf);
  raf = 0;
  teardown?.();
  teardown = null;
}

/** Subscribe to the write phase. Returns an unsubscribe function. */
export function onFrame(fn: FrameFn): () => void {
  framers.add(fn);
  start();
  return () => {
    framers.delete(fn);
    stopIfIdle();
  };
}

/** Subscribe to the read phase (runs before every frame callback). */
export function onMeasure(fn: FrameFn): () => void {
  measurers.add(fn);
  start();
  return () => {
    measurers.delete(fn);
    stopIfIdle();
  };
}

/* ---------- small math helpers shared by the choreography ---------- */

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Frame-rate independent exponential approach. */
export const damp = (cur: number, target: number, lambda: number, dt: number) =>
  cur + (target - cur) * (1 - Math.exp(-lambda * dt));
/** 0 below a, 1 above b, smooth in between (also works with a > b). */
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
/** Linear 0..1 ramp of x through [a, b]. */
export const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a));
export const easeOutCubic = (t: number) => 1 - Math.pow(1 - t, 3);
