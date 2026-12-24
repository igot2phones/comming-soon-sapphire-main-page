import { HASH, NOISE, PLATE } from "./common";

/**
 * Scene -> quarter-size light buffer. Sixteen taps so tiny glints survive
 * the shrink instead of flickering. Alpha carries the gem mask along.
 */
export const GATHER_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform vec2 uUsed;
uniform vec2 uStep; // one output pixel, in uv
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 sum = vec4(0.0);
  float w = 0.0;
  for (int y = 0; y < 4; y++)
    for (int x = 0; x < 4; x++) {
      vec2 o = (vec2(float(x), float(y)) - 1.5) * 0.25 * uStep;
      vec4 s = textureLod(uScene, clamp(vUv + o, vec2(0.001), vec2(0.999)) * uUsed, 0.0);
      s.rgb = min(s.rgb, vec3(14.0));
      // Tame single-pixel fireflies without killing the sparkle.
      float k = 1.0 / (1.0 + 0.16 * max(s.r, max(s.g, s.b)));
      sum += s * k;
      w += k;
    }
  outColor = sum / w;
}`;

/** Dual-filter blur: cheap, wide and free of boxy artefacts. */
export const DOWN_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uHalf;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 s = textureLod(uTex, vUv, 0.0) * 4.0;
  s += textureLod(uTex, vUv - uHalf, 0.0);
  s += textureLod(uTex, vUv + uHalf, 0.0);
  s += textureLod(uTex, vUv + vec2(uHalf.x, -uHalf.y), 0.0);
  s += textureLod(uTex, vUv - vec2(uHalf.x, -uHalf.y), 0.0);
  outColor = s / 8.0;
}`;
export const UP_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uHalf;
uniform float uGain;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec4 s = textureLod(uTex, vUv + vec2(-uHalf.x * 2.0, 0.0), 0.0);
  s += textureLod(uTex, vUv + vec2(-uHalf.x, uHalf.y), 0.0) * 2.0;
  s += textureLod(uTex, vUv + vec2(0.0, uHalf.y * 2.0), 0.0);
  s += textureLod(uTex, vUv + vec2(uHalf.x, uHalf.y), 0.0) * 2.0;
  s += textureLod(uTex, vUv + vec2(uHalf.x * 2.0, 0.0), 0.0);
  s += textureLod(uTex, vUv + vec2(uHalf.x, -uHalf.y), 0.0) * 2.0;
  s += textureLod(uTex, vUv + vec2(0.0, -uHalf.y * 2.0), 0.0);
  s += textureLod(uTex, vUv + vec2(-uHalf.x, -uHalf.y), 0.0) * 2.0;
  outColor = s / 12.0 * uGain;
}`;

/**
 * Light shafts: smear the bright facets away from the stone. Two passes
 * multiply into one long one; steps shrink geometrically toward the centre
 * so the two always overlap and the shafts come out seamless. Because the
 * source is the live render, they sweep and flash exactly as facets do.
 */
export const RAYS_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uTex;
uniform vec2 uCenter;
uniform float uRatio;
uniform float uDecay;
uniform bool uFirst;
in vec2 vUv;
out vec4 outColor;
void main() {
  vec2 d = vUv - uCenter;
  vec3 sum = vec3(0.0);
  float w = 1.0;
  float total = 0.0;
  for (int i = 0; i < 12; i++) {
    vec4 s = textureLod(uTex, uCenter + d, 0.0);
    sum += (uFirst ? max(s.rgb - 0.95, vec3(0.0)) * s.a : s.rgb) * w;
    total += w;
    w *= uDecay;
    d *= uRatio;
  }
  outColor = vec4(sum / total, 0.0);
}`;

/** Everything comes together at full resolution. */
export const FINAL_FRAG = `#version 300 es
precision highp float;
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform sampler2D uFrost; // the same light, blurrier
uniform sampler2D uRays;
uniform vec2 uUsed;
uniform vec2 uTexel;   // one scene pixel, in uv of the used area
uniform float uAspect;
uniform float uPixel;  // one canvas pixel, in screen units
uniform float uTime;
uniform float uBloomGain;
uniform float uRayGain;
uniform float uExposure;
uniform float uAberration;
uniform float uFade;
uniform bool uSmooth;
uniform vec3 uPointer; // screen units, strength
uniform vec4 uCards[2];     // centre, half size (screen units)
uniform vec4 uCardLook[2];  // corner radius, presence, focus, hue
in vec2 vUv;
out vec4 outColor;
${HASH}
${NOISE}
${PLATE}

vec4 tap(vec2 uv) {
  return textureLod(uScene, clamp(uv, uTexel * 0.5, 1.0 - uTexel * 0.5) * uUsed, 0.0);
}
float luma(vec3 c) {
  c = c / (1.0 + c);
  return dot(c, vec3(0.30, 0.52, 0.18));
}
// Edge smoothing along the detected edge direction (after Lottes' FXAA).
vec4 smoothed(vec2 uv) {
  vec4 m = tap(uv);
  if (!uSmooth) return m;
  float nw = luma(tap(uv + vec2(-1.0, 1.0) * uTexel).rgb);
  float ne = luma(tap(uv + vec2(1.0, 1.0) * uTexel).rgb);
  float sw = luma(tap(uv + vec2(-1.0, -1.0) * uTexel).rgb);
  float se = luma(tap(uv + vec2(1.0, -1.0) * uTexel).rgb);
  float c = luma(m.rgb);
  float lo = min(c, min(min(nw, ne), min(sw, se)));
  float hi = max(c, max(max(nw, ne), max(sw, se)));
  if (hi - lo < max(0.012, hi * 0.06)) return m;
  vec2 dir = vec2((sw + se) - (nw + ne), (nw + sw) - (ne + se));
  float shrink = 1.0 / (min(abs(dir.x), abs(dir.y)) + max((nw + ne + sw + se) * 0.03, 0.0078));
  dir = clamp(dir * shrink, -6.0, 6.0) * uTexel;
  vec3 a = 0.5 * (tap(uv - dir * 0.1667).rgb + tap(uv + dir * 0.1667).rgb);
  vec3 b = a * 0.5 + 0.25 * (tap(uv - dir * 0.5).rgb + tap(uv + dir * 0.5).rgb);
  float lb = luma(b);
  return vec4(lb < lo || lb > hi ? a : b, m.a);
}

// Keeps saturated blues blue instead of sliding to cyan or purple.
vec3 tone(vec3 c) {
  const float START = 0.72;
  float peak = max(c.r, max(c.g, c.b));
  if (peak <= START) return c;
  float d = 1.0 - START;
  float np = 1.0 - d * d / (peak + d - START);
  c *= np / peak;
  float g = 1.0 - 1.0 / (0.12 * (peak - np) + 1.0);
  return mix(c, vec3(np), g);
}

// Shafts travel through blue gas: sapphire where the facet is coloured, ice
// where it is white, a breath of violet or cyan where it splits the light.
vec3 shafts(vec3 r, vec2 sp) {
  float lead = max(r.r, max(r.g, r.b)) + 1e-5;
  float pale = min(r.r, min(r.g, r.b)) / lead;
  float split = (r.r - r.g) / lead;
  vec3 beam = mix(vec3(0.05, 0.25, 1.0), vec3(0.32, 0.58, 1.0), pale);
  beam += vec3(0.20, -0.07, 0.0) * max(split, 0.0) + vec3(-0.03, 0.13, 0.0) * max(-split, 0.0);
  float away = distance(sp, uGemDisc.xy) / (uGemDisc.z + 0.10);
  float e = dot(r, vec3(0.15, 0.30, 0.75)) / (1.0 + away * away * 0.22);
  // Dust in the air breaks a beam into fine streaks. (Circling offset: the
  // clock wraps every ten minutes and nobody should see it.)
  vec2 dir = normalize(sp - uGemDisc.xy + 1e-5);
  vec2 drift = 3.0 * vec2(cos(uTime * 0.010472), sin(uTime * 0.010472));
  e *= 0.50 + 0.62 * vnoise(dir * 8.0 + drift) + 0.40 * vnoise(dir * 21.0 - drift * 1.7);
  return max(beam, vec3(0.0)) * e / (1.0 + e * 1.1);
}

void main() {
  vec2 sp = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec2 uv = vUv;

  // ---- glass: bend the scene at the rims, frost it in the middle ----
  float glass = 0.0;
  float rim = 0.0;
  float shade = 1.0;
  vec3 sheen = vec3(0.0);
  vec3 body = vec3(0.0);
  for (int i = 0; i < 2; i++) {
    vec4 look = uCardLook[i];
    if (look.y <= 0.001) continue;
    vec2 d = sp - uCards[i].xy;
    vec2 e = abs(d) - uCards[i].zw + look.x;
    float sd = length(max(e, 0.0)) + min(max(e.x, e.y), 0.0) - look.x;
    if (sd > 0.16) continue;
    if (sd > 0.0) {
      shade *= 1.0 - 0.42 * look.y * exp(-sd * 17.0);
      continue;
    }
    float m = smoothstep(0.0, -uPixel * 1.4, sd) * look.y;
    vec2 n = e.x > 0.0 && e.y > 0.0 ? normalize(e) : e.x > e.y ? vec2(1.0, 0.0) : vec2(0.0, 1.0);
    n *= sign(d + 1e-6);
    float lens = pow(clamp(1.0 + sd / 0.042, 0.0, 1.0), 2.6);
    uv -= n * lens * 0.058 * m / vec2(uAspect, 1.0);
    glass = max(glass, m);
    rim = max(rim, lens * m);
    vec3 tint = mix(vec3(0.0045, 0.0140, 0.0500), vec3(0.0130, 0.0135, 0.0620), look.w);
    float across = 0.5 - 0.5 * d.y / uCards[i].w;
    body = tint * (0.62 + 0.55 * across) + tint * look.z * 0.8;
    // The rim catches whatever light is nearest: the stone, or the visitor.
    float line = smoothstep(-uPixel * 2.6, -uPixel * 0.6, sd);
    vec2 toGem = uGemDisc.xy - sp;
    vec2 toPtr = uPointer.xy - sp;
    float g = pow(max(dot(n, normalize(toGem)), 0.0), 2.0) * 0.9 / (0.5 + dot(toGem, toGem) * 2.2);
    float p = exp(-dot(toPtr, toPtr) * 26.0) * uPointer.z;
    sheen += (vec3(0.42, 0.66, 1.0) * (0.10 + g * uGemDisc.w + p * 1.5 + look.z * 0.6) * line
           + vec3(0.10, 0.26, 0.80) * exp(-dot(toPtr, toPtr) * 9.0) * uPointer.z * 0.16
           + vec3(0.30, 0.5, 0.95) * lens * 0.05) * m;
  }

  // ---- lens ----
  vec2 off = uv - 0.5;
  vec2 fringe = off * dot(off, off) * uAberration;
  vec4 scene = smoothed(uv);
  if (uAberration > 0.0005) {
    // Blue carries this picture, so it stays put while green and red drift
    // outward. (Splitting around green turns every tiny grain mint.)
    scene.g = mix(scene.g, tap(uv + fringe * 0.9).g, 0.7);
    scene.r = tap(uv + fringe * 1.8).r;
  }
  vec3 bloom = textureLod(uBloom, uv, 0.0).rgb;
  vec3 rays = shafts(textureLod(uRays, uv, 0.0).rgb, sp) * uRayGain;
  vec3 c = scene.rgb + bloom * uBloomGain + rays;
  if (glass > 0.0) {
    // Ground glass: a wide blur of whatever hangs behind, held back so the
    // words on top always stay readable.
    vec3 frost = vec3(0.0);
    for (int i = 0; i < 12; i++) {
      float a = float(i) * 2.39996;
      float r = sqrt((float(i) + 0.5) / 12.0) * 0.024;
      frost += textureLod(uFrost, uv + vec2(cos(a) / uAspect, sin(a)) * r, 0.0).rgb;
    }
    frost = frost * (0.23 / 12.0) + rays * 0.35;
    frost /= 1.0 + 6.0 * max(frost.r, max(frost.g, frost.b));
    c = mix(c, mix(frost + body, c * 0.85 + body * 0.6, rim * 0.72), glass) + sheen;
  }
  c *= shade;
  // sRGB's pure blue is a harsh violet; lean it toward real sapphire.
  c += vec3(0.020, 0.055, 0.0) * c.b;
  c *= 1.0 - 0.52 * smoothstep(0.30, 1.05, length(sp * vec2(0.72 / max(uAspect * 0.62, 0.62), 1.0)));
  c = tone(max(c * uExposure - 0.0016, vec3(0.0)));
  c = pow(max(c, vec3(0.0)), vec3(1.0 / 2.2));
  c = mix(c, c * c * (3.0 - 2.0 * c), 0.42);

  // ---- the headline, crisp at native resolution, behind the stone ----
  vec2 toPtr = sp - uPointer.xy;
  float r2 = dot(toPtr, toPtr);
  vec2 wob = toPtr * exp(-r2 * 46.0) * uPointer.z * -0.11;
  vec3 text = headline(sp + wob);
  float ink = max(text.x, text.y);
  if (ink > 0.0) {
    float toGem = distance(sp, uGemDisc.xy) / max(uGemDisc.z, 1e-3);
    float lit = exp(-toGem * toGem * 0.16) * uGemDisc.w;
    vec3 one = mix(vec3(0.945, 0.965, 1.0), vec3(0.62, 0.80, 1.0), lit * 0.55);
    float s = (sp.x - uPlateRect.x) / (uPlateRect.z - uPlateRect.x);
    float band = exp(-pow((s - uPlateState.w) * 5.0, 2.0));
    vec3 two = mix(vec3(0.24, 0.46, 1.0), vec3(0.66, 0.86, 1.0), smoothstep(0.05, 0.95, s));
    two = mix(two, vec3(0.94, 0.98, 1.0), band * 0.8);
    vec3 t = (one * text.x + two * text.y) / max(text.x + text.y, 1e-4);
    // Tiny colour split where the pointer bends the letters.
    t += vec3(-0.10, 0.02, 0.10) * exp(-r2 * 46.0) * uPointer.z;
    t += pow(max(bloom * 0.16 + rays * 0.35, vec3(0.0)), vec3(0.6)) * 0.35 + text.z * 0.8;
    // Brighter than white would clip toward cyan; scale it back instead.
    t /= max(1.0, max(t.r, max(t.g, t.b)));
    c = mix(c, t, ink * (1.0 - scene.a));
  }

  // Film grain, strongest in the shadows; it also hides banding.
  float g = h21(gl_FragCoord.xy + fract(uTime * 7.13) * 917.0) + h21(gl_FragCoord.yx + fract(uTime * 3.77) * 613.0) - 1.0;
  c += g * mix(0.018, 0.006, clamp(luma(c) * 2.0, 0.0, 1.0));
  outColor = vec4(c * uFade, 1.0);
}`;
