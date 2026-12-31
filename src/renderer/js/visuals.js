/**
 * Moving backgrounds drawn on the graphics card (3.12; all ten rebuilt in 4.41, scenes/hq.js). They sit
 * behind the highway or fill the Jam screen, and move with the music you hear and what you play
 * (music-features.js).
 *
 * Each frame: the scene draws into its own picture (a share of the window) that also sees its last
 * frame (trails, smoke, light shafts), then the bright parts are shrunk and blurred into a glow at
 * two sizes, and a last pass sets the brightness, keeps the bottom calm behind the highway and adds
 * a little colour split on big hits. Swarm keeps 65,536 sparks moving on the card.
 *
 * Quality: the window picture is 75 % of the window (localStorage stagehand.visualScale, 0.4–1),
 * each scene draws at its own share of that, and it's all scaled up; it's soft by nature.
 */
import { SCENE_LIST, VERT, sceneSource, SWARM_N, SWARM_STEP, SWARM_VERT, SWARM_FRAG, GLOW_DOWN, GLOW_BLUR, FINISH } from './scenes/hq.js';

export const SCENES = SCENE_LIST.map(({ id, name, desc }) => ({ id, name, desc }));
const SCALE = new Map(SCENE_LIST.map((s) => [s.id, s.scale]));

/** Smooth 3D noise baked into a 64-cube (16 cells of 4 texels, repeating), made once. */
function noiseBlock() {
  const L = 16, N = 64, lat = new Float32Array(L * L * L);
  let s = 1234567;
  for (let i = 0; i < lat.length; i++) lat[i] = (s = (s * 1103515245 + 12345) >>> 0) / 4294967296;
  const q = (t) => t * t * t * (t * (t * 6 - 15) + 10);
  const at = (x, y, z) => lat[((z & 15) * L + (y & 15)) * L + (x & 15)];
  const l = (a, b, t) => a + (b - a) * t;
  const d = new Uint8Array(N * N * N);
  for (let z = 0; z < N; z++) for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    const ix = x >> 2, iy = y >> 2, iz = z >> 2;
    const ux = q((x & 3) / 4), uy = q((y & 3) / 4), uz = q((z & 3) / 4);
    const v = l(l(l(at(ix, iy, iz), at(ix + 1, iy, iz), ux), l(at(ix, iy + 1, iz), at(ix + 1, iy + 1, iz), ux), uy),
                l(l(at(ix, iy, iz + 1), at(ix + 1, iy, iz + 1), ux), l(at(ix, iy + 1, iz + 1), at(ix + 1, iy + 1, iz + 1), ux), uy), uz);
    d[(z * N + y) * N + x] = Math.round(v * 255);
  }
  return d;
}
let NOISE = null;

export function createVisuals(host, { highway = false } = {}) {
  let canvas = null;
  let gl = null;
  let failed = false;
  // 3.13: a lost or failed picture rebuilds itself (a few tries, a little apart)
  let lost = false;
  let tries = 0;
  let retryAt = 0;
  let W = 0;
  let H = 0;
  let floatOK = false;
  const progs = {};
  let specTex = null;
  let waveTex = null;
  let noiseTex = null;
  let swarm = null;
  let S = null; // the scene's pictures
  let lastScene = null;
  let last = 0;
  const hs = { push: 0, travel: 0, since: 9, sweep: 0, slow: [0, 0, 0, 0], beat: -1, form: 0, formTo: 0, scheme: 0, schemeTo: 0, rush: 0, space: 0 };
  const specBytes = new Uint8Array(64);
  const waveBytes = new Uint8Array(512);
  const hits = new Float32Array(32);

  function compile(type, src) {
    const s = gl.createShader(type);
    gl.shaderSource(s, src);
    gl.compileShader(s);
    return s;
  }
  // 4.35.1: a program is started (begin) and only asked about once it's built (done). Asking earlier
  // makes the page wait for the build: a new moving background stopped the highway for 0.1-0.3 s.
  function begin(name, fsrc, vsrc = VERT) {
    if (progs[name]) return progs[name];
    const p = gl.createProgram();
    const vs = compile(gl.VERTEX_SHADER, vsrc);
    const fs = compile(gl.FRAGMENT_SHADER, fsrc);
    gl.attachShader(p, vs);
    gl.attachShader(p, fs);
    gl.linkProgram(p);
    progs[name] = { p, u: null, vs, fs };
    return progs[name];
  }
  function done(pr) {
    if (pr.u) return pr;
    const p = pr.p;
    if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
      const log = gl.getShaderInfoLog(pr.fs) || gl.getShaderInfoLog(pr.vs) || gl.getProgramInfoLog(p);
      throw new Error(log || 'link');
    }
    const u = {};
    const n = gl.getProgramParameter(p, gl.ACTIVE_UNIFORMS);
    for (let i = 0; i < n; i++) {
      const info = gl.getActiveUniform(p, i);
      u[info.name.replace(/\[0\]$/, '')] = gl.getUniformLocation(p, info.name);
    }
    pr.u = u;
    return pr;
  }
  function program(name, fsrc, vsrc = VERT) {
    return done(begin(name, fsrc, vsrc));
  }
  // Swarm needs float pictures for its sparks; without them it shows Nebula
  const sceneOf = (id) => (SCALE.has(id) ? (id === 'swarm' && !floatOK ? 'nebula' : id) : 'nebula');
  /** Every program scene `id` draws with: [name, fragment, vertex?]. */
  function needs(id) {
    const sc = sceneOf(id);
    const own = sc === 'swarm' ? [['swarm-step', SWARM_STEP], ['swarm', () => sceneSource('swarm')], ['swarm-dots', SWARM_FRAG, SWARM_VERT]] : [[sc, () => sceneSource(sc)]];
    return [...own, ['down', GLOW_DOWN], ['blur', GLOW_BLUR], ['finish', FINISH]];
  }
  function texture(w, h, internal, format, type, filter = gl.LINEAR) {
    const t = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_2D, t);
    gl.texImage2D(gl.TEXTURE_2D, 0, internal, w, h, 0, format, type, null);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, filter);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
    gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
    return t;
  }
  /** A picture to draw into (`n` of them at once for the sparks). */
  function target(w, h, internal, format, type, filter, n = 1) {
    const f = gl.createFramebuffer();
    gl.bindFramebuffer(gl.FRAMEBUFFER, f);
    const texs = [];
    for (let i = 0; i < n; i++) {
      const t = texture(w, h, internal, format, type, filter);
      gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0 + i, gl.TEXTURE_2D, t, 0);
      texs.push(t);
    }
    if (n > 1) gl.drawBuffers(texs.map((_, i) => gl.COLOR_ATTACHMENT0 + i));
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    return { tex: texs[0], texs, f, w, h };
  }
  const free = (t) => (t.texs.forEach((x) => gl.deleteTexture(x)), gl.deleteFramebuffer(t.f));
  const pic = (w, h) => (floatOK ? target(w, h, gl.RGBA16F, gl.RGBA, gl.HALF_FLOAT) : target(w, h, gl.RGBA8, gl.RGBA, gl.UNSIGNED_BYTE));

  function init() {
    canvas = document.createElement('canvas');
    canvas.className = 'hw-fluid hw-visual';
    canvas.setAttribute('aria-hidden', 'true');
    host.prepend(canvas);
    gl = canvas.getContext('webgl2', { alpha: false, antialias: false, depth: false, stencil: false, premultipliedAlpha: false, powerPreference: 'high-performance' });
    if (!gl) throw new Error('WebGL2 is not available');
    floatOK = !!gl.getExtension('EXT_color_buffer_float');
    gl.getExtension('OES_texture_float_linear');
    specTex = texture(64, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
    waveTex = texture(512, 1, gl.R8, gl.RED, gl.UNSIGNED_BYTE);
    if (!NOISE) NOISE = noiseBlock();
    noiseTex = gl.createTexture();
    gl.bindTexture(gl.TEXTURE_3D, noiseTex);
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.R8, 64, 64, 64, 0, gl.RED, gl.UNSIGNED_BYTE, NOISE);
    for (const p of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_3D, p, gl.LINEAR);
    for (const p of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T, gl.TEXTURE_WRAP_R]) gl.texParameteri(gl.TEXTURE_3D, p, gl.REPEAT);
    gl.bindVertexArray(gl.createVertexArray());
    canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault();
      lost = true; // rebuilt on the next frame
    });
  }

  function size() {
    let scale = 0.75;
    try {
      scale = Number(localStorage.getItem('stagehand.visualScale')) || 0.75;
    } catch (_) {}
    scale = Math.max(0.4, Math.min(1, scale));
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const cw = Math.max(16, Math.round(canvas.clientWidth * dpr * scale));
    const ch = Math.max(16, Math.round(canvas.clientHeight * dpr * scale));
    if (cw === W && ch === H) return;
    W = cw;
    H = ch;
    canvas.width = W;
    canvas.height = H;
  }
  /** The scene's own pictures: full ones at its share of the window, glow ones at a quarter and an eighth of that. */
  function targets(share) {
    const w = Math.max(16, Math.round(W * share));
    const h = Math.max(16, Math.round(H * share));
    if (S && S.w === w && S.h === h) return S;
    const old = S;
    const gw = Math.max(8, w >> 2), gh = Math.max(8, h >> 2), gw2 = Math.max(4, w >> 3), gh2 = Math.max(4, h >> 3);
    S = { w, h, gw, gh, gw2, gh2, fb: [pic(w, h), pic(w, h)], glow: [pic(gw, gh), pic(gw, gh)], glow2: [pic(gw2, gh2), pic(gw2, gh2)], cur: 0 };
    if (old) {
      // the picture so far carries on at the new size (4.73.1: it used to start again from black)
      gl.bindFramebuffer(gl.READ_FRAMEBUFFER, old.fb[old.cur].f);
      gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER, S.fb[0].f);
      gl.blitFramebuffer(0, 0, old.w, old.h, 0, 0, w, h, gl.COLOR_BUFFER_BIT, gl.LINEAR);
      gl.bindFramebuffer(gl.FRAMEBUFFER, null);
      [...old.fb, ...old.glow, ...old.glow2].forEach(free);
    }
    return S;
  }

  // the app's calm setting, or Windows' "show animations" switched off
  const reduceQuery = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  const calmNow = () => (typeof document !== 'undefined' && document.documentElement.dataset.calm === 'true') || !!(reduceQuery && reduceQuery.matches);

  function ease(F, dt, calm) {
    const ck = calm ? 0.35 : 1;
    const kick = F.kick * (highway ? 0.7 : 1) * ck;
    // the kick eased in (no jolt) and let go slowly
    hs.push += (kick - hs.push) * Math.min(1, dt * (kick > hs.push ? 16 : 4));
    const beat = Math.floor(F.beats);
    if (beat !== hs.beat) {
      if (hs.beat >= 0) {
        hs.since = 0;
        if (beat % 8 === 0) hs.formTo += 1;
        if (beat % 16 === 0) hs.schemeTo += 1;
      }
      hs.beat = beat;
    }
    hs.since = Math.min(30, hs.since + dt);
    hs.travel += dt * (0.5 + F.drive * 1.4 + hs.push * 2.2) * (calm ? 0.5 : 1);
    hs.sweep += dt * (0.3 + F.drive * 0.7) * (calm ? 0.5 : 1);
    const k = Math.min(1, dt * 0.4);
    const sl = [F.energy ?? F.drive ?? 0, Math.max(F.bands[0], F.bands[1]), F.bands[3], F.bands[4]];
    for (let i = 0; i < 4; i++) hs.slow[i] += (sl[i] - hs.slow[i]) * k;
    hs.form += (hs.formTo - hs.form) * Math.min(1, dt * 1.2);
    hs.scheme += (hs.schemeTo - hs.scheme) * Math.min(1, dt * 0.5);
  }

  function common(u, F, now, dt, w, h, calm) {
    const f = (n, v) => u[n] != null && gl.uniform1f(u[n], v);
    if (u.uRes) gl.uniform2f(u.uRes, w, h);
    f('uTime', (now / 1000) % 1000);
    f('uPhase', F.phase);
    f('uDt', dt);
    f('uEnergy', F.drive);
    f('uKick', F.kick * (highway ? 0.7 : 1) * (calm ? 0.35 : 1));
    f('uSnap', F.snap * (highway ? 0.6 : 1) * (calm ? 0.3 : 1));
    f('uBeats', F.beats % 64);
    f('uHighway', highway ? 1 : 0);
    // the palette turns slowly; while you play it leans toward your note's colour
    const g = F.guitar;
    const drift = (F.t * 0.006) % 1;
    f('uHue', g.on && g.level > 0.2 ? drift + (g.hue - drift) * 0.25 : drift);
    f('uPush', hs.push);
    f('uTravel', hs.travel);
    // how fast you're playing (notes in the last two seconds), eased: Deep space speeds up into a wormhole with it
    let recent = 0;
    for (let i = F.events.length - 1; i >= 0 && now - F.events[i].at < 2000; i--) recent++;
    const rushTo = Math.min(1, Math.max(0, (recent / 2 - 1) / 6)) * (calm ? 0.5 : 1);
    hs.rush += (rushTo - hs.rush) * Math.min(1, dt * (rushTo > hs.rush ? 0.8 : 0.35));
    hs.space += dt * (0.12 + hs.rush * hs.rush * 3.5 + hs.push * 0.15) * (calm ? 0.5 : 1);
    f('uRush', hs.rush);
    f('uSpace', hs.space);
    f('uSince', hs.since);
    f('uSweep', hs.sweep);
    f('uCalm', calm ? 1 : 0);
    f('uForm', hs.form);
    f('uScheme', hs.scheme);
    f('uSize', Math.max(1.5, h / 420));
    if (u.uSlow) gl.uniform4f(u.uSlow, hs.slow[0], hs.slow[1], hs.slow[2], hs.slow[3]);
    if (u.uBands) gl.uniform4f(u.uBands, Math.max(F.bands[0], F.bands[1]), F.bands[2], F.bands[3], F.bands[4]);
    if (u.uGuitar) gl.uniform4f(u.uGuitar, g.level, g.attack, g.hue, g.on ? 1 : 0);
    if (u.uHits) {
      hits.fill(0);
      for (let i = 0; i < 8; i++) hits[i * 4 + 2] = 9;
      F.events.slice(-8).forEach((e, i) => {
        hits[i * 4] = Math.max(0, Math.min(1, 0.08 + (e.fret || 0) / 24 * 0.84));
        hits[i * 4 + 1] = e.string;
        hits[i * 4 + 2] = (now - e.at) / 1000;
        hits[i * 4 + 3] = e.hit ? 1 : 0;
      });
      gl.uniform4fv(u.uHits, hits);
    }
    const bind = (n, unit, tex, kind = gl.TEXTURE_2D) => {
      if (u[n] == null) return;
      gl.activeTexture(gl.TEXTURE0 + unit);
      gl.bindTexture(kind, tex);
      gl.uniform1i(u[n], unit);
    };
    bind('uSpec', 1, specTex);
    bind('uWave', 2, waveTex);
    bind('uNoise3', 3, noiseTex, gl.TEXTURE_3D);
  }
  function upload(F) {
    for (let i = 0; i < 64; i++) specBytes[i] = Math.max(0, Math.min(255, F.spec[i] * 255));
    for (let i = 0; i < 512; i++) waveBytes[i] = Math.max(0, Math.min(255, (F.wave[i] * 0.5 + 0.5) * 255));
    gl.pixelStorei(gl.UNPACK_ALIGNMENT, 1);
    gl.bindTexture(gl.TEXTURE_2D, specTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 64, 1, gl.RED, gl.UNSIGNED_BYTE, specBytes);
    gl.bindTexture(gl.TEXTURE_2D, waveTex);
    gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, 512, 1, gl.RED, gl.UNSIGNED_BYTE, waveBytes);
  }
  function pass(pr, to, w, h, set) {
    gl.bindFramebuffer(gl.FRAMEBUFFER, to ? to.f : null);
    gl.viewport(0, 0, w, h);
    gl.useProgram(pr.p);
    set(pr.u);
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  const bindTex = (u, name, unit, tex) => {
    gl.activeTexture(gl.TEXTURE0 + unit);
    gl.bindTexture(gl.TEXTURE_2D, tex);
    gl.uniform1i(u[name], unit);
  };

  function swarmSetup() {
    if (swarm) return swarm;
    const N = SWARM_N;
    const init = new Float32Array(N * N * 4);
    const aspect = W / H || 16 / 9;
    for (let i = 0; i < N * N; i++) {
      const a = Math.random() * Math.PI * 2, r = Math.sqrt(Math.random());
      init[i * 4] = Math.cos(a) * r * aspect * 0.5;
      init[i * 4 + 1] = Math.sin(a) * r * 0.5;
    }
    const mk = () => {
      const t = target(N, N, gl.RGBA32F, gl.RGBA, gl.FLOAT, gl.NEAREST);
      gl.bindTexture(gl.TEXTURE_2D, t.tex);
      gl.texSubImage2D(gl.TEXTURE_2D, 0, 0, 0, N, N, gl.RGBA, gl.FLOAT, init);
      return t;
    };
    swarm = { st: [mk(), mk()], cur: 0 };
    return swarm;
  }

  function drawScene(id, F, now, dt) {
    const sc = sceneOf(id);
    const T = targets(SCALE.get(sc) * api.light);
    const calm = calmNow();
    ease(F, dt, calm);
    const next = T.fb[1 - T.cur], prevTex = T.fb[T.cur].tex;
    if (sc === 'swarm') {
      // move the sparks, fade the old picture, then add the sparks on top
      const P = swarmSetup();
      const a = P.st[P.cur], b = P.st[1 - P.cur];
      pass(program('swarm-step', SWARM_STEP), b, SWARM_N, SWARM_N, (u) => {
        common(u, F, now, dt, W, H, calm);
        bindTex(u, 'uState', 4, a.tex);
        gl.uniform1f(u.uSeed, (now % 10000) * 0.0137);
      });
      P.cur = 1 - P.cur;
      pass(program('swarm', sceneSource('swarm')), next, T.w, T.h, (u) => {
        common(u, F, now, dt, T.w, T.h, calm);
        bindTex(u, 'uPrev', 0, prevTex);
      });
      const dots = program('swarm-dots', SWARM_FRAG, SWARM_VERT);
      gl.useProgram(dots.p);
      common(dots.u, F, now, dt, T.w, T.h, calm);
      bindTex(dots.u, 'uState', 4, b.tex);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.drawArrays(gl.POINTS, 0, SWARM_N * SWARM_N);
      gl.disable(gl.BLEND);
    } else {
      pass(program(sc, sceneSource(sc)), next, T.w, T.h, (u) => {
        common(u, F, now, dt, T.w, T.h, calm);
        bindTex(u, 'uPrev', 0, prevTex);
      });
    }
    T.cur = 1 - T.cur;
    const scene = T.fb[T.cur].tex;
    // the glow: the bright parts, small and blurred, then smaller and wider
    const down = program('down', GLOW_DOWN), blur = program('blur', GLOW_BLUR);
    const src = (u, tex, tw, th) => (bindTex(u, 'uSrc', 0, tex), gl.uniform2f(u.uTexel, 1 / tw, 1 / th));
    pass(down, T.glow[0], T.gw, T.gh, (u) => (src(u, scene, T.w, T.h), gl.uniform1f(u.uThresh, 0.35)));
    pass(blur, T.glow[1], T.gw, T.gh, (u) => (src(u, T.glow[0].tex, T.gw, T.gh), gl.uniform2f(u.uDir, 1, 0)));
    pass(blur, T.glow[0], T.gw, T.gh, (u) => (src(u, T.glow[1].tex, T.gw, T.gh), gl.uniform2f(u.uDir, 0, 1)));
    pass(down, T.glow2[0], T.gw2, T.gh2, (u) => (src(u, T.glow[0].tex, T.gw, T.gh), gl.uniform1f(u.uThresh, 0)));
    pass(blur, T.glow2[1], T.gw2, T.gh2, (u) => (src(u, T.glow2[0].tex, T.gw2, T.gh2), gl.uniform2f(u.uDir, 1.5, 0)));
    pass(blur, T.glow2[0], T.gw2, T.gh2, (u) => (src(u, T.glow2[1].tex, T.gw2, T.gh2), gl.uniform2f(u.uDir, 0, 1.5)));
    // onto the screen
    pass(program('finish', FINISH), null, W, H, (u) => {
      bindTex(u, 'uScene', 0, scene);
      bindTex(u, 'uGlow', 1, T.glow[0].tex);
      bindTex(u, 'uGlow2', 2, T.glow2[0].tex);
      gl.uniform1f(u.uHighway, highway ? 1 : 0);
      gl.uniform1f(u.uTime, (now / 1000) % 100);
      gl.uniform1f(u.uExposure, highway ? 1.0 : 1.35);
      gl.uniform1f(u.uGlowAmt, highway ? 0.6 : 0.9);
      gl.uniform1f(u.uKick, F.kick * (highway ? 0.7 : 1) * (calm ? 0.35 : 1));
    });
  }

  function forget() {
    canvas = gl = specTex = waveTex = noiseTex = swarm = S = null;
    for (const k of Object.keys(progs)) delete progs[k];
    W = H = 0;
    last = 0;
    lastScene = null;
  }

  const api = {
    light: 1, // 4.73.1: under 1 draws the scene with fewer points, for a PC that can't keep the notes even
    /** Is a moving picture being drawn now? */
    get on() {
      return !!gl;
    },
    get canvas() {
      return canvas;
    },
    get failed() {
      return failed;
    },
    /**
     * 4.35.1: starts building scene `id`'s programs and says whether they're built, without making the
     * page wait (KHR_parallel_shader_compile; without it, one program a call, so the wait is split up).
     * The caller keeps showing the old background until this is true. True also when the picture
     * can't be made (draw then says so).
     */
    ready(id) {
      if (failed || lost) return true;
      try {
        if (!gl) init();
        const par = gl.getExtension('KHR_parallel_shader_compile');
        const start = ([name, f, v]) => begin(name, typeof f === 'function' ? (progs[name] ? '' : f()) : f, v);
        if (par) {
          const todo = needs(id).map(start).filter((pr) => !pr.u);
          if (!todo.every((pr) => gl.getProgramParameter(pr.p, par.COMPLETION_STATUS_KHR))) return false;
          todo.forEach(done);
          return true;
        }
        // no parallel builds: one program a frame, so the wait comes in smaller pieces
        const next = needs(id).find(([name]) => !(progs[name] && progs[name].u));
        if (!next) return true;
        if (!progs[next[0]]) {
          start(next);
          return false;
        }
        done(progs[next[0]]);
        return !needs(id).some(([name]) => !(progs[name] && progs[name].u));
      } catch (e) {
        return true; // draw() meets the same trouble and handles it
      }
    },
    /** Draws one frame of scene `id` from features F. */
    draw(id, F, now = performance.now()) {
      if (lost) {
        // the graphics card took the picture away (driver reset, too many pictures open): start a fresh one
        lost = false;
        this.reset();
        tries++;
        retryAt = now + 500;
      }
      if (failed || now < retryAt) return false;
      try {
        if (!gl) init();
        size();
        const dt = last ? Math.min(0.05, (now - last) / 1000) : 1 / 60;
        last = now;
        if (id !== lastScene) {
          // a fresh start for each scene: no left-over trails from the last one
          for (const t of S ? S.fb : []) {
            gl.bindFramebuffer(gl.FRAMEBUFFER, t.f);
            gl.clearColor(0, 0, 0, 0);
            gl.clear(gl.COLOR_BUFFER_BIT);
          }
          lastScene = id;
        }
        upload(F);
        drawScene(id, F, now, dt);
        if (tries && now > retryAt + 10000) tries = 0; // steady again
        return true;
      } catch (e) {
        console.warn('Visualizer:', e && e.message);
        this.reset();
        // try again a little later; after a few failures give up until the background is changed
        tries++;
        retryAt = now + 1500 * tries;
        if (tries > 4) failed = true;
        return false;
      }
    },
    /** Lets go of the picture (it's rebuilt on the next draw). */
    reset() {
      if (canvas) canvas.remove();
      if (gl) {
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose && !gl.isContextLost()) lose.loseContext();
      }
      forget();
    },
    drop() {
      if (canvas) canvas.remove();
      if (gl) {
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      }
      forget();
      failed = false;
      lost = false;
      tries = 0;
      retryAt = 0;
    },
  };
  return api;
}
