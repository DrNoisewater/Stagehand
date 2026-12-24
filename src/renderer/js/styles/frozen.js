/**
 * 4.34: Frozen Lake, drawn with its own graphics (see hdstyle.js and docs/hd-styles.md).
 *
 * A clear frozen lake at night. You look down into dark ice: pale cracks lie under the surface at two
 * depths, trapped bubbles hang in stacks, and the moonlit sky and the aurora shine faintly off the top.
 * Frost dusts the ice away from the highway. Your hand position is a slab of polished clear ice with frosted
 * edges. Far off, a snowy shore and a line of pines stand under a moon, stars and a slow green aurora.
 * Notes are cut ice crystal in their string's colour (facets, a bright rim); strings are frosted steel.
 * Hits throw ice shards and glints and a bloom of frost spreads over the ice round them. Snow falls.
 */

// shared by the floor and the sky: the sky's colour in a direction (used for reflections too), and the ice
const COMMON = /* glsl */ `
const vec3 MOON = vec3(-0.4, 0.17, 0.9);       // toward the moon (world: x across, y up, z ahead)
vec3 skyBase(vec3 rd) {
  float y = max(rd.y, 0.0);
  vec3 top = vec3(0.006, 0.012, 0.035);
  vec3 mid = vec3(0.025, 0.05, 0.1);
  vec3 hor = vec3(0.12, 0.2, 0.3);
  vec3 c = mix(hor, mid, smoothstep(0.0, 0.12, y));
  c = mix(c, top, smoothstep(0.1, 0.6, y));
  // the moon's glow over the sky
  float md = max(dot(normalize(rd), MOON), 0.0);
  c += vec3(0.35, 0.45, 0.6) * (pow(md, 40.0) * 0.35 + pow(md, 6.0) * 0.06);
  return c;
}
// the aurora: green curtains low over the far shore, violet at their tops, slowly folding
vec3 aurora(vec3 rd, float detail) {
  float y = rd.y;
  if (y < 0.0) return vec3(0.0);
  float az = atan(rd.x, rd.z);
  float m = uMotion;
  float t = uTime * 0.03 * m;
  float base = 0.07 + 0.05 * hdNoise(vec2(az * 1.6 + t, 3.0)) + 0.03 * sin(az * 3.0 + t * 2.0);
  float h = y - base;
  float bot = smoothstep(-0.015, 0.012, h);
  float up = exp(-max(h, 0.0) * 9.0);
  float band = bot * up;
  // where along the sky the curtain is strong
  float strong = smoothstep(0.25, 0.75, hdNoise(vec2(az * 1.1 - t * 1.5, 7.0)));
  // soft vertical rays (wide enough never to shimmer)
  float rays = 0.55 + 0.45 * hdNoise(vec2(az * 26.0 + t * 6.0, h * 3.0 + t));
  if (detail > 0.5) rays *= 0.75 + 0.25 * hdNoise(vec2(az * 60.0 - t * 4.0, h * 2.0));
  vec3 green = vec3(0.12, 0.85, 0.5);
  vec3 violet = vec3(0.4, 0.2, 0.75);
  vec3 col = mix(green, violet, smoothstep(0.0, 0.18, h));
  return col * band * (0.25 + 0.75 * strong) * rays * 0.7 * (0.85 + 0.25 * uFx);
}
// frost on the surface: soft white patches, more toward the edges of the lake
float frost(vec2 q, float more) {
  float n = hdFbm(q * 0.35, 2.0 + uQ * 0.7);
  float fine = hdNoise(q * 2.7);
  return smoothstep(0.55 - 0.25 * more, 0.85, n) * (0.7 + 0.3 * fine);
}
`;

const ICE_DEEP = /* glsl */ `
// the ice seen from above: its colour, given the point on the ice q (fixed to the song), the view ray rd,
// and its change per pixel fw.
vec3 iceDeep(vec2 q, vec3 rd, vec2 fw, out float crackOut) {
  // the view ray bends going into the ice (steeper), so things under the surface slide less than they would
  vec3 rr = refract(rd, vec3(0.0, 1.0, 0.0), 0.76);
  vec2 par = rr.xz / max(-rr.y, 0.08);
  float px = max(fw.x, fw.y);
  // the water far below: dark, a little green-blue, uneven
  vec2 qd = q + par * 2.5;
  float murk = hdFbm(qd * 0.12, 2.0 + uQ * 0.5);
  vec3 c = mix(vec3(0.004, 0.018, 0.036), vec3(0.02, 0.07, 0.11), murk);
  // cracks: long straight fractures in the ice, two depths: a deep soft one and a shallow sharper one
  crackOut = 0.0;
  for (int k = 0; k < 2; k++) {
    if (k == 1 && uQ < 0.5) break;
    float fk = float(k);
    float dep = mix(0.35, 0.9, fk);
    float sc = mix(0.17, 0.11, fk);
    vec2 qq = q + par * dep;
    // cells stretched along a slant, so the cracks run long and straight instead of making a honeycomb
    vec2 qc = vec2(qq.x * 0.8 + qq.y * 0.6, (qq.y * 0.8 - qq.x * 0.6) * 2.4) * sc + fk * 17.3;
    vec3 vo = hdVoronoi(qc);
    float aa = px * sc * 2.6 + 1e-4;
    float w = mix(0.012, 0.022, fk);
    // only some borders crack: the rest of each cell's edge is whole ice
    float live = smoothstep(0.52, 0.68, hdNoise(qq * 0.16 + fk * 5.1)) * smoothstep(0.3, 0.6, hdNoise(qq * 0.05 + 3.0 + fk)) * (0.6 + 0.4 * vo.z);
    float core = 1.0 - smoothstep(w - aa, w + aa, vo.y);
    float glow = exp(-vo.y / (w * 6.0 + aa));
    float far = clamp(aa / w - 0.7, 0.0, 1.0);
    core = mix(core, 0.08, far);
    float kk = mix(1.0, 0.4, fk);
    vec3 cc = vec3(0.62, 0.8, 0.95);
    c += cc * live * (core * 0.75 + glow * 0.22) * kk;
    crackOut = max(crackOut, live * core * kk);
  }
  // bubbles trapped in the ice: little white discs, stacked where the gas rose (High and Ultra: three deep)
  float layers = uQ < 0.5 ? 1.0 : (uQ < 1.5 ? 2.0 : 3.0);
  for (int k = 0; k < 3; k++) {
    float fk = float(k);
    if (fk >= layers) break;
    float dep = 0.12 + fk * 0.22;
    vec2 qb = (q + par * dep) * 1.35;
    vec2 cell = floor(qb);
    vec2 h = hdHash2(cell + 31.0);
    float patchK = smoothstep(0.45, 0.75, hdNoise(cell * 0.13 + 2.0));
    if (h.x * patchK > 0.62) {
      vec2 ctr = cell + 0.25 + 0.5 * hdHash2(cell + 7.0);
      float r = (0.05 + 0.12 * h.y) * (1.0 - fk * 0.22);
      float d = length(qb - ctr);
      float aa = px * 1.35 * 1.2 + 1e-4;
      float disc = 1.0 - smoothstep(r - aa, r + aa, d);
      float rim = disc * smoothstep(r * 0.5, r, d);
      float tiny = clamp(r / aa - 1.0, 0.0, 1.0);
      vec3 bc = vec3(0.7, 0.85, 1.0);
      c += bc * (disc * 0.1 + rim * 0.28) * tiny * (1.0 - fk * 0.25);
      // the bright moon glint on top of each bubble
      c += vec3(1.0) * (1.0 - smoothstep(0.0, r * 0.3 + aa, length(qb - ctr - vec2(-0.3, 0.35) * r))) * 0.25 * tiny;
    }
  }
  return c;
}
`;

const FLOOR = /* glsl */ `
${COMMON}
${ICE_DEEP}
vec4 hdFloor(HDFloor f) {
  vec2 q = vec2(f.p.x, f.track);
  vec3 cam = vec3(uCamPos.x, uCamPos.y, -uCamPos.z);
  vec3 rd = normalize(vec3(f.p.x, 0.0, f.p.y) - cam);
  float crack;
  vec3 c = iceDeep(q, rd, f.fw, crack);
  // 4.36: the ice picture (deep blue, scratches, cracks, frosty patches) over the deep cracks; it scrolls with the notes
  if (uIceOn > 0.5) {
    vec3 tx = texture2D(uIce, q / 10.0).rgb;
    vec3 tx2 = texture2D(uIce, q / 27.0 + vec2(0.37, 0.61) + rd.xz * 0.05).rgb;
    c = c * 0.5 + tx * 0.55 + tx2 * 0.12;
  }
  float inL = f.inLane;
  float edge = f.lane;
  // the sky reflected off the top of the ice (more at a glancing look)
  vec3 rf = reflect(rd, vec3(0.0, 1.0, 0.0));
  float fr = 0.04 + 0.96 * pow(1.0 - max(-rd.y, 0.0), 5.0);
  vec3 refl = skyBase(rf) + aurora(rf, 0.0) * 0.6;
  c += refl * fr * 0.85;
  // frost dusting: thicker away from the highway, none in the hand position
  float side = smoothstep(1.0, 6.0, edge);
  float fz = frost(q, side) * (0.25 + 0.75 * side) * (1.0 - inL);
  c = mix(c, vec3(0.42, 0.52, 0.62), fz * 0.55);
  // 4.36: real ice: a lighter frosted skin over the deep blue, cloudy white patches, fine scratches and
  // hairline cracks, a soft sheen, frost along the edges of the hand position
  float pxI = max(f.fw.x, f.fw.y);
  float procIce = step(uIceOn, 0.5);
  c = mix(c, vec3(0.13, 0.27, 0.42), 0.24 * (1.0 - 0.5 * inL));
  float cloud = smoothstep(0.48, 0.86, hdFbm(q * 0.2 + 9.0, 2.0 + uQ * 0.5));
  c = mix(c, vec3(0.5, 0.64, 0.78), cloud * 0.3 * (1.0 - 0.55 * inL));
  vec2 sq = vec2(q.x * 0.94 + q.y * 0.34, q.y * 0.94 - q.x * 0.34);
  float scr = 1.0 - abs(2.0 * hdNoise(sq * vec2(1.3, 15.0)) - 1.0);
  float scrOn = smoothstep(0.4, 0.7, hdNoise(q * 0.3 + 4.0));
  float scrVis = 1.0 - smoothstep(0.15, 0.5, pxI * 15.0);
  c += vec3(0.7, 0.86, 1.0) * smoothstep(0.9, 0.985, scr) * scrOn * scrVis * 0.16 * procIce;
  if (uQ > 0.5 && procIce > 0.5) {
    vec2 sq2 = vec2(q.x * 0.5 - q.y * 0.87, q.y * 0.5 + q.x * 0.87);
    float scr2 = 1.0 - abs(2.0 * hdNoise(sq2 * vec2(1.0, 22.0) + 11.0) - 1.0);
    float vis2 = 1.0 - smoothstep(0.15, 0.5, pxI * 22.0);
    c += vec3(0.85, 0.94, 1.0) * smoothstep(0.93, 0.99, scr2) * smoothstep(0.5, 0.75, hdNoise(q * 0.4 + 21.0)) * vis2 * 0.12;
    vec3 hv = hdVoronoi(q * 0.33 + 3.1);
    float haa = pxI * 0.33 * 2.0 + 1e-4;
    float hcore = 1.0 - smoothstep(0.007 - haa, 0.007 + haa, hv.y);
    hcore *= 1.0 - clamp(haa / 0.007 - 0.7, 0.0, 1.0);
    float hlive = smoothstep(0.55, 0.7, hdNoise(q * 0.14 + 6.0)) * (0.5 + 0.5 * hv.z);
    c += vec3(0.8, 0.92, 1.0) * hcore * hlive * 0.4;
  }
  vec3 rfs = normalize(rf + vec3(hdNoise(q * 1.4) - 0.5, 0.0, hdNoise(q * 1.4 + 7.0) - 0.5) * 0.1);
  float mdp = max(dot(rfs, normalize(MOON)), 0.0);
  c += vec3(0.75, 0.88, 1.0) * (pow(mdp, 48.0) * 0.3 + pow(mdp, 7.0) * 0.05) * (1.0 - 0.4 * inL);
  float edgeFrost = exp(-abs(edge) * 2.2) * smoothstep(0.35, 0.8, hdNoise(q * 2.0 + vec2(edge * 3.0, 0.0)));
  c = mix(c, vec3(0.8, 0.9, 1.0), edgeFrost * 0.3);
  // the hits: frost blooms out over the ice round each one, and the ice lights up under it
  float bloom = 0.0;
  float lit = 0.0;
  for (int i = 0; i < 8; i++) {
    if (float(i) >= uHitN) break;
    vec4 h = uHits[i];
    float age = -0.35 * log(max(h.w, 1e-3));
    float R = 0.25 + 1.6 * (1.0 - exp(-age * 3.0));
    vec2 d = vec2(f.p.x - h.x, (f.p.y - h.z) * 1.3);
    float dl = length(d);
    float inside = 1.0 - smoothstep(R * 0.55, R, dl);
    float feather = hdNoise(q * 3.2 + vec2(atan(d.y, d.x) * 2.0, 0.0));
    float edgeR = exp(-pow((dl - R * 0.85) / (0.08 + 0.1 * R), 2.0));
    bloom += (inside * smoothstep(0.3, 0.75, feather + 0.25 * (1.0 - dl / R)) + edgeR * 0.5 * feather) * min(1.0, h.w * 2.5);
    lit += h.w * exp(-dl * dl * 2.0);
  }
  // your hand position: a slab of polished clear ice, lighter and bluer, frosted at its edges
  vec3 slab = c * 0.65 + vec3(0.04, 0.1, 0.15) * (0.75 + 0.25 * f.cur);
  c = mix(c, slab, inL * 0.85);
  float rimIn = smoothstep(-0.32, 0.0, edge) * inL;
  float rimK = 0.6 + 0.4 * f.cur;
  c += vec3(0.6, 0.8, 1.0) * rimIn * 0.22 * rimK;
  c += vec3(0.8, 0.93, 1.0) * hdLine(edge, 0.022, f.fw.x * 1.2) * 1.3 * rimK;
  c += vec3(0.35, 0.65, 1.0) * exp(-abs(edge) * 6.0) * 0.18 * rimK * step(edge, 50.0);
  // the frost bloom over everything (the slab too), and the ice lit from inside under the hit
  bloom = clamp(bloom, 0.0, 1.0) * uFx;
  c += vec3(0.4, 0.75, 1.0) * lit * 0.35;
  c = mix(c, vec3(0.78, 0.9, 1.0), bloom * 0.6);
  // inside it: fret lines etched in the ice, beat lines like frost lines
  c += vec3(0.6, 0.8, 0.95) * hdLine(f.fret, 0.012, f.fw.x) * inL * 0.32;
  c += vec3(0.75, 0.9, 1.0) * f.beat * inL * (0.55 + 0.3 * uPulse * uFx);
  // the moon's path on the ice, far off
  c += vec3(0.25, 0.32, 0.42) * f.z01 * f.z01 * 0.35;
  float a = 1.0;
  if (uOwn < 0.5) a = edge < 50.0 ? max(inL * 0.94, exp(-max(edge, 0.0) * 1.3) * 0.8) : 0.0;
  // the sides melt into the lake behind, so the picture's edge never shows
  a *= (uGrid.y > 0.0 ? smoothstep(-32.0, -20.0, f.p.x) : smoothstep(-6.0, 1.0, f.p.x)) * (1.0 - smoothstep(18.0, 30.0, f.p.x));
  return vec4(c, a);
}
`;

const SKY = /* glsl */ `
${COMMON}
// a line of pines along the far shore at azimuth az; returns how tall the trees stand there
float pines(float az, float cellW, float hMax, float seed) {
  float s = az / cellW;
  float ci = floor(s);
  float top = 0.0;
  for (int k = -1; k <= 1; k++) {
    float id = ci + float(k);
    float hh = hdHash(vec2(id, seed));
    float dens = hdNoise(vec2(id * 0.045, seed + 1.0));
    float gap = step(0.3, dens);                                  // clearings
    float h = hMax * (0.35 + 0.65 * hh * hh) * (0.45 + 0.55 * smoothstep(0.3, 0.8, dens)) * gap;
    float cx = id + 0.5 + (hdHash(vec2(id, seed + 3.0)) - 0.5) * 0.5;
    float dx = abs(s - cx) * cellW;
    // a pine: narrow at the top, its boughs in soft tiers
    float y = h - dx / 0.32;
    float tier = 1.0 - 0.18 * fract(y / h * 4.0);
    top = max(top, h - dx / (0.32 * tier));
  }
  return top;
}
vec3 skyProc(HDSky s) {
  vec3 rd = s.rd;
  float y = rd.y;
  float az = atan(rd.x, rd.z);
  float aa = fwidth(y) * 1.2 + 1e-5;
  // the far shore: a snowbank, and two lines of pines behind it
  float bank = 0.006 + 0.004 * hdFbm(vec2(az * 6.0, 1.3), 3.0);
  // hills far behind the lake, then the far woods on low ground, then nearer woods on the shore
  float hills = 0.012 + 0.05 * hdFbm(vec2(az * 1.4 + 3.0, 5.0), 4.0) * smoothstep(-0.2, 0.6, hdNoise(vec2(az * 0.7, 8.0)));
  float ground = bank + 0.008 * hdFbm(vec2(az * 2.5, 9.0), 3.0);
  float wood = smoothstep(0.25, 0.65, hdNoise(vec2(az * 3.0, 6.0)));
  float far = ground + 0.008 * wood + max(pines(az, 0.0075, 0.03, 4.0), 0.0) * (0.35 + 0.65 * wood);
  float near = bank + 0.004 + max(pines(az + 0.37, 0.016, 0.06, 11.0), 0.0) * smoothstep(0.08, 0.45, hdNoise(vec2(az * 1.1, 2.0)));
  vec3 c;
  if (y < -0.0005) {
    // the rest of the lake: dark clear ice reflecting the sky and the shore
    float t = -s.ro.y / y;
    vec3 gp = s.ro + rd * t;
    vec2 q = vec2(gp.x, gp.z + uSong * uZs);
    // so far off and so glancing, only the ice's dark body, a few soft streaks and the reflection show
    float murk = hdFbm(q * vec2(0.12, 0.05), 2.0);
    vec3 g = mix(vec3(0.006, 0.02, 0.04), vec3(0.03, 0.08, 0.12), murk);
    vec3 rf = reflect(rd, vec3(0.0, 1.0, 0.0));
    float fr = 0.04 + 0.96 * pow(1.0 - max(-rd.y, 0.0), 5.0);
    vec3 refl = skyBase(rf) + aurora(rf, 0.0) * 0.6;
    // the shore's reflection, soft
    float ry = -y;
    float shoreR = 1.0 - smoothstep(near - 0.004, near + 0.006, ry);
    refl = mix(refl, vec3(0.01, 0.02, 0.03), shoreR * 0.85);
    g += refl * fr * 0.85;
    float fz = frost(q, 1.0);
    g = mix(g, vec3(0.42, 0.52, 0.62), fz * 0.45);
    g = hdFog(g, gp.z);
    c = mix(g, vec3(0.1, 0.16, 0.24), 1.0 - exp(-max(0.0, gp.z - uZFar) * 0.01));
    return c;
  }
  c = skyBase(rd);
  // stars: soft points that twinkle a little
  vec2 sg = vec2(az, y) * 110.0;
  vec2 sc = floor(sg);
  vec2 sh = hdHash2(sc);
  if (sh.x > 0.86) {
    vec2 sp = sc + 0.2 + 0.6 * hdHash2(sc + 5.0);
    float d = length(sg - sp) / max(fwidth(sg.x), 1e-4);
    float tw = 0.75 + 0.25 * sin(uTime * (1.0 + sh.y * 2.0) * uMotion + sh.y * 40.0);
    c += vec3(0.8, 0.88, 1.0) * exp(-d * d * 0.8) * (0.25 + 0.75 * sh.y) * tw * smoothstep(0.03, 0.12, y);
  }
  c += aurora(rd, 1.0);
  // the moon
  vec3 md = normalize(rd);
  float dm = length(cross(md, MOON));
  float mr = 0.026;
  float maw = fwidth(dm) * 1.2 + 1e-5;
  float disc = (1.0 - smoothstep(mr - maw, mr + maw, dm)) * step(0.0, dot(md, MOON));
  vec3 mu = normalize(cross(MOON, vec3(0.0, 1.0, 0.0)));
  vec3 mv = cross(mu, MOON);
  vec2 mp = vec2(dot(md, mu), dot(md, mv)) / mr;
  float maria = hdFbm(mp * 1.6 + 4.0, 3.0);
  vec3 moonC = vec3(0.86, 0.9, 0.96) * (0.78 + 0.22 * smoothstep(0.62, 0.35, maria)) * (0.85 + 0.15 * sqrt(max(0.0, 1.0 - dot(mp, mp))));
  c = mix(c, moonC, disc);
  c += vec3(0.5, 0.6, 0.75) * (exp(-dm * 18.0) * 0.16 + exp(-dm * 60.0) * 0.2) * (1.0 - disc);
  // the horizon's cold mist
  c += vec3(0.16, 0.24, 0.34) * exp(-y * 40.0) * 0.5;
  float mHill = 1.0 - smoothstep(hills - aa, hills + aa, y);
  c = mix(c, mix(vec3(0.07, 0.1, 0.15), vec3(0.2, 0.26, 0.34), smoothstep(0.03, 0.0, hills - y) * 0.6), mHill * 0.85);
  // the far pines, misty blue; the snowbank lit by the moon; the near pines dark
  float mFar = 1.0 - smoothstep(far - aa, far + aa, y);
  c = mix(c, vec3(0.06, 0.1, 0.15), mFar * 0.9);
  float mNear = 1.0 - smoothstep(near - aa, near + aa, y);
  c = mix(c, vec3(0.012, 0.022, 0.035), mNear);
  float mBank = 1.0 - smoothstep(bank - aa, bank + aa, y);
  c = mix(c, vec3(0.38, 0.46, 0.58) * (0.8 + 0.2 * hdNoise(vec2(az * 40.0, 1.0))), mBank);
  return c;
}
// 4.36: the backdrop picture (sky-*.webp) is the sky; the procedural one above stays as the fallback
vec3 hdSky(HDSky s) {
  vec3 c = skyProc(s);
  if (uBackOn < 0.5) return c;
  vec3 p = hdPano(uBack, s.rd, 0.69) * 0.9;
  p *= 1.0 + 0.05 * sin(uTime * 0.2 + s.rd.x * 3.0) * uMotion * smoothstep(0.0, 0.3, s.rd.y);
  return p;
}
`;

const TUBE = /* glsl */ `
vec4 hdTube(HDTube t) {
  vec3 L1 = normalize(vec3(-0.35, 0.75, 0.55));
  vec3 n = t.n;
  vec3 v = t.v;
  float dif = max(dot(n, L1), 0.0);
  vec3 hv = normalize(L1 + v);
  float spec = pow(max(dot(n, hv), 0.0), 90.0);
  float spec2 = pow(max(dot(n, hv), 0.0), 14.0);
  float facing = max(dot(n, v), 0.0);
  vec3 r = reflect(-v, n);
  // the cold night: pale sky above, dark ice below
  vec3 env = mix(vec3(0.03, 0.06, 0.1), vec3(0.55, 0.68, 0.85), smoothstep(-0.25, 0.45, r.y));
  float fr = hdFresnel(n, v, 3.0);
  if (t.kind < 0.5) {
    // a string: steel in its colour, frost on its top side, a sharp cold shine
    float wind = 1.0;
    if (t.wound > 0.5) {
      float w = t.along * 200.0;
      float aw = fwidth(w);
      wind = 0.75 + 0.25 * mix(0.5 + 0.5 * sin(w * 6.2832), 0.5, clamp(aw * 1.5 - 0.3, 0.0, 1.0));
    }
    float fz = smoothstep(0.1, 0.8, n.y) * smoothstep(0.35, 0.75, hdNoise(vec2(t.along * 3.0, t.str * 7.0)));
    vec3 core = t.col * (0.55 + 0.55 * dif) * wind + t.col * pow(facing, 1.5) * (0.65 + 1.2 * t.glow);
    vec3 c = core + env * fr * 0.5;
    c = mix(c, vec3(0.85, 0.93, 1.0), fz * 0.28);
    c += vec3(0.9, 0.96, 1.0) * (spec * 1.3 + spec2 * 0.12) * wind;
    c += mix(t.col, vec3(1.0), 0.5) * t.glow * 0.6;
    return vec4(c, 1.0);
  }
  if (t.kind < 1.5) {
    // a fret wire: polished cold silver
    vec3 c = vec3(0.42, 0.46, 0.52) * (0.25 + 0.75 * dif) + env * (0.35 + 0.65 * fr) + vec3(0.95, 0.98, 1.0) * spec * 1.4;
    c += vec3(0.5, 0.8, 1.0) * t.glow * 0.7 * pow(facing, 1.5);
    return vec4(c, 1.0);
  }
  if (t.kind < 2.5) {
    // the nut: a bar of white ice
    vec3 c = vec3(0.62, 0.72, 0.82) * (0.3 + 0.7 * dif) + env * 0.3 + spec * 0.6;
    return vec4(c, 1.0);
  }
  // a light post: a glowing icicle in the light's colour
  vec3 c = mix(t.col, vec3(0.9, 0.96, 1.0), 0.35) * (0.3 + 1.3 * t.glow) * (0.45 + 0.75 * pow(facing, 2.0));
  c += vec3(0.95, 0.98, 1.0) * spec * 0.6 + env * fr * 0.3;
  return vec4(c, 1.0);
}
`;

const TRAIL = /* glsl */ `
vec4 hdTrail(HDTrail r) {
  float a = abs(r.u);
  bool missed = r.missed > 0.5;
  vec3 base = missed ? vec3(0.3, 0.34, 0.4) : r.col;
  float body = 1.0 - smoothstep(1.0 - r.fu * 1.5, 1.0 + r.fu * 1.5, a);
  // a channel of coloured ice: clear in the middle, frosted white at its edges, a slow shimmer along it
  float m = uMotion;
  float s1 = hdNoise(vec2(r.u * 1.5 + 2.0, r.t * 6.0 + uTime * 0.8 * m));
  float centre = 1.0 - smoothstep(0.0, 0.85, a);
  float rim = smoothstep(0.62, 0.95, a);
  float hold = r.holding;
  vec3 c = base * (0.55 + 0.35 * s1 + 0.5 * hold + 0.3 * r.lift);
  c += mix(base, vec3(1.0), 0.6) * centre * (0.25 + 0.6 * hold);
  c = mix(c, mix(base, vec3(0.9, 0.96, 1.0), 0.65), rim * 0.75);
  float glow = exp(-max(a - 1.0, 0.0) * 2.8) * (0.2 + 0.3 * hold);
  if (missed) {
    c = base * (0.6 + 0.3 * s1);
    glow *= 0.15;
  }
  return vec4(mix(base * (0.9 + hold), c, body), clamp(body * 0.9 + (1.0 - body) * glow, 0.0, 1.0));
}
`;

// particles: soft dots, streaks, ice shards (turning diamonds), frost puffs and snowflakes
const SPRITE = /* glsl */ `
vec4 hdSprite(HDSprite p) {
  vec2 uv = p.uv;
  float d = length(uv);
  float a;
  if (p.shape > 0.5 && p.shape < 1.5) {
    a = (1.0 - smoothstep(0.0, 1.0, abs(uv.x))) * (1.0 - smoothstep(0.6, 1.0, abs(uv.y)));
  } else if (p.shape > 1.5 && p.shape < 2.5) {
    // a shard: a thin diamond turning as it flies, a bright edge on one side
    float an = p.seed * 6.2832 + p.age * (4.0 + p.seed * 6.0);
    float cs = cos(an), sn = sin(an);
    vec2 w = vec2(cs * uv.x - sn * uv.y, sn * uv.x + cs * uv.y);
    float dd = abs(w.x) / 0.38 + abs(w.y);
    a = 1.0 - smoothstep(0.7, 1.0, dd);
    a *= 0.55 + 0.45 * smoothstep(-0.4, 0.4, w.x + w.y * 0.3);
  } else if (p.shape > 2.5 && p.shape < 3.5) {
    // a ring of frost light spreading from a hit
    a = exp(-pow((d - 0.78) / 0.1, 2.0)) * (1.0 - smoothstep(0.92, 1.0, d)) + 0.08 * (1.0 - d);
  } else if (p.shape > 3.5 && p.shape < 4.5) {
    a = (1.0 - smoothstep(0.0, 1.0, d)) * 0.5;
  } else if (p.shape > 4.5) {
    // a snowflake: soft, with a faint six-armed star in the bigger ones
    float an = atan(uv.y, uv.x) + p.seed * 6.0;
    float arms = pow(abs(cos(an * 3.0)), 12.0) * (1.0 - smoothstep(0.2, 1.0, d));
    a = exp(-d * d * 5.0) * (1.0 - smoothstep(0.8, 1.0, d)) + arms * 0.35;
  } else {
    a = exp(-d * d * 4.0) * (1.0 - smoothstep(0.8, 1.0, d));
  }
  return vec4(p.col.rgb * a * p.col.a, 0.0);
}`;

// GEM is set last (below)
const GEM = /* glsl */ `
vec4 hdGem(HDGem g) {
  vec3 L1 = normalize(vec3(-0.35, 0.75, 0.55));
  vec3 n = g.n;
  vec3 v = g.v;
  bool missed = g.missed > 0.5;
  vec3 base = missed ? vec3(0.3, 0.34, 0.4) : g.col;
  float front = smoothstep(0.8, 0.98, -g.nl.z);
  vec2 asp = g.size / min(g.size.x, g.size.y);
  vec2 fp = g.l.xy * asp;
  float rr = max(abs(g.l.x), abs(g.l.y));
  float px = length(fwidth(fp)) + 1e-4;
  // the cut: a flat table in the middle and eight facets round it, each tilted outward
  float a = atan(fp.y, fp.x);
  float sN = 8.0;
  float s = a * sN / 6.2832;
  float sec = floor(s + 0.5);
  float sa = sec * 6.2832 / sN;
  vec2 sd = vec2(cos(sa), sin(sa));
  float tR = 0.48;
  float table = 1.0 - smoothstep(tR - px * 1.5, tR + px * 1.5, rr);
  bool facets = g.kind < 0.5;
  vec3 fn = n;
  if (facets) fn = normalize(n + vec3(sd, 0.0) * 0.6 * (1.0 - table) * front);
  // looking into it: light bent through the facets, a different brightness on each
  vec3 rf = refract(-v, fn, 0.66);
  float fh = hdHash(vec2(sec, floor(g.wp.x * 3.0) + g.col.r * 7.0));
  float inner = smoothstep(-0.7, 0.6, rf.y + (fh - 0.5) * 0.5 * (1.0 - table));
  float dif = max(dot(fn, L1), 0.0);
  vec3 hv = normalize(L1 + v);
  // 4.34.2: where the surface turns faster than a pixel can show (a far note, a chord frame's thin bar), the
  // glint widens and the sky's reflection evens out, so they don't jump from pixel to pixel as the note moves
  float a2 = 2.0 / 122.0 + g.aa * 0.125;
  float ps = max(1.0, 2.0 / a2 - 2.0);
  float spec = pow(max(dot(fn, hv), 0.0), ps) * (ps + 2.0) / 122.0;
  vec3 r = reflect(-v, fn);
  vec3 env = mix(vec3(0.03, 0.06, 0.1), vec3(0.7, 0.82, 1.0), smoothstep(-0.15, 0.55, r.y));
  env = mix(env, vec3(0.3, 0.37, 0.48), g.aa * 0.85);
  float fr = hdFresnel(fn, v, 3.0) * (1.0 - 0.6 * g.aa);
  float glow = 0.85 + 0.6 * g.near + 1.6 * g.flare;
  // the body: the string's colour, rich and clear, lighter where the light comes through
  vec3 deep = base * base * 0.9;                     // the colour where the ice is thickest: richer, darker
  vec3 body = mix(deep, base * 1.15, inner) * (0.7 + 0.25 * dif) * glow;
  // light gathered in the middle of the crystal
  body += base * (1.0 - smoothstep(0.0, 0.85, rr)) * 0.45 * glow;
  vec3 c = mix(mix(deep, base, 0.45 + 0.4 * dif) * glow * 0.8, body, front);
  c += env * fr * 0.35;
  c += vec3(0.95, 0.98, 1.0) * spec * (missed ? 0.3 : 1.4);
  // the cut's edges catch the light: thin, soft lines between the facets and round the table
  if (facets) {
    float bd = abs(fract(s + 0.5) - 0.5) * 6.2832 / sN * length(fp);
    float eL = (1.0 - smoothstep(0.0, px * 1.4, bd)) * (1.0 - table) * smoothstep(0.1, 0.3, rr);
    float tL = 1.0 - smoothstep(0.0, px * 1.4, abs(rr - tR));
    c += mix(base, vec3(1.0), 0.6) * max(eL, tL) * front * 0.22;
  }
  // the rim: rounded edges bright like light through ice, whiter as the note reaches the neck
  float bevel = 1.0 - max(abs(g.nl.x), max(abs(g.nl.y), abs(g.nl.z)));
  // (4.34.2: soft at the back, and evened out where the edge turns faster than a pixel: a hard cut here
  // crawled along a chord frame's thin bars as they moved)
  float rim = smoothstep(0.03, 0.26, bevel) * (1.0 - smoothstep(0.1, 0.5, g.nl.z));
  rim = mix(rim, 0.45, g.aa * 0.7);
  vec3 rimC = mix(base * 1.4, vec3(0.92, 0.97, 1.0), clamp(0.2 + 0.6 * g.near + g.flare, 0.0, 1.0));
  c += rimC * rim * (0.7 + 1.1 * g.near + 2.4 * g.flare + 0.8 * g.accent) * (missed ? 0.4 : 1.0);
  // frost along its top edge
  float fz = smoothstep(0.6, 0.98, g.l.y) * smoothstep(0.2, 0.8, g.nl.y);
  c = mix(c, vec3(0.85, 0.93, 1.0), fz * 0.3 * (1.0 - g.flare));
  if (g.kind > 1.5) c *= 0.8;
  return vec4(c, 1.0);
}
`;

const ICE = [1.4, 1.65, 1.9];
export default function build(K) {
  // hits: ice shards flying up and falling, glints, a puff of frost
  const shards = K.emitter({ max: 450, life: [0.383, 0.807], speed: [2.6, 6.2], up: 1, spread: 2.2, toward: [-2.0, 0.6], accel: [0, -10, 0], drag: 1.0, size: [0.11, 0.05], shape: 2, colA: ICE, colB: [0.5, 0.7, 0.9], tintA: 0.35, tintB: 0.6, alpha: 0.76, jitter: 0.12 });
  const glints = K.emitter({ max: 250, life: [0.425, 0.935], speed: [1.0, 3.2], up: 1, spread: 2.6, toward: [-1, 0.5], accel: [0, -2.5, 0], drag: 1.6, size: [0.04, 0.012], shape: 0, colA: [1.6, 1.8, 2.0], colB: [0.5, 0.75, 1.0], alpha: 0.8, jitter: 0.15 });
  const puff = K.emitter({ max: 120, life: [0.595, 1.19], speed: [0.2, 0.7], up: 1, spread: 2.4, toward: [-0.4, 0.3], accel: [0, 0.4, 0], drag: 1.5, size: [0.12, 0.42], shape: 4, colA: [0.55, 0.7, 0.85], colB: [0.2, 0.3, 0.42], tintA: 0.2, alpha: 0.44, jitter: 0.2 });
  const ring = K.emitter({ max: 64, life: [0.272, 0.34], speed: [0, 0.01], up: 1, spread: 0.1, accel: [0, 0, 0], drag: 0, size: [0.1, 0.75], shape: 3, colA: [1.2, 1.4, 1.6], colB: [0.3, 0.5, 0.8], tintA: 0.3, alpha: 0.64 });
  const trickle = K.emitter({ max: 150, life: [0.34, 0.68], speed: [0.5, 1.6], up: 1, spread: 2.4, toward: [-0.6, 0.3], accel: [0, -1.5, 0], drag: 1.4, size: [0.035, 0.012], shape: 0, colA: [1.4, 1.6, 1.9], colB: [0.4, 0.6, 0.9], tintB: 0.4, alpha: 0.72, jitter: 0.1 });
  // snow falling all the time, and a few big soft flakes close to the camera
  K.field({ count: 700, box: [-16, 16, -0.2, 8, -2, 46], vel: [0.25, -0.6, -0.5], size: [0.02, 0.05], colA: '#ffffff', colB: '#bfdcff', alpha: 0.75, sway: 0.3, shape: 5 });
  K.field({ count: 49, box: [-8, 8, 0.4, 5, 0, 10], vel: [0.2, -0.45, -0.3], size: [0.07, 0.14], colA: '#e8f4ff', colB: '#a8c8e8', alpha: 0.22, sway: 0.4, shape: 5 });
  let acc = 0;
  return {
    floor: { glsl: FLOOR, textures: { uIce: 'frozen-lake' } },
    sky: { glsl: SKY, textures: { uBack: 'sky-frozen-lake' } },
    gem: { glsl: GEM },
    tube: { glsl: TUBE },
    trail: { glsl: TRAIL },
    sprite: { glsl: SPRITE },
    chordGlass: ['#0a2232', '#2a5470'],
    onHit(e) {
      const k = e.dead ? 1.2 : 1;
      shards.burst(e.x, e.y, e.z - 0.05, e.chord ? 14 : 22, e.rgb, k);
      glints.burst(e.x, e.y, e.z, e.chord ? 9 : 14, e.rgb, k);
      ring.burst(e.x, e.y, e.z, 1, e.rgb, k);
      puff.burst(e.x, e.y - 0.05, e.z, 3, e.rgb, k);
    },
    frame(F) {
      // a held note keeps shedding a few glittering ice crystals
      if (!F.holdN || !F.motion) {
        acc = 0;
        return;
      }
      acc += F.dt * 9;
      const n = Math.floor(acc);
      if (!n) return;
      acc -= n;
      for (let i = 0; i < F.holdN; i++) trickle.burst(F.holds[i * 3], F.holds[i * 3 + 1], F.holds[i * 3 + 2] - 0.04, n, ICE, 1);
    },
  };
}
