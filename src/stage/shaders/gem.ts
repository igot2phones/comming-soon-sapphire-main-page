import { PAIRS } from "../cuts";

/**
 * The stone. An analytic ray tracer for a convex solid made of half-spaces:
 * enter through the nearest-facing plane, bend at sapphire's index of
 * refraction, then follow the light around inside. At every facet some of
 * it escapes (Fresnel), split into three slightly different wavelengths,
 * and long paths come out bluer (Beer–Lambert).
 *
 * Output is premultiplied; alpha doubles as the mask for light shafts.
 */
export const GEM_FRAG = `#version 300 es
precision highp float;
precision highp samplerCube;
#define MAX_PAIRS ${PAIRS}

uniform vec4 uPairs[MAX_PAIRS];
uniform float uHeat[MAX_PAIRS];
// How many are in use. Not a constant on purpose: Direct3D's compiler unrolls
// loops it can count, which takes it seconds here and gains nothing.
uniform int uCount;
uniform vec2 uCaps;
uniform float uBound;
uniform vec3 uPos;
uniform float uScale;
uniform mat3 uRot;
uniform float uFocal;
uniform float uAspect;
uniform float uPixel; // height of one pixel in screen units

uniform samplerCube uEnv;
uniform mat3 uEnvRot;
uniform int uBounces;

uniform float uAlpha;
uniform float uEnergy;
uniform float uFire;
uniform vec3 uKey; // the visitor's light
uniform float uKeyGain;
uniform float uPortal;
uniform float uTime;

uniform sampler2D uPlate;
uniform vec4 uPlateRect;
uniform float uPlateMix;

in vec2 vUv;
out vec4 outColor;

const float IOR = 1.77;
const float F0 = 0.0773;
const vec3 ABSORB = vec3(1.30, 0.56, 0.050);

vec3 sky(vec3 d, float lod) {
  return textureLod(uEnv, uEnvRot * d, lod).rgb;
}
// The visitor's own light: a small hot core that glints off whichever facet
// lines up, inside a broad soft sheen.
vec3 keyLight(vec3 d) {
  float k = max(dot(d, uKey), 0.0);
  float core = smoothstep(0.9975, 0.9994, k);
  float k4 = k * k * k * k;
  float k16 = k4 * k4 * k4 * k4;
  return (vec3(0.92, 0.97, 1.0) * core * 9.0 + vec3(0.30, 0.58, 1.0) * (k16 * 0.55 + k4 * 0.05)) * uKeyGain;
}
float fresnel(float ci, float ct) {
  // Leaving the stone: exact, unpolarised.
  float rs = (IOR * ci - ct) / (IOR * ci + ct);
  float rp = (IOR * ct - ci) / (IOR * ct + ci);
  return 0.5 * (rs * rs + rp * rp);
}

// Safe to divide by. Keeps the sign: a ray almost parallel to a facet must
// miss it far behind, not far ahead, or that pixel drops out of the stone.
float apart(float d) {
  return abs(d) < 1e-6 ? (d < 0.0 ? -1e-6 : 1e-6) : d;
}

// Light dancing on the inner walls, like the floor of a pool.
float caustic(vec3 p) {
  vec3 q = p * 4.2;
  float t = uTime * 0.45;
  for (int i = 0; i < 3; i++)
    q += 0.62 * sin(q.yzx * 1.55 + t * vec3(1.0, 0.8, 1.2) + float(i) * 1.9);
  float ridge = abs(sin(q.x) * sin(q.y + 1.0) + 0.5 * sin(q.z));
  return pow(1.0 - min(ridge, 1.0), 9.0);
}

void main() {
  vec2 sp = (vUv - 0.5) * vec2(uAspect, 1.0);
  vec3 rd = normalize(vec3(sp, -uFocal));

  float b = dot(rd, uPos);
  float disc = b * b - (dot(uPos, uPos) - uScale * uScale * uBound * uBound);
  if (disc < 0.0) discard;

  vec3 ro = (-uPos) * uRot / uScale;
  vec3 dl = rd * uRot;

  // ---- entry ----
  float tN = -1e9;
  float tB = -1e9; // runner-up: tells us how close the nearest edge is
  float tF = 1e9;
  vec3 nN = vec3(0.0, 1.0, 0.0);
  vec3 nB = nN;
  int hit = -1;
  for (int i = 0; i < uCount; i++) {
    vec4 q = uPairs[i];
    float h = q.x * dl.x + q.z * dl.z;
    float v = q.y * dl.y;
    float ph = q.x * ro.x + q.z * ro.z;
    float pv = q.w - q.y * ro.y;
    float dn = v + h;
    float t = (pv - ph) / apart(dn);
    if (dn < 0.0) {
      if (t > tN) { tB = tN; nB = nN; tN = t; nN = q.xyz; hit = i; }
      else if (t > tB) { tB = t; nB = q.xyz; }
    } else tF = min(tF, t);
    dn = v - h;
    t = (pv + ph) / apart(dn);
    if (dn < 0.0) {
      if (t > tN) { tB = tN; nB = nN; tN = t; nN = vec3(-q.x, q.y, -q.z); hit = i; }
      else if (t > tB) { tB = t; nB = vec3(-q.x, q.y, -q.z); }
    } else tF = min(tF, t);
  }
  {
    float dy = abs(dl.y) < 1e-6 ? 1e-6 : dl.y;
    float t1 = (uCaps.x - ro.y) / dy;
    float t2 = (-uCaps.y - ro.y) / dy;
    float near = min(t1, t2);
    if (near > tN) { tB = tN; nB = nN; tN = near; nN = vec3(0.0, dy < 0.0 ? 1.0 : -1.0, 0.0); hit = -1; }
    else if (near > tB) { tB = near; nB = vec3(0.0, dy < 0.0 ? 1.0 : -1.0, 0.0); }
    tF = min(tF, max(t1, t2));
  }
  if (tN >= tF || tF <= 0.0) discard;

  bool inside = tN < 0.0;
  vec3 pos = ro;
  vec3 dir = dl;
  vec3 surface = vec3(0.0);
  vec3 through = vec3(0.0);
  float fr = 0.0;
  float cover = 1.0;

  if (!inside) {
    pos = ro + dl * tN;
    float px = -uPos.z * uPixel / (uFocal * uScale);
    // Distance to the nearest facet edge, measured in the facet's plane.
    float sinE = sqrt(max(1.0 - dot(nN, nB) * dot(nN, nB), 1e-3));
    float edge = (tN - tB) * -dot(nB, dl) / sinE;
    float bevel = 1.0 - smoothstep(0.0, max(0.008, px * 2.2), abs(edge));
    float ci = clamp(dot(-dl, nN), 0.0, 1.0);
    fr = F0 + (1.0 - F0) * pow(1.0 - ci, 5.0);
    vec3 rw = uRot * reflect(dl, nN);
    surface = sky(rw, 0.4) + keyLight(rw);
    if (bevel > 0.0) {
      // Polished edges are narrow facets of their own, halfway between their
      // neighbours: one even glint along the whole line, no sub-pixel sparks.
      vec3 re = uRot * reflect(dl, normalize(nN + nB));
      surface = mix(surface, sky(re, 3.6) + keyLight(re) * 0.35, bevel);
    }
    surface *= (0.62 + bevel * 1.3) * vec3(0.80, 0.90, 1.10);
    // Facets fresh off the wheel are still glowing.
    if (hit >= 0) through += uHeat[hit] * (0.07 + 1.6 * bevel) * vec3(0.42, 0.72, 1.35) * 1.8;
    dir = refract(dl, nN, 1.0 / IOR);
    // Silhouette anti-aliasing: the chord shrinks to nothing at the rim.
    cover = clamp((tF - tN) / (px * 2.6), 0.0, 1.0);

    // The page's own headline, seen straight through the front facets.
    if (uPlateMix > 0.001) {
      vec3 P = uPos + (uRot * pos) * uScale;
      vec3 tint = exp(-ABSORB * 0.55);
      for (int c = 0; c < 3; c++) {
        // One colour at a time, each bent a little differently.
        vec3 one = vec3(c == 0, c == 1, c == 2);
        vec3 dw = uRot * refract(dl, nN, 1.0 / (1.34 + float(c) * 0.045));
        float tp = (uPos.z - uScale * 1.15 - P.z) / min(dw.z, -0.05);
        vec3 H = P + dw * tp;
        vec2 st = (H.xy * uFocal / -H.z - uPlateRect.xy) / (uPlateRect.zw - uPlateRect.xy);
        vec2 ink = all(greaterThan(st, vec2(0.0))) && all(lessThan(st, vec2(1.0)))
          ? textureLod(uPlate, st, 0.0).rg : vec2(0.0);
        through += one * max(ink.r, ink.g * 0.85) * uPlateMix * 0.85 * (0.35 + 0.65 * tint);
      }
    }
  } else {
    // Just below the table the view would snap from refracted to straight;
    // ease between the two as the camera sinks in.
    float depth = uCaps.x - ro.y;
    vec3 bent = refract(dl, vec3(0.0, 1.0, 0.0), 1.0 / IOR);
    dir = normalize(mix(bent, dl, smoothstep(0.0, 0.5, depth)));
  }

  // ---- around the inside ----
  vec3 iors = vec3(IOR - uFire, IOR, IOR + uFire * 1.4);
  vec3 acc = vec3(0.0);
  float thr = 1.0;
  float path = 0.0;
  for (int k = 0; k < uBounces; k++) {
    float te = 1e9;
    float tE = 1e9;
    vec3 ne = vec3(0.0, 1.0, 0.0);
    for (int i = 0; i < uCount; i++) {
      vec4 q = uPairs[i];
      float h = q.x * dir.x + q.z * dir.z;
      float v = q.y * dir.y;
      float ph = q.x * pos.x + q.z * pos.z;
      float pv = q.w - q.y * pos.y;
      float dn = v + h;
      float ds = pv - ph;
      if (dn > 1e-5 && ds < tE * dn) {
        float t = ds / dn;
        if (t < te) { tE = te; te = t; ne = q.xyz; } else tE = t;
      }
      dn = v - h;
      ds = pv + ph;
      if (dn > 1e-5 && ds < tE * dn) {
        float t = ds / dn;
        if (t < te) { tE = te; te = t; ne = vec3(-q.x, q.y, -q.z); } else tE = t;
      }
    }
    bool culet = false;
    if (dir.y > 1e-5) {
      float t = (uCaps.x - pos.y) / dir.y;
      if (t < te) { tE = te; te = t; ne = vec3(0.0, 1.0, 0.0); } else tE = min(tE, t);
    } else if (dir.y < -1e-5) {
      float t = (-uCaps.y - pos.y) / dir.y;
      if (t < te) { tE = te; te = t; ne = vec3(0.0, -1.0, 0.0); culet = true; } else tE = min(tE, t);
    }
    te = max(te, 0.0);

    // The way out: once the culet opens there is nothing behind it but sky.
    if (k == 0 && inside && culet && uPortal > 0.0) {
      vec2 P = (pos + dir * te).xz;
      float gap = 1e3;  // to the opening's edge
      float wide = 1e3; // its radius
      for (int i = 0; i < uCount; i++) {
        vec4 q = uPairs[i];
        float l = max(length(q.xz), 1e-3);
        float w = (q.w + q.y * uCaps.y) / l;
        gap = min(gap, w - abs(dot(q.xz, P)) / l);
        wide = min(wide, w);
      }
      float rim = exp(-max(gap, 0.0) / max(wide, 1e-3) * 11.0);
      cover = 1.0 - uPortal * (1.0 - rim * 0.75);
      acc = mix(acc, vec3(0.0), uPortal) + vec3(0.42, 0.74, 1.35) * rim * rim * 2.6 * uPortal;
      thr *= 1.0 - uPortal;
    }

    pos += dir * te;
    path += te;
    if (k < 2 && inside && !culet)
      acc += thr * caustic(pos) * vec3(0.08, 0.34, 1.0) * 0.42 * smoothstep(0.02, 0.4, te);
    float ci = dot(dir, ne);
    float s2 = max(0.0, 1.0 - ci * ci);
    vec3 kt = vec3(1.0) - iors * iors * s2;
    float F = 1.0;
    if (kt.g > 0.0) {
      F = fresnel(ci, sqrt(kt.g));
      vec3 ct = sqrt(max(kt, vec3(0.0)));
      float lod = float(k) * 0.55;
      vec3 dR = uRot * (iors.r * dir + (ct.r - iors.r * ci) * ne);
      vec3 dG = uRot * (iors.g * dir + (ct.g - iors.g * ci) * ne);
      vec3 dB = uRot * (iors.b * dir + (ct.b - iors.b * ci) * ne);
      vec3 e = vec3(sky(dR, lod).r, sky(dG, lod).g, sky(dB, lod).b) + keyLight(dG);
      e *= step(vec3(0.0), kt);
      acc += thr * (1.0 - F) * e * exp(-ABSORB * path);
    }
    thr *= F;
    if (thr < 0.02) break;
    dir -= 2.0 * ci * ne;
  }
  // Whatever is still trapped reads as the stone's own velvet.
  acc += thr * exp(-ABSORB * path * 0.8) * vec3(0.10, 0.34, 1.15) * 0.55;

  acc *= vec3(1.0, 1.12, 1.30);
  vec3 col = (inside ? acc : acc * (1.0 - fr) + surface * fr) * uEnergy + through;
  float a = clamp(cover, 0.0, 1.0) * uAlpha;
  outColor = vec4(min(col, vec3(40.0)) * a, a);
}`;
