import { HASH, NOISE, PLATE } from "./common";

/** Gas clouds, rendered tiny and scaled up. The gem lights them from within. */
export const NEBULA_FRAG = `#version 300 es
precision highp float;
uniform float uAspect;
uniform float uTime;
uniform vec2 uShift;
uniform vec3 uTintA;
uniform vec3 uTintB;
uniform float uDensity;
uniform vec4 uGlow; // x, y, radius (screen units), strength
uniform vec3 uFlare; // x, y, strength
in vec2 vUv;
out vec4 outColor;
${HASH}
${NOISE}
void main() {
  vec2 sp = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec2 q = sp * 1.5 + uShift;
  float t = uTime * 0.014;
  vec2 w = vec2(fbm(q * 1.2 + vec2(t, 4.0)), fbm(q * 1.2 + vec2(9.2, 1.3 - t)));
  float n = fbm(q * 1.5 + 2.6 * w);
  float f = fbm(q * 3.4 - 1.9 * w + 2.0);
  float body = smoothstep(0.36, 0.86, n);
  float vein = pow(1.0 - abs(f * 2.0 - 1.0), 7.0) * body;
  vec3 c = vec3(0.0007, 0.0012, 0.0042);
  c += uTintA * (body * body * 0.042 + vein * 0.075) * uDensity;
  c += uTintB * smoothstep(0.45, 0.8, w.y) * (0.25 + body) * 0.044 * uDensity;
  // Light spilling from the stone only shows where there is gas to catch it.
  float d = length(sp - uGlow.xy) / max(uGlow.z, 1e-3);
  float spill = exp(-d * d * 0.42) * (0.10 + 1.0 * n * n) + 0.07 * n / (1.0 + d * d * 0.7);
  c += vec3(0.0035, 0.0165, 0.088) * spill * uGlow.w;
  float e = length(sp - uFlare.xy);
  c += vec3(0.006, 0.026, 0.105) * (exp(-e * 5.5) * (0.25 + n * n * 2.2)) * uFlare.z;
  outColor = vec4(c, 0.0);
}`;

/** Background = nebula, upsampled. Alpha 0: it casts no light shafts. */
export const BACKDROP_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uNebula;
in vec2 vUv;
out vec4 outColor;
void main() {
  outColor = vec4(textureLod(uNebula, vUv, 0.0).rgb, 0.0);
}`;

/**
 * Stars live in a real 3D box the camera flies through, so depth, parallax
 * and warp streaks all fall out of the same projection. Instanced quads,
 * stretched along their on-screen velocity. The first few double as
 * shooting stars.
 */
export const METEORS = 3;
export const STARS_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aSeed;
uniform float uAspect;
uniform float uPixel;
uniform float uTime;
uniform float uFly;     // distance travelled forward
uniform float uClimb;   // distance travelled down the page
uniform vec2 uSway;
uniform vec2 uShutter;  // streak per unit of (forward, vertical) speed
uniform float uGain;
uniform float uCalm;    // 1: nothing streaks across by itself
out vec2 vAt;
out vec3 vTint;
out float vCore; // share of the quad's half length that is streak
out float vHead; // 1: burns at the front, trails off behind
${HASH}
void put(vec2 at, vec2 dir, vec2 corner, float len, float cap) {
  float halfLen = cap + len * 0.5;
  vCore = len * 0.5 / cap;
  vec2 q = at + dir * corner.y * halfLen + vec2(-dir.y, dir.x) * corner.x * cap;
  gl_Position = vec4(q.x / uAspect * 2.0, q.y * 2.0, 0.0, 1.0);
  vAt = vec2(corner.x, corner.y * halfLen / cap);
}
void main() {
  vec2 corner = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vHead = 0.0;

  if (gl_InstanceID < ${METEORS}) {
    float id = float(gl_InstanceID);
    float period = 7.0 + 4.3 * id;
    float turn = uTime / period + 0.31 * id + 0.2;
    float k = floor(turn) + id * 31.0;
    float f = fract(turn) * period / mix(0.9, 1.5, h11(k + 2.0));
    float burn = f < 1.0 ? sin(f * 3.14159) : 0.0;
    float a = mix(3.45, 3.95, h11(k + 8.7));
    a = h11(k + 5.5) > 0.72 ? 9.4248 - a : a;
    vec2 dir = vec2(cos(a), sin(a));
    vec2 from = vec2((h11(k + 0.3) - 0.5) * uAspect * 0.9, mix(0.10, 0.50, h11(k + 4.1)));
    from.x -= dir.x * 0.3;
    float along = 1.0 - (1.0 - min(f, 1.0)) * (1.0 - min(f, 1.0));
    vHead = 1.0;
    put(from + dir * along * 0.62, dir, corner, 0.24 * burn, max(0.0022, uPixel * 0.9));
    float still = 1.0 - smoothstep(0.004, 0.02, uShutter.x);
    vTint = vec3(0.62, 0.80, 1.15) * 1.7 * burn * still * min(uGain, 1.0) * (1.0 - uCalm);
    return;
  }

  float z = mix(0.045, 1.0, fract(aSeed.z - uFly));
  vec2 box = vec2(uAspect * 0.62, 0.62);
  vec2 at = aSeed.xy * 2.0 - 1.0;
  at.y = fract(aSeed.y + uClimb * 0.10) * 2.0 - 1.0;
  vec2 p = (at * box + uSway * 0.02) / z;
  vec2 vel = p / z * uShutter.x + vec2(0.0, uShutter.y / z);
  float speed = length(vel);
  float len = min(speed, 0.62);
  vec2 dir = speed > 1e-5 ? vel / speed : vec2(0.0, 1.0);
  float r = mix(0.00055, 0.0019, aSeed.w * aSeed.w) * mix(1.7, 0.75, z);
  put(p, dir, corner, len, max(r, uPixel * 0.7) * 2.6);

  float twinkle = 0.62 + 0.38 * sin(uTime * (0.5 + aSeed.w * 1.9) + aSeed.x * 60.0);
  float fade = smoothstep(1.0, 0.78, z) * smoothstep(0.045, 0.12, z);
  vec3 tint = mix(vec3(0.70, 0.83, 1.10), vec3(0.50, 0.60, 1.15), step(0.6, aSeed.x));
  tint = mix(tint, vec3(1.0, 0.94, 0.92), step(0.94, aSeed.y));
  float bright = mix(0.20, 1.7, pow(aSeed.w, 5.0)) / (1.0 + len * 2.6);
  // More than half of them only show at speed; at rest the sky stays calm.
  bright *= mix(step(aSeed.x, 0.45), 1.0, smoothstep(0.004, 0.05, len));
  vTint = tint * bright * twinkle * fade * uGain;
}`;
export const STARS_FRAG = `#version 300 es
precision highp float;
in vec2 vAt;
in vec3 vTint;
in float vCore;
in float vHead;
out vec4 outColor;
void main() {
  // Distance to a capsule: a round dot at rest, a tapered streak in motion.
  float along = max(abs(vAt.y) - vCore, 0.0);
  float d2 = vAt.x * vAt.x + along * along;
  float at = vAt.y / (vCore + 1.0);
  float streak = 1.0 - 0.75 * abs(at) * step(0.2, vCore);
  float taper = mix(streak, pow(clamp(at * 0.5 + 0.5, 0.0, 1.0), 3.5) * 1.6, vHead);
  outColor = vec4(vTint * max(exp(-d2 * 4.5) - 0.012, 0.0) * taper, 0.0);
}`;

/**
 * A point of light as a lens sees it: a hot core, four long diffraction
 * spikes, four short ones and a faint halo. Every arrival gets one: the
 * first spark, the star at the end of the tunnel, a pulse, touchdown.
 */
export const FLARE_VERT = `#version 300 es
precision highp float;
uniform vec3 uAt; // x, y, reach (screen units)
uniform float uAspect;
out vec2 vP;
void main() {
  vP = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vec2 q = uAt.xy + vP * uAt.z;
  gl_Position = vec4(q.x / uAspect * 2.0, q.y * 2.0, 0.0, 1.0);
}`;
export const FLARE_FRAG = `#version 300 es
precision highp float;
uniform float uGain;
uniform float uTurn;
in vec2 vP;
out vec4 outColor;
// One needle along x: narrow, brightest in the middle, gone by \`reach\`.
float needle(vec2 p, float reach, float thin) {
  float l = clamp(1.0 - abs(p.x) / reach, 0.0, 1.0);
  float w = thin * (0.25 + l);
  return l * l * l / (1.0 + p.y * p.y / (w * w));
}
void main() {
  float c = cos(uTurn);
  float s = sin(uTurn);
  vec2 p = mat2(c, s, -s, c) * vP;
  vec2 q = mat2(0.70711, 0.70711, -0.70711, 0.70711) * p;
  float r = length(p);
  float edge = smoothstep(1.0, 0.55, r);
  float cross_ = needle(p, 0.95, 0.0042) + needle(p.yx, 0.80, 0.0042);
  float small = needle(q, 0.36, 0.0034) + needle(q.yx, 0.36, 0.0034);
  float core = 0.0011 / (r * r + 0.00042);
  float halo = exp(-r * 7.5) * 0.24;
  vec3 col = vec3(0.70, 0.86, 1.25) * core
           + vec3(0.26, 0.55, 1.30) * (cross_ * 0.95 + small * 0.55)
           + vec3(0.06, 0.20, 0.90) * halo;
  // The lens itself answers with a thin ring, split into colour.
  vec3 ring = exp(-pow((vec3(r) - vec3(0.400, 0.418, 0.436)) * 62.0, vec3(2.0)));
  float arc = abs(p.x) / max(r, 1e-3);
  col += ring * vec3(0.030, 0.062, 0.17) * (0.12 + 0.88 * arc * arc);
  outColor = vec4(col * edge * uGain, 0.0);
}`;

/** Formation ids, shared with the director. */
export const FORMS = {
  halo: 0,
  text: 1,
  core: 2,
  drift: 3,
  helix: 4,
  lattice: 5,
  rings: 6,
  ocean: 7,
  settle: 8,
  shell: 9,
} as const;
export type FormName = keyof typeof FORMS;

/**
 * Sapphire dust. Every grain knows its place in every formation; the CPU
 * only says "you are A, become B". No simulation, no readback, and any
 * moment can be scrubbed backwards.
 */
export const DUST_VERT = `#version 300 es
precision highp float;
layout(location = 0) in vec4 aSeed;
layout(location = 1) in vec3 aText; // screen units, z = 1 when it has a letter
uniform int uA;
uniform int uB;
uniform float uMix;
uniform float uTime;
uniform vec4 uGem;    // world position, scale
uniform vec4 uGemDisc;
uniform float uErode;
uniform float uFocal;
uniform float uAspect;
uniform float uSizePx;
uniform float uSide;  // -1 behind the stone, 1 in front, 0 all
uniform float uGain;
uniform float uCount;
uniform vec4 uPulse;  // ages of the last four pulses, in seconds
uniform float uFloor; // screen height of the ocean/footer floor
uniform vec3 uPointer; // screen units, strength
uniform float uSpin;
out vec3 vTint;
out float vSoft;
const float TAU = 6.2831853;

mat2 turn(float a) { float c = cos(a), s = sin(a); return mat2(c, s, -s, c); }
vec3 flow(vec3 p, float t) {
  return sin(p.yzx * 1.7 + vec3(t, -t * 0.8, t * 0.6))
       + 0.5 * sin(p.zxy * 3.3 + vec3(-t * 1.3, t, t * 1.7));
}
float rise(float x) { return x * x * (3.0 - 2.0 * x); }
vec3 toLocal(vec3 world) { return (world - uGem.xyz) / uGem.w; }

vec3 place(int id, vec4 s, float idx, out float size, out float lum) {
  size = 1.0;
  lum = 1.0;
  if (id == 0) {
    // A tilted disc of dust, slower the further out it orbits. Most grains
    // sit in a few tight lanes, like planetary rings; a few stray.
    float stray = step(0.90, s.z);
    float lane = floor(s.x * 5.0);
    float r = 1.46 + lane * 0.215 + (fract(s.x * 5.0) - 0.5) * mix(0.16, 1.5, stray);
    float a = s.y * TAU + uTime * 0.42 / pow(max(r, 1.0), 1.5) + uSpin * 0.35;
    float arms = 0.5 + 0.5 * sin(a + lane * 1.7 - uTime * 0.10);
    vec3 p = vec3(cos(a) * r, (s.w - 0.5) * mix(0.022, 0.5, stray), sin(a) * r);
    p.yz = turn(-0.34) * p.yz;
    p.xy = turn(0.34) * p.xy;
    lum = (0.10 + 0.85 * arms * arms * arms) * mix(1.0, 0.45, stray) * (1.0 - lane * 0.13);
    size = mix(0.50, 1.25, pow(s.w, 8.0));
    return p;
  }
  if (id == 1) {
    lum = aText.z;
    size = 0.8 + 0.7 * s.w;
    return toLocal(vec3(aText.xy * 4.0 / uFocal, -4.0));
  }
  if (id == 2) {
    float a = s.y * TAU;
    lum = 0.0;
    size = 0.4;
    return vec3(cos(a) * 0.3 * s.x, (s.z - 0.5) * 0.3, sin(a) * 0.3 * s.x);
  }
  if (id == 3) {
    // A slow current around the stone, thinning out into the dark.
    float far = step(0.72, s.w);
    float r = mix(1.25 + 0.75 * s.x * s.x, 1.8 + 3.4 * s.x, far);
    float a = s.y * TAU + uTime * mix(0.16, 0.03, far) + uSpin * 0.2;
    float lat = (s.z - 0.5) * mix(1.5, 1.9, far);
    vec3 p = vec3(cos(a) * cos(lat), sin(lat), sin(a) * cos(lat)) * r;
    p += 0.16 * flow(p * 1.5, uTime * 0.22);
    lum = mix(0.42, 0.20, far) * (0.35 + s.x);
    size = mix(0.45, 1.3, pow(fract(s.w * 7.0), 9.0));
    return p;
  }
  if (id == 4) {
    // Three strands of energy climbing the obelisk.
    float y = fract(s.x + uTime * 0.085);
    float h = (y * 2.0 - 1.0) * 2.5;
    float strand = floor(s.y * 3.0) / 3.0 * TAU;
    float stray = step(0.80, s.z);
    float rad = 0.86 + 0.20 * h * h * 0.35 + 0.05 * sin(h * 7.0 + uTime * 3.4);
    float a = strand + h * 2.35 - uTime * 1.25;
    vec3 fuzz = (s.wzx - 0.5) * mix(0.085, 0.95, stray * s.w);
    vec3 p = vec3(cos(a) * rad, h, sin(a) * rad) + fuzz;
    float beat = 0.5 + 0.5 * sin(h * 3.0 - uTime * 5.0);
    lum = sin(y * 3.14159) * mix(0.55 + 1.5 * beat * beat, 0.28, stray);
    size = mix(0.8, 1.5, beat);
    return p;
  }
  if (id == 5) {
    // Little wireframe modules on a grid, lit by a travelling wave.
    vec3 g = floor(s.xyz * vec3(7.0, 5.0, 5.0)) - vec3(3.0, 2.0, 2.0);
    float wave = 0.5 + 0.5 * sin(dot(g, vec3(0.9, 0.7, 0.5)) - uTime * 1.7);
    float e = s.w * 12.0;
    float edge = floor(e);
    float along = fract(e) * 2.0 - 1.0;
    float corner = floor(edge / 3.0);
    vec2 cc = vec2(mod(corner, 2.0), floor(corner / 2.0)) * 2.0 - 1.0;
    vec3 c = mod(edge, 3.0) < 0.5 ? vec3(along, cc) : mod(edge, 3.0) < 1.5 ? vec3(cc.x, along, cc.y) : vec3(cc, along);
    vec3 at = g * vec3(0.92, 0.84, 0.92);
    // Clear a room for the stone itself.
    float l = max(length(at), 1e-3);
    at *= max(l, 1.62 + 0.12 * fract(dot(g, vec3(0.37, 0.61, 0.17)))) / l;
    vec3 p = at + c * mix(0.085, 0.165, wave);
    p.xz = turn(uTime * 0.11 + uSpin * 0.3) * p.xz;
    p.yz = turn(0.32) * p.yz;
    lum = 0.22 + 1.25 * wave * wave * wave;
    size = 0.85;
    return p;
  }
  if (id == 6) {
    // Gyroscope: graduated rings, each turning at its own exact rate.
    float k = floor(s.x * 4.0);
    float R = 1.40 + 0.33 * k;
    float marks = 48.0 + 24.0 * k;
    float m = floor(s.y * marks);
    bool line = s.z < 0.42;
    float a = (line ? s.y : m / marks) * TAU;
    float major = step(mod(m, 6.0), 0.5);
    float len = line ? 0.0 : (s.w - 0.5) * mix(0.05, 0.15, major);
    vec3 p = vec3(cos(a) * (R + len), 0.0, sin(a) * (R + len));
    float w = uTime * mix(0.42, -0.24, k / 3.0) + k * 1.1;
    p.yz = turn(1.25 - k * 0.42 + sin(w * 0.5) * 0.35) * p.yz;
    p.xz = turn(w) * p.xz;
    p.xy = turn(0.35 - k * 0.24) * p.xy;
    lum = line ? 0.55 : 0.5 + 0.9 * major;
    size = line ? 0.75 : 0.9;
    return p;
  }
  if (id == 7) {
    // A sea of points under the beacon; every pulse sends a ring across it.
    float cols = floor(sqrt(uCount * 1.15));
    float col = mod(idx, cols);
    float row = floor(idx / cols);
    float rows = max(floor(uCount / cols), 1.0);
    float z = -mix(2.1, 13.0, pow(row / rows, 1.55));
    float halfW = -z * 0.5 / uFocal * uAspect * 1.18;
    float x = ((col + 0.5 * mod(row, 2.0)) / cols * 2.0 - 1.0) * halfW;
    float base = uFloor * 6.2 / uFocal;
    vec2 to = vec2(x - uGem.x, (z - uGem.z) * 0.9);
    float d = length(to);
    float y = 0.055 * sin(x * 1.3 + uTime * 0.7) * sin(z * 1.1 - uTime * 0.5);
    y += 0.085 * sin(d * 3.0 - uTime * 2.0) * exp(-d * 0.20);
    float crest = 0.0;
    for (int k = 0; k < 4; k++) {
      float age = uPulse[k];
      float w = (d - age * 3.4) / 0.42;
      crest += exp(-w * w) * exp(-age * 0.8);
    }
    y += crest * 0.42;
    lum = (0.16 + 3.2 * max(y, 0.0) + crest * 1.6 + 0.55 * exp(-d * 0.55)) * smoothstep(-13.0, -6.0, z);
    size = 1.15 + crest;
    return toLocal(vec3(x, base + y, z));
  }
  if (id == 8) {
    // Slow snowfall, gathering above the wordmark.
    float y = fract(s.y - uTime * 0.010 * (0.5 + s.w));
    float z = -mix(2.6, 7.5, s.z);
    vec2 w = vec2((s.x * 2.0 - 1.0) * uAspect * 0.62, y * 1.25 - 0.62) * -z / uFocal;
    w.x += 0.08 * sin(uTime * 0.25 + s.w * 40.0);
    lum = (0.05 + 0.75 * pow(s.w, 5.0)) * smoothstep(0.0, 0.14, y) * smoothstep(1.0, 0.45, y);
    lum *= step(0.45, fract(s.x * 37.0));
    size = mix(0.6, 1.9, pow(s.w, 9.0));
    return toLocal(vec3(w, z));
  }
  // Shell: scattered wide, waiting to condense.
  vec3 n = normalize(s.xyz - 0.5 + 1e-4);
  lum = 0.55 * s.w;
  return n * (3.2 + 3.4 * s.w);
}

void main() {
  float idx = float(gl_VertexID);
  float sA, lA, sB, lB;
  vec3 a = place(uA, aSeed, idx, sA, lA);
  vec3 b = uB == uA ? a : place(uB, aSeed, idx, sB, lB);
  if (uB == uA) { sB = sA; lB = lA; }

  float t;
  if (uA == 1) {
    // Letters let go in the order the light reaches them (see PLATE).
    float d = clamp(distance(aText.xy, uGemDisc.xy) / 1.15, 0.0, 1.0);
    float gone = uErode * 1.55 - d * 0.5 - aSeed.w * 0.10;
    t = clamp(gone / 0.55, 0.0, 1.0);
    lA *= smoothstep(0.0, 0.03, t) * 2.2;
  } else {
    t = clamp(uMix * 1.6 - aSeed.w * 0.6, 0.0, 1.0);
  }
  float e = rise(t);
  vec3 p = mix(a, b, e);
  float mid = sin(e * 3.14159);
  p += flow(p * 1.1 + aSeed.xyz * 0.6, uTime * 0.5) * mid * (uA == 1 ? 0.16 : 0.34);
  if (uA == 1) {
    // Fall in along a spiral, the way everything falls into gravity.
    p.xy = turn(e * e * 2.6) * p.xy;
  }
  float size = mix(sA, sB, e);
  float lum = mix(lA, lB, e) + mid * 0.35 * float(uA != uB);

  vec3 w = uGem.xyz + p * uGem.w;
  float behind = sign(uGem.z - w.z);
  if (w.z > -0.14 || (uSide != 0.0 && behind == uSide)) {
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 1.0;
    vTint = vec3(0.0);
    vSoft = 0.0;
    return;
  }
  vec2 sp = w.xy * uFocal / -w.z;
  // The pointer parts the dust like a hand through smoke.
  vec2 away = sp - uPointer.xy;
  float near = exp(-dot(away, away) * 120.0) * uPointer.z;
  sp += normalize(away + 1e-5) * near * 0.045;
  lum *= 1.0 + near * 1.6;

  float px = size * uSizePx * 4.0 / -w.z;
  // Grains close to the lens go soft and large, like real bokeh.
  float close = smoothstep(-2.6, -0.8, w.z);
  px *= 1.0 + close * 5.0;
  vSoft = close;
  float shown = clamp(px, 1.0, 46.0);
  gl_Position = vec4(sp.x / uAspect * 2.0, sp.y * 2.0, 0.0, 1.0);
  gl_PointSize = shown;
  float dim = min(px * px, 1.0) / (1.0 + close * 26.0);
  vec3 tint = mix(vec3(0.09, 0.24, 1.30), vec3(0.50, 0.66, 1.35), fract(aSeed.w * 3.0));
  tint = mix(tint, vec3(0.62, 0.40, 1.30), step(0.86, aSeed.x) * 0.75);
  vTint = tint * max(lum, 0.0) * dim * uGain;
}`;
export const DUST_FRAG = `#version 300 es
precision highp float;
in vec3 vTint;
in float vSoft;
out vec4 outColor;
void main() {
  vec2 q = gl_PointCoord * 2.0 - 1.0;
  float d = dot(q, q);
  float spark = exp(-d * 4.2) - 0.015;
  float disc = smoothstep(1.0, 0.72, d) * (0.65 + 0.35 * d);
  outColor = vec4(vTint * max(mix(spark, disc, vSoft), 0.0), 0.0);
}`;

/** One preview floating in space: a projection, so it never looks printed. */
export const SHARD_VERT = `#version 300 es
precision highp float;
uniform vec3 uCenter;
uniform vec3 uRight;
uniform vec3 uUp;
uniform float uFocal;
uniform float uAspect;
out vec2 vAt;
out vec3 vWorld;
void main() {
  vAt = vec2(float(gl_VertexID & 1), float((gl_VertexID >> 1) & 1)) * 2.0 - 1.0;
  vWorld = uCenter + uRight * vAt.x + uUp * vAt.y;
  vec2 sp = vWorld.xy * uFocal;
  gl_Position = vec4(sp.x / uAspect * 2.0, sp.y * 2.0, 0.0, -vWorld.z);
}`;
export const SHARD_FRAG = `#version 300 es
precision highp float;
precision highp sampler2DArray;
uniform sampler2DArray uShots;
uniform float uLayer;
uniform float uForm;   // 0 noise .. 1 solid
uniform float uFocus;  // 0 teased .. 1 in focus
uniform float uTime;
uniform vec3 uLight;   // the gem
uniform float uSeed;
in vec2 vAt;
in vec3 vWorld;
out vec4 outColor;
${HASH}
${NOISE}
void main() {
  vec2 half_ = vec2(1.333, 1.0);
  vec2 q = abs(vAt * half_) - half_ + 0.13;
  float sd = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 0.13;
  float aa = fwidth(sd) * 1.2;
  float body = smoothstep(aa, -aa, sd);
  if (body <= 0.0) discard;

  // It assembles out of blocks of light, not all at once.
  vec2 cell = floor(vAt * vec2(16.0, 12.0));
  float order = h21(cell + uSeed) * 0.65 + (0.5 - 0.5 * vAt.y) * 0.35;
  float on = smoothstep(order - 0.02, order + 0.10, uForm * 1.12);
  float fresh = exp(-abs(uForm * 1.12 - order - 0.05) * 16.0) * step(uForm, 0.995);

  vec2 uv = vAt * 0.5 + 0.5;
  uv = (uv - 0.5) * 0.93 + 0.5;
  float glitch = step(0.985, h11(floor(uTime * 5.0) + uSeed)) * step(0.6, h11(floor(uv.y * 22.0) + floor(uTime * 24.0)));
  uv.x += glitch * 0.02;
  float lod = mix(2.5, 1.35, uFocus);
  float split = 0.0035 + glitch * 0.012;
  vec3 img = vec3(textureLod(uShots, vec3(uv + vec2(split, 0.0), uLayer), lod).r,
                  textureLod(uShots, vec3(uv, uLayer), lod).g,
                  textureLod(uShots, vec3(uv - vec2(split, 0.0), uLayer), lod).b);
  img = pow(img, vec3(2.2));

  vec3 L = uLight - vWorld;
  float lit = 1.0 / (0.55 + dot(L, L) * 0.55);
  vec3 c = img * vec3(1.25, 1.45, 1.75) * mix(1.4, 2.6, uFocus);
  c += vec3(0.004, 0.014, 0.046) * (0.7 + 0.6 * vAt.y) + vec3(0.012, 0.055, 0.22) * lit * 0.5;
  c *= 0.90 + 0.10 * sin((uv.y * 300.0) - uTime * 3.0);
  float sweep = fract(uTime * 0.085 + uSeed * 0.37) * 3.4 - 1.7;
  float gloss = exp(-pow((vAt.x + vAt.y * 0.45 - sweep) * 3.2, 2.0));
  c += vec3(0.10, 0.22, 0.46) * gloss * 0.55;
  float edge = smoothstep(-0.030, -0.004, sd) * smoothstep(aa, 0.0, sd);
  vec2 toGem = normalize(L.xy);
  float facing_ = 0.35 + 0.95 * pow(max(dot(normalize(vAt * half_), toGem), 0.0), 2.0);
  c += vec3(0.32, 0.66, 1.2) * edge * facing_ * mix(0.75, 1.9, uFocus);
  c += vec3(0.45, 0.8, 1.4) * fresh * 1.4;
  float a = body * on * mix(0.80, 0.94, uFocus);
  outColor = vec4(c * a, 0.0) + vec4(0.0, 0.0, 0.0, a);
}`;

/** The cone of light between the stone and a shard. */
export const CONE_VERT = `#version 300 es
precision highp float;
uniform vec3 uCenter;
uniform vec3 uRight;
uniform vec3 uUp;
uniform vec3 uFrom;
uniform float uFocal;
uniform float uAspect;
out float vT;
out float vSide;
void main() {
  int tri = gl_VertexID / 3;
  int v = gl_VertexID % 3;
  float ang = 0.785398 + 1.5707963 * float(tri + (v == 2 ? 1 : 0));
  vec2 c = sign(vec2(cos(ang), sin(ang)));
  vec3 w = v == 0 ? uFrom : uCenter + uRight * c.x + uUp * c.y;
  vT = v == 0 ? 0.0 : 1.0;
  vSide = float(tri) + (v == 2 ? 1.0 : 0.0);
  vec2 sp = w.xy * uFocal;
  gl_Position = vec4(sp.x / uAspect * 2.0, sp.y * 2.0, 0.0, -w.z);
}`;
export const CONE_FRAG = `#version 300 es
precision highp float;
uniform float uGain;
uniform float uTime;
in float vT;
in float vSide;
out vec4 outColor;
${HASH}
${NOISE}
void main() {
  float across = vSide / max(vT, 0.02);
  float dust = 0.55 + 0.9 * vnoise(vec2(across * 9.0, vT * 3.0 - uTime * 0.55));
  float a = pow(1.0 - vT, 1.4) * 0.9 + 0.12;
  outColor = vec4(vec3(0.10, 0.34, 1.05) * a * dust * uGain, 0.0);
}`;

/** Type in orbit: a band of the page's own words around the stone. */
export const ORBIT_VERT = `#version 300 es
precision highp float;
uniform vec3 uCenter;
uniform float uRadius;
uniform float uHeight;
uniform mat3 uTilt;
uniform float uFocal;
uniform float uAspect;
out vec2 vUv;
out float vFront;
const float SEG = 128.0;
void main() {
  float k = floor(float(gl_VertexID) * 0.5) / SEG;
  float a = k * 6.2831853;
  float side = float(gl_VertexID & 1) * 2.0 - 1.0;
  vec3 n = uTilt * vec3(sin(a), 0.0, cos(a));
  vec3 up = uTilt * vec3(0.0, 1.0, 0.0);
  vec3 w = uCenter + n * uRadius + up * side * uHeight;
  vUv = vec2(k, side * 0.5 + 0.5);
  vFront = dot(n, normalize(-w));
  gl_Position = vec4(w.x * uFocal / uAspect * 2.0, w.y * uFocal * 2.0, 0.0, -w.z);
}`;
export const ORBIT_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uType;
uniform float uRepeat;
uniform float uSpin;
uniform float uSide;
uniform float uGain;
uniform vec3 uTint;
in vec2 vUv;
in float vFront;
out vec4 outColor;
void main() {
  if (vFront * uSide < 0.0) discard;
  // Blending in linear light fattens thin strokes; slim them back down.
  float ink = pow(texture(uType, vec2(vUv.x * uRepeat + uSpin, vUv.y)).r, 1.7);
  float rim = smoothstep(0.0, 0.32, abs(vFront));
  float g = uSide > 0.0 ? 1.0 : 0.20;
  float a = ink * rim * uGain * (uSide > 0.0 ? 0.96 : 0.5);
  outColor = vec4(uTint * a * g, a);
}`;

/** The headline's glow only, so bloom and light shafts can pick it up. */
export const PLATE_GLOW_FRAG = `#version 300 es
precision highp float;
uniform float uAspect;
in vec2 vUv;
out vec4 outColor;
${HASH}
${NOISE}
${PLATE}
void main() {
  vec2 sp = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec3 t = headline(sp);
  float ink = max(t.x, t.y);
  if (ink + t.z <= 0.0) discard;
  outColor = vec4(vec3(0.05, 0.10, 0.24) * ink + vec3(0.9, 1.5, 2.6) * t.z * 2.4, 0.0);
}`;
