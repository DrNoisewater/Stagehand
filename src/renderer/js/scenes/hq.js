/**
 * The moving backgrounds (4.41 overhaul): ten scenes drawn on the graphics card, behind the highway or
 * filling the Jam screen. visuals.js draws every one the same way: the scene into its own picture
 * (a share of the window, `scale`) that also sees its last frame, then a soft glow round the bright
 * parts (two sizes) and a film-like finish.
 *
 * Inputs (set each frame in visuals.js): the music (uEnergy, uKick, uSnap, uBeats, uBands, the
 * spectrum and waveform), your playing (uGuitar) and the last notes (uHits), plus eased ones:
 *   uPush   the kick, eased in and out       uTravel how far we've moved (faster when louder)
 *   uSince  seconds since the last beat      uSweep  a slow clock for moving lights
 *   uSlow   the song over the last few seconds: loudness, bass, mids, highs
 *   uForm   the look (changes every 8 beats, eased)   uScheme the colours (every 16 beats, eased)
 * uNoise3 is a small block of smooth 3D noise made once (visuals.js).
 *
 * Every scene keeps the middle and bottom calmer behind the highway, and goes gentle with the app's
 * calm setting or Windows' reduced motion.
 */
import { STRING_RGB } from '../music-features.js';

export const SCENE_LIST = [
  { id: 'nebula', name: 'Nebula', desc: 'Fly through glowing gas clouds, lit by a star that beats with the kick', scale: 0.6 },
  { id: 'swarm', name: 'Swarm', desc: '65,000 sparks in 3D that gather into shapes every 8 beats', scale: 0.85 },
  { id: 'mandala', name: 'Mandala', desc: 'A cathedral rose window, the music shining through it', scale: 0.75 },
  { id: 'strings', name: 'Strings', desc: 'A neck of light: six strings that ring when the notes are played', scale: 0.8 },
  { id: 'valhalla', name: 'Valhalla', desc: 'The end of the road: a rune gate in the sky, fire, aurora and a sea of lights', scale: 0.7 },
  { id: 'chrome', name: 'Liquid chrome', desc: 'Liquid metal in a photo studio, a ring of light dancing to the song in its reflection', scale: 0.7 },
  { id: 'space', name: 'Deep space', desc: 'Drift slowly through the stars; play faster and you speed into a wormhole', scale: 0.7 },
  { id: 'warp', name: 'Light tunnel', desc: 'Race down a tunnel of light that changes shape every 8 beats', scale: 0.85 },
  { id: 'sunset', name: 'Sunset drive', desc: 'Drive into a neon sunset past palm trees and a city on the horizon', scale: 0.7 },
  { id: 'borealis', name: 'Northern lights', desc: 'Aurora over snowy mountains, a forest and a little cabin by a still lake', scale: 0.7 },
  { id: 'lightshow', name: 'Light show', desc: 'A full arena rig: moving heads on a real truss, an LED wall, lasers and blinders', scale: 0.75 },
];

export const VERT = `#version 300 es
out vec2 vUv;
void main() {
  vec2 p = vec2(float((gl_VertexID << 1) & 2), float(gl_VertexID & 2));
  vUv = p;
  gl_Position = vec4(p * 2.0 - 1.0, 0.0, 1.0);
}`;

// Shared by every scene: inputs, noise, colour, a camera, beams of light.
export const HEAD = `#version 300 es
precision highp float;
precision highp sampler3D;
in vec2 vUv;
layout(location = 0) out vec4 o;
uniform vec2 uRes;
uniform float uTime, uPhase, uDt, uEnergy, uKick, uSnap, uBeats, uHighway, uHue;
uniform vec4 uBands;
uniform vec4 uGuitar;
uniform vec4 uHits[8];
uniform sampler2D uSpec, uWave, uPrev;
uniform float uPush, uTravel, uSince, uSweep, uCalm, uForm, uScheme, uRush, uSpace;
uniform vec4 uSlow;
uniform sampler3D uNoise3;
#define PI 3.14159265
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p) {
  vec2 i = floor(p), f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1, 0)), u.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), u.x), u.y);
}
float fbm(vec2 p) { float v = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 5; i++) { v += a * noise(p); p = m * p; a *= 0.5; } return v; }
float fbm3(vec2 p) { float v = 0.0, a = 0.5; mat2 m = mat2(1.6, 1.2, -1.2, 1.6); for (int i = 0; i < 3; i++) { v += a * noise(p); p = m * p; a *= 0.5; } return v; }
mat2 rot(float a) { float c = cos(a), s = sin(a); return mat2(c, -s, s, c); }
vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0, 4, 2), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
vec3 pal(float t) { return 0.5 + 0.5 * cos(6.2831 * (t + vec3(0.0, 0.33, 0.67) + uHue)); }
vec3 hueShift(vec3 c, float a) { const vec3 k = vec3(0.57735); float ca = cos(a); return c * ca + cross(k, c) * sin(a) + k * dot(k, c) * (1.0 - ca); }
float spec(float x) { return texture(uSpec, vec2(clamp(x, 0.0, 1.0), 0.5)).r; }
float wave(float x) { return texture(uWave, vec2(fract(x), 0.5)).r * 2.0 - 1.0; }
vec3 stringRGB(float s) {
  ${STRING_RGB.map((c, i) => `if (s < ${i}.5) return vec3(${c.map((v) => v.toFixed(3)).join(', ')});`).join('\n  ')}
  return vec3(1.0);
}
vec2 cen(vec2 frag) { return (frag - 0.5 * uRes) / uRes.y; }
float sat(float x) { return clamp(x, 0.0, 1.0); }
vec3 prevAt(vec2 uv) { return texture(uPrev, clamp(uv, vec2(0.001), vec2(0.999))).rgb; }
// smooth 3D noise from a small baked block (repeats every 16 units)
float n3(vec3 p) { return texture(uNoise3, p * 0.0625).r; }
float fbm3d(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++) { v += a * n3(p); p = p * 2.02 + vec3(5.1, 1.3, 7.7); a *= 0.5; } return v; }
// a camera, x right and y up
vec3 camRay(vec2 p, vec3 ro, vec3 ta, float f, out vec3 uu, out vec3 vv, out vec3 ww) {
  ww = normalize(ta - ro); uu = normalize(cross(vec3(0.0, 1.0, 0.0), ww)); vv = cross(ww, uu);
  return normalize(p.x * uu + p.y * vv + f * ww);
}
// where a point shows on screen for that camera; z = how far in front
vec3 project(vec3 q, vec3 ro, vec3 uu, vec3 vv, vec3 ww, float f) { vec3 v = q - ro; float z = dot(v, ww); return vec3(vec2(dot(v, uu), dot(v, vv)) * f / max(z, 1e-3), z); }
float boxHit(vec3 ro, vec3 rd, vec3 bmin, vec3 bmax, out vec3 n) {
  vec3 inv = 1.0 / rd;
  vec3 t0 = (bmin - ro) * inv, t1 = (bmax - ro) * inv;
  vec3 tmin = min(t0, t1), tmax = max(t0, t1);
  float tn = max(max(tmin.x, tmin.y), tmin.z), tf = min(min(tmax.x, tmax.y), tmax.z);
  n = vec3(0.0);
  if (tn > tf || tn < 0.0) return -1.0;
  n = -sign(rd) * step(tmin.yzx, tmin.xyz) * step(tmin.zxy, tmin.xyz);
  return tn;
}
// nearest approach of the view ray to a line through o along d: x distance, y along the ray, z along the line
vec3 near(vec3 ro, vec3 rd, vec3 o, vec3 d) {
  vec3 w = ro - o;
  float b = dot(rd, d), dw = dot(rd, w), e = dot(d, w);
  float den = max(1.0 - b * b, 1e-5);
  float t = (b * e - dw) / den;
  float s = e + b * t;
  return vec3(length(w + rd * t - d * s), t, s);
}
// a beam of light seen through haze: lens o, pointing d, starting width r0, widening k, ending at len,
// the view ray stopping at tmax. P = the point of the beam nearest the ray, off = from the beam's middle to the ray.
float beam(vec3 ro, vec3 rd, vec3 o, vec3 d, float r0, float k, float len, float tmax, out vec3 P, out vec3 off) {
  vec3 w = ro - o;
  float b = dot(rd, d), dw = dot(rd, w), e = dot(d, w);
  float den = max(1.0 - b * b, 1e-5);
  float t = clamp((b * e - dw) / den, 0.0, tmax);
  float s = e + b * t;
  P = o + d * max(s, 0.0);
  off = ro + rd * t - P;
  if (s <= 0.0) return 0.0;
  float r = r0 + k * s;
  return exp(-dot(off, off) / (r * r)) / (r * (0.3 + sqrt(den))) * smoothstep(len, len * 0.92, s);
}
float rayDist(vec3 ro, vec3 rd, vec3 q) { vec3 v = q - ro; return length(v - rd * max(dot(v, rd), 0.0)); }
float sdSeg(vec2 p, vec2 a, vec2 b) { vec2 pa = p - a, ba = b - a; float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0); return length(pa - ba * h); }
// five stage colour pairs; the show moves to the next every 16 beats (uScheme)
vec3 schA(float i) { i = mod(i, 5.0); return i < 1.0 ? vec3(1.0, 0.14, 0.5) : i < 2.0 ? vec3(1.0, 0.5, 0.1) : i < 3.0 ? vec3(0.12, 0.3, 1.0) : i < 4.0 ? vec3(0.1, 1.0, 0.45) : vec3(0.72, 0.16, 1.0); }
vec3 schB(float i) { i = mod(i, 5.0); return i < 1.0 ? vec3(0.1, 0.78, 1.0) : i < 2.0 ? vec3(1.0, 0.9, 0.75) : i < 3.0 ? vec3(1.0, 0.1, 0.2) : i < 4.0 ? vec3(0.6, 0.2, 1.0) : vec3(1.0, 0.68, 0.12); }
vec3 colA() { float f = floor(uScheme); return mix(schA(f), schA(f + 1.0), smoothstep(0.0, 1.0, fract(uScheme))); }
vec3 colB() { float f = floor(uScheme); return mix(schB(f), schB(f + 1.0), smoothstep(0.0, 1.0, fract(uScheme))); }
`;

const NEBULA = `
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  p.y -= 0.1 * uHighway;
  float tr = uTravel * 0.45;
  vec3 ro = vec3(sin(tr * 0.05) * 1.5, cos(tr * 0.04) * 1.0, tr);
  vec3 rd = normalize(vec3(p * (1.0 - 0.06 * uPush), 1.2));
  rd.xy *= rot(tr * 0.012 + 0.2 * sin(tr * 0.03));
  float sch = floor(uScheme), sb = smoothstep(0.0, 1.0, fract(uScheme));
  float turn = (sch + sb) * 1.25 + uHue * 2.0;
  vec3 cDeep = hueShift(vec3(0.2, 0.03, 0.38), turn);
  vec3 cFold = hueShift(vec3(0.03, 0.45, 0.9), turn);
  vec3 cHot = hueShift(vec3(1.0, 0.42, 0.22), turn * 0.5);
  vec3 coreC = mix(vec3(1.0, 0.85, 0.7), hue(uGuitar.z), uGuitar.w * uGuitar.x * 0.7);
  vec3 core = ro + vec3(sin(tr * 0.1) * 1.4, 0.35 + cos(tr * 0.13) * 0.6, 9.0);
  float coreI = 0.7 + uEnergy * 1.0 + uPush * 1.6 + uGuitar.x * uGuitar.w * 1.0;
  vec3 acc = vec3(0.0);
  float trans = 1.0;
  float jit = hash(gl_FragCoord.xy + fract(uTime * 7.0));
  float t = 0.6 + jit * 0.45;
  for (int i = 0; i < 26; i++) {
    vec3 q = ro + rd * t;
    vec3 w = vec3(n3(q * 0.22 + 3.0), n3(q * 0.22 + 11.0), n3(q * 0.22 + 23.0)) - 0.5;
    vec3 qq = q * 0.3 + w * (2.4 + uBands.x * 0.8);
    float d = fbm3d(qq + vec3(0.0, 0.0, uPhase * 0.02));
    float dens = smoothstep(0.54 - uSlow.x * 0.03, 0.84, d); dens *= dens;
    if (dens > 0.002) {
      float dust = smoothstep(0.52, 0.72, n3(q * 0.55 + w * 3.0 + 40.0));
      float dl = length(q - core);
      float lit = coreI / (1.0 + dl * dl * 0.12);
      vec3 em = mix(cDeep, cFold, smoothstep(0.42, 0.72, d));
      em = mix(em, cHot, smoothstep(0.62, 0.86, d) * (0.35 + uBands.z * 0.8));
      em += coreC * lit * 0.35 * smoothstep(0.5, 0.8, d);
      vec3 c = em * (0.22 + lit * 0.75) * (1.0 - dust * 0.85);
      float a = dens * 0.22 * (1.0 + dust * 3.0);
      acc += trans * c * a;
      trans *= 1.0 - a;
      if (trans < 0.03) break;
    }
    t += 0.42 * (1.0 + t * 0.05);
  }
  // stars rushing past, behind the gas
  vec3 stars = vec3(0.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    float z = fract(fk / 3.0 - tr * 0.018);
    float scale = mix(28.0, 3.0, z);
    vec2 g = rd.xy / rd.z * scale + fk * 17.0;
    vec2 id = floor(g);
    float h = hash(id + fk * 3.1);
    vec2 f = fract(g) - 0.5 - (vec2(hash(id + 1.7), hash(id + 2.9)) - 0.5) * 0.6;
    float fade = smoothstep(0.0, 0.25, z) * smoothstep(1.0, 0.75, z);
    stars += mix(vec3(0.7, 0.8, 1.0), vec3(1.0, 0.85, 0.7), hash(id + 7.0)) * smoothstep(0.93, 1.0, h) * exp(-length(f) * (30.0 - z * 18.0)) * fade * (0.6 + uBands.w * 1.5);
  }
  vec3 col = acc + stars * trans;
  // the heart of the nebula: a bright star with spikes, beating with the kick
  vec3 cv = core - ro; cv.xy *= rot(-(tr * 0.012 + 0.2 * sin(tr * 0.03)));
  vec2 sp = cv.xy / cv.z * 1.2 / (1.0 - 0.06 * uPush);
  vec2 dp = p - sp;
  float spikes = exp(-abs(dp.x) * 600.0 - abs(dp.y) * 9.0) + exp(-abs(dp.y) * 600.0 - abs(dp.x) * 9.0);
  col += coreC * (exp(-length(dp) * 26.0) * 0.45 + exp(-length(dp) * 160.0) * 2.0 + spikes * 0.5) * coreI * (0.35 + 0.65 * trans);
  // lightning through the clouds on the hits
  float ridgeN = 1.0 - abs(fbm(p * 3.0 + vec2(uBeats * 1.7, 0.0)) * 2.0 - 1.0);
  col += mix(vec3(0.75, 0.85, 1.0), hue(uGuitar.z), uGuitar.w * 0.6) * pow(ridgeN, 40.0) * (uSnap * uSnap * 1.3 + uGuitar.y * uGuitar.w * 0.15) * smoothstep(0.5, 0.95, 1.0 - trans) * 1.6;
  // notes landing on the highway flash in their string's colour
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.2) continue;
    vec2 hpos = vec2((h.x - 0.5) * 1.5 * uRes.x / uRes.y * 0.6, -0.32 + h.y * 0.13 + 0.25 * uHighway);
    col += stringRGB(h.y) * exp(-length(p - hpos) * (9.0 - h.z * 4.0)) * exp(-h.z * 4.0) * (0.5 + 0.5 * h.w) * (0.4 + (1.0 - trans));
  }
  o = vec4(mix(prevAt(vUv), col, 0.6), 1.0);
}`;

const MANDALA = `
vec3 jewel(float k) {
  k = mod(k, 6.0);
  return k < 1.0 ? vec3(0.06, 0.2, 1.0) : k < 2.0 ? vec3(1.0, 0.06, 0.1) : k < 3.0 ? vec3(0.04, 0.75, 0.32)
       : k < 4.0 ? vec3(1.0, 0.68, 0.08) : k < 5.0 ? vec3(0.5, 0.1, 0.9) : vec3(0.08, 0.62, 0.95);
}
float glassTex(vec2 q, float id) {
  vec2 s = rot(id * 1.7) * q;
  return 0.62 + 0.5 * fbm3(s * vec2(38.0, 9.0) + id * 5.0) - 0.25 * smoothstep(0.96, 1.0, hash(floor(q * 220.0)));
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec2 wc = vec2(0.0, 0.1 * uHighway);
  float S = 1.0 - 0.15 * uHighway;
  vec2 q = (p - wc) / S;
  float r = length(q), a = atan(q.y, q.x);
  float bar = uBeats / 4.0;
  float turn = floor(bar) + smoothstep(0.0, 0.3, fract(bar));
  const float R0 = 0.085, R1 = 0.3, R2 = 0.335, R3 = 0.565, R4 = 0.62, R5 = 0.665;
  const float tw = 0.0055;
  float sch = uScheme;
  // sunlight moving behind the window lights it unevenly
  vec2 sunP = vec2(sin(uSweep * 0.15) * 0.35, 0.2 + 0.15 * cos(uSweep * 0.11));
  float sun = 0.5 + 0.8 * exp(-dot(q - sunP, q - sunP) * 5.0);
  float gd = -1.0;        // how far inside the glass (negative: stone)
  vec3 gcol = vec3(0.0);  // the glass colour
  float light = 0.0;      // how much light comes through it
  float pid = 0.0;
  if (r < R0) {
    gd = R0 - r - tw;
    float w = wave(a / (2.0 * PI) + 0.5) * (0.012 + uEnergy * 0.02);
    float rose = exp(-abs(r - 0.05 - w - uBands.x * 0.008) * 200.0);
    gcol = mix(jewel(3.0 + sch), vec3(1.0, 0.9, 0.6), 0.3) + jewel(1.0 + sch) * rose * 2.0;
    light = 0.45 + uKick * 1.6 + uBands.x * 0.6;
    pid = 1.0;
  } else if (r < R1) {
    float n = 12.0, seg = 2.0 * PI / n;
    float ang = a + turn * seg * 0.25;
    pid = floor((ang + seg * 0.5) / seg);
    float u = mod(ang + seg * 0.5, seg) - seg * 0.5;
    float x = u * r, t = (r - R0) / (R1 - R0);
    float hw = seg * 0.5 * r;
    float hwA = hw * (1.0 - pow(max(t - 0.5, 0.0) / 0.5, 1.5)) * 0.88;
    gd = min(min(hwA - abs(x), r - R0), R1 - r) - tw;
    float rc = R0 + 0.6 * (R1 - R0), cr = 0.36 * seg * 0.5 * rc;
    float dc = length(vec2(x, r - rc)) - cr;
    gd = min(gd, abs(dc) - tw * 0.7);
    float inner = step(dc, 0.0);
    gcol = mix(jewel(mod(pid, 2.0) + sch), jewel(3.0 + mod(pid, 2.0) * 2.0 + sch), inner);
    float chase = exp(-mod(floor(uBeats * 2.0) - pid, 12.0) * 0.45);
    light = 0.2 + spec(0.04 + 0.1 * hash(vec2(pid, 1.0))) * 1.2 + chase * uPush * 1.6 + inner * uBands.y * 0.6;
  } else if (r < R2) {
    float n = 24.0, seg = 2.0 * PI / n;
    float ang = a - turn * seg * 0.5;
    pid = floor((ang + seg * 0.5) / seg);
    float u = mod(ang + seg * 0.5, seg) - seg * 0.5;
    float rm = (R1 + R2) * 0.5;
    gd = 0.011 - length(vec2(u * rm, r - rm));
    gcol = mix(vec3(1.0, 0.85, 0.5), jewel(5.0 + sch), mod(pid, 2.0) * 0.6);
    light = 0.3 + uBands.w * 1.6 + uSnap * 0.8;
  } else if (r < R3) {
    float n = 12.0, seg = 2.0 * PI / n;
    float rotO = -turn * seg * 0.25;
    float ang = a - rotO;
    pid = floor(ang / seg);
    float th = (pid + 0.5) * seg + rotO;
    vec2 C = vec2(cos(th), sin(th)) * 0.45;
    vec2 lp = rot(th) * (q - C);
    float dc = length(lp) - 0.1;
    float band = spec(0.3 + 0.35 * fract(pid / 12.0));
    if (dc < 0.0) {
      float dl = 1e3;
      for (int k = 0; k < 4; k++) { float ak = float(k) * PI * 0.5 + PI * 0.25; dl = min(dl, length(lp - vec2(cos(ak), sin(ak)) * 0.046) - 0.046); }
      float boss = length(lp) - 0.016;
      gd = min(min(-dc, abs(dl)), abs(boss)) - tw * 0.8;
      float lobe = step(dl, 0.0);
      gcol = boss < 0.0 ? vec3(1.0, 0.8, 0.35) : mix(jewel(4.0 + sch + mod(pid, 3.0)), jewel(sch + mod(pid, 2.0) * 2.0), lobe);
      light = 0.2 + band * 1.5 + (boss < 0.0 ? uKick : 0.0);
    } else {
      gd = min(min(dc, r - R2), R3 - r) - tw;
      gcol = jewel(2.0 + sch + mod(pid, 2.0) * 3.0);
      light = 0.15 + band * 0.8;
    }
  } else if (r < R4) {
    float n = 48.0, seg = 2.0 * PI / n;
    float ang = a + turn * seg * 0.5;
    pid = floor(ang / seg);
    float u = (fract(ang / seg) - 0.5) * seg;
    gd = min(min(abs(abs(u * r) - seg * r * 0.5), r - R3), R4 - r) - tw * 0.7;
    gd = min(gd, seg * r * 0.5 - abs(u * r) - tw * 0.6);
    gcol = jewel(mod(pid, 3.0) * 2.0 + sch);
    float chase = exp(-mod(floor(uBeats * 4.0) - pid, 48.0) * 0.3);
    light = 0.15 + spec(0.7 + 0.25 * fract(pid / 7.0)) * 1.2 + chase * uBands.w * 1.2;
  }
  float tex = glassTex(q, pid + floor(r * 20.0));
  // your notes light the glass in their string's colour at their fret's angle
  vec3 notes = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 0.8) continue;
    float rr = mix(0.6, 0.18, h.y / 5.0);
    float ang = (h.x - 0.5) * 2.0 * PI;
    notes += stringRGB(h.y) * exp(-length(q - vec2(cos(ang), sin(ang)) * rr) * 18.0) * exp(-h.z * 4.0) * (1.2 + h.w);
  }
  vec3 glass = gcol * light * tex * sun * (0.35 + 0.65 * smoothstep(0.0, 0.012, gd)) * 1.6 + gcol * notes * 2.0 + notes * 0.3;
  float edge = smoothstep(-0.0015, 0.0015, gd);
  // stone tracery: grey, lit where light spills off the glass
  float leak = exp(min(gd, 0.0) * 90.0);
  vec3 stone = vec3(0.045, 0.045, 0.055) * (0.6 + 0.4 * noise(q * 120.0)) + gcol * light * leak * 0.18 * sun;
  // the frame round the window with a line of gold drawing in over each bar
  if (r >= R4 && r < R5) {
    float frame = R5 - R4;
    stone = vec3(0.05, 0.05, 0.06) * (0.7 + 0.3 * smoothstep(0.0, frame, r - R4));
    float drawn = step(fract(-a / (2.0 * PI) + 0.25), fract(bar));
    stone += vec3(1.0, 0.75, 0.35) * exp(-abs(r - (R4 + R5) * 0.5) * 700.0) * (0.15 + drawn * (0.7 + uPush));
  }
  vec3 col = mix(stone, glass, edge);
  // the wall: a ring of wedge stones, then plain blocks, lit by the window
  if (r >= R5) {
    float spill = exp(-(r - R5) * 4.5) * (0.12 + uEnergy * 0.25 + uKick * 0.15);
    float mortar;
    if (r < 0.74) {
      float u = fract((a / (2.0 * PI) + 0.5) * 40.0);
      mortar = min(min(u, 1.0 - u) * r * 6.0, min(r - R5, 0.74 - r) * 1.2);
    } else {
      vec2 bp = q * vec2(7.0, 14.0);
      bp.x += mod(floor(bp.y), 2.0) * 0.5;
      vec2 f = fract(bp);
      mortar = min(min(f.x, 1.0 - f.x) / 7.0, min(f.y, 1.0 - f.y) / 14.0);
    }
    float m = smoothstep(0.0, 0.004, mortar);
    vec3 w = vec3(0.09, 0.08, 0.075) * (0.55 + 0.45 * fbm3(q * 30.0)) * m;
    col = w * (0.06 + spill * 1.8) * mix(vec3(1.0), jewel(sch), 0.15);
  }
  // light shafts: last frame's glass, smeared out from the window, with dust in them
  vec2 cuv = wc / vec2(uRes.x / uRes.y, 1.0) + 0.5;
  vec2 duv = (cuv - vUv) / 26.0;
  vec2 suv = vUv;
  float rays = 0.0, wgt = 1.0;
  float j = hash(gl_FragCoord.xy + fract(uTime));
  suv += duv * j;
  for (int i = 0; i < 26; i++) { suv += duv; rays += texture(uPrev, suv).a * wgt; wgt *= 0.94; }
  rays *= 0.045;
  vec3 rayC = mix(vec3(1.0, 0.85, 0.62), jewel(sch), 0.25);
  vec2 dg = p * 55.0 + vec2(sin(uTime * 0.2) * 3.0, uTime * 0.25);
  float mote = smoothstep(0.985, 1.0, hash(floor(dg))) * exp(-length(fract(dg) - 0.5) * 12.0) * (0.6 + 0.4 * sin(uTime * 3.0 + hash(floor(dg)) * 30.0));
  col += rayC * rays * (0.4 + uEnergy * 0.6) * smoothstep(R4 * S * 0.6, R5 * S * 1.3, length(p - wc));
  col += rayC * mote * rays * 6.0;
  float em = dot(glass * edge, vec3(0.3, 0.5, 0.2)) * step(r, R4);
  vec4 prev = texture(uPrev, vUv);
  o = vec4(max(col, prev.rgb * 0.5), em);
}`;

const STRINGS = `
const float NUT = -3.0, SCALE = 6.0;
float fretX(float n) { return NUT + SCALE * (1.0 - exp2(-n / 12.0)); }
float fretOf(float x) { return floor((x - 0.08) / 0.84 * 24.0 + 0.5); }
float stringZ(float k) { return (k - 2.5) * 0.19; }
float bokeh(vec2 p, float layer) {
  float sc = 0.16 * (1.0 + layer * 0.7);
  vec2 g = (p + vec2(layer * 3.1, uTime * 0.012 * (1.0 + layer))) / sc;
  vec2 id = floor(g), f = fract(g) - 0.5;
  float h = hash(id + layer * 7.0);
  vec2 c = (vec2(hash(id + 1.3), hash(id + 2.7)) - 0.5) * 0.5;
  float rr = 0.18 + 0.2 * hash(id + 4.1);
  float d = length(f - c);
  return step(0.6, h) * smoothstep(rr, rr - 0.03, d) * (0.6 + 0.4 * smoothstep(rr - 0.08, rr, d)) * h;
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec3 ro = vec3(0.35 * sin(uSweep * 0.1), 3.1 + 0.15 * sin(uSweep * 0.07), -1.9);
  vec3 ta = vec3(0.2 * sin(uSweep * 0.08), -0.9 * uHighway, 0.3);
  vec3 uu, vv, ww;
  const float F = 1.5;
  vec3 rd = camRay(p, ro, ta, F, uu, vv, ww);
  // the background: soft out-of-focus lights in the string colours
  vec3 col = vec3(0.004, 0.005, 0.012);
  for (int l = 0; l < 3; l++) {
    float fl = float(l);
    float b = bokeh(p, fl);
    vec2 g = (p + vec2(fl * 3.1, uTime * 0.012 * (1.0 + fl))) / (0.16 * (1.0 + fl * 0.7));
    float k = floor(hash(floor(g) + 9.0) * 6.0);
    col += stringRGB(k) * b * (0.025 + spec(0.05 + k * 0.15) * 0.06 + uKick * 0.03) * (1.0 - fl * 0.25);
  }
  // the fretboard: dark glass with frets of light
  float tp = (-0.03 - ro.y) / rd.y;
  if (tp > 0.0) {
    vec3 hp = ro + rd * tp;
    float inNeck = step(abs(hp.z), 0.58) * step(NUT, hp.x) * step(hp.x, fretX(24.0));
    if (inNeck > 0.0) {
      col = mix(col, vec3(0.006, 0.006, 0.01), 0.85);
      float n = -12.0 * log2(max(1e-4, 1.0 - (hp.x - NUT) / SCALE));
      float n0 = floor(n + 0.5);
      float dfx = abs(hp.x - fretX(n0)) / tp * F;
      float lit = 0.0;
      for (int i = 0; i < 8; i++) { vec4 h = uHits[i]; if (h.z < 1.2) lit += exp(-abs(n0 - fretOf(h.x)) * 3.0) * exp(-h.z * 3.0); }
      vec3 fc = n0 < 0.5 ? vec3(1.0, 0.95, 0.85) * 0.9 : vec3(0.75, 0.72, 0.68);
      col += fc * (exp(-dfx * dfx * 4e5) * 0.18 + exp(-dfx * 140.0) * 0.02) * (0.5 + uKick * 0.6 + lit * 3.0);
      // inlays
      float nf = floor(n) + 1.0;
      float mm = mod(nf, 12.0);
      float xi = (fretX(nf - 1.0) + fretX(nf)) * 0.5;
      float dot1 = (mm == 3.0 || mm == 5.0 || mm == 7.0 || mm == 9.0) ? length(vec2(hp.x - xi, hp.z)) : 1e3;
      if (mm == 0.0) dot1 = min(length(vec2(hp.x - xi, hp.z - 0.17)), length(vec2(hp.x - xi, hp.z + 0.17)));
      vec3 pearl = mix(vec3(0.8, 0.9, 1.0), hue(fract(hp.x * 0.3 + uTime * 0.05)), 0.35);
      col += pearl * smoothstep(0.05, 0.035, dot1) * (0.06 + uBands.x * 0.2) + pearl * exp(-dot1 * 30.0) * 0.02;
      // edges of the neck
      col += vec3(0.4, 0.45, 0.6) * exp(-abs(abs(hp.z) - 0.58) / tp * F * 900.0) * 0.08;
    }
  }
  // the six strings: a thin line at rest; a plucked string opens into a glowing eye from the fret to the
  // bridge (a ringing string spends most of its time at the edges of its swing), closing as the note fades
  for (int k = 0; k < 6; k++) {
    float fk = float(k);
    float zk = stringZ(fk);
    vec3 nr = near(ro, rd, vec3(0.0, 0.0, zk), vec3(1.0, 0.0, 0.0));
    if (nr.y < 0.0) continue;
    float x = nr.z;
    float band = spec(0.04 + fk * 0.15);
    float A = 0.0, run = 0.0, lit = 0.0;
    for (int i = 0; i < 8; i++) {
      vec4 h = uHits[i];
      if (h.z > 2.0 || abs(h.y - fk) > 0.5) continue;
      float xf = fretX(fretOf(h.x));
      float u = (x - xf) / (3.0 - xf);
      float env = exp(-h.z * 2.2) * (0.6 + 0.4 * h.w);
      lit = max(lit, env);
      if (u > 0.0 && u < 1.0) A += env * (sin(PI * u) + 0.25 * sin(2.0 * PI * u) * cos(uTime * 9.0 + fk));
      // a flash runs from the fret toward the bridge as the note starts
      run += exp(-abs(x - xf - h.z * 4.0) * 6.0) * exp(-h.z * 4.0) * step(xf, x) * step(x, 3.0);
    }
    float mine = uGuitar.w * uGuitar.x * exp(-abs(clamp(uGuitar.z * 12.0, 0.0, 12.0) / 2.0 - fk) * 1.2);
    // the swing, as seen on screen (it lies across the board, so it reads as width)
    float amp = abs(A) * 0.022 / nr.y * F;
    float sway = sin(x * 2.0 + uPhase * (0.7 + fk * 0.13) + fk) * (0.002 + band * 0.006);
    vec3 rp = ro + rd * nr.y;
    float dpx = length(rp - vec3(x, 0.0, zk + sway)) / nr.y * F;
    float wk = mix(0.0024, 0.0012, fk / 5.0);
    float onNeck = smoothstep(NUT - 0.02, NUT + 0.02, x) * smoothstep(3.25, 3.15, x);
    float wound = 1.0;
    if (k < 3) { float sx = x * 240.0; wound = mix(0.7 + 0.3 * cos(sx - uTime * 2.0), 0.85, sat(fwidth(sx) * 0.5)); }
    vec3 sc = stringRGB(fk);
    float rest = 0.1 + band * 0.35 + uKick * 0.08;
    float on = sat(lit * 1.3 + mine);
    vec3 coreC = mix(vec3(0.75, 0.75, 0.8) * rest, mix(sc, vec3(1.0), 0.3) * (0.9 + on * 1.6), on);
    float core = exp(-(dpx * dpx) / (wk * wk)) * wound;
    float glow = exp(-dpx / 0.005) * 0.12;
    col += (coreC * core + sc * glow * (rest + on * 1.2)) * onNeck;
    // the eye of the swing: soft inside, brighter edges
    if (amp > wk) {
      float edgeD = abs(dpx - amp);
      float eye = smoothstep(amp + wk, amp - wk, dpx) * (wk * 2.5 / amp) + exp(-(edgeD * edgeD) / (wk * wk * 1.5)) * 0.55;
      col += mix(sc, vec3(1.0), 0.2) * eye * (0.6 + on) * onNeck;
    }
    col += mix(sc, vec3(1.0), 0.6) * run * exp(-dpx / 0.003) * 1.4 * onNeck;
    // the strings light the board under them
    if (tp > 0.0) { vec3 hp = ro + rd * tp; col += sc * exp(-abs(hp.z - zk) * 40.0) * 0.025 * (rest + on * 2.0) * step(abs(hp.z), 0.58) * step(NUT, hp.x); }
  }
  // sparks thrown up from each note
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.0) continue;
    vec3 base = vec3(fretX(fretOf(h.x)) + 0.15, 0.0, stringZ(h.y));
    for (int s = 0; s < 5; s++) {
      float fs = float(s);
      vec3 v = vec3((hash(vec2(h.x * 50.0, fs)) - 0.5) * 1.6, 1.0 + hash(vec2(fs, h.y * 9.0)) * 1.4, (hash(vec2(fs, h.x)) - 0.5) * 0.8);
      vec3 sp3 = base + v * h.z + vec3(0.0, -3.0, 0.0) * h.z * h.z;
      vec3 sp = project(sp3, ro, uu, vv, ww, F);
      vec2 dp = p - sp.xy;
      col += mix(stringRGB(h.y), vec3(1.0, 0.9, 0.7), 0.5) * exp(-dot(dp, dp) * 2e5) * exp(-h.z * 3.0) * (1.0 + h.w);
    }
  }
  // glow drifts up off the strings like smoke
  vec3 prev = prevAt(vUv - vec2(0.0, 0.0015)) * 0.6;
  o = vec4(max(col, prev), 1.0);
}`;

const VALHALLA = `
float rune(vec2 u, float id) {
  vec2 P[6] = vec2[6](vec2(0.3, 0.1), vec2(0.7, 0.1), vec2(0.3, 0.5), vec2(0.7, 0.5), vec2(0.3, 0.9), vec2(0.7, 0.9));
  int st = hash(vec2(id, 1.0)) < 0.5 ? 0 : 1;
  float d = sdSeg(u, P[st], P[4 + st]);
  for (int k = 0; k < 2; k++) {
    int a = int(hash(vec2(id, 3.0 + float(k))) * 5.99), b = int(hash(vec2(id, 9.0 + float(k))) * 5.99);
    if (a != b) d = min(d, sdSeg(u, P[a], P[b]));
  }
  return d;
}
vec3 flame(vec2 q, float seed, float heat) {
  if (q.y < -0.15 || q.y > 1.4 || abs(q.x) > 0.7 || heat < 0.01) return vec3(0.0);
  float n = fbm3(vec2(q.x * 3.0 + seed, q.y * 2.0 - uTime * 3.4));
  float n2 = noise(vec2(q.x * 8.0 - seed, q.y * 6.0 - uTime * 6.0));
  float x = q.x + (n - 0.5) * 0.5 * q.y + (n2 - 0.5) * 0.08;
  float w = 0.3 * (1.0 - smoothstep(0.0, 1.05, q.y)) * smoothstep(-0.12, 0.1, q.y) + 0.01;
  float body = smoothstep(w, w * 0.15, abs(x)) * smoothstep(1.15, 0.3, q.y + (n - 0.5) * 0.5);
  vec3 c = mix(vec3(0.8, 0.08, 0.01), vec3(1.0, 0.5, 0.08), body);
  c = mix(c, vec3(1.0, 0.93, 0.72), pow(body, 3.0) * smoothstep(0.9, 0.05, q.y));
  return c * body * heat * 2.4;
}
float ridge(float az, float s, float h) { return h * (fbm3(vec2(az * s, s * 1.7)) - 0.25) + 0.01; }
float curtain(vec2 xz, float t) {
  float wob = fbm3(vec2(xz.x * 0.02 + t * 0.2, t * 0.1));
  float c = xz.y - (240.0 + (wob - 0.5) * 300.0 + sin(xz.x * 0.012 + t * 0.4) * 60.0 * (1.0 + uBands.x));
  float band = exp(-c * c * 0.00012);
  return band * (0.4 + 0.6 * noise(vec2(xz.x * 0.08 + wob * 6.0, t * (1.0 + uBands.w * 2.0))));
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec3 ro = vec3(sin(uSweep * 0.05) * 2.0, 10.0, -50.0 + uPush * 1.2);
  vec3 ta = vec3(0.0, 9.0 + 12.0 * uHighway, 30.0);
  vec3 uu, vv, ww;
  vec3 rd = camRay(p, ro, ta, 1.25, uu, vv, ww);
  float e = uEnergy;
  float heat = smoothstep(0.45, 0.8, uSlow.x) * uPush * (1.0 - uCalm * 0.7);
  float az = atan(rd.x, rd.z);
  float el = rd.y;
  // sky: black-blue up high, a burnt gold dawn along the horizon
  vec3 col = mix(vec3(0.07, 0.035, 0.015), vec3(0.004, 0.007, 0.025), smoothstep(-0.02, 0.35, el));
  col += vec3(0.55, 0.25, 0.06) * exp(-max(el, 0.0) * 14.0) * (0.25 + e * 0.35);
  // stars
  vec2 sg = vec2(az, el) * 160.0; vec2 sid = floor(sg); float st = hash(sid);
  col += vec3(1.0, 0.95, 0.85) * smoothstep(0.99, 1.0, st) * exp(-length(fract(sg) - 0.5) * 9.0) * smoothstep(0.02, 0.15, el) * (0.4 + uBands.w);
  // the aurora: curtains high above, layered from a green edge to violet tops
  if (el > 0.0) {
    vec3 acc = vec3(0.0);
    float t = uPhase * 0.15;
    float jit = hash(gl_FragCoord.xy + fract(uTime)) * 0.6;
    for (int i = 0; i < 14; i++) {
      float fi = float(i) + jit;
      float hgt = 60.0 + fi * 9.0;
      vec3 pt = rd * (hgt / el);
      if (pt.z > 1600.0) break;
      float k = curtain(pt.xz, t);
      float climb = 1.0 + uPush * 1.5 * exp(-pow(fi - uSince * 20.0, 2.0) * 0.08);
      vec3 ac = mix(vec3(0.2, 1.0, 0.55), vec3(0.95, 0.75, 0.25), sat(fi / 7.0) * 0.6);
      ac = mix(ac, vec3(0.6, 0.25, 0.95), sat((fi - 6.0) / 8.0));
      acc += ac * k * exp(-fi * 0.13) * climb;
    }
    col += acc * (0.1 + uBands.z * 0.5 + uSlow.x * 0.35) * 0.35 * smoothstep(0.0, 0.08, el);
  }
  // the rune ring over the stage: the gate to the hall
  {
    float tz = (110.0 - ro.z) / rd.z;
    vec3 q = ro + rd * tz;
    vec2 rq = q.xy - vec2(0.0, 52.0);
    float r = length(rq), a = atan(rq.y, rq.x);
    float spin = uSweep * 0.04;
    float N = 32.0;
    float u = (a + spin) / (2.0 * PI) * N;
    float cid = floor(u);
    float band = (r - 28.0) / 6.0;
    float lit = 0.25 + 0.9 * exp(-mod(floor(uBeats * 2.0) - cid, N) * 0.18) + uPush * 0.8;
    vec3 rc = mix(vec3(1.0, 0.72, 0.3), vec3(0.4, 0.9, 1.0), 0.3 + 0.3 * sin(uPhase * 0.2));
    if (band > 0.0 && band < 1.0) {
      float d = rune(vec2(fract(u), band), cid + 3.0);
      col += rc * (exp(-d * 60.0) * 1.2 + exp(-d * 12.0) * 0.12) * lit;
    }
    float edges = exp(-abs(r - 27.4) * 3.0) + exp(-abs(r - 34.6) * 3.0);
    col += rc * edges * (0.25 + uPush * 0.9 + uBands.w * 0.4);
    col += rc * exp(-abs(r - 31.0) * 0.15) * 0.02 * (0.5 + e);
  }
  // mountains, far and near, snow lit by the aurora
  float r1 = ridge(az, 3.0, 0.16) + 0.004 * noise(vec2(az * 80.0, 2.0));
  float r2 = ridge(az + 2.0, 6.0, 0.08) - 0.005;
  if (el < r1) {
    float snow = exp(-(r1 - el) * 60.0) * (0.5 + 0.5 * noise(vec2(az * 200.0, el * 300.0)));
    col = mix(vec3(0.012, 0.016, 0.03), vec3(0.03, 0.05, 0.07), sat((el + 0.02) * 6.0)) + vec3(0.25, 0.75, 0.55) * snow * (0.08 + uBands.z * 0.2 + uSlow.x * 0.1);
  }
  if (el < r2) col = vec3(0.006, 0.007, 0.012) + vec3(0.5, 0.25, 0.08) * exp(-(r2 - el) * 90.0) * (0.06 + e * 0.1);
  // lightning on the snare
  if (uSnap > 0.04 && el > r1) {
    float seed = floor(uBeats * 2.0);
    float x0 = (hash(vec2(seed, 2.0)) - 0.5) * 1.4;
    float xb = x0 + (fbm3(vec2(p.y * 6.0, seed * 13.0)) - 0.5) * 0.35 + (noise(vec2(p.y * 40.0, seed)) - 0.5) * 0.025;
    float dd = abs(p.x - xb);
    float yb = 0.1 + hash(vec2(seed, 5.0)) * 0.2;
    float xb2 = x0 + (fbm3(vec2(yb * 6.0, seed * 13.0)) - 0.5) * 0.35 + (yb - p.y) * (hash(vec2(seed, 8.0)) < 0.5 ? -0.7 : 0.7) + (noise(vec2(p.y * 50.0, seed + 4.0)) - 0.5) * 0.02;
    float d2 = abs(p.x - xb2) + step(yb, p.y) * 10.0 + step(p.y, yb - 0.22) * 10.0;
    float bolt = exp(-dd * 700.0) + exp(-dd * 50.0) * 0.12 + (exp(-d2 * 900.0) + exp(-d2 * 60.0) * 0.08) * 0.7;
    col += vec3(0.8, 0.85, 1.0) * bolt * uSnap * uSnap * 3.0;
    col += vec3(0.3, 0.35, 0.5) * uSnap * uSnap * 0.12 * smoothstep(0.0, 0.3, el);
  }
  // the ground, the stage and the two rune stones
  float tmax = 1e4; vec3 n = vec3(0.0), nn; int what = 0;
  if (rd.y < 0.0) { tmax = -ro.y / rd.y; what = 1; }
  float th = boxHit(ro, rd, vec3(-17.0, 0.0, 22.0), vec3(17.0, 4.0, 34.0), nn); if (th > 0.0 && th < tmax) { tmax = th; n = nn; what = 2; }
  th = boxHit(ro, rd, vec3(-21.0, 0.0, 24.0), vec3(-15.0, 30.0, 28.0), nn); if (th > 0.0 && th < tmax) { tmax = th; n = nn; what = 3; }
  th = boxHit(ro, rd, vec3(15.0, 0.0, 24.0), vec3(21.0, 30.0, 28.0), nn); if (th > 0.0 && th < tmax) { tmax = th; n = nn; what = 3; }
  vec3 hp = ro + rd * tmax;
  float fire = 0.6 + 0.4 * noise(vec2(uTime * 6.0, 1.0)) + heat * 2.0;
  if (what == 1) {
    // the field: dark ground, a sea of lighters and phones held up
    float fogd = exp(-tmax * 0.004);
    col = mix(vec3(0.04, 0.02, 0.012) * (0.4 + e), vec3(0.008, 0.006, 0.006), fogd);
    if (hp.z < 21.0 && hp.z > -46.0) {
      float tl = (2.0 - ro.y) / rd.y;
      vec3 ql = ro + rd * tl;
      vec2 cg = ql.xz / 1.1;
      vec2 cid = floor(cg);
      float hh = hash(cid + 17.0);
      float on = step(hh, 0.22 + 0.45 * uSlow.x);
      vec2 cf = fract(cg) - 0.5 + vec2(0.25 * sin(uTime * 1.3 + hh * 30.0), 0.0) + (vec2(hash(cid + 3.0), hash(cid + 5.0)) - 0.5) * 0.4;
      float fw = max(length(fwidth(cg)), 0.001);
      float rr = max(0.07, fw * 0.9);
      float phone = step(0.6, hash(cid + 9.0));
      vec3 lc = mix(vec3(1.0, 0.6, 0.22) * (0.7 + 0.3 * sin(uTime * (8.0 + hh * 9.0) + hh * 40.0)), vec3(0.75, 0.85, 1.0), phone);
      col += lc * on * exp(-dot(cf, cf) / (rr * rr)) * (0.07 * 0.07) / (rr * rr) * (0.5 + e * 1.4 + uPush * 0.6) * 1.6;
      // the crowd's glow from the stage
      col += vec3(0.6, 0.3, 0.1) * exp(-max(0.0, 22.0 - hp.z) * 0.05) * 0.05 * fire;
    }
  } else if (what == 2) {
    col = vec3(0.01, 0.007, 0.006) + vec3(0.9, 0.45, 0.12) * 0.05 * fire * (n.y > 0.5 ? 1.0 : 0.5);
    if (n.z < -0.5) col += vec3(1.0, 0.55, 0.15) * exp(-abs(hp.y - 3.8) * 6.0) * (0.12 + uBands.x * 0.5 + uPush * 0.6);
  } else if (what == 3) {
    // the stones: carved runes glow up from the bottom on the beat
    col = vec3(0.012, 0.012, 0.016) + vec3(0.9, 0.45, 0.15) * 0.04 * fire * smoothstep(20.0, 30.0, hp.y);
    if (n.z < -0.5) {
      float side = sign(hp.x);
      vec2 fu = vec2((hp.x - side * 18.0) / 2.2 + 0.5, hp.y / 2.4);
      float cell = floor(fu.y);
      if (fu.x > 0.0 && fu.x < 1.0 && cell > 0.0 && cell < 11.0) {
        float d = rune(vec2(fu.x, fract(fu.y)), cell * 7.0 + side * 31.0);
        float climb = exp(-abs(cell - mod(uBeats * 2.0, 12.0)) * 0.9);
        col += vec3(0.4, 0.85, 1.0) * exp(-d * 28.0) * (0.12 + climb * 1.4 + uPush * 0.4);
      }
    }
  }
  // searchlights from the stage into the sky
  vec3 P, off;
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    float side = fi < 3.0 ? -1.0 : 1.0;
    float k = mod(fi, 3.0);
    vec3 o = vec3(side * (4.0 + k * 4.5), 4.3, 27.0);
    float a = side * (0.1 + k * 0.12) + 0.32 * sin(uSweep * 0.6 + fi * 1.3);
    vec3 d = normalize(vec3(sin(a), cos(a), -0.15 + 0.1 * sin(uSweep * 0.4 + fi)));
    float b = beam(ro, rd, o, d, 0.35, 0.022, 600.0, tmax, P, off);
    float hz = 0.35 + 1.2 * n3(P * 0.06 + vec3(uPhase * 0.05, 0.0, 0.0));
    vec3 bc = mix(vec3(1.0, 0.86, 0.6), pal(fi * 0.17 + uPhase * 0.01), 0.25);
    col += bc * b * hz * exp(-length(P - o) * 0.004) * (0.15 + uPush * 0.7 + e * 0.3) * 0.22;
    vec3 sp = project(o, ro, uu, vv, ww, 1.25);
    col += bc * exp(-length(p - sp.xy) * 200.0) * (0.5 + uPush);
  }
  // fire: braziers on the stones, and pyro along the stage on the kicks
  for (int i = 0; i < 6; i++) {
    float fi = float(i);
    vec3 base; float hgt, wid, ht;
    if (i < 2) { base = vec3(fi < 0.5 ? -18.0 : 18.0, 30.0, 26.0); hgt = 6.0 + 2.0 * e; wid = 2.4; ht = 0.9 + 0.3 * e; }
    else { base = vec3((fi < 4.0 ? -1.0 : 1.0) * (mod(fi, 2.0) < 0.5 ? 6.0 : 12.0), 4.0, 22.5); hgt = 16.0 * heat + 0.01; wid = 2.0; ht = heat * 1.4; }
    vec3 sb = project(base, ro, uu, vv, ww, 1.25);
    float sc = 1.25 / sb.z;
    vec2 q = vec2((p.x - sb.x) / (sc * wid), (p.y - sb.y) / (sc * hgt));
    col += flame(q, fi * 3.7, ht);
    col += vec3(1.0, 0.45, 0.1) * exp(-length((p - sb.xy - vec2(0.0, sc * hgt * 0.3)) / (sc * 6.0))) * 0.06 * ht;
  }
  // your notes: golden sparks on the stage
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.4) continue;
    vec3 q = vec3((h.x - 0.5) * 28.0, 4.5 + h.z * 12.0, 22.5);
    float dd = rayDist(ro, rd, q);
    col += mix(stringRGB(h.y), vec3(1.0, 0.8, 0.4), 0.45) * exp(-dd * dd * 4.0) * exp(-h.z * 2.4) * (1.2 + h.w);
  }
  // embers: the last frame drifts up and cools; the pyro throws new ones
  vec2 uv = vUv + vec2((noise(p * 4.0 + uPhase * 0.3) - 0.5) * 0.002, -0.003);
  vec3 prev = texture(uPrev, uv).rgb * vec3(0.93, 0.86, 0.78);
  vec2 eg = vec2(p.x * 90.0, p.y * 90.0 + uTime * 5.0);
  float eh = hash(floor(eg) + floor(uTime * 10.0));
  col += vec3(1.0, 0.5, 0.15) * smoothstep(0.985, 1.0, eh) * exp(-length(fract(eg) - 0.5) * 10.0) * heat * 4.0 * smoothstep(0.12, 0.0, abs(p.y + 0.04 - 0.1 * uHighway));
  o = vec4(col + max(prev - col, 0.0) * 0.6, 1.0);
}`;

const CHROME = `
vec3 B[8];
float R[8];
vec3 cA, cB;
void blobs() {
  float t = uTravel * 0.22;
  for (int i = 1; i < 6; i++) {
    float f = float(i);
    B[i] = vec3(sin(t * (0.7 + f * 0.13) + f * 1.7) * 1.35, 0.35 + sin(t * (0.9 + f * 0.11) + f * 2.9) * 0.5, cos(t * (0.6 + f * 0.17) + f * 0.8) * 0.9);
    R[i] = 0.2 + 0.06 * sin(f * 2.1) + spec(0.08 + f * 0.17) * 0.17;
  }
  B[0] = vec3(sin(t * 0.3) * 0.2, 0.4, 0.0);
  R[0] = 0.42 + uBands.x * 0.17 + uPush * 0.09;
  float g = uGuitar.x * uGuitar.w;
  B[6] = vec3(sin(uTime * 0.4) * 0.9, -0.75 + g * 1.0, -0.4);
  R[6] = 0.06 + 0.26 * g;
  // each beat throws a drop up out of the pool and lets it fall back
  float s = uSince;
  float hb = hash(vec2(floor(uBeats), 3.0));
  B[7] = vec3((hb - 0.5) * 1.8, -0.62 + s * 3.4 - 4.9 * s * s, -0.2 + (hash(vec2(floor(uBeats), 5.0)) - 0.5) * 0.8);
  R[7] = (0.07 + 0.08 * uSlow.x) * step(s, 0.7) * (1.0 - uCalm);
}
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - h * h * k * 0.25; }
float map(vec3 p) {
  float d = length(p - B[0]) - R[0];
  for (int i = 1; i < 8; i++) d = smin(d, length(p - B[i]) - R[i], i == 7 ? 0.25 : 0.6);
  d += sin(p.x * 9.0 + uTime * 2.0) * sin(p.y * 8.0 - uTime * 1.7) * sin(p.z * 9.0 + uTime) * 0.011 * (0.3 + uBands.w * 1.4);
  return d;
}
vec3 nrm(vec3 p) {
  const vec2 e = vec2(1.0, -1.0) * 0.002;
  return normalize(e.xyy * map(p + e.xyy) + e.yyx * map(p + e.yyx) + e.yxy * map(p + e.yxy) + e.xxx * map(p + e.xxx));
}
// the studio the metal reflects: a big soft box overhead, coloured strip lights, and a ring of bars that dance to the song
vec3 room(vec3 rd) {
  float y = rd.y;
  vec3 c = mix(vec3(0.012, 0.011, 0.016), mix(vec3(0.06, 0.06, 0.085), vec3(0.008, 0.01, 0.025), sat(y * 1.3)), smoothstep(-0.3, 0.05, y));
  vec3 kd = normalize(vec3(0.25, 1.0, -0.35));
  vec3 kx = normalize(cross(kd, vec3(0.0, 0.0, 1.0))), kz = cross(kx, kd);
  float kf = dot(rd, kd);
  if (kf > 0.0) {
    vec2 b = vec2(dot(rd, kx), dot(rd, kz)) / kf;
    float box = smoothstep(0.42, 0.36, abs(b.x)) * smoothstep(0.3, 0.24, abs(b.y));
    float grid = 0.85 + 0.15 * step(0.04, abs(fract(b.x * 4.0) - 0.5));
    c += vec3(1.0, 0.97, 0.93) * box * grid * (1.1 + uPush * 2.2);
  }
  float az = atan(rd.x, rd.z);
  for (int i = 0; i < 2; i++) {
    float side = i == 0 ? -1.0 : 1.0;
    float da = abs(az - side * 1.35);
    float strip = smoothstep(0.06, 0.035, da) * smoothstep(0.55, 0.45, abs(y - 0.1));
    c += (i == 0 ? cA : cB) * strip * (0.5 + (i == 0 ? uBands.z : uBands.w) * 2.4);
  }
  float bins = 56.0;
  float fb = (az / (2.0 * PI) + 0.5) * bins;
  float lv = spec(abs(floor(fb) / bins - 0.5) * 2.0 * 0.85 + 0.03);
  float eq = step(abs(fract(fb) - 0.5), 0.32) * smoothstep(-0.07, -0.06, y) * smoothstep(-0.06 + lv * 0.4, -0.065 + lv * 0.4, y);
  c += mix(cB, cA, lv) * eq * (0.35 + lv * 1.2);
  c += mix(cA, cB, 0.5) * exp(-abs(y + 0.07) * 30.0) * (0.06 + uEnergy * 0.12);
  return c;
}
float march(vec3 ro, vec3 rd, int steps) {
  vec3 oc = ro - vec3(0.0, 0.2, 0.0);
  float b = dot(oc, rd), h = b * b - dot(oc, oc) + 2.8 * 2.8;
  if (h < 0.0) return -1.0;
  float t = max(0.0, -b - sqrt(h)), t1 = -b + sqrt(h);
  for (int i = 0; i < 72; i++) {
    if (i >= steps) break;
    float d = map(ro + rd * t);
    if (d < 0.0015 * (1.0 + t)) return t;
    t += d * 0.9;
    if (t > t1) break;
  }
  return -1.0;
}
vec3 metal(vec3 pos, vec3 rd) {
  vec3 n = nrm(pos);
  vec3 r = reflect(rd, n);
  float ndv = sat(dot(n, -rd));
  float fr = pow(1.0 - ndv, 4.0);
  vec3 c = room(r) * (0.78 + 0.6 * fr) * vec3(0.95, 0.96, 1.0);
  // a thin film on the metal, like oil on water: rainbow where it's thinnest
  float thick = 1.4 + n3(pos * 1.6 + vec3(0.0, uTime * 0.15, 0.0)) * 2.4 + uScheme * 0.2;
  vec3 film = 0.5 + 0.5 * cos(6.2831 * (thick * (1.0 - ndv * 0.6) + vec3(0.0, 0.33, 0.67)));
  c = mix(c, c * film * 1.8 + film * 0.03, (0.25 + 0.3 * uSnap) * (1.0 - fr * 0.6) + 0.2 * uGuitar.y * uGuitar.w);
  // right at the edges the reflection is squeezed thin: soften it there so it doesn't sparkle
  c = mix(c, mix(cA, cB, 0.5) * 0.12 + vec3(0.04), smoothstep(0.35, 0.05, ndv) * 0.7);
  c *= 0.45 + 0.55 * sat(map(pos + n * 0.18) / 0.18);
  return c;
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  cA = colA(); cB = colB();
  blobs();
  float orbit = uTravel * 0.045 + 0.6;
  float dist = 5.2 - uPush * 0.4;
  vec3 ro = vec3(sin(orbit) * dist, 0.7 - 0.3 * uHighway, -cos(orbit) * dist);
  vec3 ta = vec3(0.0, 0.15 - 0.8 * uHighway, 0.0);
  vec3 ww = normalize(ta - ro), uu = normalize(cross(vec3(0.0, 1.0, 0.0), ww)), vv = cross(ww, uu);
  vec3 rd = normalize(p.x * uu + p.y * vv + 1.7 * ww);
  const float FLOOR = -0.62;
  vec3 col0 = room(rd) * 0.022 + mix(cA, cB, 0.5) * 0.04 * exp(-length(p - vec2(0.0, 0.18 + 0.15 * uHighway)) * 2.5) * (0.6 + uSlow.x);
  vec3 col = col0;
  float tF = rd.y < 0.0 ? (FLOOR - ro.y) / rd.y : 1e9;
  float t = march(ro, rd, 64);
  if (t > 0.0 && t < tF) {
    col = metal(ro + rd * t, rd);
  } else if (tF < 1e8) {
    vec3 pos = ro + rd * tF;
    // a black mirror floor, rippled a little, with light focused through the metal dancing on it
    vec3 rr = vec3(rd.x, -rd.y, rd.z);
    rr.xz += (vec2(n3(vec3(pos.xz * 3.0, uTime * 0.3)), n3(vec3(pos.zx * 3.0, uTime * 0.3 + 4.0))) - 0.5) * 0.03;
    rr = normalize(rr);
    vec3 refl = room(rr) * 0.06;
    float t2 = march(pos, rr, 30);
    if (t2 > 0.0) refl = metal(pos + rr * t2, rr) * 0.5;
    float m = map(pos);
    float sh = sat(m / 0.7);
    col = refl * (0.35 + 0.65 * sh);
    float cn = n3(vec3(pos.x * 2.4, uTime * 0.35, pos.z * 2.4)) + 0.5 * n3(vec3(pos.x * 5.0, -uTime * 0.4, pos.z * 5.0));
    float caust = pow(sat(1.0 - abs(cn - 0.75) * 3.0), 6.0);
    col += mix(vec3(1.0, 0.95, 0.85), mix(cA, cB, cn), 0.4) * caust * exp(-m * 2.2) * (0.15 + uBands.z * 0.5 + uPush * 0.5);
    for (int i = 0; i < 8; i++) {
      vec4 h = uHits[i];
      if (h.z > 1.4) continue;
      vec2 hp = vec2((h.x - 0.5) * 3.2, -1.2);
      float ring = exp(-abs(length(pos.xz - hp) - h.z * 1.4) * 18.0) * exp(-h.z * 2.5);
      col += stringRGB(h.y) * ring * (0.35 + 0.35 * h.w);
    }
    col = mix(col0, col, exp(-max(0.0, length(pos.xz) - 1.5) * 0.3));
  }
  o = vec4(mix(prevAt(vUv), col, 0.88), 1.0);
}`;

const SPACE = `
// a field of stars in layers, coming toward us; long streaks when we go fast
vec3 starLayers(vec2 p, float trav, float rush) {
  vec3 acc = vec3(0.0);
  for (int k = 0; k < 5; k++) {
    float fk = float(k);
    float z = fract(fk / 5.0 - trav * 0.05);
    float depth = mix(14.0, 0.6, z);
    float fade = smoothstep(0.0, 0.3, z) * smoothstep(1.0, 0.85, z);
    // streaks: look along the way out from the middle, stretched as we speed up
    float len = 1.0 + rush * rush * 22.0 * z;
    vec2 g = p * depth;
    float r = length(g);
    vec2 dir = g / max(r, 1e-4);
    vec2 cell = floor(g + fk * 31.0);
    float best = 0.0;
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 id = cell + vec2(i, j);
      float h = hash(id + fk * 7.3);
      if (h < 0.84) continue;
      vec2 sp = id + vec2(hash(id + 1.3), hash(id + 2.7)) - fk * 31.0;
      vec2 d = g - sp;
      vec2 sd = normalize(sp + 1e-4);
      float along = dot(d, sd), across = dot(d, vec2(-sd.y, sd.x));
      along = along < 0.0 ? along * len : along;
      float b = exp(-(along * along + across * across) * 900.0 / (1.0 + 30.0 * (1.0 - z)));
      best = max(best, b * (0.4 + 0.6 * hash(id + 5.5)));
    }
    vec3 tint = mix(vec3(0.65, 0.78, 1.0), vec3(1.0, 0.86, 0.7), hash(cell + 9.1));
    acc += tint * best * fade * (0.6 + z * 1.4);
  }
  return acc;
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec2 c = vec2(0.0, 0.06 + 0.12 * uHighway);
  vec2 q = p - c;
  float rush = uRush * (1.0 - uCalm * 0.5);
  float worm = smoothstep(0.3, 0.85, rush);
  q *= rot(uSpace * 0.01 + worm * uSpace * 0.05);
  float r = length(q), a = atan(q.y, q.x);
  float sch = uScheme * 0.08;
  // deep space: a faint band of the galaxy across the sky, and dust far away
  vec2 gq = q * rot(0.45);
  float bandD = exp(-gq.y * gq.y * 9.0);
  float dust = fbm(gq * vec2(1.6, 4.0) + vec2(uSpace * 0.02, 0.0));
  vec3 sky = vec3(0.004, 0.006, 0.014);
  sky += hueShift(vec3(0.25, 0.18, 0.45), sch * 6.0) * bandD * dust * 0.22;
  sky += vec3(0.9, 0.75, 0.6) * bandD * pow(dust, 3.0) * 0.12;
  // a far-off galaxy right ahead that we slowly drift toward
  vec2 gp = q * rot(uSpace * 0.004) * vec2(1.0, 2.6);
  float ga = atan(gp.y, gp.x), gr = length(gp);
  float arms = pow(0.5 + 0.5 * cos(ga * 2.0 - log(gr + 1e-3) * 4.0), 3.0);
  float gsize = 0.12 + 0.05 * sin(uSpace * 0.02);
  vec3 gcol = mix(vec3(0.55, 0.6, 1.0), vec3(1.0, 0.78, 0.55), exp(-gr * 30.0));
  sky += gcol * (exp(-gr / gsize * 2.5) * (0.25 + arms * 0.6) + exp(-gr * 70.0) * 0.8) * (0.6 + uSlow.x * 0.6) * (1.0 - worm);
  vec3 col = sky + starLayers(q, uSpace, rush) * (0.8 + uBands.w * 0.8);
  // the wormhole: as you play faster the stars bend into a tunnel that swirls past
  if (worm > 0.001) {
    float z = 0.25 / max(r, 1e-3);
    float w = z + uSpace * 1.2;
    float tw = a / (2.0 * PI) + w * 0.12;
    vec2 tp = vec2(tw * 6.0, w * 0.9);
    float n = fbm(vec2(cos(tw * 2.0 * PI), sin(tw * 2.0 * PI)) * 1.5 + vec2(0.0, w * 0.6));
    float fil = pow(1.0 - abs(fbm(tp) * 2.0 - 1.0), 6.0);
    float fog = exp(-z * 0.09);
    vec3 wa = hueShift(vec3(0.2, 0.45, 1.0), sch * 6.0);
    vec3 wb = hueShift(vec3(0.85, 0.3, 1.0), sch * 6.0);
    vec3 wall = mix(wa, wb, n) * (0.15 + n * 0.5) + vec3(0.85, 0.92, 1.0) * fil * 0.9;
    wall = mix(wall, hue(uGuitar.z) * 0.9, uGuitar.x * uGuitar.w * 0.35);
    // rings of light rushing by on the beat
    float ring = exp(-abs(fract(w * 0.25) - 0.5) * 18.0) * (0.25 + uPush * 0.8 + uSlow.x * 0.4);
    vec3 tunnel = (wall + wa * ring) * fog * smoothstep(0.02, 0.12, r);
    // the bright way out at the end
    tunnel += vec3(1.0, 0.96, 0.92) * (exp(-r * 22.0) * 0.6 + exp(-r * 6.0) * 0.12);
    col = mix(col, tunnel + col * 0.35, worm);
  }
  // notes you play spark at the edges of the view, in their string's colour
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.2) continue;
    float ha = (h.x - 0.5) * 2.4 - PI / 2.0;
    float da = abs(mod(a - ha + PI, 2.0 * PI) - PI);
    float dr = abs(r - (0.12 + h.z * 0.9));
    col += stringRGB(h.y) * exp(-da * 5.0 - dr * 14.0) * exp(-h.z * 2.5) * (0.3 + 0.4 * h.w);
  }
  // calmer behind the highway (the middle and the bottom)
  col *= 1.0 - 0.35 * uHighway * smoothstep(0.1, -0.45, p.y) * smoothstep(0.7, 0.0, abs(p.x));
  o = vec4(mix(prevAt(vUv), col, 0.6 + 0.2 * (1.0 - rush)), 1.0);
}`;

const WARP = `
float polyR(float a, float n) { float seg = 2.0 * PI / n; return cos(PI / n) / cos(mod(a + seg * 0.5, seg) - seg * 0.5); }
float sidesOf(float f) { f = mod(f, 4.0); return f < 1.0 ? 8.0 : f < 2.0 ? 4.0 : f < 3.0 ? 6.0 : 48.0; }
vec4 hexCell(vec2 p) {
  const vec2 s = vec2(1.0, 1.7320508);
  vec4 hC = floor(vec4(p, p - vec2(0.5, 1.0)) / s.xyxy) + 0.5;
  vec4 h = vec4(p - hC.xy * s, p - (hC.zw + 0.5) * s);
  return dot(h.xy, h.xy) < dot(h.zw, h.zw) ? vec4(h.xy, hC.xy) : vec4(h.zw, hC.zw + 9.43);
}
float hexD(vec2 p) { p = abs(p); return max(dot(p, vec2(0.5, 0.8660254)), p.x); }
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec2 c = vec2(0.0, 0.05 + 0.12 * uHighway);
  vec2 q = p - c;
  float r0 = length(q);
  float bend = 1.0 - exp(-0.35 / max(r0, 0.01) * 0.06);
  q -= vec2(sin(uTravel * 0.13), cos(uTravel * 0.09) * 0.6) * 0.09 * bend;
  q *= rot(uTravel * 0.015 + sin(uTravel * 0.05) * 0.3);
  float a = atan(q.y, q.x);
  // the tunnel changes shape every 8 beats: eight sides, square, hexagon, round
  float f0 = floor(uForm), fb = smoothstep(0.0, 1.0, fract(uForm));
  float pr = mix(polyR(a + PI * 0.5, sidesOf(f0)), polyR(a + PI * 0.5, sidesOf(f0 + 1.0)), fb);
  float r = length(q) / pr;
  float z = 0.32 / max(r, 1e-3);
  float w = z + uTravel;
  float fog = exp(-z * 0.13);
  float sch = uScheme * 0.11;
  float band = abs(fract((a + PI / 2.0) / (2.0 * PI) + 0.5) - 0.5) * 2.0;
  float lvl = spec(0.03 + band * 0.85);
  float pa = (a + PI) / (2.0 * PI);
  vec3 col = vec3(0.01, 0.013, 0.026) * fog;
  // hexagon panels on the walls, lit like a level meter by their part of the music
  vec2 hp = vec2(pa * 30.0, w * 2.4);
  vec4 hc = hexCell(hp);
  float hd = hexD(hc.xy);
  float px = fwidth(hp.y) + fwidth(hp.x);
  float far = sat(1.0 - px * 1.2);
  float edgeL = smoothstep(0.5 - 0.04 - px, 0.5, hd);
  float tileOn = step(hash(hc.zw), lvl * 1.25 - 0.3) * (0.7 + 0.3 * sin(uTime * 6.0 + hash(hc.zw + 3.0) * 20.0));
  vec3 pc = pal(band * 0.45 + sch + 0.1 * hash(hc.zw));
  col += pc * (edgeL * (0.03 + lvl * 0.12) + tileOn * smoothstep(0.45, 0.2, hd) * (0.06 + lvl * 0.3)) * fog * far;
  col += pc * lvl * 0.02 * fog * (1.0 - far);
  // streaks of light rushing past, longer the faster we go
  float si = floor(pa * 90.0);
  float sl = fract((w + uTravel * 1.5) * 0.06 + hash(vec2(si, 2.0)) * 9.0);
  float across = abs(fract(pa * 90.0) - 0.5);
  float streak = step(0.8, hash(vec2(si, 1.0))) * smoothstep(0.0, 0.5, sl) * step(sl, 0.55) * exp(-across * 8.0);
  col += mix(vec3(0.7, 0.85, 1.0), pc, 0.4) * streak * (0.05 + uSlow.x * 0.35 + uPush * 0.3) * fog;
  // gates every two steps along the tunnel, split into colour at the edges
  float rw = w * 0.5;
  float id = floor(rw + 0.5);
  float dd = rw - id;
  float pxr = fwidth(rw);
  float thin = sat(1.0 - pxr * 3.0);
  float e = 0.012 * (1.0 + uPush * 1.5);
  vec3 dds = abs(vec3(dd - e, dd, dd + e));
  vec3 core = exp(-dds / (0.01 + pxr * 1.2)) * thin;
  float halo = exp(-abs(dd) / (0.08 + pxr * 3.0)) * thin;
  float ringLvl = spec(fract(id * 0.137) * 0.9 + 0.03);
  float pulse = exp(-abs(z - uSince * 16.0) * 0.5) * exp(-uSince * 1.6) * (1.0 - uCalm * 0.6);
  vec3 rc = pal(id * 0.11 + sch);
  rc = mix(rc, hue(uGuitar.z), uGuitar.x * uGuitar.w * 0.6 * exp(-z * 0.25));
  float dash = 0.35 + 0.65 * step(0.25, fract(pa * 12.0 + id * 0.37 + uSweep * 0.1 * (mod(id, 2.0) - 0.5)));
  float ringB = (0.14 + ringLvl * 1.0 + pulse * 2.0 + uPush * 0.5) * dash;
  col += (rc * core * 1.3 + rc * halo * 0.2) * ringB * fog * (0.55 + 0.45 * lvl);
  col += rc * exp(-abs(dd) * 2.5) * 0.05 * ringB * fog * thin;
  // the light at the end of the tunnel, with rays
  float rays = pow(0.5 + 0.5 * cos(a * 14.0 + uTime * 0.4) * cos(a * 9.0 - uTime * 0.3), 6.0);
  vec3 endC = mix(vec3(1.0, 0.95, 0.9), pal(0.55 + sch), 0.4);
  col += endC * (exp(-r * 18.0) * 0.35 + exp(-r * 5.0) * rays * 0.08) * (0.4 + uSlow.x * 0.8 + uPush * 0.6);
  // sparks on the walls twinkle with the highs
  vec2 sg = vec2((a + PI) * 6.0, w * 3.0);
  float sh = hash(floor(sg));
  col += vec3(0.85, 0.9, 1.0) * smoothstep(0.975, 1.0, sh) * exp(-length(fract(sg) - 0.5) * 7.0) * (0.1 + uBands.w * 1.5 + uSnap * 0.4) * fog;
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.2) continue;
    float ha = (h.x - 0.5) * 2.4 - PI / 2.0;
    float da = abs(mod(a - ha + PI, 2.0 * PI) - PI);
    float dz = abs(z - (2.0 + h.z * 9.0));
    col += stringRGB(h.y) * exp(-da * 6.0 - dz * 0.9) * exp(-h.z * 2.0) * (0.4 + 0.4 * h.w);
  }
  o = vec4(mix(prevAt(vUv), col, 0.7), 1.0);
}`;

const SUNSET = `
float horizonY() { return -0.02 + 0.15 * uHighway; }
float hills(vec2 xz) {
  float side = smoothstep(0.9, 4.0, abs(xz.x));
  float zz = xz.y + uTravel * 1.6;
  float n = noise(vec2(xz.x * 0.3, zz * 0.3)) * 1.1 + noise(vec2(xz.x * 0.7 + 3.0, zz * 0.7)) * 0.18;
  float lvl = spec(clamp(abs(xz.x) / 10.0, 0.0, 1.0) * 0.8 + 0.03);
  return n * side * (0.4 + lvl * 1.0 + uSlow.x * 0.3 + uPush * 0.3) - 0.05;
}
// a curved, leaf-shaped piece: from a, bending through b, to c; pointed at both ends, widest past the middle
float leaf(vec2 q, vec2 a, vec2 b, vec2 c, float w0, float feather) {
  float d = 1e3;
  vec2 pv = a;
  for (int i = 1; i <= 6; i++) {
    float t = float(i) / 6.0;
    vec2 pt = mix(mix(a, b, t), mix(b, c, t), t);
    vec2 pa = q - pv, ba = pt - pv;
    float h = clamp(dot(pa, ba) / dot(ba, ba), 0.0, 1.0);
    float tt = (float(i) - 1.0 + h) / 6.0;
    float w = w0 * sin(PI * pow(tt, 0.65)) * (1.0 - feather * 0.18 * (0.5 + 0.5 * sin(tt * 90.0))) + 0.006;
    d = min(d, length(pa - ba * h) - w);
    pv = pt;
  }
  return d;
}
float palm(vec2 q, float seed, float lean) {
  float hgt = 3.0 + 0.7 * hash(vec2(seed, 2.0));
  vec2 top = vec2(lean * 1.1, hgt);
  // the trunk: a gentle curve, thinner at the top
  float tr = 1e3;
  vec2 pv = vec2(0.0, -0.4);
  for (int i = 1; i <= 5; i++) {
    float t = float(i) / 5.0;
    vec2 pt = mix(mix(vec2(0.0, -0.4), vec2(lean * 0.15, hgt * 0.5), t), mix(vec2(lean * 0.15, hgt * 0.5), top, t), t);
    tr = min(tr, sdSeg(q, pv, pt) - mix(0.11, 0.065, t));
    pv = pt;
  }
  // coconuts under the crown
  float nuts = min(length(q - top - vec2(0.06, -0.12)) - 0.075, length(q - top - vec2(-0.07, -0.1)) - 0.07);
  // the fronds: arch up and out, then droop, swaying in the wind (a push on the kick)
  float fr = 1e3;
  float wind = sin(uTime * 1.1 + seed) * 0.05 + uPush * 0.05;
  for (int i = 0; i < 9; i++) {
    float fi = float(i);
    float th = -2.45 + fi * (4.9 / 8.0) + (hash(vec2(seed, fi)) - 0.5) * 0.25 + wind + sin(uTime * 1.7 + fi * 1.3 + seed) * 0.03;
    vec2 dir = vec2(sin(th), cos(th));
    float len = 1.5 + 0.35 * hash(vec2(fi, seed + 4.0));
    vec2 mid = top + dir * len * 0.55 + vec2(0.0, 0.35 + 0.2 * max(dir.y, 0.0));
    vec2 tip = top + dir * len + vec2(0.0, -0.55 - 0.75 * pow(abs(dir.x), 1.3));
    fr = min(fr, leaf(q, top, mid, tip, 0.15, 1.0));
  }
  return min(min(tr, nuts), fr);
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  float yh = horizonY();
  float warm = sat(uSlow.x * 1.2);
  float sy = p.y - yh;
  vec3 col = mix(vec3(0.34, 0.06, 0.3), vec3(0.012, 0.01, 0.045), smoothstep(0.0, 0.5, sy));
  col = mix(col, mix(vec3(0.75, 0.15, 0.3), vec3(0.95, 0.42, 0.18), warm), exp(-max(sy, 0.0) * 11.0) * 0.55);
  vec2 g = p * 70.0; vec2 gid = floor(g);
  float st = hash(gid);
  col += vec3(0.9, 0.85, 1.0) * smoothstep(0.993, 1.0, st) * exp(-length(fract(g) - 0.5) * 8.0) * smoothstep(0.12, 0.4, sy) * (0.3 + uBands.w * 1.2);
  // a shooting star on the snare
  if (uSnap > 0.05) {
    float seed = floor(uBeats * 0.5);
    vec2 s0 = vec2((hash(vec2(seed, 1.0)) - 0.5) * 1.4, 0.3 + hash(vec2(seed, 2.0)) * 0.15);
    vec2 dir = normalize(vec2(-0.8 * sign(s0.x + 0.001), -0.3));
    vec2 head = s0 + dir * (1.0 - uSnap) * 0.35;
    float dseg = sdSeg(p, head - dir * 0.14, head);
    float along = sat(dot(p - (head - dir * 0.14), dir) / 0.14);
    col += vec3(1.0, 0.85, 0.95) * exp(-dseg * 900.0) * along * uSnap * 1.5;
  }
  // the sun: banded, shimmering in the heat, its glow beating with the kick
  vec2 sc = vec2(0.0, yh + 0.17);
  float sr = 0.18 + uSlow.x * 0.02 + uPush * 0.006;
  vec2 ps = p;
  ps.x += (noise(vec2(p.y * 60.0, uTime * 2.0)) - 0.5) * 0.006 * smoothstep(sc.y, yh, p.y);
  float sd = length(ps - sc);
  vec3 sunCol = mix(vec3(1.0, 0.1, 0.45), vec3(1.0, 0.78, 0.2), sat((p.y - sc.y) / sr * 0.5 + 0.6));
  sunCol = mix(sunCol, hue(uGuitar.z) * 0.6 + sunCol * 0.6, uGuitar.x * uGuitar.w * 0.35);
  float below = sc.y - p.y;
  float gap = 0.25 + 0.5 * smoothstep(0.0, sr, below);
  float bands = step(0.0, below) * step(1.0 - gap * 0.5, fract(below * 22.0 - uTime * 0.35));
  float disc = smoothstep(sr, sr - 0.003, sd) * (1.0 - bands);
  col += sunCol * exp(-max(sd - sr, 0.0) * 7.0) * 0.22 * (0.6 + uPush * 0.9 + uSlow.x * 0.5) * step(sr, sd);
  col = mix(col, sunCol * (0.55 + uBands.x * 0.25), disc);
  // thin clouds across the sun, lit pink from below
  float cl = fbm3(vec2(p.x * 2.2 - uTravel * 0.01, p.y * 22.0));
  float cm = smoothstep(0.58, 0.78, cl) * smoothstep(0.02, 0.08, sy) * smoothstep(0.42, 0.18, sy);
  vec3 cloudC = mix(vec3(0.3, 0.05, 0.25), vec3(1.0, 0.45, 0.4), exp(-length(p - sc) * 3.0));
  col = mix(col, cloudC * (0.4 + uEnergy * 0.4), cm * 0.85);
  // the city on the horizon, its windows twinkling with the highs
  float cx = p.x / 0.016;
  float cid = floor(cx);
  float hb = (0.015 + 0.09 * pow(hash(vec2(cid, 3.0)), 2.0)) * pow(sat(1.0 - abs(p.x) / 0.5), 0.6);
  if (sy > 0.0 && sy < hb) {
    col = vec3(0.03, 0.006, 0.05);
    vec2 wg = vec2(p.x / 0.005, sy / 0.007);
    float wl = step(0.72 - uBands.w * 0.15, hash(floor(wg) + floor(uTime * 0.5) * 0.01)) * step(0.3, fract(wg.x)) * step(0.35, fract(wg.y));
    col += vec3(1.0, 0.7, 0.45) * wl * 0.35;
    col += vec3(1.0, 0.1, 0.1) * exp(-length(vec2(fract(cx) - 0.5, (sy - hb) * 70.0)) * 12.0) * step(0.85, hash(vec2(cid, 3.0))) * (0.4 + uPush * 2.0);
  }
  // far mountains, rim-lit by the sun
  float ax = abs(p.x);
  float ridgeY = yh + 0.02 + (noise(vec2(p.x * 3.0, 1.7)) * 0.07 + noise(vec2(p.x * 9.0, 4.1)) * 0.02) * (0.5 + smoothstep(0.05, 0.6, ax)) + spec(sat(ax * 1.1) * 0.8 + 0.05) * 0.035 * smoothstep(0.05, 0.4, ax);
  ridgeY = mix(yh, ridgeY, smoothstep(0.25, 0.55, ax));
  if (p.y < ridgeY && p.y > yh - 0.001) {
    float rim = exp(-(ridgeY - p.y) * 90.0);
    col = mix(vec3(0.05, 0.015, 0.08), vec3(0.11, 0.03, 0.14), sat((p.y - yh) * 8.0)) + vec3(1.0, 0.35, 0.5) * rim * (0.35 + uEnergy * 0.4);
    float wire = exp(-abs(fract((p.y - yh) * 90.0) - 0.5) * 30.0) * 0.06;
    col += vec3(0.9, 0.2, 0.8) * wire * (0.3 + uEnergy);
  }
  // the ground: a glowing grid over the hills, the road down the middle
  if (p.y < yh + 0.06) {
    vec3 ro = vec3(0.0, 1.0 + 0.02 * uPush, 0.0);
    vec3 rd = normalize(vec3(p.x, p.y - yh, 1.4));
    float t = 0.3, lt = 0.3, hit = -1.0;
    for (int i = 0; i < 44; i++) {
      vec3 pos = ro + rd * t;
      float d = pos.y - hills(pos.xz);
      if (d < 0.002 * t) { hit = t; break; }
      lt = t;
      t += max(0.03 + t * 0.01, d * 0.5);
      if (t > 60.0) break;
    }
    if (hit > 0.0) {
      float a0 = lt, a1 = hit;
      for (int i = 0; i < 5; i++) { float m = 0.5 * (a0 + a1); vec3 pm = ro + rd * m; if (pm.y - hills(pm.xz) < 0.0) a1 = m; else a0 = m; }
      hit = a1;
    } else if (rd.y < 0.0) hit = (ro.y + 0.05) / -rd.y;
    if (hit > 0.0) {
      vec3 pos = ro + rd * hit;
      vec2 gp = vec2(pos.x, pos.z + uTravel * 1.6);
      vec2 fw = max(fwidth(gp), vec2(1e-4));
      vec2 gl = abs(fract(gp - 0.5) - 0.5) / fw;
      float line = 1.0 - smoothstep(0.4, 1.3, min(gl.x, gl.y));
      float glow = exp(-min(abs(fract(gp.x - 0.5) - 0.5), abs(fract(gp.y - 0.5) - 0.5)) * 18.0) * exp(-hit * 0.05);
      float road = smoothstep(0.7, 1.6, abs(pos.x));
      float fog = exp(-hit * 0.035);
      float wv = exp(-abs(hit - (45.0 - uSince * 36.0)) * 0.25) * exp(-uSince * 1.2) * (1.0 - uCalm * 0.6);
      vec3 lc = mix(vec3(0.15, 0.75, 1.0), vec3(1.0, 0.25, 0.75), sat(hit / 30.0));
      lc = hueShift(lc, (uScheme * 0.11 + uHue) * 6.2831 * 0.3);
      float hl = sat((pos.y + 0.05) * 0.8);
      vec3 gcol = vec3(0.03, 0.008, 0.05) + vec3(0.5, 0.12, 0.4) * hl * 0.25;
      gcol += lc * (line * 0.6 + glow * 0.06) * (0.2 + hl * 0.4 + uEnergy * 0.3 + wv * 1.4) * mix(0.0, 1.0, road);
      // the road: wet black, neon edges, dashes down the middle
      float onRoad = 1.0 - road;
      vec2 rfw = max(fwidth(pos.xz), vec2(1e-4));
      float edgeL = exp(-abs(abs(pos.x) - 0.68) / (rfw.x * 1.5 + 0.004));
      float dashL = exp(-abs(pos.x) / (rfw.x * 1.5 + 0.006)) * step(0.5, fract(gp.y * 0.25));
      gcol = mix(gcol, vec3(0.012, 0.006, 0.02), onRoad * 0.9);
      gcol += vec3(1.0, 0.2, 0.7) * edgeL * (0.5 + uBands.x * 0.6 + wv) * fog;
      gcol += vec3(1.0, 0.85, 0.9) * dashL * onRoad * 0.5 * fog;
      gcol += hue(uGuitar.z) * line * uGuitar.x * uGuitar.w * 0.5 * road * exp(-hit * 0.1);
      vec3 haze = mix(vec3(0.5, 0.1, 0.35), vec3(0.9, 0.4, 0.3), warm) * 0.16;
      col = mix(haze, gcol, fog);
      col += sunCol * exp(-abs(p.x) * 26.0) * exp(-hit * 0.05) * 0.3 * onRoad * (0.7 + 0.3 * noise(vec2(p.y * 300.0, uTime * 3.0)));
    }
  }
  // palm trees going by on both sides of the road
  for (int i = 0; i < 12; i++) {
    float fi = float(i);
    float side = mod(fi, 2.0) < 0.5 ? -1.0 : 1.0;
    float k = floor(fi * 0.5);
    float off = side > 0.0 ? 3.0 : 0.0;
    float Z = k * 6.0 + 1.2 + off - mod(uTravel * 1.6 + off, 6.0) + (side > 0.0 ? 0.0 : 0.0);
    if (Z < 0.6) Z += 36.0;
    float X = side * 3.0;
    float s = 1.4 / Z;
    float gy = max(hills(vec2(X, Z)), -0.05) - 0.15;
    vec2 base = vec2(X * s, yh + (gy - 1.0) * s);
    vec2 lq = (p - base) / s;
    if (abs(lq.x) > 3.6 || lq.y < -0.6 || lq.y > 5.0) continue;
    float seed = floor((uTravel * 1.6 + off) / 6.0) + k * 7.0 + side;
    float lean = -side * (0.15 + 0.35 * hash(vec2(seed, 4.0)));
    float d = palm(lq, seed, lean);
    if (d < 0.05) {
      float px = 1.5 / (uRes.y * s);
      float m = smoothstep(px, -px, d);
      float dr = palm(lq + normalize(vec2(-side, 0.6)) * 0.07, seed, lean);
      float rim = m * smoothstep(0.0, 0.05, dr);
      vec3 pc = vec3(0.02, 0.004, 0.03) + vec3(1.0, 0.35, 0.55) * rim * (0.5 + uEnergy * 0.4);
      col = mix(col, mix(pc, col, sat((Z - 10.0) / 30.0) * 0.5), m * smoothstep(2.8, 4.5, Z));
    }
  }
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.2) continue;
    vec2 hp = vec2((h.x - 0.5) * 1.2, yh + 0.03 + h.z * 0.18);
    col += stringRGB(h.y) * exp(-length(p - hp) * 60.0) * exp(-h.z * 2.5) * (0.6 + 0.6 * h.w);
  }
  o = vec4(mix(prevAt(vUv), col, 0.93), 1.0);
}`;

const BOREALIS = `
float horizonY() { return -0.12 + 0.2 * uHighway; }
float ridgeAt(float x, float s) {
  float ax = abs(x);
  return (noise(vec2(x * 2.2 * s, 3.1 + s)) * 0.13 + noise(vec2(x * 7.0 * s, 8.4)) * 0.035 + noise(vec2(x * 22.0, 1.3 + s)) * 0.008) * (0.35 + smoothstep(0.0, 0.7, ax) * 0.9) + 0.01;
}
float curtain(vec2 xz, float t) {
  float wob = fbm3(vec2(xz.x * 0.14 + t * 0.25, t * 0.13 + 3.0));
  float sway = 1.0 + uBands.x * 1.2 + uSlow.y * 0.6;
  float c1 = xz.y - (7.5 + (wob - 0.5) * 9.0 + sin(xz.x * 0.22 + t * 0.4) * 1.4 * sway);
  float c2 = xz.y - (12.0 + (wob - 0.5) * 6.0 + sin(xz.x * 0.17 - t * 0.3 + 2.0) * 2.0 * sway);
  float c3 = xz.y - (18.0 + (wob - 0.5) * 10.0 + sin(xz.x * 0.1 + t * 0.2 + 4.0) * 3.0);
  float band = exp(-c1 * c1 * 1.1) + exp(-c2 * c2 * 0.6) * 0.65 + exp(-c3 * c3 * 0.35) * 0.3;
  return band;
}
float trees(vec2 p, float yh) {
  float w = 0.011;
  float id = floor(p.x / w);
  float m = 0.0;
  for (int k = -2; k <= 2; k++) {
    float c = id + float(k);
    float h = (0.01 + 0.028 * hash(vec2(c, 5.0))) * (0.5 + 0.5 * smoothstep(0.1, 0.5, abs(c * w + 0.1)));
    float cx = (c + 0.5 + (hash(vec2(c, 9.0)) - 0.5) * 0.6) * w;
    float y = p.y - yh;
    float tier = 0.82 + 0.18 * fract(y / h * 4.0);
    float half_ = (h - y) * 0.34 * tier;
    m = max(m, step(abs(p.x - cx), half_) * step(0.0, y) * step(y, h));
  }
  return m;
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  float yh = horizonY();
  vec3 col = vec3(0.0);
  float t = uPhase * 0.18;
  vec3 auroraC = hueShift(vec3(0.15, 1.0, 0.55), (uHue + uScheme * 0.07) * 6.2831 * 0.35);
  float lift = 0.12 + uBands.z * 0.55 + uSlow.x * 0.35 + uEnergy * 0.2 + uGuitar.x * uGuitar.w * 0.25;
  vec2 cab = vec2(0.33, yh);
  if (p.y >= yh) {
    vec3 rd = normalize(vec3(p.x, (p.y - yh) * 1.1 + 0.02, 1.0));
    col = mix(vec3(0.02, 0.04, 0.09), vec3(0.003, 0.006, 0.018), smoothstep(0.0, 0.5, p.y - yh));
    // the Milky Way across the sky, with dark dust in it
    vec2 mp = rot(-0.45) * (p - vec2(0.1, 0.25));
    float mw = exp(-mp.y * mp.y * 18.0);
    float dust = smoothstep(0.45, 0.7, fbm(mp * vec2(3.0, 9.0) + 4.0));
    col += vec3(0.55, 0.5, 0.6) * mw * (0.03 + 0.05 * fbm(mp * vec2(6.0, 14.0))) * (1.0 - dust * 0.8);
    for (int l = 0; l < 2; l++) {
      float fl = float(l);
      vec2 g = p * (85.0 + fl * 70.0) + fl * 13.0; vec2 gid = floor(g);
      float st = hash(gid);
      float thr = 0.991 - mw * 0.02 - fl * 0.002;
      col += vec3(0.85, 0.9, 1.0) * smoothstep(thr, 1.0, st) * exp(-length(fract(g) - 0.5) * (9.0 + fl * 4.0)) * (0.35 + 0.65 * sin(uTime * (1.5 + st * 4.0) + st * 60.0) * uBands.w + uBands.w * 0.5) * (1.0 - fl * 0.4);
    }
    // the aurora
    vec3 acc = vec3(0.0);
    float jitter = hash(gl_FragCoord.xy + fract(uTime)) * 0.25;
    // fine rays run straight up the curtains, shimmering with the highs
    float rx = p.x + 0.08 * (fbm3(vec2(p.x * 2.5 + t * 0.15, p.y * 2.0 - t * 0.1)) - 0.5);
    float rays = 0.5 + 0.5 * noise(vec2(rx * 34.0, t * (1.0 + uBands.w * 2.0)));
    rays *= 0.35 + 0.65 * smoothstep(0.2, 0.75, fbm3(vec2(rx * 4.0 - t * 0.2, t * 0.1)));
    for (int i = 0; i < 24; i++) {
      float fi = float(i) + jitter;
      float hgt = 2.0 + fi * 0.2;
      vec3 pt = rd * (hgt / rd.y);
      if (pt.z > 70.0) break;
      float k = curtain(pt.xz, t) * rays;
      float climb = 1.0 + uPush * 1.6 * exp(-pow(fi - uSince * 34.0, 2.0) * 0.05) * (1.0 - uCalm * 0.6);
      vec3 ac = mix(auroraC, hueShift(vec3(0.15, 0.75, 0.9), (uHue + uScheme * 0.07) * 2.2), sat(fi / 10.0));
      ac = mix(ac, vec3(0.85, 0.2, 0.6), sat((fi - 10.0) / 14.0));
      acc += ac * k * exp(-fi * 0.13) * climb;
    }
    col += acc * lift * 0.2 * smoothstep(0.0, 0.08, p.y - yh);
    col += auroraC * 0.4 * exp(-(p.y - yh) * 20.0) * (0.05 + uBands.z * 0.08);
    // a shooting star on some snares
    if (uSnap > 0.05 && hash(vec2(floor(uBeats * 0.5), 7.0)) < 0.5) {
      float seed = floor(uBeats * 0.5);
      vec2 s0 = vec2((hash(vec2(seed, 1.0)) - 0.5) * 1.4, yh + 0.35 + hash(vec2(seed, 2.0)) * 0.15);
      vec2 dir = normalize(vec2(-0.8 * sign(s0.x + 0.001), -0.35));
      vec2 head = s0 + dir * (1.0 - uSnap) * 0.3;
      float along = sat(dot(p - (head - dir * 0.12), dir) / 0.12);
      col += vec3(0.85, 1.0, 0.9) * exp(-sdSeg(p, head - dir * 0.12, head) * 1000.0) * along * uSnap * 1.2;
    }
    // far mountains, pale in the haze
    float rf = yh + ridgeAt(p.x * 0.7 + 3.0, 1.4) * 0.6 + 0.01;
    if (p.y < rf) col = mix(col, vec3(0.02, 0.045, 0.07) + auroraC * 0.04 * lift, 0.92);
    // near mountains: snow on the faces turned toward the light
    float ridge = yh + ridgeAt(p.x, 1.0);
    if (p.y < ridge) {
      float e = 0.004;
      float slope = (ridgeAt(p.x + e, 1.0) - ridgeAt(p.x - e, 1.0)) / (2.0 * e);
      float depth = ridge - p.y;
      float face = sat(0.5 - slope * 0.8);
      float gully = fbm3(vec2(p.x * 26.0 + depth * 14.0 * slope, depth * 18.0));
      float snow = (exp(-depth * 25.0) * 0.7 + 0.3) * smoothstep(0.45, 0.8, gully * 0.7 + face * 0.55) * exp(-depth * 6.0);
      vec3 lit = mix(vec3(0.3, 0.4, 0.5), auroraC, 0.55) * (0.12 + uBands.z * 0.3 + uSlow.x * 0.2);
      col = vec3(0.006, 0.01, 0.018) + lit * snow * (0.3 + face * 0.7);
    }
    // the forest along the shore and a cabin with a light on
    float tr = trees(p, yh);
    vec2 cq = p - cab;
    float body = step(abs(cq.x), 0.022) * step(0.0, cq.y) * step(cq.y, 0.016);
    float roof = step(abs(cq.x), 0.028 - (cq.y - 0.016) * 1.1) * step(0.016, cq.y) * step(cq.y, 0.04);
    float chim = step(abs(cq.x - 0.012), 0.003) * step(0.016, cq.y) * step(cq.y, 0.037);
    float house = max(max(body, roof), chim);
    col = mix(col, vec3(0.004, 0.006, 0.01) + auroraC * 0.01, max(tr, house));
    float win = step(abs(cq.x + 0.008), 0.005) * step(abs(cq.y - 0.008), 0.004);
    col += vec3(1.0, 0.62, 0.25) * win * (1.4 + 0.2 * sin(uTime * 7.0));
    col += vec3(1.0, 0.55, 0.2) * exp(-length(cq - vec2(-0.008, 0.008)) * 60.0) * 0.12;
    // smoke from the chimney
    vec2 sq = cq - vec2(0.012, 0.037);
    float smk = fbm3(vec2(sq.x * 40.0 - uTime * 0.3, sq.y * 25.0 - uTime * 0.6)) * exp(-abs(sq.x - sq.y * 0.6) * 60.0) * smoothstep(0.0, 0.01, sq.y) * exp(-sq.y * 12.0);
    col += vec3(0.2, 0.25, 0.3) * smk * 0.25;
  } else {
    // the lake: the sky mirrored, broken by ripples; a ring on each kick
    float dy = yh - p.y;
    float rip = noise(vec2(p.x * 9.0, dy * 70.0 / (dy * 4.0 + 0.2) - uTime * 0.6)) - 0.5;
    float kick = exp(-abs(length(vec2(p.x, dy * 3.0)) - uSince * 0.5) * 30.0) * uPush * (1.0 - uCalm * 0.7);
    vec2 my = vec2(vUv.x + rip * 0.006 * (1.0 + dy * 6.0) + kick * 0.004, (2.0 * (yh + 0.5) * uRes.y - gl_FragCoord.y) / uRes.y);
    col = prevAt(my) * (0.45 - min(dy, 0.3) * 0.6) * (0.85 + rip * 0.4);
    col += auroraC * kick * 0.08;
    // the cabin's light in the water
    col += vec3(1.0, 0.55, 0.2) * exp(-abs(p.x - cab.x + 0.008 + rip * 0.01) * 300.0) * exp(-dy * 14.0) * 0.35 * (0.6 + 0.4 * sin(dy * 200.0 - uTime * 3.0));
    for (int i = 0; i < 8; i++) {
      vec4 h = uHits[i];
      if (h.z > 1.4) continue;
      vec2 hp = vec2((h.x - 0.5) * 1.3, yh - 0.05);
      vec2 d = (p - hp) * vec2(1.0, 4.0);
      col += stringRGB(h.y) * exp(-abs(length(d) - h.z * 0.18) * 90.0) * exp(-h.z * 3.5) * (0.2 + 0.2 * h.w);
    }
  }
  // mist on the water at the shore, lit by the aurora
  float mist = exp(-abs(p.y - yh + 0.005) * 35.0) * fbm3(vec2(p.x * 4.0 - uTime * 0.03, p.y * 20.0));
  col += mix(vec3(0.3, 0.35, 0.45), auroraC, 0.5) * mist * 0.07 * (0.5 + lift);
  o = vec4(mix(prevAt(vUv), col, 0.75), 1.0);
}`;

const LIGHT_SHOW = `
const float DECK = 1.1;
vec3 cA, cB;
// where a head on the front truss points, in six looks that change every 8 beats
vec3 frontDir(float i, float f) {
  float side = i < 3.5 ? -1.0 : 1.0;
  float k = (i - 3.5) / 3.5;
  float m = mod(f, 6.0);
  float pan, tilt;
  if (m < 1.0) { pan = PI + k * 0.55; tilt = 0.62 + 0.08 * sin(uSweep + i); }                    // fan out over the crowd
  else if (m < 2.0) { pan = PI - side * 0.6; tilt = 0.75; }                                       // crossed
  else if (m < 3.0) { pan = PI + k * 0.3; tilt = 0.3 + 0.45 * (0.5 + 0.5 * sin(uSweep * 1.7 - i * 0.8)); } // a wave along the truss
  else if (m < 4.0) { return normalize(vec3(0.0, DECK + 0.6, 9.0) - vec3(k * 7.35, 7.35, 5.5)); } // all on the drummer
  else if (m < 5.0) { pan = uSweep * 1.9 + i * 0.785; tilt = 0.5; }                              // circles
  else { pan = PI + k * 0.1; tilt = 0.12 + 0.06 * sin(uSweep * 2.0 + i); }                       // a curtain straight down
  return vec3(sin(tilt) * sin(pan), -cos(tilt), sin(tilt) * cos(pan));
}
vec3 floorDir(float j, float f) {
  float k = (j - 2.5) / 2.5;
  float m = mod(f, 4.0);
  float a;
  if (m < 1.0) a = k * 0.45;
  else if (m < 2.0) a = 0.38 * sin(uSweep * 1.3);
  else if (m < 3.0) a = -k * 0.42;
  else a = 0.5 * sin(uSweep * 1.7 + j * 1.1);
  return normalize(vec3(sin(a), cos(a), -0.3));
}
float haze(vec3 q) {
  float a = n3(q * 0.45 + vec3(uPhase * 0.09, -uPhase * 0.03, uPhase * 0.05));
  float b = n3(q * 1.4 + vec3(0.0, -uPhase * 0.14, 3.0));
  return 0.2 + 1.5 * a * a + 0.35 * b;
}
float wallMode(vec2 c, float m) {
  if (m < 1.0) { float x = abs(c.x - 0.5) * 2.0; float h = spec(0.03 + x * 0.8) * 0.95 + 0.04; return step(c.y, h) * (0.35 + 0.65 * c.y / h); }
  if (m < 2.0) { float w = wave(c.x * 1.5) * (0.22 + uEnergy * 0.25); return exp(-abs(c.y - 0.5 - w) * 26.0) * 1.3; }
  if (m < 3.0) { vec2 q = (c - 0.5) * vec2(2.3, 1.0); float r = length(q); return smoothstep(0.2, 0.6, sin(r * 20.0 - uSince * 10.0 - uPhase)) * exp(-r * 1.6) * 1.3; }
  return 0.5 + 0.5 * sin(c.x * 11.0 + sin(c.y * 7.0 + uPhase) * 2.0 + uPhase * 1.5) * sin(c.y * 9.0 - uPhase);
}
vec3 ledWall(vec2 uv) {
  vec2 grid = vec2(84.0, 36.0);
  vec2 g = uv * grid, id = floor(g), f = fract(g) - 0.5;
  vec2 c = (id + 0.5) / grid;
  float m = mod(floor(uForm), 4.0), bl = smoothstep(0.0, 1.0, fract(uForm));
  float v = mix(wallMode(c, m), wallMode(c, mod(m + 1.0, 4.0)), bl);
  vec3 col = mix(cA, cB, c.y) * v;
  return col * (smoothstep(0.5, 0.2, length(f)) * 1.3 + 0.12);
}
// the crowd in front: heads, shoulders, and hands up when the song lifts
float crowd(vec2 p, float base, float sc, float seed, out float rim) {
  float id = floor(p.x / sc);
  float d = 1e3;
  for (int k = -1; k <= 1; k++) {
    float c = id + float(k);
    float h1 = hash(vec2(c, seed)), h2 = hash(vec2(c, seed + 7.0)), h3 = hash(vec2(c, seed + 13.0));
    float bob = 0.12 * sc * abs(sin(uBeats * PI + h1 * 2.0)) * (0.3 + uEnergy);
    vec2 hc = vec2((c + 0.5 + (h1 - 0.5) * 0.5) * sc, base + (h2 - 0.5) * 0.35 * sc + bob);
    d = min(d, length((p - hc) * vec2(1.0, 0.9)) - 0.3 * sc);
    d = min(d, length(max(vec2(abs(p.x - hc.x) - 0.36 * sc, p.y - (hc.y - 0.48 * sc)), 0.0)) - 0.16 * sc);
    float up = step(h3, 0.12 + 0.5 * uSlow.x);
    if (up > 0.5) {
      float sd = h2 < 0.5 ? -1.0 : 1.0;
      vec2 sh = hc + vec2(sd * 0.32 * sc, -0.42 * sc);
      vec2 hand = hc + vec2(sd * (0.55 + 0.25 * sin(uBeats * PI * 0.5 + h1 * 6.0)) * sc, (1.25 + 0.25 * abs(sin(uBeats * PI + h3 * 3.0))) * sc);
      d = min(d, sdSeg(p, sh, hand) - 0.09 * sc);
      d = min(d, length(p - hand) - 0.13 * sc);
    }
  }
  return d;
}
float crowdAt(vec2 p, float base, float sc, float seed, out float rim) {
  float r0, d = crowd(p, base, sc, seed, r0);
  float up = crowd(p + vec2(0.0, 0.09 * sc), base, sc, seed, r0);
  rim = step(d, 0.0) * smoothstep(0.0, 0.06 * sc, up);
  return smoothstep(1.5 / uRes.y, -1.5 / uRes.y, d);
}
float truss(vec3 ro, vec3 rd, vec3 o, vec3 d, float len, float tmax, out float tt) {
  vec3 n = near(ro, rd, o, d);
  tt = n.y;
  if (n.y < 0.0 || n.y > tmax || abs(n.z) > len || n.x > 0.26) return 0.0;
  vec3 q = ro + rd * n.y - (o + d * n.z);
  float a = dot(q, normalize(cross(rd, d)));
  float chord = smoothstep(0.05, 0.03, abs(abs(a) - 0.2));
  float diag = smoothstep(0.06, 0.035, abs(fract(n.z * 1.8 + a * 2.3) - 0.5)) * step(abs(a), 0.2);
  return max(chord, diag);
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  cA = colA(); cB = colB();
  vec3 ro = vec3(sin(uSweep * 0.13) * 0.9, 1.75 + 0.08 * sin(uSweep * 0.21), -10.0 + uPush * 0.45);
  vec3 ta = vec3(sin(uSweep * 0.09) * 0.6, 3.6 + 1.6 * uHighway, 6.0);
  vec3 uu, vv, ww;
  vec3 rd = camRay(p, ro, ta, 1.15, uu, vv, ww);
  // what the ray hits first
  float tmax = 200.0; vec3 n = vec3(0.0), nn; int what = 0;
  float th = boxHit(ro, rd, vec3(-10.0, 0.0, 2.5), vec3(10.0, DECK, 14.0), nn);
  if (th > 0.0) { tmax = th; n = nn; what = nn.y > 0.5 ? 1 : 2; }
  if (rd.z > 0.0) {
    float tw = (11.5 - ro.z) / rd.z; vec3 q = ro + rd * tw;
    if (tw < tmax && abs(q.x) < 6.8 && q.y > DECK && q.y < 7.2) { tmax = tw; what = 3; }
  }
  th = boxHit(ro, rd, vec3(-5.2, DECK, 9.2), vec3(-3.6, DECK + 1.8, 9.9), nn); if (th > 0.0 && th < tmax) { tmax = th; n = nn; what = 4; }
  th = boxHit(ro, rd, vec3(3.6, DECK, 9.2), vec3(5.2, DECK + 1.8, 9.9), nn); if (th > 0.0 && th < tmax) { tmax = th; n = nn; what = 4; }
  th = boxHit(ro, rd, vec3(-1.6, DECK, 8.0), vec3(1.6, DECK + 0.5, 10.2), nn); if (th > 0.0 && th < tmax) { tmax = th; n = nn; what = 4; }
  th = boxHit(ro, rd, vec3(-0.9, DECK + 0.5, 8.6), vec3(0.9, DECK + 1.3, 9.6), nn); if (th > 0.0 && th < tmax) { tmax = th; n = nn; what = 4; }
  if (rd.y < 0.0) { float tf = -ro.y / rd.y; if (tf < tmax) { tmax = tf; what = 5; n = vec3(0.0, 1.0, 0.0); } }
  vec3 hp = ro + rd * tmax;
  float wallLvl = 0.3 + uEnergy * 0.5 + uPush * 0.45 + uSnap * 0.3;
  vec3 mixC = (cA + cB) * 0.5;
  vec3 col = vec3(0.003, 0.003, 0.007) * (1.0 + 2.0 * max(rd.y, 0.0));
  if (what == 3) {
    col = ledWall(vec2((hp.x + 6.8) / 13.6, (hp.y - DECK) / (7.2 - DECK))) * wallLvl;
  } else if (what == 1 || what == 5) {
    float toWall = max(0.0, 11.5 - hp.z);
    col = vec3(0.004) + mixC * 0.09 * wallLvl * exp(-toWall * 0.32) * smoothstep(8.0, 3.0, abs(hp.x));
    // the deck is glossy: the wall shows in it as a soft smear
    float refl = exp(-abs(hp.x) * 0.25) * exp(-toWall * 0.18) * (what == 1 ? 1.0 : 0.2);
    col += mixC * refl * 0.05 * wallLvl;
  } else if (what == 2) {
    col = vec3(0.004);
    float seg = floor((hp.x + 10.0) * 2.0);
    float lit = step(abs(seg - 20.0) / 20.0, spec(0.04 + abs(seg - 20.0) / 20.0 * 0.6) * 1.4);
    col += mix(cB, cA, abs(seg - 20.0) / 20.0) * exp(-abs(hp.y - (DECK - 0.07)) * 70.0) * smoothstep(0.45, 0.3, abs(fract((hp.x + 10.0) * 2.0) - 0.5)) * (0.15 + lit * 1.6);
  } else if (what == 4) {
    col = vec3(0.004) + mixC * wallLvl * 0.05 * max(n.y, 0.0);
  }
  // trusses and towers, dark against the light
  float tt;
  float tm = truss(ro, rd, vec3(0.0, 7.75, 5.5), vec3(1.0, 0.0, 0.0), 9.4, tmax, tt);
  tm = max(tm, truss(ro, rd, vec3(-9.4, 3.9, 5.5), vec3(0.0, 1.0, 0.0), 3.9, tmax, tt));
  tm = max(tm, truss(ro, rd, vec3(9.4, 3.9, 5.5), vec3(0.0, 1.0, 0.0), 3.9, tmax, tt));
  float tm2 = truss(ro, rd, vec3(0.0, 8.0, 10.6), vec3(1.0, 0.0, 0.0), 8.0, tmax, tt);
  col = mix(col, vec3(0.006) + mixC * 0.02, max(tm, tm2) * 0.92);
  // the beams
  float form = floor(uForm), bl = smoothstep(0.0, 1.0, fract(uForm));
  float mineIdx = floor(uGuitar.z * 8.0);
  float g = uGuitar.x * uGuitar.w;
  float goboOn = step(0.5, mod(floor(uScheme), 2.0));
  vec3 P, off;
  vec3 beams = vec3(0.0), flare = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    vec3 o = vec3((fi - 3.5) * 2.1, 7.35, 5.5);
    vec3 d = normalize(mix(frontDir(fi, form), frontDir(fi, form + 1.0), bl));
    float lvl = spec(0.04 + abs(fi - 3.5) / 3.5 * 0.75);
    float chase = mod(form, 2.0) > 0.5 ? exp(-mod(fi - floor(uBeats * 2.0), 8.0) * 0.8) : 1.0;
    float mine = step(abs(fi - mineIdx), 0.5) * g;
    float I = (0.3 + lvl * 1.1 + uPush * 0.9) * (0.3 + 0.7 * chase) + mine * 1.6;
    vec3 bc = mix(mod(fi, 2.0) < 0.5 ? cA : cB, vec3(1.0), 0.1 + mine * 0.5);
    // the beam stops on the deck, or on the floor in front of it
    float tD = (DECK - o.y) / min(d.y, -0.02);
    vec3 land = o + d * tD;
    if (land.z < 2.5 || abs(land.x) > 10.0) { tD = -o.y / min(d.y, -0.02); land = o + d * tD; }
    float b = beam(ro, rd, o, d, 0.05, 0.1 + uPush * 0.025, tD, tmax, P, off);
    float r = 0.05 + (0.1 + uPush * 0.025) * length(P - o);
    // a gobo breaks some beams into spokes
    vec3 ax = normalize(cross(d, vec3(0.31, 0.0, 1.0)));
    float ang = atan(dot(off, cross(d, ax)), dot(off, ax));
    float gb = mix(1.0, (0.35 + 0.65 * smoothstep(-0.2, 0.6, cos(ang * 5.0 + uSweep * 2.0 + fi))) * 1.5, goboOn);
    beams += bc * b * haze(P) * I * gb;
    // where it lands
    if (what == 1 || what == 5) {
      float rl = 0.05 + (0.1 + uPush * 0.025) * tD;
      vec3 dl = hp - land;
      col += bc * exp(-dot(dl, dl) / (rl * rl)) * I * 0.5 / (1.0 + rl);
    }
    // the lens, and a flare when it turns toward you
    vec3 sp = project(o, ro, uu, vv, ww, 1.15);
    vec2 dp = p - sp.xy;
    float face = pow(max(0.0, dot(d, normalize(ro - o))), 10.0);
    flare += bc * I * (exp(-dot(dp, dp) * 12000.0) * 1.5 + exp(-length(dp) * 70.0) * 0.08
      + face * (exp(-length(dp) * 16.0) * 0.5 + exp(-abs(dp.y) * 500.0 - abs(dp.x) * 2.2) * 0.6));
  }
  // six spots on the front of the stage, firing up past the crowd
  for (int j = 0; j < 6; j++) {
    float fj = float(j);
    vec3 o = vec3((fj - 2.5) * 2.9, DECK + 0.05, 2.9);
    vec3 d = normalize(mix(floorDir(fj, form), floorDir(fj, form + 1.0), bl));
    float I = 0.15 + uBands.x * 0.9 + uPush * 1.1;
    vec3 bc = mix(mod(fj, 2.0) < 0.5 ? cB : cA, vec3(1.0), 0.15);
    float b = beam(ro, rd, o, d, 0.04, 0.075, 60.0, tmax, P, off);
    beams += bc * b * haze(P) * I * 0.8;
    vec3 sp = project(o, ro, uu, vv, ww, 1.15);
    vec2 dp = p - sp.xy;
    flare += bc * I * exp(-dot(dp, dp) * 9000.0) * 0.8;
  }
  // four warm lights behind the band, straight up: they turn the amps and the drums into silhouettes
  for (int j = 0; j < 4; j++) {
    float fj = float(j);
    vec3 o = vec3((fj - 1.5) * 3.2, DECK + 0.05, 10.9);
    vec3 d = normalize(vec3(0.22 * sin(uSweep * 0.9 + fj * 1.6), 1.0, -0.12));
    float I = 0.12 + uBands.z * 0.7 + uSlow.x * 0.3;
    float b = beam(ro, rd, o, d, 0.06, 0.09, 40.0, tmax, P, off);
    beams += vec3(1.0, 0.78, 0.5) * b * haze(P) * I * 0.7;
  }
  // lasers fan out over the crowd when the song is at its biggest
  float lz = smoothstep(0.62, 0.85, uSlow.x) * (1.0 - uCalm);
  if (lz > 0.01) {
    vec3 o = vec3(0.0, DECK + 1.0, 10.8);
    float spread = 0.35 + 0.3 * sin(uSweep * 0.7);
    for (int i = 0; i < 12; i++) {
      float fi = float(i);
      float a = (fi - 5.5) / 5.5 * spread;
      float e = 0.03 + 0.07 * sin(uSweep * 1.1 + fi * 0.35 + floor(uBeats * 0.5));
      vec3 d = normalize(vec3(sin(a), e, -cos(a)));
      float b = beam(ro, rd, o, d, 0.004, 0.0012, 80.0, tmax, P, off);
      beams += mix(vec3(0.1, 1.0, 0.3), cB, 0.4 * goboOn) * b * (0.4 + haze(P)) * lz * 0.05;
    }
  }
  col += beams * 0.07;
  col += flare;
  // a general haze glow, and the blinders on the back truss for the snare
  vec3 hz = ro + rd * min(tmax, 14.0);
  col += mixC * haze(hz) * 0.02 * (0.3 + uEnergy + uPush);
  for (int i = 0; i < 6; i++) {
    vec3 q = vec3((float(i) - 2.5) * 2.4, 7.7, 10.4);
    float dd = rayDist(ro, rd, q);
    col += vec3(1.0, 0.85, 0.65) * (exp(-dd * dd * 40.0) * 3.0 + exp(-dd * 2.0) * 0.06) * uSnap * uSnap;
  }
  col += vec3(1.0, 0.9, 0.8) * uSnap * uSnap * 0.06 * haze(hz);
  // your notes fly up off the stage as sparks
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.4) continue;
    vec3 q = vec3((h.x - 0.5) * 14.0, DECK + 0.3 + h.z * 4.0 - h.z * h.z * 1.2, 3.0);
    float dd = rayDist(ro, rd, q);
    col += mix(stringRGB(h.y), vec3(1.0), 0.3) * exp(-dd * dd * 300.0) * exp(-h.z * 2.2) * (1.5 + h.w);
  }
  // the crowd in front of you
  float rim1, rim2;
  float c1 = crowdAt(p, -0.33 - 0.12 * uHighway, 0.034, 3.0, rim1);
  vec3 rimC = mixC * (0.25 + uEnergy * 0.6 + uPush * 0.6);
  col = mix(col, vec3(0.004) + rimC * rim1 * 0.7, c1);
  float c2 = crowdAt(p, -0.43 - 0.12 * uHighway, 0.062, 9.0, rim2);
  col = mix(col, vec3(0.002) + rimC * rim2 * 0.5, c2);
  o = vec4(mix(prevAt(vUv), col, 0.82), 1.0);
}`;

// Swarm: 65,536 sparks; where each is and how it moves live in two float pictures (256 × 256).
export const SWARM_N = 256;
export const SWARM_STEP = HEAD + `
layout(location = 1) out vec4 o2;
uniform sampler2D uPos, uVel;
uniform float uSeed;
vec3 curl3(vec3 p) {
  const float e = 0.15;
  vec3 dx = vec3(e, 0.0, 0.0), dy = vec3(0.0, e, 0.0), dz = vec3(0.0, 0.0, e);
  vec3 A = vec3(0.0), B = vec3(31.4, 7.1, 2.2), C = vec3(71.7, 13.3, 5.9);
  float x = (n3(p + dy + C) - n3(p - dy + C)) - (n3(p + dz + B) - n3(p - dz + B));
  float y = (n3(p + dz + A) - n3(p - dz + A)) - (n3(p + dx + C) - n3(p - dx + C));
  float z = (n3(p + dx + B) - n3(p - dx + B)) - (n3(p + dy + A) - n3(p - dy + A));
  return vec3(x, y, z) / (2.0 * e);
}
vec3 shape(float m, vec2 uv, float id) {
  float a = uv.x * 2.0 * PI, b = uv.y;
  if (m < 1.0) {
    float ph = acos(b * 2.0 - 1.0);
    float R = 1.15 + uBands.x * 0.45 + uPush * 0.35 + (hash(uv * 7.3) - 0.5) * 0.08;
    return vec3(sin(ph) * cos(a), cos(ph), sin(ph) * sin(a)) * R;
  }
  if (m < 2.0) {
    float c = b * 2.0 * PI + uSweep * 0.6;
    float r2 = 0.32 + uBands.z * 0.2;
    vec3 q = vec3((1.35 + r2 * cos(c)) * cos(a), r2 * sin(c), (1.35 + r2 * cos(c)) * sin(a));
    q.xy *= rot(0.5); q.yz *= rot(0.3 * sin(uSweep * 0.2));
    return q;
  }
  if (m < 3.0) {
    float t = b * 2.0 - 1.0;
    float s = step(0.5, uv.x) * PI;
    float ang = t * 7.0 + uSweep * 0.8 + s;
    vec3 q = vec3(cos(ang) * 0.65, t * 1.9, sin(ang) * 0.65);
    q += (vec3(hash(uv * 3.1), hash(uv * 5.3), hash(uv * 9.7)) - 0.5) * 0.12;
    if (fract(uv.x * 4.0) < 0.12) q.xz *= fract(uv.x * 33.0);
    return q;
  }
  float arm = floor(uv.x * 3.0) * 2.0 * PI / 3.0;
  float r = pow(b, 0.6) * 2.1;
  float ang = arm + r * 2.4 - uSweep * 0.35 + (hash(uv * 4.1) - 0.5) * 0.5 * (1.0 - b * 0.5);
  return vec3(cos(ang) * r, (hash(uv * 6.6) - 0.5) * 0.12 * (1.0 - b), sin(ang) * r);
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 ps = texelFetch(uPos, c, 0), vs = texelFetch(uVel, c, 0);
  vec3 pos = ps.xyz, vel = vs.xyz;
  vec2 uv = (vec2(c) + 0.5) / 256.0;
  float id = hash(vec2(c) * 0.731);
  float dt = min(uDt, 0.05);
  vec3 flow = curl3(pos * 0.7 + vec3(0.0, -uPhase * 0.08, uPhase * 0.05)) * (0.35 + uEnergy * 0.9 + uBands.y * 0.5);
  vel = mix(vel, flow, 0.05);
  // every 8 beats a new shape: off, sphere, ring, double helix, galaxy (some sparks stay free)
  float m = mod(floor(uForm), 5.0);
  float pull = step(0.5, m) * step(0.15, id) * (1.4 + uSlow.x * 1.2);
  if (pull > 0.0) {
    vec3 tgt = shape(m - 1.0, uv, id);
    vel += (tgt - pos) * pull * dt * 3.0;
    vel *= 1.0 - dt * 1.6;
  }
  // kick: a shock wave out from the middle
  float r = length(pos) + 1e-3;
  vel += pos / r * uKick * 3.5 * dt * (0.4 + id) * exp(-r * 0.4);
  // snare: a scatter
  vel += (vec3(hash(vec2(c) + uSeed), hash(vec2(c) * 1.3 + uSeed), hash(vec2(c) * 1.7 + uSeed)) - 0.5) * uSnap * 6.0 * dt * step(0.7, id);
  // your notes pull a whirl toward them
  vec3 gp = vec3((uGuitar.z - 0.5) * 3.0, 0.4, -0.5);
  vec3 dg = gp - pos;
  vel += (dg * 0.6 + cross(dg, vec3(0.0, 1.0, 0.0)) * 1.4) * uGuitar.y * uGuitar.w * dt * 4.0 / (0.3 + dot(dg, dg));
  vel *= 1.0 - dt * 0.4;
  pos += vel * dt;
  float life = ps.w - dt * (0.05 + 0.1 * id);
  if (life < 0.0 || r > 5.0) {
    float a = hash(vec2(c) * 1.7 + uSeed) * 6.2831, b = acos(hash(vec2(c) * 2.3 + uSeed) * 2.0 - 1.0), rr = pow(hash(vec2(c) * 3.1 + uSeed), 0.33) * 2.2;
    pos = vec3(sin(b) * cos(a), cos(b), sin(b) * sin(a)) * rr;
    vel = vec3(0.0);
    life = 1.0;
  }
  o = vec4(pos, life);
  o2 = vec4(vel, id);
}`;
const SWARM_FADE = `
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec2 uv = vUv + (p * vec2(uRes.y / uRes.x, 1.0)) * (0.003 + uKick * 0.004);
  o = vec4(texture(uPrev, uv).rgb * (0.72 - 0.05 * uHighway), 1.0);
}`;
export const SWARM_VERT = `#version 300 es
precision highp float;
uniform sampler2D uPos, uVel, uSpec;
uniform vec2 uRes;
uniform float uEnergy, uKick, uSize, uTravel, uSweep, uHighway, uScheme, uPush;
uniform vec4 uGuitar;
out vec3 vCol;
out float vSoft;
vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0, 4, 2), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
vec3 schA(float i) { i = mod(i, 5.0); return i < 1.0 ? vec3(1.0, 0.14, 0.5) : i < 2.0 ? vec3(1.0, 0.5, 0.1) : i < 3.0 ? vec3(0.12, 0.3, 1.0) : i < 4.0 ? vec3(0.1, 1.0, 0.45) : vec3(0.72, 0.16, 1.0); }
vec3 schB(float i) { i = mod(i, 5.0); return i < 1.0 ? vec3(0.1, 0.78, 1.0) : i < 2.0 ? vec3(1.0, 0.9, 0.75) : i < 3.0 ? vec3(1.0, 0.1, 0.2) : i < 4.0 ? vec3(0.6, 0.2, 1.0) : vec3(1.0, 0.68, 0.12); }
void main() {
  ivec2 c = ivec2(gl_VertexID % 256, gl_VertexID / 256);
  vec4 ps = texelFetch(uPos, c, 0), vs = texelFetch(uVel, c, 0);
  float a = uTravel * 0.06 + 0.4;
  vec3 ro = vec3(sin(a) * 6.2, 1.1 + 0.6 * sin(uSweep * 0.1), -cos(a) * 6.2) * (1.0 - uPush * 0.06);
  vec3 ta = vec3(0.0, -0.75 * uHighway, 0.0);
  vec3 ww = normalize(ta - ro), uu = normalize(cross(vec3(0.0, 1.0, 0.0), ww)), vv = cross(ww, uu);
  vec3 v = ps.xyz - ro;
  float z = dot(v, ww);
  vec2 s = vec2(dot(v, uu), dot(v, vv)) * 1.6 / max(z, 0.05);
  float aspect = uRes.x / uRes.y;
  gl_Position = z < 0.1 ? vec4(2.0, 2.0, 2.0, 1.0) : vec4(s.x * 2.0 / aspect, s.y * 2.0, 0.0, 1.0);
  float k = vs.w;
  float band = texture(uSpec, vec2(0.04 + k * 0.85, 0.5)).r;
  float blur = abs(z - 6.2) * 0.7;
  float size = uSize * (3.0 / z) * (0.7 + band * 0.8) + blur * uSize * 1.4;
  gl_PointSize = clamp(size, 1.0, 40.0);
  vSoft = blur;
  float f = floor(uScheme), bl = smoothstep(0.0, 1.0, fract(uScheme));
  vec3 cA = mix(schA(f), schA(f + 1.0), bl), cB = mix(schB(f), schB(f + 1.0), bl);
  float speed = length(vs.xyz);
  vec3 col = mix(cA, cB, smoothstep(0.2, 1.2, speed + k * 0.4));
  col = mix(col, vec3(1.0, 0.95, 0.85), step(0.985, k) * 0.8);
  col = mix(col, hue(uGuitar.z), uGuitar.x * uGuitar.w * 0.5 * step(0.7, fract(k * 7.0)));
  float bright = (0.02 + band * 0.035 + speed * 0.02 + uKick * 0.02 + uEnergy * 0.012) * (1.0 + step(0.985, k) * 5.0);
  vCol = col * bright / (1.0 + blur * blur * 1.5) * min(1.0, ps.w * 4.0);
}`;
export const SWARM_FRAG = `#version 300 es
precision highp float;
in vec3 vCol;
in float vSoft;
out vec4 o;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float r2 = dot(d, d) * 4.0;
  float a = mix(exp(-r2 * 3.5), smoothstep(1.0, 0.75, r2) * (0.6 + 0.4 * r2), clamp(vSoft * 0.8, 0.0, 1.0));
  o = vec4(vCol * a, 1.0);
}`;

const SOURCES = { nebula: NEBULA, mandala: MANDALA, strings: STRINGS, valhalla: VALHALLA, chrome: CHROME, space: SPACE, warp: WARP, sunset: SUNSET, borealis: BOREALIS, lightshow: LIGHT_SHOW, swarm: SWARM_FADE };
/** The fragment shader of scene `id`. */
export const sceneSource = (id) => HEAD + SOURCES[id];

// ----------------------------------------------------------- glow + finish --
const SMALL = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uSrc;
uniform vec2 uTexel;
`;
/** Shrinks the picture to a quarter, keeping only what's bright. */
export const GLOW_DOWN = SMALL + `uniform float uThresh;
void main() {
  vec3 c = texture(uSrc, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, -1.0)).rgb
         + texture(uSrc, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture(uSrc, vUv + uTexel * vec2(1.0, 1.0)).rgb;
  c *= 0.25;
  float l = max(c.r, max(c.g, c.b));
  o = vec4(c * max(0.0, l - uThresh) / max(l, 1e-4), 1.0);
}`;
/** A soft blur one way (run across, then down). */
export const GLOW_BLUR = SMALL + `uniform vec2 uDir;
void main() {
  vec2 s = uTexel * uDir;
  vec3 c = texture(uSrc, vUv).rgb * 0.227027;
  c += (texture(uSrc, vUv + s * 1.3846).rgb + texture(uSrc, vUv - s * 1.3846).rgb) * 0.316216;
  c += (texture(uSrc, vUv + s * 3.2308).rgb + texture(uSrc, vUv - s * 3.2308).rgb) * 0.070270;
  o = vec4(c, 1.0);
}`;
/** The last pass: two sizes of glow, a little colour split on the kick, a film-like curve, calm under the highway, vignette, grain. */
export const FINISH = `#version 300 es
precision highp float;
in vec2 vUv;
out vec4 o;
uniform sampler2D uScene, uGlow, uGlow2;
uniform float uHighway, uTime, uExposure, uGlowAmt, uKick;
void main() {
  vec2 d = vUv - 0.5;
  float ca = (0.0012 + 0.0045 * uKick) * (1.0 - uHighway * 0.6);
  vec3 c;
  c.r = texture(uScene, vUv + d * ca * 2.0).r;
  c.g = texture(uScene, vUv).g;
  c.b = texture(uScene, vUv - d * ca * 2.0).b;
  c += (texture(uGlow, vUv).rgb * 0.7 + texture(uGlow2, vUv).rgb * 0.9) * uGlowAmt;
  c *= uExposure;
  c = clamp((c * (2.51 * c + 0.03)) / (c * (2.43 * c + 0.59) + 0.14), 0.0, 1.0);
  c *= mix(1.0, mix(0.3, 0.85, smoothstep(0.12, 0.62, vUv.y)), uHighway);
  vec2 m = d * vec2(1.5, 2.0);
  c *= 1.0 - 0.3 * uHighway * exp(-dot(m, m) * 5.0);
  c *= 1.0 - 0.38 * smoothstep(0.4, 1.0, length(d * vec2(1.0, 1.3)));
  float g = fract(sin(dot(gl_FragCoord.xy + uTime, vec2(12.9898, 78.233))) * 43758.5453);
  c += (g - 0.5) / 255.0;
  o = vec4(c, 1.0);
}`;
