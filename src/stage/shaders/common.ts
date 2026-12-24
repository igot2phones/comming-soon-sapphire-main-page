/** GLSL snippets shared between passes. */

export const HASH = `
float h11(float p) {
  p = fract(p * 0.1031);
  p *= p + 33.33;
  p *= p + p;
  return fract(p);
}
float h21(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}
vec3 h33(vec3 p) {
  p = fract(p * vec3(0.1031, 0.1030, 0.0973));
  p += dot(p, p.yxz + 33.33);
  return fract((p.xxy + p.yxx) * p.zyx);
}`;

export const NOISE = `
float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(h21(i), h21(i + vec2(1.0, 0.0)), f.x),
             mix(h21(i + vec2(0.0, 1.0)), h21(i + 1.0), f.x), f.y);
}
float fbm(vec2 p) {
  float a = 0.5;
  float s = 0.0;
  for (int i = 0; i < 4; i++) {
    s += a * vnoise(p);
    p = mat2(1.62, 1.18, -1.18, 1.62) * p + 7.3;
    a *= 0.5;
  }
  return s;
}`;

/**
 * The hero headline is one texture: red = first line, green = second.
 * "Etched" from left to right by light on arrival; on the dive it erodes
 * outward from the gem. Both the crisp copy (composite pass) and its glow
 * (scene pass) go through here so they can never disagree.
 * Coordinates are "screen units": origin mid-screen, height = 1.
 */
export const PLATE = `
uniform sampler2D uPlate;
uniform vec4 uPlateRect; // x0, y0, x1, y1 in screen units
uniform vec4 uPlateState; // etched 0..1, dissolved 0..1, opacity, line-2 sheen
uniform vec4 uGemDisc; // x, y, radius (screen units), light

// How far along the dissolve a point is. The dust uses the same formula.
float erode(vec2 sp) {
  float d = clamp(distance(sp, uGemDisc.xy) / 1.15, 0.0, 1.0);
  return uPlateState.y * 1.55 - d * 0.5;
}
// Returns coverage of (line 1, line 2) and, in z, how hot the edge is.
vec3 headline(vec2 sp) {
  vec2 q = (sp - uPlateRect.xy) / (uPlateRect.zw - uPlateRect.xy);
  if (uPlateState.z <= 0.0 || any(lessThan(q, vec2(0.0))) || any(greaterThan(q, vec2(1.0))))
    return vec3(0.0);
  vec2 ink = textureLod(uPlate, q, 0.0).rg;
  float grit = vnoise(sp * 190.0) * 0.45 + vnoise(sp * 61.0) * 0.3 + vnoise(sp * 17.0) * 0.25;
  float order = q.x * 0.62 + (1.0 - q.y) * 0.3 + grit * 0.08;
  float cut = uPlateState.x * 1.12 - order;
  float lit = smoothstep(0.0, 0.02, cut);
  float gone = erode(sp) - grit * 0.12;
  float keep = 1.0 - smoothstep(0.0, 0.05, gone);
  float hot = exp(-abs(cut) * 26.0) * step(0.001, uPlateState.x) * step(uPlateState.x, 0.999)
            + exp(-abs(gone) * 34.0) * step(0.001, uPlateState.y);
  float a = max(ink.r, ink.g);
  return vec3(ink * lit * keep, hot * a * max(lit, 0.35) * step(-0.06, cut)) * uPlateState.z;
}`;
