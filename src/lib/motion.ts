/**
 * Motion engine: one requestAnimationFrame loop for the whole page, and the
 * scroll physics.
 *
 * Every frame runs in three steps: move the scroll position, let subscribers
 * *measure* (DOM reads only), then let them *draw* (writes only). Keeping
 * reads and writes apart means the browser never has to recompute layout
 * mid-frame.
 *
 * Wheel scrolling gets inertia, so the camera glides instead of stepping.
 * Everything else stays native: touch, keyboard, scrollbar, find-in-page.
 * Nothing touches `window` at import time, so this is safe to server-render.
 */

export type MotionState = {
  /** Scroll position in px, and its smoothed velocity in px/s. */
  y: number;
  v: number;
  /** The stage's size in CSS px (not the window's; see `size`). */
  vw: number;
  vh: number;
  /** Furthest scroll position. */
  max: number;
  /** Raw pointer in CSS px. */
  px: number;
  py: number;
  /** Smoothed pointer, -1..1, +y up. */
  sx: number;
  sy: number;
  /** 0..1: rises while the pointer moves, settles when it rests. */
  active: number;
  /** Seconds since start, and since the last frame (capped after a stall). */
  t: number;
  dt: number;
  /** The same, uncapped: what really happened. */
  gap: number;
  /** prefers-reduced-motion */
  reduced: boolean;
  /** A mouse or trackpad (as opposed to touch only). */
  fine: boolean;
};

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
  active: 0,
  t: 0,
  dt: 0.016,
  gap: 0.016,
  reduced: false,
  fine: true,
};

/* ------------------------------------------------------------------ math */

export const clamp = (x: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
/** Linear 0..1 ramp of x through [a, b] (b may be below a). */
export const ramp = (a: number, b: number, x: number) => clamp((x - a) / (b - a));
/** Eased 0..1 ramp. */
export const smoothstep = (a: number, b: number, x: number) => {
  const t = ramp(a, b, x);
  return t * t * (3 - 2 * t);
};
/** Gentler start and landing than smoothstep; for long camera moves. */
export const smootherstep = (a: number, b: number, x: number) => {
  const t = ramp(a, b, x);
  return t * t * t * (t * (t * 6 - 15) + 10);
};
/** Frame-rate independent approach. */
export const damp = (cur: number, target: number, rate: number, dt: number) =>
  settle.now ? target : cur + (target - cur) * (1 - Math.exp(-rate * dt));

/** Development hook: jump every animated value straight to its target. */
export const settle = { now: false };

/**
 * A critically damped spring: accelerates, then lands without overshoot.
 * Exponential easing starts with a jerk; this does not.
 */
export class Glide {
  velocity = 0;
  constructor(public value = 0) {}
  to(target: number, seconds: number, dt: number) {
    if (settle.now) {
      this.velocity = 0;
      return (this.value = target);
    }
    const w = 2 / Math.max(seconds, 1e-3);
    const x = w * dt;
    const decay = 1 / (1 + x + 0.48 * x * x + 0.235 * x * x * x);
    const d = this.value - target;
    const temp = (this.velocity + w * d) * dt;
    this.velocity = (this.velocity - w * temp) * decay;
    this.value = target + (d + temp) * decay;
    return this.value;
  }
}

/* ---------------------------------------------------------------- scroll */

const scroll = {
  /** Where we are heading, and where we are (sub-pixel). */
  goal: 0,
  at: 0,
  gliding: false,
  /** Notched wheels need more smoothing than trackpads, which bring their own. */
  rate: 9,
  written: -1,
  flight: null as null | {
    from: number;
    to: number;
    t: number;
    seconds: number;
    done?: () => void;
  },
};

const put = (y: number) => {
  scroll.written = y;
  window.scrollTo({ top: y, behavior: "instant" });
};

const stopScroll = () => {
  scroll.gliding = false;
  scroll.flight = null;
  scroll.at = scroll.goal = window.scrollY;
};

function scrollableInside(target: EventTarget | null) {
  let el = target instanceof Element ? target : null;
  while (el && el !== document.body && el !== document.documentElement) {
    if (el.scrollHeight > el.clientHeight + 1) {
      const o = getComputedStyle(el).overflowY;
      if (o === "auto" || o === "scroll") return true;
    }
    el = el.parentElement;
  }
  return false;
}

function onWheel(e: WheelEvent) {
  if (motion.reduced || !motion.fine) return;
  // Pinch-zoom, sideways swipes and nested scrollers are none of our business.
  if (e.defaultPrevented || e.ctrlKey || e.metaKey) return;
  if (Math.abs(e.deltaX) > Math.abs(e.deltaY) || scrollableInside(e.target)) return;
  const unit = e.deltaMode === 1 ? 34 : e.deltaMode === 2 ? motion.vh * 0.9 : 1;
  const delta = clamp(e.deltaY * unit, -480, 480);
  e.preventDefault();
  if (!scroll.gliding) scroll.at = scroll.goal = window.scrollY;
  scroll.flight = null;
  scroll.gliding = true;
  scroll.rate = Math.abs(delta) >= 60 ? 7.5 : 15;
  scroll.goal = clamp(scroll.goal + delta, 0, motion.max);
}

function onNativeScroll() {
  // Someone else moved the page (keys, scrollbar, touch): yield to them.
  if ((scroll.gliding || scroll.flight) && Math.abs(window.scrollY - scroll.written) > 4)
    stopScroll();
}

const flightEase = (t: number) => (t < 0.5 ? 8 * t ** 4 : 1 - Math.pow(-2 * t + 2, 4) / 2);

function stepScroll(dt: number) {
  const f = scroll.flight;
  if (f) {
    f.t = Math.min(1, f.t + dt / f.seconds);
    put(lerp(f.from, f.to, flightEase(f.t)));
    if (f.t >= 1) {
      stopScroll();
      f.done?.();
    }
  } else if (scroll.gliding) {
    scroll.goal = clamp(scroll.goal, 0, motion.max);
    scroll.at += (scroll.goal - scroll.at) * (1 - Math.exp(-scroll.rate * dt));
    if (Math.abs(scroll.goal - scroll.at) < 0.35) scroll.at = scroll.goal;
    put(scroll.at);
    if (scroll.at === scroll.goal) scroll.gliding = false;
  }
}

/** Fly the page to a position. Any user input takes over immediately. */
export function flyTo(y: number, done?: () => void) {
  const to = clamp(y, 0, motion.max);
  if (motion.reduced || !raf) {
    window.scrollTo({ top: to, behavior: "instant" });
    done?.();
    return;
  }
  const from = window.scrollY;
  const screens = Math.abs(to - from) / motion.vh;
  scroll.gliding = false;
  scroll.flight = { from, to, t: 0, seconds: clamp(0.9 + screens * 0.24, 1, 3.4), done };
}

/* ------------------------------------------------------------------ loop */

type FrameFn = (m: MotionState) => void;
const measurers = new Set<FrameFn>();
const framers = new Set<FrameFn>();
let raf = 0;
let last = 0;
let teardown: (() => void) | null = null;
let pointerSeen = false;

function tick(now: number) {
  raf = requestAnimationFrame(tick);
  motion.gap = last ? (now - last) / 1000 : 0.016;
  const dt = clamp(motion.gap, 0.001, 0.05);
  last = now;
  motion.dt = dt;
  motion.t += dt;

  stepScroll(dt);
  const y = Math.max(0, window.scrollY || 0);
  motion.v += ((y - motion.y) / dt - motion.v) * (1 - Math.exp(-dt * 11));
  if (Math.abs(motion.v) < 0.5) motion.v = 0;
  motion.y = y;

  const k = 1 - Math.exp(-dt * 7);
  // (Clamped: after the window shrinks, the last known spot can be outside.)
  motion.sx += (clamp((motion.px / motion.vw) * 2 - 1, -1, 1) - motion.sx) * k;
  motion.sy += (clamp(1 - (motion.py / motion.vh) * 2, -1, 1) - motion.sy) * k;
  motion.active *= Math.exp(-dt * 0.55);

  for (const fn of measurers) fn(motion);
  for (const fn of framers) fn(motion);
}

function start() {
  if (raf || typeof window === "undefined") return;
  const reduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const fine = window.matchMedia("(pointer: fine)");
  const media = () => {
    motion.reduced = reduce.matches;
    motion.fine = fine.matches;
  };
  const size = () => {
    const root = document.documentElement;
    // A classic scrollbar sits beside the stage, not on top of it.
    motion.vw = root.clientWidth || 1;
    // The stage spans the tallest the viewport can get, so a phone's address
    // bar sliding away never rescales the scene.
    motion.vh = document.getElementById("stage")?.clientHeight || window.innerHeight || 1;
    motion.max = Math.max(0, root.scrollHeight - window.innerHeight);
    if (pointerSeen) return;
    motion.px = motion.vw / 2;
    motion.py = motion.vh / 2;
  };
  const pointer = (e: PointerEvent) => {
    if (!pointerSeen) {
      // Start from where the pointer really is, not from mid-screen.
      pointerSeen = true;
      motion.sx = (e.clientX / motion.vw) * 2 - 1;
      motion.sy = 1 - (e.clientY / motion.vh) * 2;
    }
    motion.px = e.clientX;
    motion.py = e.clientY;
    if (e.pointerType !== "touch") motion.active = 1;
  };
  // On a phone, tilting it moves the light. "Level" is however it is being
  // held, and drifts along slowly. (iOS asks for permission first; not worth
  // a prompt, so there this simply never fires.)
  const level = { x: 0, y: 0, seen: false };
  const tilt = (e: DeviceOrientationEvent) => {
    if (motion.fine || motion.reduced || e.beta === null || e.gamma === null) return;
    const turned = window.screen.orientation?.angle ?? 0;
    const x = turned === 90 ? e.beta : turned === 270 ? -e.beta : e.gamma;
    const y = turned === 90 ? -e.gamma : turned === 270 ? e.gamma : e.beta;
    if (!level.seen) Object.assign(level, { x, y, seen: true });
    level.x += (x - level.x) * 0.006;
    level.y += (y - level.y) * 0.006;
    motion.px = motion.vw * (0.5 + 0.5 * clamp((x - level.x) / 16, -1, 1));
    motion.py = motion.vh * (0.5 + 0.5 * clamp((y - level.y) / 16, -1, 1));
  };
  const interrupt = (e: Event) => {
    if (scroll.flight && !(e as KeyboardEvent).repeat) stopScroll();
  };
  media();
  size();
  motion.y = window.scrollY || 0;

  reduce.addEventListener("change", media);
  fine.addEventListener("change", media);
  window.addEventListener("resize", size, { passive: true });
  window.addEventListener("pointermove", pointer, { passive: true });
  window.addEventListener("pointerdown", pointer, { passive: true });
  window.addEventListener("wheel", onWheel, { passive: false });
  window.addEventListener("scroll", onNativeScroll, { passive: true });
  window.addEventListener("touchstart", interrupt, { passive: true });
  window.addEventListener("keydown", interrupt);
  window.addEventListener("deviceorientation", tilt, { passive: true });
  const ro = new ResizeObserver(size);
  ro.observe(document.documentElement);

  teardown = () => {
    reduce.removeEventListener("change", media);
    fine.removeEventListener("change", media);
    window.removeEventListener("resize", size);
    window.removeEventListener("pointermove", pointer);
    window.removeEventListener("pointerdown", pointer);
    window.removeEventListener("wheel", onWheel);
    window.removeEventListener("scroll", onNativeScroll);
    window.removeEventListener("touchstart", interrupt);
    window.removeEventListener("keydown", interrupt);
    window.removeEventListener("deviceorientation", tilt);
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

const subscribe = (set: Set<FrameFn>) => (fn: FrameFn) => {
  set.add(fn);
  start();
  return () => {
    set.delete(fn);
    stopIfIdle();
  };
};

/** Read phase: DOM measurements only. */
export const onMeasure = subscribe(measurers);
/** Write phase. */
export const onFrame = subscribe(framers);
