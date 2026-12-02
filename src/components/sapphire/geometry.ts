/**
 * The sapphire as a convex polyhedron: a 58-facet brilliant-style cut
 * described purely by half-spaces `dot(n, p) <= d` (girdle radius = 1).
 *
 * A convex solid defined this way can be ray-traced *analytically* — no ray
 * marching, no mesh: entering is the max over facing planes, leaving is the
 * min over back-facing ones. That keeps the shader cheap enough to follow a
 * ray through several internal bounces per pixel in real time.
 *
 * Layout (Y up): table on top, crown above the girdle, pavilion below
 * tapering to the culet.
 */

const RAD = Math.PI / 180;

/** Crown height above the girdle plane (sets the table size). */
const CROWN_HEIGHT = 0.3;

type Plane = [number, number, number, number];

/** `count` facets evenly spaced around the Y axis, inclined `angle` degrees
 * from the girdle plane, each passing through radius `r` at height `y`. */
function ring(count: number, phase: number, angle: number, r: number, y: number, up: boolean) {
  const planes: Plane[] = [];
  const s = Math.sin(angle * RAD);
  const c = Math.cos(angle * RAD) * (up ? 1 : -1);
  for (let k = 0; k < count; k++) {
    const az = phase + (k * Math.PI * 2) / count;
    planes.push([s * Math.cos(az), c, s * Math.sin(az), s * r + c * y]);
  }
  return planes;
}

export function buildGemPlanes(): Float32Array {
  const planes: Plane[] = [
    // Table
    [0, 1, 0, CROWN_HEIGHT],
    // Crown: 8 bezel mains, 8 star facets nibbling the table corners,
    // 16 upper-girdle facets rounding the outline.
    ...ring(8, 0, 34.5, 1, 0, true),
    ...ring(8, Math.PI / 8, 21, 0.54, CROWN_HEIGHT, true),
    ...ring(16, Math.PI / 16, 41, 1, 0, true),
    // Pavilion: 8 mains + 16 lower-girdle facets, slightly deep like a
    // sapphire cut rather than a diamond.
    ...ring(8, 0, 41.5, 1, 0, false),
    ...ring(16, Math.PI / 16, 43.2, 1, 0, false),
    // Culet
    [0, -1, 0, 0.86],
  ];
  const out = new Float32Array(planes.length * 4);
  planes.forEach((p, i) => out.set(p, i * 4));
  return out;
}

export const GEM_PLANE_COUNT = 58;
/** Radius of a sphere (in gem-local units) that fully contains the solid. */
export const GEM_BOUND = 1.1;
