import { HASH } from "./common";

/**
 * The jeweller's studio the stone sits in, baked once into an HDR cubemap.
 *
 * Gems are only ever as beautiful as what they reflect, so this is where
 * the sparkle really comes from: a few large soft panels for broad flashes,
 * rings of small lamps for scintillation, a dusting of pin-points for fire,
 * a dark patch where the viewer stands (every real gem photo has one), and
 * the four dashboard previews hanging in the dark as glowing screens.
 *
 * Baking means the tracer pays one texture lookup per ray instead of
 * re-evaluating all these lights for every bounce of every pixel.
 */
export const ENV_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform vec3 uR;
uniform vec3 uU;
uniform vec3 uF;
uniform sampler2DArray uShots;
uniform float uShotGain;
in vec2 vUv;
out vec4 outColor;
const float TAU = 6.2831853;
${HASH}

float n3(vec3 p) {
  vec3 i = floor(p);
  vec3 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  float a = 0.0;
  for (int k = 0; k < 8; k++) {
    vec3 o = vec3(float(k & 1), float((k >> 1) & 1), float((k >> 2) & 1));
    vec3 w = mix(1.0 - f, f, o);
    a += h33(i + o).x * w.x * w.y * w.z;
  }
  return a;
}

// Direction -> coordinates on a panel facing L (in tangent units).
vec2 facing(vec3 d, vec3 L, float roll) {
  float z = dot(d, L);
  if (z < 0.05) return vec2(1e3);
  vec3 T = normalize(cross(vec3(0.0, 1.0, 0.0013), L));
  vec3 B = cross(L, T);
  vec2 q = vec2(dot(d, T), dot(d, B)) / z;
  float c = cos(roll);
  float s = sin(roll);
  return vec2(c * q.x - s * q.y, s * q.x + c * q.y);
}
float panel(vec3 d, vec3 L, float roll, vec2 size, float soft) {
  vec2 q = facing(d, normalize(L), roll);
  vec2 e = abs(q) - size;
  float m = smoothstep(soft, 0.0, max(e.x, e.y));
  // Falloff across the diffuser keeps the reflection from looking flat.
  return m * (0.55 + 0.45 * smoothstep(-size.x, size.x, q.x + q.y * 0.3));
}
float lamps(vec3 d, float count, float el, float radius, float phase) {
  float k = floor((atan(d.z, d.x) + phase) * count / TAU + 0.5);
  float a = k * TAU / count - phase;
  vec3 L = vec3(cos(el) * cos(a), sin(el), cos(el) * sin(a));
  float on = 0.45 + 0.55 * h11(k + count * 7.0);
  return smoothstep(cos(radius), cos(radius * 0.55), dot(d, L)) * on;
}
// Pin-points scattered over the sphere.
vec3 glitter(vec3 d) {
  vec3 c = vec3(0.0);
  vec3 p = d * 5.2;
  vec3 id = floor(p);
  for (int x = -1; x <= 1; x++)
    for (int y = -1; y <= 1; y++)
      for (int z = -1; z <= 1; z++) {
        vec3 cell = id + vec3(float(x), float(y), float(z));
        vec3 r = h33(cell + 11.0);
        vec3 at = normalize(cell + 0.15 + r * 0.7);
        float size = mix(0.0030, 0.0088, r.x * r.x);
        float hit = smoothstep(cos(size), cos(size * 0.45), dot(d, at));
        vec3 tint = mix(vec3(0.55, 0.78, 1.0), vec3(1.0, 0.93, 0.82), step(0.72, r.y));
        tint = mix(tint, vec3(0.72, 0.55, 1.0), step(0.86, r.z));
        c += hit * tint * mix(8.0, 40.0, r.z) * step(0.45, fract(r.x * 17.0));
      }
  return c;
}
// Glowing filaments: circles of light around the whole room. Mirrored a few
// times inside the stone they turn into the kaleidoscope you fall through.
vec3 filaments(vec3 d) {
  vec3 c = vec3(0.0);
  for (int i = 0; i < 13; i++) {
    float k = float(i);
    vec3 r = h33(vec3(k * 3.7 + 1.0, k * 1.3 + 5.0, k + 9.0));
    vec3 n = normalize(r * 2.0 - 1.0 + 0.001);
    float at = mix(-0.55, 0.75, h11(k * 5.1 + 2.0));
    float wide = mix(0.0022, 0.0085, h11(k + 0.5));
    float off = abs(dot(d, n) - at);
    float line = smoothstep(wide, wide * 0.25, off) + 0.06 * exp(-off * 26.0);
    // Brightness runs along the thread, so it reads as moving.
    vec3 t = normalize(cross(n, vec3(0.31, 0.92, 0.22)));
    float run = 0.30 + 0.70 * pow(0.5 + 0.5 * dot(normalize(cross(n, d)), t), 2.0);
    vec3 tint = i % 4 == 0 ? vec3(0.95, 0.98, 1.0) : i % 4 == 1 ? vec3(0.28, 0.62, 1.0) : i % 4 == 2 ? vec3(0.50, 0.42, 1.0) : vec3(0.35, 0.86, 1.0);
    c += line * run * tint * mix(1.6, 5.2, h11(k * 2.3 + 7.0));
  }
  return c;
}
vec3 screen(vec3 d, vec3 L, float roll, float size, float layer) {
  vec2 q = facing(d, normalize(L), roll) / vec2(size * 1.34, size);
  vec2 uv = q * 0.5 + 0.5;
  if (any(lessThan(uv, vec2(0.0))) || any(greaterThan(uv, vec2(1.0)))) return vec3(0.0);
  vec3 t = pow(textureLod(uShots, vec3(uv, layer), 0.0).rgb, vec3(2.2));
  vec2 e = smoothstep(vec2(0.0), vec2(0.06), uv) * smoothstep(vec2(1.0), vec2(0.94), uv);
  // Lift the dark UI and lean it toward ice so it belongs in here.
  t = t * vec3(1.9, 2.3, 2.9) + vec3(0.004, 0.012, 0.032);
  return t * e.x * e.y * uShotGain;
}

void main() {
  vec3 d = normalize(uF + (vUv.x * 2.0 - 1.0) * uR + (vUv.y * 2.0 - 1.0) * uU);

  // The room: night blue overhead, violet below, faint gas drifting in it.
  vec3 c = mix(vec3(0.010, 0.004, 0.040), vec3(0.003, 0.016, 0.075), smoothstep(-0.7, 0.8, d.y));
  float gas = n3(d * 2.6 + 3.0) * 0.6 + n3(d * 6.0) * 0.4;
  c += pow(gas, 3.0) * vec3(0.04, 0.20, 0.85) * 0.5;

  // Large panels: bright enough to light a facet, never enough to bleach it.
  c += panel(d, vec3(-0.52, 0.80, 0.36), 0.35, vec2(0.34, 0.13), 0.04) * vec3(1.0, 0.98, 0.95) * 1.20;
  c += panel(d, vec3(0.66, 0.70, 0.10), -0.5, vec2(0.06, 0.46), 0.02) * vec3(0.72, 0.88, 1.0) * 1.36;
  c += panel(d, vec3(0.12, 0.72, -0.72), 0.1, vec2(0.46, 0.05), 0.02) * vec3(0.62, 0.84, 1.0) * 1.20;
  c += panel(d, vec3(-0.92, 0.22, -0.30), 0.2, vec2(0.07, 0.40), 0.04) * vec3(0.45, 0.40, 1.0) * 0.88;
  c += panel(d, vec3(0.86, 0.02, -0.52), -0.15, vec2(0.04, 0.52), 0.02) * vec3(0.30, 0.72, 1.0) * 0.96;
  c += panel(d, vec3(0.10, -0.92, 0.36), 0.7, vec2(0.30, 0.10), 0.08) * vec3(0.22, 0.38, 1.0) * 0.48;
  c += panel(d, vec3(-0.35, -0.42, -0.84), -0.6, vec2(0.28, 0.04), 0.03) * vec3(0.28, 0.58, 1.0) * 0.64;

  // Rings of lamps.
  c += lamps(d, 18.0, 1.12, 0.013, 0.2) * vec3(1.0, 0.98, 0.94) * 12.0;
  c += lamps(d, 32.0, 0.72, 0.010, 0.0) * vec3(0.78, 0.90, 1.0) * 9.0;
  c += lamps(d, 40.0, 0.34, 0.008, 0.1) * vec3(0.62, 0.70, 1.0) * 9.0;
  c += lamps(d, 22.0, -0.45, 0.009, 0.3) * vec3(0.40, 0.55, 1.0) * 4.0;
  c += glitter(d) * 0.5;
  c += filaments(d);

  // Whoever is looking blocks some light.
  c *= 1.0 - 0.86 * smoothstep(0.90, 0.985, dot(d, normalize(vec3(0.0, 0.10, 1.0))));

  // The previews.
  c += screen(d, vec3(-0.62, 0.16, -0.77), 0.05, 0.40, 0.0);
  c += screen(d, vec3(0.62, -0.10, -0.78), -0.06, 0.40, 1.0);
  c += screen(d, vec3(0.05, 0.52, -0.85), 0.03, 0.30, 2.0);
  c += screen(d, vec3(-0.08, -0.60, -0.80), -0.04, 0.38, 3.0);
  c += screen(d, vec3(0.95, 0.30, 0.10), 0.1, 0.34, 0.0);
  c += screen(d, vec3(-0.95, -0.24, 0.20), -0.1, 0.34, 1.0);
  c += screen(d, vec3(0.42, -0.46, 0.78), 0.0, 0.32, 2.0);
  c += screen(d, vec3(-0.45, 0.30, 0.84), 0.0, 0.30, 0.0);

  outColor = vec4(c, 1.0);
}`;
