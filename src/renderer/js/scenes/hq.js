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
  { id: 'swarm', name: 'Swarm', desc: 'Thousands of sparks flowing like smoke, thrown out by the kick and swirled by your notes', scale: 0.85 },
  { id: 'mandala', name: 'Mandala', desc: 'A cathedral rose window, the music shining through it', scale: 0.75 },
  { id: 'strings', name: 'Strings', desc: 'A real guitar neck under a stage light: frets, dots and six strings that ring when the notes are played', scale: 0.8 },
  { id: 'valhalla', name: 'Valhalla', desc: 'The end of the road: a rune gate in the sky that blazes on the kick, a rainbow bridge, lightning on the snare', scale: 0.7 },
  { id: 'chrome', name: 'Liquid chrome', desc: 'A blob of liquid metal that grows spikes with the bass, in front of a ring light that dances to the song', scale: 0.7 },
  { id: 'space', name: 'Deep space', desc: 'Drift slowly through the stars; play faster and you speed into a wormhole', scale: 0.7 },
  { id: 'fractal', name: 'Spiral fractals', desc: 'Fall forever into glowing spirals that twist and change shape with the song; the kick pulls you in', scale: 0.6 },
  { id: 'warp', name: 'Light tunnel', desc: 'Race down a tunnel of light that changes shape every 8 beats, rings rushing past on the beat', scale: 0.85 },
  { id: 'sunset', name: 'Sunset drive', desc: 'Drive into a neon sunset past palm trees and a city on the horizon', scale: 0.7 },
  { id: 'borealis', name: 'Northern lights', desc: 'Northern lights that leap with the music over snowy mountains, a forest, a cabin and a still lake', scale: 0.7 },
  { id: 'lightshow', name: 'Light show', desc: 'An arena show: moving heads on a truss, an LED wall of the song, lasers, blinders and strobes on the beat', scale: 0.75 },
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
float neckW(float x) { return mix(0.53, 0.62, sat((x - NUT) / 4.6)); }
// a real guitar seen from above: rosewood board, nickel frets, pearl dots, bone nut, a dark body with two pickups and a bridge
vec3 board(vec3 hp, float tp, float F, float light, out float onB) {
  onB = 0.0;
  float pw = tp / (F * uRes.y) * 1.6;
  float x = hp.x, z = hp.z;
  float end = fretX(24.0) + 0.1;
  float hw = neckW(x);
  vec3 c = vec3(0.0);
  if (x < end && x > NUT - 0.9 && abs(z) < hw) {
    onB = 1.0;
    // rosewood: dark grain that runs along the neck
    float gr = fbm3(vec2(x * 0.7, z * 24.0 + fbm3(vec2(x * 0.45, z * 3.0)) * 5.0));
    float fine = noise(vec2(x * 9.0, z * 140.0));
    fine = mix(fine, 0.5, sat(pw * 60.0));
    vec3 wood = mix(vec3(0.07, 0.035, 0.02), vec3(0.26, 0.13, 0.06), smoothstep(0.25, 0.75, gr)) * (0.8 + 0.4 * fine);
    if (x < NUT - 0.07) wood = mix(vec3(0.05, 0.025, 0.015), vec3(0.16, 0.07, 0.03), gr); // the headstock
    c = wood * light;
    // a cream binding along both edges
    c = mix(c, vec3(0.85, 0.8, 0.65) * light * 0.4, smoothstep(pw, -pw, abs(abs(z) - hw + 0.012) - 0.01));
    // the nut, white bone
    float nut = smoothstep(pw, -pw, abs(x - NUT + 0.035) - 0.035);
    c = mix(c, vec3(0.92, 0.88, 0.76) * (0.55 + 0.5 * light), nut);
    if (x > NUT) {
      // the pearl dots: 3, 5, 7, 9, two at 12, and again up the neck
      float n = -12.0 * log2(max(1e-4, 1.0 - (x - NUT) / SCALE));
      float nf = floor(n) + 1.0;
      float mm = mod(nf, 12.0);
      float xi = (fretX(nf - 1.0) + fretX(nf)) * 0.5;
      float rd0 = 0.052 - nf * 0.0008;
      float d = (mm == 3.0 || mm == 5.0 || mm == 7.0 || mm == 9.0) ? length(vec2(x - xi, z)) : 1e3;
      if (mm == 0.0) d = min(length(vec2(x - xi, z - 0.2)), length(vec2(x - xi, z + 0.2)));
      vec3 pearl = mix(vec3(0.85, 0.88, 0.92), hue(fract(x * 0.4 + z * 2.0 + uSweep * 0.05)), 0.25 + 0.2 * noise(vec2(x, z) * 40.0));
      c = mix(c, pearl * (0.45 + 0.6 * light + uBands.x * 0.4), smoothstep(rd0 + pw, rd0 - pw, d));
      // the frets: nickel wire with a bright crown, closer together up the neck
      float n0 = clamp(floor(n + 0.5), 1.0, 24.0);
      float dx = x - fretX(n0);
      float fw = 0.014;
      float cov = smoothstep(fw + pw, fw - pw, abs(dx));
      float crown = sqrt(sat(1.0 - (dx / fw) * (dx / fw)));
      float hit = 0.0;
      for (int i = 0; i < 8; i++) { vec4 h = uHits[i]; if (h.z < 1.2) hit += exp(-abs(n0 - fretOf(h.x)) * 3.0) * exp(-h.z * 3.0); }
      vec3 metal = vec3(0.78, 0.77, 0.74) * (0.05 + 0.12 * light + pow(crown, 10.0) * (0.14 + light * 0.3)) + vec3(1.0, 0.85, 0.6) * hit * 0.8;
      c = mix(c, metal, cov * smoothstep(hw, hw - 0.02, abs(z)));
      c *= 1.0 - 0.35 * smoothstep(0.05, 0.0, dx) * step(0.0, dx) * (1.0 - cov); // the fret's little shadow
    }
  } else if (x >= end - 0.02 && length(vec2((x - 2.75) / 1.45, z / (1.05 + 0.25 * smoothstep(1.5, 3.5, x)))) < 1.0) {
    // the body: a cherry sunburst with a soft reflection of the stage light
    onB = 1.0;
    float rr = length(vec2((x - 2.6) * 0.8, z));
    c = mix(vec3(0.3, 0.11, 0.02), vec3(0.11, 0.01, 0.008), smoothstep(0.2, 0.7, rr));
    c = mix(c, vec3(0.012, 0.004, 0.003), smoothstep(0.75, 1.15, rr)) * (0.55 + 0.9 * light);
    c += vec3(1.0, 0.9, 0.8) * exp(-pow(z + 0.3 - 0.3 * sin(uSweep * 0.1), 2.0) * 30.0) * 0.06 * light;
    // two pickups with their pole pieces
    for (int k = 0; k < 2; k++) {
      float px = k == 0 ? 1.85 : 2.65;
      vec2 bd = abs(vec2(x - px, z)) - vec2(0.13, 0.56);
      float inP = smoothstep(pw, -pw, max(bd.x, bd.y) - 0.02);
      vec3 pc = vec3(0.025) + vec3(0.9, 0.85, 0.75) * smoothstep(pw, -pw, abs(max(bd.x, bd.y) + 0.01) - 0.008) * 0.25 * light;
      for (int j = 0; j < 6; j++) {
        float dp = length(vec2(x - px, z - stringZ(float(j))));
        pc += vec3(0.8) * smoothstep(0.03 + pw, 0.03 - pw, dp) * (0.25 + 0.6 * light);
      }
      c = mix(c, pc, inP);
    }
    // the bridge with six saddles
    vec2 bb = abs(vec2(x - 3.03, z)) - vec2(0.06, 0.58);
    float inB = smoothstep(pw, -pw, max(bb.x, bb.y));
    float sad = 0.6 + 0.4 * smoothstep(0.06, 0.02, abs(fract((z + 0.57) / 0.19) - 0.5) * 0.19);
    c = mix(c, vec3(0.7, 0.7, 0.68) * (0.25 + 0.7 * light) * sad, inB);
  }
  return c;
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec3 ro = vec3(-0.1 + 0.3 * sin(uSweep * 0.1), 4.1 + 0.12 * sin(uSweep * 0.07), -1.9);
  vec3 ta = vec3(-0.05 + 0.2 * sin(uSweep * 0.08), -1.1 * uHighway, 0.3);
  vec3 uu, vv, ww;
  const float F = 1.2;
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
  // the guitar, lit by a warm stage light that drifts along it and swells with the kick and the song
  float tp = (-0.06 - ro.y) / rd.y;
  if (tp > 0.0) {
    vec3 hp = ro + rd * tp;
    vec2 spot = vec2(-0.8 + 1.4 * sin(uSweep * 0.13), 0.1 * cos(uSweep * 0.1));
    float light = 0.32 + 0.55 * exp(-dot(hp.xz - spot, hp.xz - spot) * 0.35) + uPush * 0.45 + uSlow.x * 0.25 + uSnap * 0.1;
    float onB;
    vec3 bc = board(hp, tp, F, light, onB);
    bc *= mix(vec3(1.0), 0.6 + 0.8 * colA(), 0.22);
    col = mix(col, bc, onB);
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
    float wk = mix(0.0042, 0.0019, fk / 5.0);
    float onNeck = smoothstep(NUT - 0.02, NUT + 0.02, x) * smoothstep(3.06, 3.0, x);
    float wound = 1.0;
    if (k < 3) { float sx = x * 240.0; wound = mix(0.7 + 0.3 * cos(sx - uTime * 2.0), 0.85, sat(fwidth(sx) * 0.5)); }
    vec3 sc = stringRGB(fk);
    float rest = 0.1 + band * 0.35 + uKick * 0.08;
    float on = sat(lit * 1.3 + mine);
    vec3 metalC = k < 3 ? vec3(0.85, 0.74, 0.55) : vec3(0.85, 0.87, 0.92);
    vec3 coreC = mix(metalC * (rest + 0.15), mix(sc, vec3(1.0), 0.3) * (0.9 + on * 1.6), on);
    float core = exp(-(dpx * dpx) / (wk * wk)) * wound;
    float glow = exp(-dpx / 0.005) * 0.08;
    col += (coreC * core + sc * glow * (rest + on * 1.2)) * onNeck;
    // the eye of the swing: soft inside, brighter edges
    if (amp > wk) {
      float edgeD = abs(dpx - amp);
      float eye = smoothstep(amp + wk, amp - wk, dpx) * (wk * 2.5 / amp) + exp(-(edgeD * edgeD) / (wk * wk * 1.5)) * 0.55;
      col += mix(sc, vec3(1.0), 0.2) * eye * (0.6 + on) * onNeck;
    }
    col += mix(sc, vec3(1.0), 0.6) * run * exp(-dpx / 0.003) * 1.4 * onNeck;
    // the strings light the board under them
    if (tp > 0.0) { vec3 hp = ro + rd * tp; col += sc * exp(-abs(hp.z - zk) * 40.0) * 0.03 * on * step(abs(hp.z), 0.6) * step(NUT, hp.x) * step(hp.x, 3.0); }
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
float ridgeY(float x, float s, float base, float h) { return base + h * (fbm3(vec2(x * s, s * 3.7)) - 0.35) + abs(fract(x * s * 0.7) - 0.5) * h * 0.4; }
// a lightning bolt from the gate down to the mountains (on the snare)
float bolt(vec2 p, vec2 a, float seed) {
  float t = sat((a.y - p.y) / (a.y + 0.2));
  float bx = a.x + (fbm3(vec2(p.y * 7.0, seed)) - 0.5) * 0.35 * t + (noise(vec2(p.y * 40.0, seed)) - 0.5) * 0.04 * t;
  bx += (seed - 0.5) * 0.9 * t;
  return exp(-abs(p.x - bx) * 260.0) * step(p.y, a.y) * step(-0.2, p.y);
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  float calm = 1.0 - uCalm * 0.65;
  vec3 A = colA(), Bc = colB();
  vec3 gold = vec3(1.0, 0.72, 0.32);
  vec2 G = vec2(0.0, 0.2 + 0.06 * uHighway);
  vec2 g = p - G;
  float r = length(g), an = atan(g.y, g.x);
  float R = 0.25 * (1.0 + uPush * 0.07 * calm);
  float pulse = exp(-uSince * 4.0) * calm;
  // the sky: deep night up high, warming toward the gate
  vec3 col = mix(vec3(0.02, 0.025, 0.07), vec3(0.002, 0.004, 0.018), sat(p.y * 1.5 + 0.3));
  col += mix(gold, A, 0.35) * exp(-r * 3.0) * (0.12 + uSlow.x * 0.15 + uPush * 0.15);
  // stars that twinkle with the highs
  vec2 sg = p * 90.0; float st = hash(floor(sg));
  col += vec3(0.9, 0.92, 1.0) * smoothstep(0.985, 1.0, st) * exp(-length(fract(sg) - 0.5) * 8.0) * (0.25 + uBands.w * 1.2) * smoothstep(-0.05, 0.2, p.y);
  // rays of light from the gate, punched out on the kick
  float ray = pow(noise(vec2(an * 9.0, uSweep * 0.3)) * 0.6 + noise(vec2(an * 23.0, -uSweep * 0.2)) * 0.4, 3.0);
  col += mix(gold, Bc, 0.3) * ray * exp(-max(r - R, 0.0) * 2.2) * smoothstep(R * 0.9, R * 1.2, r) * (0.15 + uPush * 0.9 * calm + uSlow.x * 0.25);
  // a shock wave out of the gate on every beat
  col += mix(A, vec3(1.0), 0.4) * exp(-abs(r - R - uSince * 1.4) * 40.0) * exp(-uSince * 2.5) * (0.3 + uPush) * calm;
  // inside the gate: a swirling portal
  if (r < R * 0.86) {
    float sw = an + 2.5 / (r + 0.06) * 0.25 - uSweep * 0.8;
    float v = fbm3(vec2(cos(sw), sin(sw)) * 2.0 + vec2(r * 8.0 - uTravel * 0.7, 0.0));
    vec3 pc = mix(A * 0.6, Bc, smoothstep(0.3, 0.7, v)) * (0.08 + v * v * 0.6) * (0.5 + uSlow.x * 0.5 + uPush * 0.9);
    pc += mix(vec3(1.0, 0.9, 0.7), Bc, 0.3) * exp(-r * (22.0 - uBands.x * 8.0 - uPush * 6.0)) * (0.35 + uPush * 0.9);
    col = mix(col, pc, smoothstep(R * 0.86, R * 0.8, r));
  }
  // the ring of the gate: stone with 24 runes, each lit by its part of the music
  float ringD = abs(r - R) - 0.045;
  if (ringD < 0.02) {
    float seg = (an + PI) / (2.0 * PI) * 24.0;
    float id = floor(seg);
    float lv = spec(0.03 + abs(fract(id / 24.0 + 0.25) - 0.5) * 1.8);
    vec2 ru = vec2(fract(seg), (r - R + 0.04) / 0.08);
    float rd0 = rune(vec2(ru.x, ru.y), id);
    float stone = smoothstep(0.004, -0.004, ringD);
    vec3 sc = vec3(0.05, 0.045, 0.05) * (0.6 + 0.4 * noise(vec2(an * 30.0, r * 80.0)));
    vec3 runeC = mix(gold, A, 0.25 + 0.5 * lv);
    float glyph = exp(-rd0 * 30.0) * step(0.08, ru.y) * step(ru.y, 0.92);
    col = mix(col, sc, stone * 0.9);
    col += runeC * glyph * stone * (0.2 + lv * 2.2 + pulse * 0.8);
    col += mix(gold, A, 0.5) * exp(-abs(abs(r - R) - 0.045) * 300.0) * (0.25 + uPush * 0.8 + uSlow.x * 0.3);
  }
  // lightning on the snare
  float seed = hash(vec2(floor(uBeats * 2.0), 7.0));
  float bl = bolt(p, G + vec2(0.0, -R), seed);
  col += vec3(0.75, 0.82, 1.0) * bl * uSnap * 2.5 * calm;
  col += vec3(0.4, 0.45, 0.7) * uSnap * 0.08 * calm;
  // the mountains, rimmed by the gate's light
  float m1 = ridgeY(p.x, 2.2, -0.05, 0.32);
  float m2 = ridgeY(p.x + 3.1, 4.0, -0.2, 0.2);
  vec3 rim = mix(gold, A, 0.4) * (0.3 + uPush * 0.6 + uSlow.x * 0.3);
  if (p.y < m1) {
    col = mix(vec3(0.02, 0.018, 0.035), vec3(0.006, 0.006, 0.014), sat((m1 - p.y) * 4.0)) + rim * exp(-(m1 - p.y) * 45.0) * 0.6 * exp(-abs(p.x) * 1.2);
  }
  if (p.y < m2) {
    col = vec3(0.004, 0.004, 0.01) + rim * exp(-(m2 - p.y) * 90.0) * 0.25 * exp(-abs(p.x) * 2.0);
  }
  // the rainbow bridge rising from below to the gate, a beat of light running up it
  float yb = (p.y + 0.55) / (G.y - R + 0.55);
  if (yb > 0.0 && yb < 1.0) {
    float hw = mix(0.32, 0.03, pow(yb, 0.7));
    float u = p.x / hw;
    if (abs(u) < 1.0) {
      vec3 rb = hue(fract(u * 0.5 + 0.5 + uScheme * 0.1)) * 0.85 + 0.15;
      float run = exp(-abs(yb - fract(uSince * 0.9)) * 14.0) * exp(-uSince * 1.2);
      float br = (0.08 + uBands.x * 0.25 + run * 1.2 * calm) * smoothstep(1.0, 0.75, abs(u)) * (1.0 - 0.6 * uHighway);
      col += rb * br * (0.6 + 0.4 * noise(vec2(u * 3.0, yb * 20.0 - uTravel * 2.0)));
    }
  }
  // embers rising, more with the highs
  vec2 eg = vec2(p.x * 22.0, p.y * 22.0 - uTime * (1.2 + uSlow.w * 2.0));
  vec2 ei = floor(eg);
  float eh = hash(ei);
  vec2 ef = fract(eg) - 0.5 - (vec2(hash(ei + 3.1), hash(ei + 5.7)) - 0.5) * 0.6;
  col += vec3(1.0, 0.55, 0.2) * step(0.975 - uBands.w * 0.06, eh) * exp(-abs(p.x) * 1.5) * smoothstep(0.35, -0.1, p.y) * exp(-dot(ef, ef) * 160.0) * (0.3 + uBands.w * 1.5) * calm;
  // notes you play light their rune
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.2) continue;
    float ha = (h.x - 0.5) * 2.0 * PI;
    vec2 hp = G + vec2(cos(ha), sin(ha)) * R;
    col += stringRGB(h.y) * exp(-length(p - hp) * 30.0) * exp(-h.z * 2.5) * (0.6 + 0.6 * h.w);
  }
  o = vec4(col, 1.0);
}`;

const CHROME = `
// a ring light whose 48 segments are a level meter of the song, plus two coloured soft boxes
float ringAt(vec2 q, out float lv) {
  float a = atan(q.y, q.x);
  float seg = (a + PI) / (2.0 * PI) * 48.0;
  float id = floor(seg);
  lv = spec(0.03 + abs(fract(id / 48.0 + 0.25) - 0.5) * 1.8);
  float r = length(q);
  float gap = smoothstep(0.0, 0.12, 1.0 - abs(fract(seg) - 0.5) * 2.0);
  float R0 = 1.0, thick = 0.035 + lv * 0.11;
  return smoothstep(thick, thick * 0.6, abs(r - R0 - thick * 0.6)) * gap;
}
vec3 env(vec3 d) {
  vec3 A = colA(), Bc = colB();
  // dark studio, a soft floor glow
  vec3 c = vec3(0.012, 0.012, 0.018) + vec3(0.04, 0.035, 0.05) * sat(-d.y * 2.0);
  // the ring light, straight behind the camera's subject (seen in reflections as a ring)
  if (d.z > 0.0) {
    vec2 q = d.xy / d.z * 2.2 - vec2(0.0, 0.25);
    float lv;
    float rg = ringAt(q, lv);
    c += mix(A, vec3(1.0), 0.35 + lv * 0.4) * rg * (0.8 + lv * 3.0 + uPush * 1.5);
  } else {
    // the camera side: the same ring light, mirrored
    vec2 q = d.xy / -d.z * 1.8 - vec2(0.0, 0.2);
    float lv;
    float rg = ringAt(q, lv);
    c += mix(Bc, vec3(1.0), 0.4) * rg * (1.0 + lv * 3.0 + uPush * 1.5);
  }
  // two soft boxes, left and right, pumping with the kick and the snare
  c += A * smoothstep(0.35, 0.15, length(vec2(d.x + 0.82, d.y - 0.25) * vec2(1.0, 0.6))) * (0.6 + uPush * 2.5);
  c += Bc * smoothstep(0.35, 0.15, length(vec2(d.x - 0.82, d.y - 0.25) * vec2(1.0, 0.6))) * (0.6 + uSnap * 3.0 + uSlow.w);
  // a strip light overhead
  c += vec3(1.0) * smoothstep(0.96, 0.99, d.y) * (0.6 + uBands.w * 1.5);
  return c;
}
float sdBox(vec3 p, vec3 b) { vec3 q = abs(p) - b; return length(max(q, 0.0)) + min(max(q.x, max(q.y, q.z)), 0.0); }
float sdTorus(vec3 p, vec2 t) { vec2 q = vec2(length(p.xz) - t.x, p.y); return length(q) - t.y; }
float shapeD(vec3 p, float f) {
  f = mod(f, 3.0);
  if (f < 1.0) return length(p) - 0.85;
  if (f < 2.0) return sdTorus(p.xzy, vec2(0.72, 0.3));
  return sdBox(p, vec3(0.55)) - 0.18;
}
float map(vec3 p) {
  p.xz *= rot(uSweep * 0.25);
  p.xy *= rot(sin(uSweep * 0.13) * 0.4);
  // every 8 beats the metal flows into a new shape: ball, ring, rounded cube
  float f0 = floor(uForm), fb = smoothstep(0.0, 1.0, fract(uForm));
  float d = mix(shapeD(p, f0), shapeD(p, f0 + 1.0), fb);
  d /= 1.0 + uPush * 0.12;
  // spikes that rise with the bass and the kick, ripples with the highs
  vec3 n = normalize(p + 1e-4);
  float spk = pow(abs(sin(n.x * 7.0 + uTime * 0.3) * sin(n.y * 7.0) * sin(n.z * 7.0 - uTime * 0.2)), 3.0);
  float sp = (uBands.x * 0.25 + uPush * 0.3) * (1.0 - uCalm * 0.7);
  d -= spk * sp;
  d += sin(p.x * 14.0 + uTime * 3.0) * sin(p.y * 13.0 - uTime * 2.5) * sin(p.z * 12.0) * 0.012 * (0.2 + uBands.w * 2.0);
  return d;
}
vec3 nrm(vec3 p) {
  vec2 e = vec2(0.003, 0.0);
  return normalize(vec3(map(p + e.xyy) - map(p - e.xyy), map(p + e.yxy) - map(p - e.yxy), map(p + e.yyx) - map(p - e.yyx)));
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec3 A = colA(), Bc = colB();
  vec3 ro = vec3(0.0, 0.25, -3.6 - uHighway * 1.2 + uPush * 0.15);
  vec3 ta = vec3(0.0, 0.1 - 0.85 * uHighway, 0.0);
  vec3 uu, vv, ww;
  vec3 rd = camRay(p, ro, ta, 1.6, uu, vv, ww);
  // the backdrop: the ring light itself, big behind the metal
  vec2 q = p * 2.7 - vec2(0.0, 0.25 + 0.6 * uHighway);
  float lv;
  float rg = ringAt(q * 0.9, lv);
  vec3 col = vec3(0.01, 0.01, 0.016) + A * exp(-length(q) * 1.2) * (0.04 + uSlow.x * 0.05);
  col += mix(A, vec3(1.0), 0.3 + lv * 0.5) * rg * (0.25 + lv * 1.6 + uPush * 0.6);
  col += A * exp(-abs(length(q * 0.9) - 1.06) * 8.0) * (0.04 + uPush * 0.2);
  // the floor: a dark mirror
  float tf = (-1.25 - ro.y) / rd.y;
  if (tf > 0.0) {
    vec3 fp = ro + rd * tf;
    col = vec3(0.006, 0.006, 0.009) + A * exp(-length(fp.xz) * 1.2) * 0.03 * (1.0 + uPush * 2.0);
  }
  // the metal
  float t = 0.0, hit = 0.0;
  for (int i = 0; i < 56; i++) {
    float d = map(ro + rd * t);
    if (d < 0.002) { hit = 1.0; break; }
    t += d * 0.7;
    if (t > 7.0) break;
  }
  if (hit > 0.0) {
    vec3 hp = ro + rd * t;
    vec3 n = nrm(hp);
    vec3 rf = reflect(rd, n);
    float fr = 0.6 + 0.4 * pow(1.0 - max(dot(-rd, n), 0.0), 3.0);
    vec3 mc = env(rf) * fr * vec3(0.95, 0.97, 1.0);
    mc += hue(uGuitar.z) * uGuitar.x * uGuitar.w * 0.25 * pow(1.0 - max(dot(-rd, n), 0.0), 2.0);
    col = mc;
  } else if (tf > 0.0) {
    // the metal's reflection in the floor
    vec3 fp = ro + rd * tf;
    vec3 rr = reflect(rd, vec3(0.0, 1.0, 0.0));
    float t2 = 0.0;
    for (int i = 0; i < 24; i++) {
      float d = map(fp + rr * t2);
      if (d < 0.01) { col += env(reflect(rr, nrm(fp + rr * t2))) * 0.22; break; }
      t2 += d;
      if (t2 > 4.0) break;
    }
  }
  // the notes you play flash round the ring
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.2) continue;
    float ha = (h.x - 0.5) * 2.0 * PI + PI * 0.5;
    vec2 hp = vec2(cos(ha), sin(ha)) * 1.06 / 0.9;
    col += stringRGB(h.y) * exp(-length(q - hp) * 10.0) * exp(-h.z * 2.5) * (0.5 + 0.5 * h.w);
  }
  o = vec4(mix(prevAt(vUv), col, 0.85), 1.0);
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
float sidesOf(float f) { f = mod(f, 4.0); return f < 1.0 ? 8.0 : f < 2.0 ? 4.0 : f < 3.0 ? 6.0 : 0.0; }
float shapeR(float a, float n) { return n < 1.0 ? 1.0 : polyR(a, n); }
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
  // the far end drifts gently round (the whole tunnel bends a little, smoothly, on a slow clock)
  vec2 drift = vec2(sin(uSweep * 0.21), cos(uSweep * 0.17) * 0.6) * 0.05 * (1.0 - uCalm * 0.7);
  vec2 q0 = p - c;
  float r0 = length(q0);
  vec2 q = q0 - drift * exp(-r0 * 3.0);
  // a steady roll, never jerked by the kick
  q *= rot(uSweep * 0.05);
  float a = atan(q.y, q.x);
  float rq = length(q);
  // the tunnel changes shape every 8 beats (eight sides, square, hexagon, round), always by way of round, so it never buckles
  float f0 = floor(uForm), fb = smoothstep(0.0, 1.0, fract(uForm));
  float sA = sidesOf(f0), sB = sidesOf(f0 + 1.0);
  float pr = fb < 0.5 ? mix(shapeR(a + PI * 0.5, sA), 1.0, fb * 2.0) : mix(1.0, shapeR(a + PI * 0.5, sB), fb * 2.0 - 1.0);
  float r = rq / pr;
  float z = 0.32 / max(r, 1e-3);
  float w = z + uTravel;
  float fog = exp(-z * 0.11);
  float sch = uScheme * 0.11;
  float beatC = floor(uBeats) * 0.137;
  float flash = exp(-uSince * 5.0) * (1.0 - uCalm * 0.6);
  float pa = fract((a + PI) / (2.0 * PI));
  float band = abs(pa - 0.5) * 2.0;
  float lvl = spec(0.03 + band * 0.85);
  // size of one pixel on the walls, worked out without the seam the angle has on the left
  float pxA = (1.0 / uRes.y) / max(rq, 1e-3);
  float pxW = fwidth(w);
  vec3 col = vec3(0.012, 0.014, 0.03) * fog;
  // hexagon panels on the walls, lit like a level meter by their part of the music
  vec2 hp = vec2(pa * 30.0, w * 2.4);
  vec4 hc = hexCell(hp);
  float hd = hexD(hc.xy);
  float px = pxW * 2.4 + pxA * 30.0 / (2.0 * PI);
  float far = sat(1.0 - px * 1.2);
  float edgeL = smoothstep(0.5 - 0.04 - px, 0.5, hd);
  float tileOn = step(hash(hc.zw), lvl * 1.25 - 0.3) * (0.7 + 0.3 * sin(uTime * 6.0 + hash(hc.zw + 3.0) * 20.0));
  vec3 pc = pal(band * 0.45 + sch + 0.1 * hash(hc.zw));
  pc = mix(pc, pal(band * 0.45 + sch + beatC), flash * 0.6);
  col += pc * (edgeL * (0.03 + lvl * 0.12 + flash * 0.08) + tileOn * smoothstep(0.45, 0.2, hd) * (0.06 + lvl * 0.3)) * fog * far;
  col += pc * lvl * 0.02 * fog * (1.0 - far);
  // speed lines rushing past, longer and brighter the louder it gets
  float si = floor(pa * 90.0);
  float len = 0.25 + uSlow.x * 0.35 + uPush * 0.3;
  float sl = fract((w + uTravel * 1.5) * 0.06 + hash(vec2(si, 2.0)) * 9.0);
  float across = abs(fract(pa * 90.0) - 0.5);
  float streak = step(0.78 - uPush * 0.1, hash(vec2(si, 1.0))) * smoothstep(0.0, len, sl) * step(sl, len + 0.04) * exp(-across * 8.0);
  col += mix(vec3(0.7, 0.85, 1.0), pc, 0.4) * streak * (0.06 + uSlow.x * 0.4 + uPush * 0.4) * fog * far;
  // gates every two steps along the tunnel, split into colour at the edges
  float rw = w * 0.5;
  float id = floor(rw + 0.5);
  float dd = rw - id;
  float pxr = pxW * 0.5;
  float thin = sat(1.0 - pxr * 3.0);
  float e = 0.012 * (1.0 + uPush * 1.5);
  vec3 dds = abs(vec3(dd - e, dd, dd + e));
  vec3 core = exp(-dds / (0.01 + pxr * 1.2)) * thin;
  float halo = exp(-abs(dd) / (0.08 + pxr * 3.0)) * thin;
  float ringLvl = spec(fract(id * 0.137) * 0.9 + 0.03);
  vec3 rc = pal(id * 0.11 + sch);
  rc = mix(rc, hue(uGuitar.z), uGuitar.x * uGuitar.w * 0.6 * exp(-z * 0.25));
  float dash = 0.35 + 0.65 * step(0.25, fract(pa * 12.0 + id * 0.37 + uSweep * 0.1 * (mod(id, 2.0) - 0.5)));
  float ringB = (0.14 + ringLvl * 1.0 + uPush * 0.5) * dash;
  col += (rc * core * 1.3 + rc * halo * 0.2) * ringB * fog * (0.55 + 0.45 * lvl);
  col += rc * exp(-abs(dd) * 2.5) * 0.05 * ringB * fog * thin;
  // on every beat a ring of light is born far away and rushes past us, in the beat's own colour
  float zk = 14.0 * exp(-uSince * 2.2);
  float kz = (z - zk) / (0.15 + zk * 0.06);
  vec3 kc = pal(beatC + sch + 0.3);
  col += kc * exp(-kz * kz) * (0.5 + uPush * 2.5) * smoothstep(0.0, 1.5, zk) * (1.0 - uCalm * 0.6);
  // the light at the end of the tunnel, with rays, breathing with the bass
  float rays = pow(0.5 + 0.5 * cos(a * 14.0 + uSweep * 0.6) * cos(a * 9.0 - uSweep * 0.45), 6.0);
  vec3 endC = mix(vec3(1.0, 0.95, 0.9), pal(0.55 + sch), 0.4);
  float core0 = 18.0 - uBands.x * 6.0 - uPush * 4.0;
  col += endC * (exp(-r * core0) * 0.4 + exp(-r * 5.0) * rays * 0.1) * (0.4 + uSlow.x * 0.8 + uPush * 0.8);
  // sparks on the walls twinkle with the highs
  vec2 sg = vec2(pa * 36.0, w * 3.0);
  float sh = hash(floor(sg));
  col += vec3(0.85, 0.9, 1.0) * smoothstep(0.975, 1.0, sh) * exp(-length(fract(sg) - 0.5) * 7.0) * (0.1 + uBands.w * 1.5 + uSnap * 0.6) * fog * far;
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.2) continue;
    float ha = (h.x - 0.5) * 2.4 - PI / 2.0;
    float da = abs(mod(a - ha + PI, 2.0 * PI) - PI);
    float dz = abs(z - (2.0 + h.z * 9.0));
    col += stringRGB(h.y) * exp(-da * 6.0 - dz * 0.9) * exp(-h.z * 2.0) * (0.4 + 0.4 * h.w);
  }
  // a short trail that moves outward with us (motion blur that follows the tunnel, not a ghost)
  vec2 cu = vec2(0.5 + c.x * uRes.y / uRes.x, 0.5 + c.y);
  float zoom = 0.985 - uPush * 0.012;
  o = vec4(mix(prevAt(cu + (vUv - cu) * zoom), col, 0.72), 1.0);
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
// one curtain of aurora: a ribbon that waves across the sky; its rays reach up as high as the music at that spot
vec3 curtainC(vec2 p, float k, vec3 lo, vec3 hi) {
  float t = uSweep * (0.25 + k * 0.07);
  float base = 0.06 + k * 0.09 + 0.07 * sin(p.x * (1.4 + k * 0.5) + t + k * 2.0) + 0.035 * sin(p.x * 3.7 - t * 1.3 + k);
  float x = p.x + 0.04 * sin(p.y * 5.0 + t);
  float lv = spec(0.04 + fract(x * 0.35 + 0.5 + k * 0.23) * 0.8);
  float hgt = 0.08 + lv * 0.32 + uPush * 0.08 + uSlow.x * 0.06;
  float y = p.y - base;
  if (y < -0.03 || y > hgt + 0.05) return vec3(0.0);
  // fine vertical rays that flicker with the highs
  float rays = 0.45 + 0.55 * noise(vec2(x * 90.0, uTime * (0.6 + uBands.w * 3.0) + k * 9.0));
  rays *= 0.6 + 0.4 * noise(vec2(x * 13.0 - t * 2.0, k));
  float bottom = smoothstep(-0.03, 0.0, y) * exp(-max(y, 0.0) * 2.0 / max(hgt, 0.05));
  float top = smoothstep(hgt + 0.05, hgt * 0.3, y);
  vec3 c = mix(lo, hi, sat(y / max(hgt, 0.05)));
  // a bright edge along the bottom, and a wave of light along it on every beat
  float edge = exp(-abs(y - 0.005) * 90.0);
  float run = exp(-pow(fract(x * 0.25 - uSince * 0.6 + k * 0.3) - 0.5, 2.0) * 60.0) * exp(-uSince * 1.5);
  return c * (bottom * top * rays * rays * (0.15 + lv * 0.75) + edge * (0.12 + lv * 0.5) + run * bottom * 1.0 * (1.0 - uCalm * 0.6));
}
vec3 sky(vec2 p) {
  vec3 col = mix(vec3(0.015, 0.03, 0.06), vec3(0.002, 0.004, 0.014), sat(p.y * 1.8 + 0.2));
  vec2 sg = p * 110.0; float st = hash(floor(sg));
  col += vec3(0.85, 0.9, 1.0) * smoothstep(0.988, 1.0, st) * exp(-length(fract(sg) - 0.5) * 8.0) * (0.25 + uBands.w * 0.9 * hash(floor(sg) + floor(uTime * 6.0)));
  vec3 g = mix(vec3(0.05, 1.0, 0.35), colA(), 0.2);
  vec3 h2 = mix(vec3(0.75, 0.1, 0.9), colB(), 0.35);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    vec3 lo = k == 1 ? mix(g, vec3(0.2, 0.7, 1.0), 0.5) : g;
    col += curtainC(p + vec2(fk * 1.7, 0.0), fk, lo, h2) * (1.0 - fk * 0.22);
  }
  // a shooting star now and then, on a beat
  float sb = floor(uBeats / 4.0);
  float sh = hash(vec2(sb, 4.0));
  if (sh > 0.5) {
    vec2 s0 = vec2((hash(vec2(sb, 1.0)) - 0.5) * 1.4, 0.45);
    vec2 dir = normalize(vec2(sh > 0.75 ? 1.0 : -1.0, -0.45));
    float ph = fract(uBeats / 4.0) * 4.0;
    vec2 head = s0 + dir * ph * 0.5;
    float d = sdSeg(p, head - dir * 0.12, head);
    col += vec3(0.9, 0.95, 1.0) * exp(-d * 700.0) * smoothstep(1.2, 0.0, ph) * 0.8;
  }
  return col;
}
float hills(float x, float s, float base, float h) { return base + h * fbm3(vec2(x * s, s)) + h * 0.5 * abs(sin(x * s * 1.3)); }
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  float H0 = -0.17 + 0.06 * uHighway; // the shore line
  vec3 aur = mix(vec3(0.15, 1.0, 0.5), colA(), 0.25);
  float glow = 0.25 + uSlow.x * 0.4 + uPush * 0.5;
  vec3 col;
  if (p.y > H0) {
    col = sky(p);
    // snowy mountains, their snow lit green by the aurora
    float m = hills(p.x, 1.6, H0 + 0.02, 0.22);
    if (p.y < m) {
      float sn = smoothstep(m - 0.08, m - 0.01, p.y) * (0.5 + 0.5 * noise(vec2(p.x * 30.0, p.y * 12.0)));
      col = vec3(0.012, 0.016, 0.03) + (vec3(0.6, 0.7, 0.85) * 0.06 + aur * 0.12 * glow) * sn;
    }
    // the pine forest along the shore
    float tx = p.x * 22.0;
    float ti = floor(tx), tf = fract(tx) - 0.5;
    float th = 0.04 + 0.05 * hash(vec2(ti, 2.0));
    float tree = H0 + 0.012 + th * (1.0 - abs(tf) * 2.0) * (0.75 + 0.25 * step(0.5, fract((p.y - H0) * 90.0)));
    if (p.y < tree) col = vec3(0.004, 0.006, 0.01) + aur * 0.015 * glow;
    // the cabin, its window glowing warm
    vec2 cb = p - vec2(0.42, H0);
    if (cb.y < 0.045 - abs(cb.x) * 0.6 && abs(cb.x) < 0.05 && cb.y > 0.0) col = vec3(0.012, 0.008, 0.006);
    if (abs(cb.x + 0.012) < 0.009 && abs(cb.y - 0.014) < 0.007) col = vec3(1.0, 0.6, 0.2) * (0.7 + 0.2 * noise(vec2(uTime * 3.0, 1.0)));
    col += vec3(1.0, 0.55, 0.2) * exp(-length(cb - vec2(-0.012, 0.014)) * 60.0) * 0.12;
  } else {
    // the still lake mirrors the sky, rings spread across it on the kick
    float dy = H0 - p.y;
    float rip = (noise(vec2(p.x * 18.0, 2.0 / (dy + 0.02) - uTime * 0.6)) - 0.5) * (0.004 + dy * 0.04);
    rip *= 1.0 + uPush * 3.0 * (1.0 - uCalm * 0.7);
    vec2 mp = vec2(p.x + rip, H0 + dy * 1.1 + rip);
    col = sky(mp) * 0.3;
    // the reflected treeline
    float tx = mp.x * 22.0;
    float th = 0.04 + 0.05 * hash(vec2(floor(tx), 2.0));
    if (dy < 0.012 + th * (1.0 - abs(fract(tx) - 0.5) * 2.0)) col *= 0.15;
    col += vec3(1.0, 0.55, 0.2) * exp(-abs(p.x - 0.408) * 200.0) * exp(-dy * 30.0) * 0.06;
    col *= 1.0 - 0.5 * sat(dy * 2.5);
  }
  // notes you play send a flare up the sky
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.5) continue;
    float hx = (h.x - 0.5) * 1.6;
    float d = abs(p.x - hx);
    col += stringRGB(h.y) * exp(-d * 60.0) * smoothstep(H0, H0 + 0.1, p.y) * exp(-abs(p.y - (H0 + 0.1 + h.z * 0.4)) * 6.0) * exp(-h.z * 2.0) * (0.4 + 0.4 * h.w);
  }
  o = vec4(mix(prevAt(vUv), col, 0.8), 1.0);
}`;

const LIGHT_SHOW = `
// a beam of light on screen: from s, pointing at angle a, widening as it goes, fading with distance
float beam2(vec2 p, vec2 s, float a, float w0, float spread, float len) {
  vec2 d = vec2(sin(a), -cos(a));
  vec2 v = p - s;
  float along = dot(v, d);
  if (along < 0.0) return 0.0;
  float across = abs(v.x * d.y - v.y * d.x);
  float w = w0 + along * spread;
  return smoothstep(w, w * 0.35, across) * exp(-along / len) * (0.5 + 0.5 * w0 / w);
}
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  float asp = uRes.x / uRes.y;
  float calm = 1.0 - uCalm * 0.65;
  vec3 A = colA(), Bc = colB();
  float beat = floor(uBeats);
  float flash = exp(-uSince * 6.0) * calm;
  float haze = 0.75 + 0.25 * fbm3(p * 3.0 + vec2(uTime * 0.05, -uTime * 0.03));
  vec3 col = vec3(0.006, 0.006, 0.012);
  // the LED wall behind the stage: the song's spectrum as tall bars, in the show's colours
  vec2 wl = vec2(p.x / (asp * 0.42), (p.y + 0.02) / 0.22);
  if (abs(wl.x) < 1.0 && abs(wl.y) < 1.0) {
    float bx = (wl.x * 0.5 + 0.5) * 32.0;
    float bi = floor(bx);
    float lv = spec(0.03 + abs(bi - 15.5) / 16.0 * 0.85);
    float bar = step(abs(fract(bx) - 0.5), 0.38) * step(wl.y * 0.5 + 0.5, lv * 1.1 + 0.03);
    float px = smoothstep(0.0, 0.2, 1.0 - abs(fract(wl.y * 14.0) - 0.5) * 2.0);
    vec3 wc = mix(A, Bc, wl.y * 0.5 + 0.5);
    col = vec3(0.012, 0.012, 0.02) + (wc * bar * px * (0.35 + uPush * 0.6) + wc * 0.03 * (1.0 + flash * 3.0)) * (1.0 - 0.45 * uHighway);
  }
  // the truss across the top, and the stage deck at the bottom
  float ty = 0.42;
  float trussD = abs(p.y - ty) - 0.022;
  if (trussD < 0.0) {
    float lat = abs(fract(p.x * 18.0 + (p.y - ty) * 18.0) - 0.5);
    col = vec3(0.035, 0.035, 0.04) * (0.6 + 0.4 * step(0.4, lat)) + vec3(0.1) * step(0.018, abs(p.y - ty));
  }
  float deck = -0.26;
  if (p.y < deck) col = vec3(0.01, 0.009, 0.012) + A * 0.03 * flash;
  // eight moving heads on the truss; the pattern changes every 8 beats (fan, cross, straight down, sweeping)
  float pat = mod(floor(uForm), 4.0);
  vec3 beams = vec3(0.0);
  for (int i = 0; i < 8; i++) {
    float fi = float(i);
    float sx = (fi - 3.5) / 3.5 * asp * 0.42;
    vec2 s = vec2(sx, ty - 0.03);
    float side = sign(fi - 3.5);
    float a;
    if (pat < 1.0) a = side * (0.15 + abs(fi - 3.5) * 0.12) + sin(uSweep * 0.7) * 0.15;
    else if (pat < 2.0) a = -side * (0.35 + 0.2 * sin(uSweep * 0.8 + fi));
    else if (pat < 3.0) a = sin(uSweep * 1.1 + fi * 0.9) * 0.18;
    else a = sin(uSweep * 0.9 + fi * 0.785) * 0.6;
    a += uPush * 0.06 * side * calm;
    float lv = spec(0.05 + fi * 0.11);
    vec3 bc = mod(fi + beat, 2.0) < 1.0 ? A : Bc;
    float b = beam2(p, s, a, 0.006, 0.07, 0.6);
    beams += bc * b * (0.18 + lv * 0.6 + uPush * 0.7);
    // the fixture's lens
    beams += mix(bc, vec3(1.0), 0.6) * exp(-length(p - s) * 120.0) * (0.6 + lv + uPush);
  }
  col += beams * haze;
  // lasers from the middle of the stage, fired on the beat
  vec2 ls = vec2(0.0, deck + 0.02);
  float on = exp(-uSince * 3.0) * step(0.4, uSlow.x) * calm;
  vec2 lvec = p - ls;
  if (lvec.y > 0.0) {
    float la = atan(lvec.x, lvec.y);
    float fan = abs(fract(la / 0.12 + uSweep * 0.3) - 0.5) * 0.12 * length(lvec);
    vec3 lc = mix(vec3(0.2, 1.0, 0.3), Bc, step(0.5, fract(beat / 8.0)));
    col += lc * exp(-fan * 1200.0) * on * 0.6 * step(abs(la), 1.1) * (1.0 - 0.7 * uHighway);
  }
  // blinders at the sides: a warm hit on the kick
  for (int k = 0; k < 2; k++) {
    vec2 bp = vec2((float(k) * 2.0 - 1.0) * asp * 0.46, deck + 0.05);
    float d = length(p - bp);
    col += vec3(1.0, 0.8, 0.5) * (exp(-d * 60.0) * 1.5 + exp(-d * 6.0) * 0.12) * uKick * uKick * calm;
  }
  // strobe on the snare
  col += vec3(0.9, 0.95, 1.0) * uSnap * uSnap * 0.25 * calm * (1.0 - 0.6 * uHighway);
  // the crowd in front, hands up, lit from behind
  float cx = p.x * 26.0;
  float ci = floor(cx);
  float head = -0.36 + 0.035 * hash(vec2(ci, 1.0)) + 0.01 * sin(uBeats * PI + ci) * uSlow.x;
  float hd = length(vec2((fract(cx) - 0.5) / 26.0, p.y - head)) - 0.016;
  float arm = hash(vec2(ci, 3.0)) > 0.55 ? sdSeg(vec2(p.x, p.y), vec2((ci + 0.5) / 26.0, head), vec2((ci + 0.5) / 26.0 + 0.02 * (hash(vec2(ci, 5.0)) - 0.5), head + 0.09 + 0.02 * uPush)) - 0.005 : 1.0;
  float crowd = min(min(hd, arm), p.y - head + 0.01);
  if (crowd < 0.0) col = vec3(0.004) + (A + Bc) * 0.02 * smoothstep(-0.01, 0.0, crowd) * (1.0 + flash * 4.0);
  // notes you play flash the matching moving head
  for (int i = 0; i < 8; i++) {
    vec4 h = uHits[i];
    if (h.z > 1.0) continue;
    vec2 s = vec2((h.x - 0.5) * 2.0 * asp * 0.42, ty - 0.03);
    col += stringRGB(h.y) * beam2(p, s, 0.0, 0.01, 0.05, 0.5) * exp(-h.z * 3.0) * (0.6 + 0.6 * h.w);
  }
  o = vec4(mix(prevAt(vUv), col, 0.85), 1.0);
}`;

// Swarm (the pre-4.41 one, back by request): 65,536 sparks flowing like smoke on a slow swirl of
// noise. Where each is and how it moves live in one float picture (256 × 256: x, y, speed x, speed y).
export const SWARM_N = 256;
export const SWARM_STEP = HEAD + `
uniform sampler2D uState;
uniform float uSeed;
vec2 curl(vec2 p) {
  float e = 0.02;
  float n1 = fbm(p + vec2(0, e)), n2 = fbm(p - vec2(0, e));
  float n3 = fbm(p + vec2(e, 0)), n4 = fbm(p - vec2(e, 0));
  return vec2(n1 - n2, -(n3 - n4)) / (2.0 * e);
}
void main() {
  ivec2 c = ivec2(gl_FragCoord.xy);
  vec4 st = texelFetch(uState, c, 0);
  vec2 pos = st.xy, vel = st.zw;
  float id = hash(vec2(c) * 0.731);
  float aspect = uRes.x / uRes.y;
  float calm = 1.0 - uCalm * 0.5;
  vec2 flow = curl(pos * 0.9 + vec2(uPhase * 0.05, -uPhase * 0.03)) * (0.12 + uEnergy * 0.35 + uBands.y * 0.2) * calm;
  vel = mix(vel, flow, 0.06);
  // kick: a shock wave from the middle
  float r = length(pos) + 1e-3;
  vel += pos / r * uKick * 0.06 * exp(-r * 0.8) * (0.5 + id);
  // your notes pull a swirl toward the note's spot
  vec2 gp = vec2((uGuitar.z - 0.5) * aspect * 0.8, 0.1);
  vec2 dg = gp - pos;
  vel += (dg * 0.4 + vec2(-dg.y, dg.x) * 0.8) * uGuitar.y * uGuitar.w * 0.05 / (0.2 + dot(dg, dg));
  vel *= 0.985;
  pos += vel * min(uDt, 0.05);
  // old sparks are reborn somewhere new, and off-screen ones come back
  float h = hash(vec2(c) + uSeed);
  bool out_ = abs(pos.x) > aspect * 0.55 + 0.1 || abs(pos.y) > 0.62;
  if (out_ || h < 0.004 + uSnap * 0.01) {
    float a = hash(vec2(c) * 1.7 + uSeed) * 6.2831, rr = sqrt(hash(vec2(c) * 3.1 + uSeed));
    pos = vec2(cos(a) * aspect * 0.5, sin(a) * 0.5) * rr;
    vel = vec2(0.0);
  }
  o = vec4(pos, vel);
}`;
// the trails: last frame a little darker and drawn a touch larger (outward on the kick)
const SWARM_FADE = `
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec2 uv = vUv + (p * vec2(uRes.y / uRes.x, 1.0)) * (-0.002 - uKick * 0.006);
  o = vec4(texture(uPrev, uv).rgb * (0.88 - 0.04 * uHighway), 1.0);
}`;
export const SWARM_VERT = `#version 300 es
precision highp float;
uniform sampler2D uState, uSpec;
uniform vec2 uRes;
uniform float uEnergy, uKick, uHue, uSize, uScheme;
uniform vec4 uGuitar;
out vec3 vCol;
vec3 pal(float t) { return 0.5 + 0.5 * cos(6.2831 * (t + vec3(0.0, 0.33, 0.67) + uHue)); }
vec3 hue(float h) { return clamp(abs(mod(h * 6.0 + vec3(0, 4, 2), 6.0) - 3.0) - 1.0, 0.0, 1.0); }
void main() {
  ivec2 c = ivec2(gl_VertexID % ${SWARM_N}, gl_VertexID / ${SWARM_N});
  vec4 st = texelFetch(uState, c, 0);
  float aspect = uRes.x / uRes.y;
  gl_Position = vec4(st.x / aspect * 2.0, st.y * 2.0, 0.0, 1.0);
  float k = float(gl_VertexID) / float(${SWARM_N * SWARM_N});
  float band = texture(uSpec, vec2(0.05 + k * 0.8, 0.5)).r;
  float speed = length(st.zw);
  gl_PointSize = uSize * (0.8 + band * 1.2);
  // the old rainbow, nudged round the colour wheel every 16 beats
  vec3 col = pal(k * 0.6 + speed * 0.4 + uScheme * 0.21);
  col = mix(col, hue(uGuitar.z), uGuitar.x * uGuitar.w * 0.5 * step(0.7, fract(k * 7.0)));
  // a soft glow even when it's quiet; brighter with the music and your playing
  vCol = col * (0.08 + band * 0.12 + speed * 0.1 + uKick * 0.05 + uEnergy * 0.05 + uGuitar.x * uGuitar.w * 0.05) * 0.4;
}`;
export const SWARM_FRAG = `#version 300 es
precision highp float;
in vec3 vCol;
out vec4 o;
void main() {
  vec2 d = gl_PointCoord - 0.5;
  float a = exp(-dot(d, d) * 14.0);
  o = vec4(vCol * a, 1.0);
}`;

const FRACTAL = `
// one Julia set: x = how long a point stays (1 = it never leaves: the set itself), y = how near it came to a ring (glowing threads)
vec2 julia(vec2 z, vec2 c) {
  float trap = 1e3, n = 0.0, m2 = 0.0;
  for (int i = 0; i < 80; i++) {
    z = vec2(z.x * z.x - z.y * z.y, 2.0 * z.x * z.y) + c;
    m2 = dot(z, z);
    trap = min(trap, abs(sqrt(m2) - 0.6));
    if (m2 > 256.0) break;
    n += 1.0;
  }
  float e = n >= 80.0 ? 1.0 : sat((n - log2(log2(m2)) + 4.0) / 80.0);
  return vec2(e, trap);
}
vec2 csqrt(vec2 z) { float r = length(z); return vec2(sqrt(0.5 * (r + z.x)), (z.y < 0.0 ? -1.0 : 1.0) * sqrt(max(0.5 * (r - z.x), 0.0))); }
void main() {
  vec2 p = cen(gl_FragCoord.xy);
  vec2 q = p - vec2(0.0, 0.06 + 0.12 * uHighway);
  float r = length(q), a = atan(q.y, q.x);
  // the shape: c wanders slowly through the seahorse spirals, nudged by the kick
  float ang = 2.7 + 0.2 * sin(uTravel * 0.021) + 0.06 * sin(uTravel * 0.057) + uKick * 0.01;
  vec2 c = 0.7885 * vec2(cos(ang), sin(ang));
  // the hub the arms spiral into (the gentle fixed point, where z*z + c = z)
  vec2 hub = 0.5 * (vec2(1.0, 0.0) - csqrt(vec2(1.0, 0.0) - 4.0 * c));
  vec3 ca = colA(), cb = colB();
  float twist = 0.35 + 0.25 * uSlow.x;
  float zt = uTravel * 0.045;
  vec3 col = vec3(0.0);
  // falling in: two copies a step apart in size, each grows and turns as it comes in, then hands over to the other
  for (int k = 0; k < 2; k++) {
    float f = fract(zt + float(k) * 0.5);
    float w = sin(f * PI); w *= w;
    float s = 1.7 * exp(-f * 1.6) * (1.0 - 0.06 * uPush);
    vec2 z = hub + q * rot(f * 1.45 + uTravel * 0.01 + log(r + 0.05) * twist) * s;
    vec2 j = julia(z, c);
    float e = j.x;
    vec3 lc;
    if (e >= 1.0) {
      // inside: dark velvet with faint threads
      lc = mix(ca, cb, 0.5) * 0.05 + pal(j.y * 2.0 + uTravel * 0.004) * exp(-j.y * 12.0) * 0.35;
    } else {
      float g = sat(e * 2.2);
      lc = mix(ca, cb, g) * pow(g, 1.6) * 1.3;
      lc += pal(e * 0.8 + uTravel * 0.004) * pow(g, 5.0) * 0.7;
      lc += cb * exp(-j.y * 22.0) * 0.35 * (0.5 + uBands.w);
    }
    col += lc * w;
  }
  col *= 0.7 + uBands.x * 0.45 + uKick * 0.25;
  // a soft glow at the hub, brighter on the kick
  col += cb * exp(-r * 14.0) * (0.06 + uKick * 0.25);
  col = mix(col, col + hue(uGuitar.z) * 0.15 * length(col), uGuitar.x * uGuitar.w * 0.5);
  // notes you play spark around the spiral, in their string's colour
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
  o = vec4(mix(prevAt(vUv), col, 0.55), 1.0);
}`;

const SOURCES = { nebula: NEBULA, mandala: MANDALA, strings: STRINGS, valhalla: VALHALLA, chrome: CHROME, space: SPACE, fractal: FRACTAL, warp: WARP, sunset: SUNSET, borealis: BOREALIS, lightshow: LIGHT_SHOW, swarm: SWARM_FADE };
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
