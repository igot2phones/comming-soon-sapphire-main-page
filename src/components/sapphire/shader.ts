/**
 * GLSL for the sapphire. One fullscreen triangle; the fragment shader is a
 * tiny analytic ray tracer:
 *
 *   camera ray → enter the convex gem (max over facing planes)
 *              → refract in (sapphire's real index of refraction, 1.77)
 *              → follow the ray through NB internal bounces; at every facet
 *                part of the light escapes (Fresnel), split into three
 *                slightly different wavelengths for chromatic "fire"
 *              → Beer–Lambert absorption tints long paths deep blue
 *
 * What the escaping rays "see" is the environment: studio-style lights,
 * pin-point sparkles, the dashboard spoilers hanging in the void as
 * visions, and a screen-aligned plate holding the hero headline — which is
 * how the real page text ends up refracted inside the stone.
 *
 * Outside the silhouette the canvas stays transparent apart from additive
 * glow, so the DOM shows through.
 */

export const VERT = `#version 300 es
in vec2 aPos;
void main() {
  gl_Position = vec4(aPos, 0.0, 1.0);
}`;

type V3 = [number, number, number];
const f = (n: number) => n.toFixed(6);
const v3 = (v: V3) => `vec3(${v.map(f).join(", ")})`;
const norm = (v: V3): V3 => {
  const l = Math.hypot(...v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
const cross = (a: V3, b: V3): V3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/** Where the four spoiler "visions" hang around the gem (world space). */
const VISION_DIRS: V3[] = [
  [-0.62, 0.18, -0.76],
  [0.64, -0.08, -0.76],
  [0.12, 0.78, -0.61],
  [-0.1, -0.74, -0.66],
];

function visionCalls() {
  return VISION_DIRS.map((dir, i) => {
    const F = norm(dir);
    const R = norm(cross([0, 1, 0], F));
    const U = cross(F, R);
    const tile = `vec2(${f((i % 2) * 0.5)}, ${f(Math.floor(i / 2) * 0.5)})`;
    return `  acc += visionPane(d, ${v3(F)}, ${v3(R)}, ${v3(U)}, ${tile});`;
  }).join("\n");
}

export function buildFragmentShader(opts: { planes: number; bounces: number; bound: number }) {
  return `#version 300 es
precision highp float;
precision highp sampler2D;

#define NP ${opts.planes}
#define NB ${opts.bounces}

uniform vec2 uRes;
uniform float uTime;
uniform vec3 uGemPos;
uniform float uGemScale;
uniform mat3 uGemRot;
uniform float uFocal;
uniform vec2 uPointer;
uniform float uFlash;
uniform float uPulse;
uniform float uGlow;
uniform float uAlpha;
uniform float uFire;
uniform float uSpark;
uniform float uEnergy;
uniform sampler2D uPlate;
uniform float uPlateMix;
uniform float uPlateZ;
uniform sampler2D uVisions;
uniform float uVisionMix;
uniform vec4 uPlanes[NP];

out vec4 fragColor;

const float IOR = 1.77;
const float F0 = 0.0773;
// Beer–Lambert coefficients: red dies first, blue survives → sapphire.
const vec3 ABSORB = vec3(1.55, 0.74, 0.085);
const float BOUND2 = ${f(opts.bound * opts.bound)};

float h21(vec2 p) {
  p = fract(p * vec2(123.34, 456.21));
  p += dot(p, p + 45.32);
  return fract(p.x * p.y);
}

float lobe(vec3 d, vec3 l, float k) {
  return pow(max(dot(d, l), 0.0), k);
}

// Studio lights in the void. High contrast on purpose: facets only sparkle
// if the environment has small bright things to catch — many tight lights
// instead of one soft box, so no single facet washes out.
vec3 envLights(vec3 d) {
  vec3 c = vec3(0.004, 0.008, 0.026);
  c += vec3(0.014, 0.05, 0.17) * smoothstep(-0.2, 1.0, d.y);
  c += vec3(0.06, 0.015, 0.14) * smoothstep(0.3, -1.0, d.y);
  vec3 key = normalize(vec3(-0.45 + uPointer.x * 0.9, 0.75 + uPointer.y * 0.6, 0.65));
  c += lobe(d, key, 64.0) * vec3(1.0, 0.97, 0.93) * 8.5;
  c += lobe(d, normalize(vec3(0.2, 0.92, 0.33)), 90.0) * vec3(0.8, 0.9, 1.0) * 5.5;
  c += lobe(d, normalize(vec3(0.85, 0.25, 0.35)), 90.0) * vec3(0.35, 0.72, 1.0) * 7.0;
  c += lobe(d, normalize(vec3(-0.8, -0.1, -0.55)), 46.0) * vec3(0.58, 0.32, 1.0) * 5.0;
  c += lobe(d, normalize(vec3(0.15, -0.85, 0.4)), 36.0) * vec3(0.06, 0.45, 1.0) * 3.4;
  c += lobe(d, normalize(vec3(0.3, 0.6, -0.75)), 110.0) * vec3(0.9, 0.95, 1.0) * 7.0;
  c += lobe(d, normalize(vec3(-0.25, 0.1, -0.96)), 70.0) * vec3(0.25, 0.55, 1.0) * 4.0;
  c += lobe(d, normalize(vec3(0.6, -0.5, -0.62)), 80.0) * vec3(0.3, 0.42, 1.0) * 4.0;
  c += lobe(d, normalize(vec3(-0.62, 0.48, 0.62)), 130.0) * vec3(1.0, 0.98, 0.95) * 6.0;
  // Thin luminous bands wrap the sky so every facet has structure to show.
  float bands = pow(0.5 + 0.5 * sin(d.y * 13.0 + d.x * 5.0 + d.z * 3.0), 14.0);
  c += bands * vec3(0.16, 0.4, 1.0) * 0.9;
  float strip = smoothstep(0.012, 0.0, abs(d.y - 0.18 + 0.35 * d.x)) * smoothstep(-0.3, 0.5, d.z);
  c += strip * vec3(0.7, 0.86, 1.0) * 1.8;
  return c * uEnergy;
}

// Pin-point lights scattered over the sky sphere → scintillation.
float sparkles(vec3 d) {
  vec2 s = vec2(atan(d.z, d.x), asin(clamp(d.y, -1.0, 1.0))) * vec2(9.0, 12.0);
  vec2 id = floor(s);
  vec2 g = fract(s) - 0.5;
  float r = h21(id);
  vec2 o = (vec2(h21(id + 3.1), h21(id + 7.7)) - 0.5) * 0.6;
  float tw = 0.5 + 0.5 * sin(uTime * 1.7 + r * 40.0);
  float size = mix(0.012, 0.042, h21(id + 1.3));
  return smoothstep(size, size * 0.25, length(g - o)) * step(0.3, r) * tw;
}

vec3 visionPane(vec3 d, vec3 F, vec3 R, vec3 U, vec2 tile) {
  float z = dot(d, F);
  if (z < 0.25) return vec3(0.0);
  vec2 uv = vec2(dot(d, R), dot(d, U)) / z * vec2(0.82, 1.08) + 0.5;
  if (uv.x <= 0.0 || uv.x >= 1.0 || uv.y <= 0.0 || uv.y >= 1.0) return vec3(0.0);
  vec2 e = smoothstep(vec2(0.0), vec2(0.1), uv) * smoothstep(vec2(1.0), vec2(0.9), uv);
  vec2 st = tile + clamp(uv, 0.004, 0.996) * 0.5;
  vec3 tex = textureLod(uVisions, st, 0.0).rgb;
  tex = mix(vec3(dot(tex, vec3(0.3, 0.6, 0.1))), tex, 0.62) * vec3(0.85, 0.96, 1.12);
  return tex * e.x * e.y;
}

vec3 visions(vec3 d) {
  vec3 acc = vec3(0.0);
${visionCalls()}
  return acc;
}

// Everything a ray leaving the gem can see.
vec3 sampleExit(vec3 Pw, vec3 Dw) {
  vec3 c = envLights(Dw);
  c += sparkles(Dw) * vec3(0.85, 0.93, 1.0) * 13.0 * uSpark;
  if (uVisionMix > 0.001) c += visions(Dw) * uVisionMix;
  if (uPlateMix > 0.001 && Dw.z < -0.02) {
    float t = (uPlateZ - Pw.z) / Dw.z;
    if (t > 0.0) {
      vec3 H = Pw + Dw * t;
      vec2 st = H.xy * uFocal / (-H.z) * vec2(uRes.y / uRes.x, 1.0) + 0.5;
      if (st.x > 0.0 && st.x < 1.0 && st.y > 0.0 && st.y < 1.0) {
        vec4 tx = textureLod(uPlate, st, 0.0);
        c = c * (1.0 - tx.a * uPlateMix) + tx.rgb * uPlateMix * 2.6;
      }
    }
  }
  return c;
}

vec3 aces(vec3 x) {
  return clamp((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0);
}

void main() {
  vec2 p = (gl_FragCoord.xy - 0.5 * uRes) / uRes.y;
  vec3 rd = normalize(vec3(p, -uFocal));
  vec3 C = uGemPos;
  float s = uGemScale;

  vec3 gem = vec3(0.0);
  float cover = 0.0;

  // Bounding sphere first: most pixels never touch the stone.
  float b = dot(rd, C);
  float disc = b * b - (dot(C, C) - s * s * BOUND2);
  if (disc > 0.0 && uAlpha > 0.001 && s > 0.0005) {
    vec3 ol = (-C) * uGemRot / s;
    vec3 dl = rd * uGemRot;
    float tN = -1e9;
    float tF = 1e9;
    vec3 nN = vec3(0.0, 1.0, 0.0);
    for (int i = 0; i < NP; i++) {
      vec4 pl = uPlanes[i];
      float dn = dot(pl.xyz, dl);
      float dist = pl.w - dot(pl.xyz, ol);
      if (dn < -1e-6) {
        float t = dist / dn;
        if (t > tN) { tN = t; nN = pl.xyz; }
      } else if (dn > 1e-6) {
        tF = min(tF, dist / dn);
      } else if (dist < 0.0) {
        tN = 1e9;
      }
    }

    if (tN < tF && tF > 0.0) {
      bool inside = tN < 0.0;
      vec3 pos = ol;
      vec3 dir = dl;
      vec3 surf = vec3(0.0);
      float fres = 0.0;
      if (!inside) {
        pos = ol + dl * tN;
        float cosI = clamp(dot(-dl, nN), 0.0, 1.0);
        fres = F0 + (1.0 - F0) * pow(1.0 - cosI, 5.0);
        vec3 rw = uGemRot * reflect(dl, nN);
        // First-surface reflection, contrast-curved: crisp glints where a
        // light is caught, but no broad sheet hiding the interior.
        surf = envLights(rw) + sparkles(rw) * vec3(0.85, 0.93, 1.0) * 13.0 * uSpark;
        surf = pow(surf, vec3(1.6)) * 0.32;
        dir = refract(dl, nN, 1.0 / IOR);
      }

      vec3 acc = vec3(0.0);
      float thr = 1.0;
      float path = 0.0;
      // Blue bends hardest: spread the index across the three channels.
      vec3 iors = vec3(IOR - uFire, IOR, IOR + uFire * 1.35);
      for (int bnc = 0; bnc < NB; bnc++) {
        float te = 1e9;
        vec3 ne = vec3(0.0, 1.0, 0.0);
        for (int i = 0; i < NP; i++) {
          vec4 pl = uPlanes[i];
          float dn = dot(pl.xyz, dir);
          if (dn > 1e-5) {
            float t = (pl.w - dot(pl.xyz, pos)) / dn;
            if (t < te) { te = t; ne = pl.xyz; }
          }
        }
        te = clamp(te, 0.0, 8.0);
        pos += dir * te;
        path += te;
        float cosI = dot(dir, ne);
        float sin2 = max(0.0, 1.0 - cosI * cosI);
        vec3 k = vec3(1.0) - iors * iors * sin2;
        float F = 1.0;
        if (k.g > 0.0) {
          F = F0 + (1.0 - F0) * pow(1.0 - sqrt(k.g), 5.0);
          vec3 Pw = C + (uGemRot * pos) * s;
          vec3 ks = sqrt(max(k, vec3(0.0)));
          vec3 dR = uGemRot * (iors.r * dir + (ks.r - iors.r * cosI) * ne);
          vec3 dG = uGemRot * (iors.g * dir + (ks.g - iors.g * cosI) * ne);
          vec3 dB = uGemRot * (iors.b * dir + (ks.b - iors.b * cosI) * ne);
          vec3 e = vec3(sampleExit(Pw, dR).r, sampleExit(Pw, dG).g, sampleExit(Pw, dB).b);
          e *= step(vec3(0.0), k);
          acc += thr * (1.0 - F) * e * exp(-ABSORB * path);
        }
        thr *= F;
        dir = dir - 2.0 * cosI * ne;
        if (thr < 0.015) break;
      }
      // Light still trapped after the last bounce becomes inner glow.
      acc += thr * exp(-ABSORB * path) * vec3(0.03, 0.17, 0.85) * 0.6;

      gem = inside ? acc : acc * (1.0 - fres) + surf * fres;

      // 1px analytic edge: the chord through the gem shrinks to zero at
      // the silhouette.
      float chord = tF - max(tN, 0.0);
      float pxl = max(-C.z, 0.2) / (uRes.y * uFocal * s);
      cover = inside ? 1.0 : clamp(chord / (pxl * 2.5), 0.0, 1.0);
    }
  }

  gem = pow(aces(gem * 1.15), vec3(1.0 / 2.2));
  cover *= uAlpha;

  // ---- Glow, rays and diffraction spikes around the stone (additive) ----
  vec3 glow = vec3(0.0);
  if (uGlow > 0.001 && C.z < -0.3) {
    vec2 gc = C.xy * uFocal / (-C.z);
    float gr = s * uFocal / (-C.z);
    vec2 q = p - gc;
    float rn = length(q) / max(gr, 1e-4);
    float halo = exp(-rn * rn * 1.05) * 0.4 + exp(-rn * 1.15) * 0.12;
    float ang = atan(q.y, q.x);
    float rays = pow(0.5 + 0.5 * sin(ang * 7.0 + uTime * 0.13 + sin(ang * 3.0 - uTime * 0.09) * 1.4), 7.0);
    rays *= exp(-rn * 0.5) * smoothstep(0.5, 1.5, rn);
    float spikeH = exp(-abs(q.y) / (gr * 0.022)) * exp(-abs(q.x) / (gr * 1.9));
    float spikeV = exp(-abs(q.x) / (gr * 0.018)) * exp(-abs(q.y) / (gr * 0.7));
    glow += vec3(0.16, 0.4, 1.0) * halo;
    glow += vec3(0.28, 0.52, 1.0) * rays * 0.15;
    glow += vec3(0.7, 0.85, 1.0) * (spikeH * 0.28 + spikeV * 0.1);
    if (uPulse > 0.001) {
      float ring = smoothstep(0.055, 0.0, abs(rn - (0.9 + uPulse * 5.0))) * (1.0 - uPulse);
      glow += vec3(0.55, 0.78, 1.0) * ring * 1.3;
      glow += vec3(0.2, 0.45, 1.0) * halo * (1.0 - uPulse) * 1.5;
    }
    glow *= uGlow * uAlpha;
  }
  glow += (h21(gl_FragCoord.xy + fract(uTime) * 61.0) - 0.5) / 255.0 * step(0.002, glow.b);

  // Premultiplied output: gem over transparent, glow added on top.
  vec3 rgb = gem * cover + glow * (1.0 - cover * 0.55);
  float a = cover;

  // Whiteout at the very peak of the dive hides the cut between scenes.
  float fl = smoothstep(0.55, 1.0, uFlash);
  rgb = mix(rgb, vec3(0.93, 0.97, 1.0), fl);
  a = mix(a, 1.0, fl);

  fragColor = vec4(max(rgb, 0.0), a);
}`;
}
