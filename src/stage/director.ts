import {
  clamp,
  damp,
  Glide,
  lerp,
  type MotionState,
  ramp,
  settle,
  smootherstep,
  smoothstep,
} from "@/lib/motion";
import { bus } from "./bus";
import { buildCuts, type CutName, LiveCut } from "./cuts";
import type { FormName } from "./shaders/scene";
import { FOCAL, rotation, type Shard, type Vec3, type View } from "./stage";

/** The stone's usual distance from the camera. */
const REST = -4;

/** Smooth, never-overshooting curve through hand-placed keyframes. */
function curve(points: [number, number][]) {
  const n = points.length;
  const slope = points.slice(1).map(([x, y], i) => (y - points[i][1]) / (x - points[i][0]));
  const m = points.map((_, i) => {
    if (i === 0) return slope[0];
    if (i === n - 1) return slope[n - 2];
    return slope[i - 1] * slope[i] <= 0
      ? 0
      : (2 * slope[i - 1] * slope[i]) / (slope[i - 1] + slope[i]);
  });
  return (x: number) => {
    if (x <= points[0][0]) return points[0][1];
    if (x >= points[n - 1][0]) return points[n - 1][1];
    let i = 0;
    while (x > points[i + 1][0]) i++;
    const h = points[i + 1][0] - points[i][0];
    const t = (x - points[i][0]) / h;
    const a = 2 * t ** 3 - 3 * t ** 2 + 1;
    const b = t ** 3 - 2 * t ** 2 + t;
    const c = -2 * t ** 3 + 3 * t ** 2;
    const d = t ** 3 - t ** 2;
    return a * points[i][1] + b * h * m[i] + c * points[i + 1][1] + d * h * m[i + 1];
  };
}

/**
 * The dive. Camera height above the girdle, in gem radii, against progress:
 * approach, slip through the table (0.3), sink past the pavilion, and out
 * through the culet (-0.8).
 */
const HEIGHT = curve([
  [0, 1],
  [0.16, 0.62],
  [0.32, 0.26],
  [0.44, 0.095],
  [0.52, 0.03],
  [0.575, -0.006],
  [0.7, -0.034],
  [0.8, -0.057],
  [0.88, -0.078],
  [0.94, -0.103],
  [1, -0.15],
]);
/** Dive progress at which the stone is behind us and only sky is left. */
const OUT = 0.992;

/** Where the stone is on screen, in px. */
type Pose = { x: number; y: number; r: number };
type Mood = {
  a: Vec3;
  b: Vec3;
  density: number;
  energy: number;
  fire: number;
  spin: number;
  pitch: number;
  roll: number;
  rays: number;
  light: number;
};
const DIALS = ["density", "energy", "fire", "spin", "pitch", "roll", "rays", "light"] as const;

/** The look of each stop on the journey. */
const MOODS = {
  hero: {
    a: [0.03, 0.12, 0.5],
    b: [0.15, 0.05, 0.42],
    density: 1.15,
    energy: 1.05,
    fire: 0.013,
    spin: 0.2,
    pitch: 0.5,
    roll: -0.2,
    rays: 0.85,
    light: 1,
  },
  about: {
    a: [0.035, 0.1, 0.46],
    b: [0.2, 0.06, 0.5],
    density: 1.25,
    energy: 1.05,
    fire: 0.018,
    spin: 0.24,
    pitch: 0.44,
    roll: -0.14,
    rays: 0.6,
    light: 1,
  },
  power: {
    a: [0.02, 0.16, 0.62],
    b: [0.06, 0.1, 0.6],
    density: 1.3,
    energy: 1.35,
    fire: 0.02,
    spin: 0.85,
    pitch: 0.12,
    roll: 0.17,
    rays: 1.2,
    light: 1.35,
  },
  features: {
    a: [0.02, 0.17, 0.5],
    b: [0.05, 0.14, 0.5],
    density: 1,
    energy: 1.25,
    fire: 0.05,
    spin: 0.3,
    pitch: 0.32,
    roll: 0.1,
    rays: 0.75,
    light: 1.05,
  },
  control: {
    a: [0.04, 0.08, 0.5],
    b: [0.13, 0.06, 0.55],
    density: 0.95,
    energy: 1.12,
    fire: 0.014,
    spin: 0.15,
    pitch: 0.66,
    roll: 0.08,
    rays: 0.65,
    light: 0.95,
  },
  orbit: {
    a: [0.03, 0.1, 0.52],
    b: [0.2, 0.05, 0.5],
    density: 1.35,
    energy: 1.12,
    fire: 0.024,
    spin: 0.35,
    pitch: 0.52,
    roll: -0.1,
    rays: 0.75,
    light: 1.1,
  },
  signal: {
    a: [0.02, 0.12, 0.55],
    b: [0.1, 0.06, 0.5],
    density: 1,
    energy: 1.25,
    fire: 0.018,
    spin: 0.4,
    pitch: 0.38,
    roll: 0,
    rays: 0.8,
    light: 1.25,
  },
  glass: {
    a: [0.03, 0.12, 0.56],
    b: [0.14, 0.05, 0.52],
    density: 1.1,
    energy: 1.35,
    fire: 0.03,
    spin: 0.34,
    pitch: 0.42,
    roll: -0.12,
    rays: 1,
    light: 1.3,
  },
  footer: {
    a: [0.03, 0.07, 0.4],
    b: [0.16, 0.04, 0.4],
    density: 1.05,
    energy: 1.35,
    fire: 0.02,
    spin: 0.5,
    pitch: 0.3,
    roll: 0,
    rays: 0.35,
    light: 0.9,
  },
} satisfies Record<string, Mood>;
type MoodName = keyof typeof MOODS;

const PILLARS: { mood: MoodName; cut: CutName; dust: FormName }[] = [
  { mood: "power", cut: "obelisk", dust: "helix" },
  { mood: "features", cut: "geode", dust: "lattice" },
  { mood: "control", cut: "step", dust: "rings" },
];

/** Where the previews hang around the stone: x, y, width, depth, ry, rx, rz. */
const SHARDS = [
  [-0.31, 0.27, 0.45, -0.55, 0.42, 0.1, 0.08],
  [0.31, 0.215, 0.37, -0.25, -0.5, 0.1, -0.06],
  [-0.32, -0.25, 0.37, -0.15, 0.5, -0.15, -0.07],
  [0.28, -0.3, 0.42, -0.45, -0.36, -0.12, 0.06],
] as const;

/** Elements the director watches. `gem*` are marks: "the stone goes here". */
const WATCH = {
  hero: "#hero",
  about: "#about",
  pillars: "#pillars",
  orbit: "#orbit",
  signal: "#newsletter",
  panels: "#signup",
  stage: "[data-stage]",
  pillarsPin: ".pillars-pin",
  orbitPin: ".orbit-pin",
  gemHero: '[data-gem="hero"]',
  gemAbout: '[data-gem="about"]',
  gemPillars: '[data-gem="pillars"]',
  gemOrbit: '[data-gem="orbit"]',
  gemSignal: '[data-gem="signal"]',
  gemGlass: '[data-gem="glass"]',
  gemFooter: '[data-gem="footer"]',
} as const;
type Watched = keyof typeof WATCH;

type Box = { top: number; left: number; w: number; h: number };
const NOWHERE: Box = { top: 1e5, left: 0, w: 0, h: 0 };

/** Progress of the dive, then how far we have arrived at each stop, 0..1. */
type Trip = {
  dive: number;
  inHero: boolean;
  about: number;
  pillars: number;
  orbit: number;
  signal: number;
  glass: number;
  footer: number;
};

/** One dust formation dissolving into the next, on its own clock. */
class Swarm {
  from: FormName = "shell";
  to: FormName = "shell";
  t = 1;
  private next: FormName | null = null;

  become(form: FormName) {
    if (form === this.to) {
      this.next = null;
    } else if (this.t >= 1) {
      this.from = this.to;
      this.to = form;
      this.t = 0;
    } else if (form === this.from) {
      [this.from, this.to] = [this.to, this.from];
      this.t = 1 - this.t;
      this.next = null;
    } else this.next = form;
  }
  update(dt: number, seconds: number) {
    if (settle.now) {
      if (this.next) this.to = this.next;
      this.next = null;
      this.from = this.to;
      this.t = 1;
      return;
    }
    // Hurry through a transition nobody is waiting for any more.
    this.t = Math.min(1, this.t + (dt / seconds) * (this.next ? 2.6 : 1));
    if (this.t >= 1 && this.next) {
      const next = this.next;
      this.next = null;
      this.become(next);
    }
  }
}

/**
 * Turns "how far has the visitor scrolled" into one continuous take.
 *
 * The page is a list of stops. Each stop has a mark for the stone (an
 * element with `data-gem`) and an arrival value from 0 to 1; the stone's
 * pose is folded through them in order. Nothing is keyed to time except
 * idle motion and the ceremonies (igniting, re-cutting, pulses), so
 * scrolling backwards plays everything in reverse.
 */
export class Director {
  readonly cuts = buildCuts();
  readonly cut = new LiveCut(this.cuts.rough);
  readonly view: View;

  private els = {} as Record<Watched, HTMLElement | null>;
  private box = {} as Record<Watched, Box>;
  private cards: HTMLElement[] = [];
  private cardBoxes: Box[] = [];

  private glides = {
    dive: new Glide(),
    about: new Glide(),
    pillars: new Glide(),
    orbit: new Glide(),
    signal: new Glide(),
    glass: new Glide(),
    footer: new Glide(),
  };
  private mood = structuredClone(MOODS.hero) as Mood;
  private swarm = new Swarm();
  /** The pillar on show, or the last one that was. */
  private pillar = PILLARS[0];
  /** Seconds since the stone was lit; -1 while the curtain is down. */
  private lit = -1;
  /** Seconds since the first frame after that. */
  private shown = 0;
  private flash = 0;
  private landed = false;

  private yaw = 0.6;
  private spun = 0;
  private kick = 0;
  private throwing = 0;
  private pull = { yaw: 0, lean: 0 };
  private lean = new Glide();

  private fly = 0;
  private travelled = 0;
  private warp = 0;
  private presence = [0, 0];
  private held = [0, 0];

  constructor() {
    const mat = () => new Float32Array(9);
    this.view = {
      vw: 1,
      vh: 1,
      time: 0,
      calm: false,
      pointer: [0, 0, 0],
      gem: {
        x: 0,
        y: 0,
        z: REST,
        scale: 0.7,
        rot: mat(),
        envRot: mat(),
        alpha: 0,
        energy: 1,
        fire: 0.016,
        key: [-0.3, 0.6, 0.74],
        keyGain: 1,
        portal: 0,
        light: 0,
      },
      nebula: { a: [0, 0, 0], b: [0, 0, 0], density: 0, x: 0, y: 0 },
      stars: { fly: 0, climb: 0, swayX: 0, swayY: 0, warp: 0, fall: 0, gain: 0 },
      dust: [],
      floor: -0.6,
      spin: 0,
      pulses: new Float32Array([99, 99, 99, 99]),
      plate: { etch: 0, erode: 0, opacity: 0, sheen: 0 },
      shards: SHARDS.map(
        (): Shard => ({
          center: [0, 0, -4],
          right: [1, 0, 0],
          up: [0, 1, 0],
          form: 0,
          focus: 0,
          cone: 0,
        }),
      ),
      orbit: { open: 0, spin: 0 },
      flare: { x: 0, y: 0, reach: 0.4, gain: 0, turn: 0 },
      glass: [],
      post: { bloom: 0.016, rays: 0.8, exposure: 1, aberration: 0.003, fade: 0 },
    };
  }

  attach() {
    for (const k of Object.keys(WATCH) as Watched[]) {
      this.els[k] = document.querySelector<HTMLElement>(WATCH[k]);
      this.box[k] = NOWHERE;
    }
    this.cards = Array.from(document.querySelectorAll<HTMLElement>("[data-glass]"));
  }

  measure() {
    const read = (el: HTMLElement | null): Box => {
      if (!el) return NOWHERE;
      const r = el.getBoundingClientRect();
      return { top: r.top, left: r.left, w: r.width, h: r.height };
    };
    for (const k in this.els) this.box[k as Watched] = read(this.els[k as Watched]);
    this.cardBoxes = this.cards.map(read);
  }

  /**
   * A mark on the page → where the stone should be, in px. With `home` it
   * waits there for the page to bring the mark up; with `frame` (whatever
   * the mark is pinned in) it stays put once that starts to leave, so the
   * stone is the one thing that never scrolls away between two stops.
   */
  private mark(name: Watched, home = Infinity, frame?: Watched): Pose {
    const b = this.box[name];
    const left = frame ? Math.min(0, this.box[frame].top) : 0;
    return {
      x: b.left + b.w / 2,
      y: Math.min(b.top + b.h / 2 - left, home * this.view.vh),
      r: Math.min(b.w, b.h) / 2,
    };
  }

  /** px on screen → world units at the stone's resting distance. */
  private get unit() {
    return -REST / FOCAL / this.view.vh;
  }

  update(m: MotionState): View {
    const v = this.view;
    v.vw = m.vw;
    v.vh = m.vh;
    v.calm = m.reduced;
    return m.reduced ? this.still(m) : this.live(m);
  }

  /** Is the stone currently under this point on screen? */
  hit(x: number, y: number) {
    const { gem, vw, vh } = this.view;
    if (gem.alpha < 0.5 || gem.z > -1.5) return false;
    const k = (FOCAL / -gem.z) * vh;
    const reach = Math.max(gem.scale * k * 1.05, 24);
    return Math.hypot(x - vw / 2 - gem.x * k, y - vh / 2 + gem.y * k) < reach;
  }

  /* ================================================================ live */

  private live(m: MotionState): View {
    const v = this.view;
    const { dt, vw, vh } = m;
    v.time += dt;
    v.pointer = [
      (m.px / vw - 0.5) * (vw / vh),
      0.5 - m.py / vh,
      m.fine ? smoothstep(0.02, 0.6, m.active) : 0,
    ];

    const trip = this.whereAreWe(m);
    this.pillar = PILLARS[bus.pillar] ?? this.pillar;
    this.ceremonies(m, trip);
    this.setMood(trip, dt);
    this.turn(m);
    this.moveStone(m, trip);
    this.chooseCut(trip, dt);
    this.arrangeDust(m, trip);
    this.hangPreviews(m, trip);
    this.sky(m, trip);
    this.flare(trip);
    this.glass(m);

    const o = this.box.orbit;
    v.orbit.open = trip.inHero
      ? 0
      : smootherstep(0.35, 1, trip.orbit) * (1 - smootherstep(0.15, 0.75, trip.signal));
    v.orbit.spin = v.time * 0.016 + clamp(-o.top / Math.max(1, o.h - vh)) * 0.16;

    const lit = Math.max(0, this.lit);
    const { dive, inHero } = trip;
    const rush = clamp(Math.abs(m.v) / vh / 5, 0, 1);
    const plunge = inHero ? Math.sin(Math.PI * ramp(0.3, 1, dive)) : 0;
    v.post.bloom = 0.016 + this.flash * 0.01;
    v.post.rays =
      this.mood.rays *
      smoothstep(0.8, 2.6, lit) *
      (inHero ? 1 - smoothstep(0.24, 0.46, dive) : ramp(0.1, 0.7, trip.about));
    v.post.aberration = 0.0026 + rush * 0.01 + plunge * 0.018 + this.flash * 0.01;
    v.post.fade = smoothstep(0, 0.7, this.shown);
    return v;
  }

  private whereAreWe({ vh, dt, max, y }: MotionState): Trip {
    const { box, glides: g } = this;
    // Screens left to the end, now and with the signup panels centred. The
    // stone holds still behind those until they have moved on.
    const left = (max - y) / vh;
    const { top, h } = box.panels;
    const atForm = left - (top - Math.max(72, (vh - h) / 2)) / vh;
    const near = (glide: Glide, top: number, from: number, to: number) =>
      glide.to(ramp(from, to, top / vh), 0.2, dt);
    const dive = g.dive.to(clamp(-box.hero.top / Math.max(1, box.hero.h - vh)), 0.16, dt);
    return {
      dive,
      inHero: dive < OUT,
      about: near(g.about, box.about.top, 1, 0.1),
      pillars: near(g.pillars, box.pillars.top, 0.95, 0.02),
      orbit: near(g.orbit, box.orbit.top, 0.95, 0.05),
      signal: near(g.signal, box.signal.top, 0.85, 0.08),
      glass: near(g.glass, box.panels.top, 0.7, 0.27),
      footer: g.footer.to(ramp(clamp(atForm - 0.07, 0.2, 0.66), 0.02, left), 0.14, dt),
    };
  }

  /** Things that happen on their own clock: lighting up, pulses, touchdown. */
  private ceremonies({ dt }: MotionState, { inHero, footer }: Trip) {
    const { cut, cuts, view: v } = this;
    if (bus.ignited && this.lit < 0) {
      this.lit = bus.brisk ? 9 : 0;
      this.kick = 4.5;
      if (this.lit > 0) cut.blend(cuts.brilliant, cuts.brilliant, 1);
      else if (inHero) cut.cutTo(cuts.brilliant, 1.9, 1);
    }
    if (this.lit >= 0) {
      this.lit += settle.now ? 9 : dt;
      this.shown += settle.now ? 9 : dt;
    }

    // The stone lands as the dot on the wordmark's i.
    if (!this.landed && footer > 0.985) {
      this.landed = true;
      if (!settle.now) bus.pulse(0.55);
    } else if (this.landed && footer < 0.9) this.landed = false;
    bus.landed = this.landed;

    for (const s of bus.queue.splice(0)) {
      v.pulses.copyWithin(1, 0, 3);
      v.pulses[0] = 0;
      this.flash = Math.max(this.flash, s);
      this.kick += 5 * s;
    }
    for (let i = 0; i < 4; i++) v.pulses[i] = Math.min(99, v.pulses[i] + dt);
    this.flash = damp(this.flash, 0, 3.2, dt);
  }

  private setMood(t: Trip, dt: number) {
    const name: MoodName =
      t.footer > 0.5
        ? "footer"
        : t.glass > 0.5
          ? "glass"
          : t.signal > 0.5
            ? "signal"
            : t.orbit > 0.5
              ? "orbit"
              : t.pillars > 0.5
                ? this.pillar.mood
                : t.inHero
                  ? "hero"
                  : "about";
    this.blendMood(MOODS[name] as Mood, 2.6, dt);
  }
  private blendMood(want: Mood, rate: number, dt: number) {
    const { mood } = this;
    for (const k of DIALS) mood[k] = damp(mood[k], want[k], rate, dt);
    for (let i = 0; i < 3; i++) {
      mood.a[i] = damp(mood.a[i], want.a[i], rate, dt);
      mood.b[i] = damp(mood.b[i], want.b[i], rate, dt);
    }
    this.view.nebula.a = mood.a;
    this.view.nebula.b = mood.b;
  }

  /** Spin: idle, from scrolling, and from being grabbed and thrown. */
  private turn({ dt, v, vh }: MotionState) {
    // In the hand it goes exactly where the hand goes, spread over a few
    // frames: pointers often report slower than the display draws.
    const { pull } = this;
    pull.yaw += (bus.drag / vh) * 5.2;
    pull.lean += (bus.tip / vh) * 3.4;
    bus.drag = bus.tip = 0;
    const share = settle.now ? 1 : 1 - Math.exp(-dt * 24);
    let turn = pull.yaw * share;
    const tip = pull.lean * share;
    pull.yaw -= turn;
    pull.lean -= tip;

    this.kick = damp(this.kick, 0, 2, dt);
    if (bus.dragging) {
      // Remember how fast it was going, for the moment it is let go.
      this.throwing = damp(this.throwing, (turn / dt) * 1.25, 11, dt);
      this.lean.value = clamp(this.lean.value + tip, -0.85, 0.85);
      this.lean.velocity = 0;
    } else {
      this.throwing = damp(this.throwing, 0, 1.4, dt);
      this.lean.to(0, 0.75, dt);
      turn += (this.mood.spin + this.kick + clamp(v / vh, -3, 3) * 0.32 + this.throwing) * dt;
    }
    this.yaw += turn;
    this.spun += turn;
  }

  private moveStone(m: MotionState, trip: Trip) {
    const { vw, vh } = m;
    const { view: v, mood, unit } = this;
    const { inHero, dive: p } = trip;
    const lit = Math.max(0, this.lit);
    const g = v.gem;

    let pose: Pose;
    let z = REST;
    let pitch = mood.pitch + m.sy * 0.13 + this.lean.value;
    let roll = mood.roll + m.sx * 0.1;
    let yaw = this.yaw;
    let culet: number | null = null;
    g.portal = 0;
    g.alpha = 1;

    if (inHero) {
      const at = this.mark("gemHero");
      const centre = smootherstep(0, 0.42, p);
      const sway = 1 - ramp(0, 0.2, p);
      pose = {
        x: lerp(at.x + m.sx * vh * 0.014 * sway, vw / 2, centre),
        y: lerp(at.y - m.sy * vh * 0.01 * sway, vh / 2, centre),
        r: at.r,
      };
      const scale = Math.max(at.r * unit, 1e-3);
      const h = HEIGHT(p);
      z = h > 0 ? lerp(-0.3 * scale, REST, h) : -(0.3 + h * 5.2) * scale;
      const tip = smootherstep(0.02, 0.46, p);
      pitch = lerp(pitch, Math.PI / 2, tip);
      roll = lerp(roll, 0, tip);
      yaw += smootherstep(0.05, 1, p) * 2.4;
      // The culet turns to open sky, and its facet rises to meet us.
      g.portal = smoothstep(0.72, 0.84, p);
      culet = lerp(this.cuts.brilliant.bottom, 0.62, smootherstep(0.76, 1, p));
      g.alpha = 1 - ramp(0.975, OUT, p);
    } else {
      pose = this.journey(trip);
      pose.y += Math.sin(v.time * 0.8) * vh * 0.006 * (1 - trip.footer);
      g.alpha = ramp(0, 0.1, trip.about);
    }

    const depth = clamp(z / REST, 0, 1);
    g.x = (pose.x - vw / 2) * unit * depth;
    g.y = -(pose.y - vh / 2) * unit * depth;
    g.z = z;
    g.scale = Math.max(pose.r * unit, 1e-4);

    // Coming to life: the rough stone swells out of a spark, then is cut.
    if (inHero) g.scale *= 0.62 + 0.38 * smootherstep(0.1, 2.1, lit);
    g.alpha *= smoothstep(0.12, 0.9, lit);
    g.energy = mood.energy * (0.12 + 0.88 * smoothstep(0.3, 1.9, lit)) * (1 + this.flash * 1.1);
    g.fire = mood.fire;
    g.light = mood.light * smoothstep(0.4, 2, lit) * (1 + this.flash * 1.6);
    if (inHero) {
      g.energy *= 1 + 0.35 * smoothstep(0.4, 0.62, p);
      g.fire = lerp(mood.fire, 0.0045, smoothstep(0.12, 0.42, p));
      g.light *= 1 - smoothstep(0.2, 0.5, p);
    }
    rotation(g.rot, yaw, pitch, roll);
    rotation(g.envRot, v.time * 0.018 + m.sx * 0.22, m.sy * -0.12, 0);
    const kx = -0.25 + m.sx * 0.95;
    const ky = 0.42 + m.sy * 0.75;
    const kl = Math.hypot(kx, ky, 0.72);
    g.key = [kx / kl, ky / kl, 0.72 / kl];
    g.keyGain = (m.fine ? 0.55 + 0.75 * m.active : 0.7) * smoothstep(0.8, 2.2, lit);

    this.culet = p > 0.6 ? culet : null;
  }
  private culet: number | null = null;

  /** After the dive: fold the stone's pose through the stops, in order. */
  private journey(t: Trip): Pose {
    const { vw, vh } = this.view;
    let pose: Pose = { x: vw / 2, y: vh * 0.47, r: Math.min(vw, vh) * 0.035 };
    const hop = (to: Pose, a: number, dip = 0, swell = 0.16) => {
      if (a <= 0) return;
      const e = smootherstep(0, 1, a);
      const arc = Math.sin(Math.PI * e);
      pose = {
        x: lerp(pose.x, to.x, e),
        y: lerp(pose.y, to.y, e) - arc * dip * vh,
        r: lerp(pose.r, to.r, e) * (1 + arc * swell),
      };
    };
    hop(this.mark("gemAbout", 0.5, "stage"), t.about);
    hop(this.mark("gemPillars", 0.5, "pillarsPin"), t.pillars, 0.03);
    hop(this.mark("gemOrbit", 0.5, "orbitPin"), t.orbit, 0.02);
    hop(this.mark("gemSignal", 0.36, "signal"), t.signal, 0.03);
    // Down behind the words and the glass: draw back a little on the way.
    hop(this.mark("gemGlass"), t.glass, 0, -0.42);
    if (t.footer > 0) {
      // Let go, and fall. Gravity: slow to start, fast to land.
      const foot = this.mark("gemFooter");
      const drop = Math.pow(t.footer, 2.1);
      const across = smootherstep(0, 0.9, t.footer);
      pose = {
        x: lerp(pose.x, foot.x, across),
        y: lerp(pose.y, foot.y, drop),
        r: lerp(pose.r, foot.r, smoothstep(0.05, 0.95, t.footer)),
      };
    }
    return pose;
  }

  private chooseCut(t: Trip, dt: number) {
    const { cut, cuts } = this;
    if (t.inHero) {
      if (cut.target !== cuts.brilliant) cut.blend(cuts.brilliant, cuts.brilliant, 1);
    } else if (t.about < 0.999 && t.pillars <= 0) {
      // On the way to the second stop, scrolling is what cuts the stone.
      cut.blend(cuts.rough, cuts.brilliant, smoothstep(0.22, 0.96, t.about));
    } else {
      const target: CutName =
        t.footer > 0.12
          ? "geode"
          : t.orbit > 0.42 || t.signal > 0
            ? "brilliant"
            : t.pillars > 0.5
              ? this.pillar.cut
              : "brilliant";
      if (settle.now) cut.blend(cuts[target], cuts[target], 1);
      else cut.cutTo(cuts[target], 1.25, 0.8);
    }
    cut.update(dt);
    if (this.culet !== null) cut.bottom = this.culet;
    else if (t.inHero && !cut.moving) cut.bottom = cuts.brilliant.bottom;
  }

  private arrangeDust(m: MotionState, t: Trip) {
    const { view: v, swarm } = this;
    const lit = Math.max(0, this.lit);
    const p = t.dive;
    v.plate.etch = smootherstep(1.15, 2.75, lit);
    v.plate.erode = ramp(0.012, 0.3, p);
    v.plate.opacity = p > 0.4 ? 0 : 1;
    v.plate.sheen = ((v.time * 0.09) % 1.9) - 0.4 + m.sx * 0.1;

    swarm.become(
      t.footer > 0.3
        ? "settle"
        : t.signal > 0.35
          ? "ocean"
          : t.orbit > 0.45
            ? "drift"
            : t.pillars > 0.5
              ? this.pillar.dust
              : "drift",
    );
    swarm.update(m.dt, 1.7);

    v.dust.length = 0;
    if (t.inHero) {
      // Two shares: one becomes the headline's ashes, the other the disc.
      if (p > 0.004 && p < 0.5)
        v.dust.push({ a: "text", b: "core", mix: 0, from: 0, share: 0.62, gain: 1.15 });
      const gather = smootherstep(0.6, 3.1, lit);
      const swallowed = smoothstep(0.2, 0.56, p);
      const rest = { from: 0.62, share: 0.38 };
      if (gather < 1)
        v.dust.push({
          a: "shell",
          b: "halo",
          mix: gather,
          ...rest,
          gain: 1.4 * smoothstep(0.5, 2.4, lit),
        });
      else if (swallowed < 1)
        v.dust.push({ a: "halo", b: "core", mix: swallowed, ...rest, gain: 1.4 });
    } else if (t.about < 0.999 && t.pillars <= 0) {
      v.dust.push({
        a: "shell",
        b: "drift",
        mix: t.about,
        from: 0,
        share: 1,
        gain: ramp(0, 0.3, t.about),
      });
    } else {
      const gain = swarm.to === "ocean" ? 1.5 : 1.1;
      v.dust.push({ a: swarm.from, b: swarm.to, mix: swarm.t, from: 0, share: 1, gain });
    }
    v.floor = lerp(-0.62, -0.2, smootherstep(0.2, 1, t.signal)) - t.footer * 0.3;
    v.spin = this.spun;
  }

  private hangPreviews(m: MotionState, t: Trip) {
    const { view: v } = this;
    const g = v.gem;
    const span = Math.min(this.box.stage.w, this.box.stage.h * 0.98) * this.unit;
    const out = t.inHero ? 0 : ramp(0.5, 1, t.about) * (1 - ramp(0.02, 0.5, t.pillars));
    const beat = v.time / 3.4;
    const near: number[] = v.shards.map((s) => {
      if (out <= 0 || !v.pointer[2]) return 0;
      const k = FOCAL / -s.center[2];
      const d = Math.hypot(s.center[0] * k - v.pointer[0], s.center[1] * k - v.pointer[1]);
      return (1 - smoothstep(0.1, 0.2, d)) * v.pointer[2];
    });
    const noticed = Math.max(...near);

    SHARDS.forEach(([x, y, w, dz, ry, rx, rz], i) => {
      const s = v.shards[i];
      const e = smootherstep(i * 0.09, 0.66 + i * 0.09, out);
      s.form = e;
      if (e <= 0) return;
      const turn = v.time * (0.42 + i * 0.05) + i * 1.7;
      const parallax = 1 - dz * 0.6;
      const k = (g.z + dz) / g.z;
      s.center = [
        (g.x + (x * span * e + m.sx * 0.05 * parallax + Math.sin(turn) * 0.012)) * k,
        (g.y + (y * span * e + m.sy * 0.04 * parallax + Math.cos(turn * 0.9) * 0.018)) * k,
        g.z + dz,
      ];
      rotation(TMP, ry + m.sx * 0.12, rx - m.sy * 0.1, rz + Math.sin(turn * 0.7) * 0.012);
      // Attention wanders from one to the next, unless the pointer picks one.
      const wander = 1 - smoothstep(0.38, 0.62, Math.abs(((beat - i + 6) % 4) - 2));
      s.focus = damp(s.focus, Math.max(near[i], wander * (1 - noticed * 0.85)), 4.5, m.dt);
      const hw = (w * span * k * (0.35 + 0.65 * e) * (1 + 0.05 * s.focus)) / 2;
      const hh = hw * 0.75;
      s.right = [TMP[0] * hw, TMP[1] * hw, TMP[2] * hw];
      s.up = [TMP[3] * hh, TMP[4] * hh, TMP[5] * hh];
      s.cone = (0.045 + 0.13 * s.focus) * e;
    });
  }

  private sky({ dt, vh, sx, sy, y, v: speed }: MotionState, { inHero, dive: p, about }: Trip) {
    const { view: v } = this;
    const lit = Math.max(0, this.lit);
    // Out of the culet and into hyperspace, then ease off towards the star.
    const travelled = inHero
      ? smootherstep(0.58, 1, p) * 1.25
      : 1.25 + smootherstep(0, 0.9, about) * 0.55;
    const hurry = 0.42 * (inHero ? smoothstep(0.62, 0.8, p) : 1 - smootherstep(0, 0.6, about));
    this.fly += dt * (0.0035 + hurry);
    const pace = Math.abs(travelled - this.travelled) / Math.max(dt, 0.004) + hurry;
    this.travelled = travelled;
    this.warp = damp(this.warp, clamp(pace * 0.16, 0, 0.26), 9, dt);
    v.stars.fly = this.fly + travelled;
    v.stars.climb = (y / vh) * 0.3;
    v.stars.swayX = -sx;
    v.stars.swayY = -sy;
    v.stars.warp = this.warp;
    v.stars.fall = clamp((speed / vh) * 0.0032, -0.022, 0.022);
    v.stars.gain = smoothstep(0.2, 1.6, lit) * (1 + this.warp * 22);
    v.nebula.density = this.mood.density * smoothstep(0.5, 3, lit) * (1 + this.warp * 5);
    v.nebula.x = sx * 0.02;
    v.nebula.y = (y / vh) * -0.16 + sy * 0.015;
  }

  /** At most one lens flare at a time: whichever moment is strongest. */
  private flare({ inHero, dive, about, signal, glass }: Trip) {
    const { view: v } = this;
    const lit = Math.max(0, this.lit);
    const f = v.flare;
    const persp = FOCAL / Math.max(-v.gem.z, 0.2);
    const r = v.gem.scale * persp;
    f.x = v.gem.x * persp;
    f.y = v.gem.y * persp;
    f.turn = 0.12 + Math.sin(v.time * 0.21) * 0.1;

    // The first spark, before there is a stone.
    const spark = inHero ? smoothstep(0, 0.25, lit) * Math.exp(-Math.max(0, lit - 0.32) * 2.3) : 0;
    // The star at the end of the tunnel, which turns out to be the stone.
    const star = inHero ? smoothstep(0.78, 0.985, dive) : 1 - smoothstep(0.03, 0.46, about);
    // Beacon: a slow, steady glint above the signup.
    const beacon = smoothstep(0.7, 1, signal) * (1 - smoothstep(0, 0.4, glass));
    const glint = beacon * (0.1 + 0.07 * Math.sin(v.time * 1.3) * Math.sin(v.time * 0.7 + 1));
    const dot = this.landed ? 0.1 + 0.05 * Math.sin(v.time * 1.7) : 0;

    const options: [gain: number, reach: number][] = [
      [spark * 1.5, 0.62],
      [star * 0.95, 0.24 + 0.34 * star],
      [this.flash * 0.85, 0.24 + r * 2.2],
      [glint, 0.4],
      [dot, 0.2],
    ];
    [f.gain, f.reach] = options.reduce((a, b) => (b[0] > a[0] ? b : a));
    if (star * 0.95 === f.gain && inHero) {
      f.x = 0;
      f.y = 0.03;
    }
  }

  /** With a mouse, the two panels are glass the stage renders itself. */
  private glass({ vw, vh, dt, fine }: MotionState) {
    const { view: v } = this;
    v.glass.length = 0;
    if (!fine) return;
    this.cardBoxes.forEach((b, i) => {
      const shown = Number(this.cards[i].dataset.shown ?? 0);
      const held = Number(this.cards[i].contains(document.activeElement));
      this.presence[i] = damp(this.presence[i], shown, 3.4, dt);
      this.held[i] = damp(this.held[i], held, 5, dt);
      if (b.top > vh * 1.1 || b.top + b.h < -vh * 0.1 || this.presence[i] < 0.002) return;
      v.glass[i] = {
        x: (b.left + b.w / 2 - vw / 2) / vh,
        y: (vh / 2 - b.top - b.h / 2) / vh,
        hw: b.w / 2 / vh,
        hh: b.h / 2 / vh,
        radius: 28 / vh,
        presence: this.presence[i],
        focus: this.held[i],
        hue: i,
      };
    });
  }

  /* =============================================================== still */

  /**
   * Reduced motion: a still life. The stone sits exactly on the nearest mark
   * and scrolls with the page like a photograph would; nothing turns, drifts
   * or flies by itself.
   */
  private still(m: MotionState): View {
    const { vw, vh } = m;
    const { view: v, box, unit } = this;
    const stops: [Watched, MoodName, FormName][] = [
      ["gemHero", "hero", "halo"],
      ["gemAbout", "about", "drift"],
      ["gemSignal", "signal", "halo"],
      ["gemFooter", "footer", "halo"],
    ];
    const away = (k: Watched) => Math.abs(box[k].top + box[k].h / 2 - vh / 2) / vh;
    const [at, mood, form] = stops
      .filter(([k]) => box[k].h > 0)
      .reduce((a, b) => (away(b[0]) < away(a[0]) ? b : a), stops[0]);
    const on = Number(bus.ignited);
    const shown = on * (1 - smoothstep(0.44, 0.62, away(at)));
    const pose = this.mark(at);
    const g = v.gem;

    v.time = 14;
    v.pointer = [0, 0, 0];
    this.blendMood(MOODS[mood] as Mood, 1e9, 1);
    const shape = mood === "footer" ? this.cuts.geode : this.cuts.brilliant;
    this.cut.blend(shape, shape, 1);
    g.x = (pose.x - vw / 2) * unit;
    g.y = -(pose.y - vh / 2) * unit;
    g.z = REST;
    g.scale = Math.max(pose.r * unit, 1e-4);
    g.alpha = shown;
    g.energy = this.mood.energy;
    g.fire = this.mood.fire;
    g.light = this.mood.light * shown;
    g.key = [-0.29, 0.48, 0.83];
    g.keyGain = 0.7;
    g.portal = 0;
    rotation(g.rot, 0.6, this.mood.pitch, this.mood.roll);
    rotation(g.envRot, 0.25, 0, 0);

    v.dust.length = 0;
    if (mood !== "footer")
      v.dust.push({ a: form, b: form, mix: 0, from: 0, share: 0.4, gain: shown });
    v.spin = 0;
    v.plate.opacity = 0;
    v.orbit.open = 0;
    v.flare.gain = 0;
    v.glass.length = 0;
    Object.assign(v.stars, { fly: 0, climb: 0, swayX: 0, swayY: 0, warp: 0, fall: 0, gain: on });
    Object.assign(v.nebula, { density: this.mood.density * on, x: 0, y: 0 });
    Object.assign(v.post, { rays: this.mood.rays * shown, aberration: 0, fade: 1 });

    const span = Math.min(box.stage.w, box.stage.h * 0.98) * unit;
    SHARDS.forEach(([x, y, w, dz, ry, rx, rz], i) => {
      const s = v.shards[i];
      s.form = at === "gemAbout" ? shown : 0;
      const k = (g.z + dz) / g.z;
      const hw = (w * span * k) / 2;
      const hh = hw * 0.75;
      s.center = [(g.x + x * span) * k, (g.y + y * span) * k, g.z + dz];
      rotation(TMP, ry, rx, rz);
      s.right = [TMP[0] * hw, TMP[1] * hw, TMP[2] * hw];
      s.up = [TMP[3] * hh, TMP[4] * hh, TMP[5] * hh];
      s.focus = 0.5;
      s.cone = 0.06 * s.form;
    });
    return v;
  }
}

const TMP = new Float32Array(9);
