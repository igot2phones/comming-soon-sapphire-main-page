/**
 * Gem cuts, and how one turns into another.
 *
 * A cut is a convex solid described purely by planes `dot(n, p) <= d`
 * (girdle radius about 1, Y up). Nothing here is a mesh: the shader
 * intersects rays with the planes directly, so a stone can be *re-cut live*
 * just by sliding and tilting planes — any in-between state is still a
 * perfectly valid, sharp-edged gem.
 *
 * Every cut has two-fold symmetry around Y, so planes are stored as pairs:
 * (a, b, c) stands for itself and (-a, b, -c). The shader tests both with
 * one set of dot products. Table and culet are separate (`top`, `bottom`).
 */

export const PAIRS = 32;
/** Planes parked this far out never touch the stone. */
const PARKED = 2.6;
const RAD = Math.PI / 180;

export type Cut = {
  /** PAIRS × (nx, ny, nz, d) */
  pairs: Float32Array;
  top: number;
  bottom: number;
  /** Radius of a sphere that contains the solid. */
  bound: number;
};

type Plane = [number, number, number, number];

/**
 * `count` facets around Y (count must be even; the second half are the
 * implied partners), tilted `angle` degrees away from horizontal and
 * passing through radius `r` at height `y`.
 */
function ring(count: number, phase: number, angle: number, r: number, y: number, up = true) {
  const s = Math.sin(angle * RAD);
  const c = Math.cos(angle * RAD) * (up ? 1 : -1);
  return Array.from({ length: count / 2 }, (_, k): Plane => {
    const a = phase + (k * 2 * Math.PI) / count;
    return [s * Math.cos(a), c, s * Math.sin(a), s * r + c * y];
  });
}

/** Squash a solid: planes transform by the inverse, then renormalize. */
function stretch(planes: Plane[], sx: number, sz: number) {
  return planes.map(([x, y, z, d]): Plane => {
    const nx = x / sx;
    const nz = z / sz;
    const l = Math.hypot(nx, y, nz);
    return [nx / l, y / l, nz / l, d / l];
  });
}

const shrink = (k: number, planes: Plane[]) =>
  planes.map(([x, y, z, d]): Plane => [x, y, z, d * k]);

function solid(planes: Plane[], top: number, bottom: number, bound: number): Cut {
  if (planes.length > PAIRS) throw new Error(`cut has ${planes.length} pairs, max ${PAIRS}`);
  const pairs = new Float32Array(PAIRS * 4);
  for (let i = 0; i < PAIRS; i++) pairs.set(planes[i] ?? [0, 1, 0, PARKED], i * 4);
  return { pairs, top, bottom, bound };
}

const P8 = Math.PI / 8;
const P16 = Math.PI / 16;

/** The hero: an oval brilliant, slightly deep the way sapphires are cut. */
const brilliant = () => {
  const slope = Math.tan(42.2 * RAD);
  return solid(
    stretch(
      [
        ...ring(8, 0, 35, 1, 0),
        ...ring(8, P8, 21, 0.55, 0.3),
        ...ring(16, P16, 42.5, 1, 0),
        ...ring(8, 0, 42.2, 1, 0, false),
        ...ring(16, P16, 44.6, 1, 0, false),
        ...ring(8, P8, 33, 0.24, -(1 - 0.24) * slope, false),
      ],
      1.13,
      0.97,
    ),
    0.3,
    0.8,
    1.17,
  );
};

/** Raw corundum: a rough hexagonal bipyramid, nothing polished yet. */
const rough = () => {
  const planes = [...ring(6, 0.2, 66, 0.74, 0), ...ring(6, 0.2, 66, 0.74, 0, false)];
  // Nature is not symmetrical: nudge each growth face.
  planes.forEach((p, i) => (p[3] *= [1, 0.9, 1.07, 0.95, 1.05, 0.91][i]));
  return solid(planes, 1.02, 1.08, 1.45);
};

/** Power: a double-terminated obelisk. */
const obelisk = () =>
  solid(
    shrink(0.8, [
      ...ring(6, 0, 90, 0.5, 0),
      ...ring(6, Math.PI / 6, 90, 0.545, 0),
      ...ring(6, 0, 63, 0.5, 0.74),
      ...ring(6, 0, 63, 0.5, -0.74, false),
      ...ring(6, Math.PI / 6, 70, 0.52, 0.86),
      ...ring(6, Math.PI / 6, 70, 0.52, -0.86, false),
      ...ring(6, 0.24, 84, 0.53, 0.1),
      ...ring(6, 0.24, 84, 0.53, -0.1, false),
    ]),
    1.3,
    1.3,
    1.33,
  );

/** Features: facets everywhere you look. */
const geode = () =>
  solid(
    [
      ...ring(4, 0, 22, 0.9 * Math.sin(22 * RAD), 0.9 * Math.cos(22 * RAD)),
      ...ring(8, P8, 45, 0.9 * Math.sin(45 * RAD), 0.9 * Math.cos(45 * RAD)),
      ...ring(12, 0, 68, 0.9 * Math.sin(68 * RAD), 0.9 * Math.cos(68 * RAD)),
      ...ring(16, P16, 90, 0.9, 0),
      ...ring(12, 0, 68, 0.9 * Math.sin(68 * RAD), -0.9 * Math.cos(68 * RAD), false),
      ...ring(8, P8, 45, 0.9 * Math.sin(45 * RAD), -0.9 * Math.cos(45 * RAD), false),
      ...ring(4, 0, 22, 0.9 * Math.sin(22 * RAD), -0.9 * Math.cos(22 * RAD), false),
    ],
    0.9,
    0.9,
    1.02,
  );

/** Control: a step cut. Parallel, architectural, exact. */
const step = () => {
  // One pair per side: ±x, ±z and the two diagonals.
  const sides: [number, number][] = [
    [0, 0.98],
    [90, 0.72],
    [42, 0.99],
    [-42, 0.99],
  ];
  const rows: [angle: number, inset: number, y: number, up: boolean][] = [
    [54, 0, 0.03, true],
    [41, 0.115, 0.17, true],
    [27, 0.24, 0.28, true],
    [90, 0, 0, true],
    [62, 0, -0.03, false],
    [52, 0.15, -0.3, false],
    [44, 0.33, -0.52, false],
    [36, 0.52, -0.69, false],
  ];
  return solid(
    rows.flatMap(([angle, inset, y, up]) =>
      sides.map(([az, dist]): Plane => {
        const s = Math.sin(angle * RAD);
        const c = Math.cos(angle * RAD) * (up ? 1 : -1);
        const a = az * RAD;
        return [s * Math.cos(a), c, s * Math.sin(a), s * (dist - inset) + c * y];
      }),
    ),
    0.33,
    0.8,
    1.24,
  );
};

/**
 * Re-order (and flip) a cut's pairs so each lines up with its nearest
 * neighbour in `ref`. Facets then slide the shortest way when morphing
 * instead of swinging across the stone. Parked planes borrow the direction
 * of their counterpart, so they come in square-on, like a cutting wheel.
 */
function align(cut: Cut, ref: Cut): Cut {
  const out = new Float32Array(PAIRS * 4);
  const parked = (c: Cut, i: number) => c.pairs[i * 4 + 3] >= PARKED;
  const candidates: { i: number; j: number; dot: number }[] = [];
  for (let i = 0; i < PAIRS; i++) {
    if (parked(cut, i)) continue;
    const [x, y, z] = cut.pairs.subarray(i * 4, i * 4 + 3);
    for (let j = 0; j < PAIRS; j++) {
      const [rx, ry, rz] = ref.pairs.subarray(j * 4, j * 4 + 3);
      const flat = x * rx + z * rz;
      candidates.push({ i, j, dot: y * ry + Math.abs(flat) - (parked(ref, j) ? 0.5 : 0) });
    }
  }
  candidates.sort((a, b) => b.dot - a.dot);
  const usedI = new Set<number>();
  const usedJ = new Set<number>();
  for (const { i, j } of candidates) {
    if (usedI.has(i) || usedJ.has(j)) continue;
    usedI.add(i);
    usedJ.add(j);
    const [x, y, z, d] = cut.pairs.subarray(i * 4, i * 4 + 4);
    const flip = x * ref.pairs[j * 4] + z * ref.pairs[j * 4 + 2] < 0 ? -1 : 1;
    out.set([x * flip, y, z * flip, d], j * 4);
  }
  for (let j = 0; j < PAIRS; j++) {
    if (usedJ.has(j)) continue;
    out.set(ref.pairs.subarray(j * 4, j * 4 + 3), j * 4);
    out[j * 4 + 3] = PARKED;
  }
  return { ...cut, pairs: out };
}

export type CutName = "rough" | "brilliant" | "obelisk" | "geode" | "step";

export function buildCuts(): Record<CutName, Cut> {
  const base = brilliant();
  return {
    brilliant: base,
    rough: align(rough(), base),
    obelisk: align(obelisk(), base),
    geode: align(geode(), base),
    step: align(step(), base),
  };
}

const ease = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

/**
 * The stone as it is right now. `cutTo` starts a new cut from whatever shape
 * it currently has (so interrupting a morph is seamless); facets move in a
 * staggered sweep and glow briefly where the wheel touches them.
 */
export class LiveCut {
  readonly pairs: Float32Array;
  readonly heat = new Float32Array(PAIRS);
  top: number;
  bottom: number;
  bound: number;

  private from: Cut;
  private to: Cut;
  private t = 1;
  private seconds = 1;
  private glow = 0;

  constructor(start: Cut) {
    this.pairs = start.pairs.slice();
    this.top = start.top;
    this.bottom = start.bottom;
    this.bound = start.bound;
    this.from = start;
    this.to = start;
  }

  get target() {
    return this.to;
  }
  get moving() {
    return this.t < 1;
  }
  /** Pairs up to the last one that touches the stone. */
  get count() {
    let n = PAIRS;
    while (n > 1 && this.pairs[n * 4 - 1] >= PARKED) n--;
    return n;
  }

  cutTo(cut: Cut, seconds: number, glow = 1) {
    if (cut === this.to) return;
    this.from = {
      pairs: this.pairs.slice(),
      top: this.top,
      bottom: this.bottom,
      bound: this.bound,
    };
    this.to = cut;
    this.t = 0;
    this.seconds = seconds;
    this.glow = glow;
  }

  /** Scrub directly between two cuts (used while scroll owns the shape). */
  blend(a: Cut, b: Cut, t: number) {
    this.from = a;
    this.to = b;
    this.t = 1;
    this.glow = 0;
    this.heat.fill(0);
    this.write(t);
  }

  update(dt: number) {
    for (let i = 0; i < PAIRS; i++) this.heat[i] *= Math.exp(-dt * 3.4);
    if (this.t >= 1) return;
    const before = this.t;
    this.t = Math.min(1, this.t + dt / this.seconds);
    this.write(this.t, before);
  }

  private write(t: number, before = t) {
    const { from, to, pairs, heat } = this;
    const SPREAD = 0.55;
    const local = (time: number, i: number) =>
      Math.min(1, Math.max(0, time * (1 + SPREAD) - (i / PAIRS) * SPREAD));
    for (let i = 0; i < PAIRS; i++) {
      const raw = local(t, i);
      const k = ease(raw);
      const o = i * 4;
      const x = from.pairs[o] + (to.pairs[o] - from.pairs[o]) * k;
      const y = from.pairs[o + 1] + (to.pairs[o + 1] - from.pairs[o + 1]) * k;
      const z = from.pairs[o + 2] + (to.pairs[o + 2] - from.pairs[o + 2]) * k;
      const l = Math.hypot(x, y, z) || 1;
      pairs[o] = x / l;
      pairs[o + 1] = y / l;
      pairs[o + 2] = z / l;
      pairs[o + 3] = from.pairs[o + 3] + (to.pairs[o + 3] - from.pairs[o + 3]) * k;
      // The facet lands: strike a spark on it.
      if (this.glow && raw >= 0.82 && local(before, i) < 0.82 && to.pairs[o + 3] < PARKED)
        heat[i] = this.glow;
    }
    const k = ease(Math.min(1, Math.max(0, t)));
    this.top = from.top + (to.top - from.top) * k;
    this.bottom = from.bottom + (to.bottom - from.bottom) * k;
    // In-between solids can poke out past both ends; keep a generous sphere.
    const pad = t > 0 && t < 1 ? 0.18 : 0;
    this.bound = Math.max(from.bound, to.bound) + pad;
    if (t >= 1) this.bound = to.bound;
    if (t <= 0) this.bound = from.bound;
  }
}
