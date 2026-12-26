/**
 * 4.44: every sound your piano can play through Stagehand, made on the fly with Web Audio
 * (nothing to download). pianosound.js plays them; this file only makes one note at a time,
 * so it can be heard on its own (test/pianovoices-chromium.js).
 */

/** [id, name, group] */
export const SOUNDS = [
  ['grand', 'Grand piano', 'keys'],
  ['upright', 'Honky-tonk piano', 'keys'],
  ['epiano', 'Electric piano', 'keys'],
  ['harpsichord', 'Harpsichord', 'keys'],
  ['organ', 'Rock organ', 'keys'],
  ['church', 'Church organ', 'keys'],
  ['accordion', 'Accordion', 'keys'],
  ['musicbox', 'Music box', 'keys'],
  ['vibes', 'Vibraphone', 'mallets'],
  ['marimba', 'Marimba', 'mallets'],
  ['glock', 'Glockenspiel', 'mallets'],
  ['steeldrum', 'Steel drum', 'mallets'],
  ['kalimba', 'Kalimba', 'mallets'],
  ['strings', 'Strings', 'strings'],
  ['harp', 'Harp', 'strings'],
  ['guitar', 'Nylon guitar', 'strings'],
  ['bass', 'Bass guitar', 'strings'],
  ['trumpet', 'Trumpet', 'wind'],
  ['sax', 'Saxophone', 'wind'],
  ['flute', 'Flute', 'wind'],
  ['ocarina', 'Ocarina', 'wind'],
  ['choir', 'Choir', 'wind'],
  ['synth', 'Synth lead', 'synth'],
  ['pad', 'Warm pad', 'synth'],
  ['chip', '8-bit', 'synth'],
  ['theremin', 'Theremin', 'synth'],
  ['fart', 'Fart', 'fun'],
  ['cat', 'Cat', 'fun'],
  ['dog', 'Dog', 'fun'],
  ['duck', 'Duck', 'fun'],
  ['kazoo', 'Kazoo', 'fun'],
  ['boing', 'Boing', 'fun'],
  ['bubble', 'Bubbles', 'fun'],
  ['laser', 'Laser', 'fun'],
];
export const SOUND_GROUPS = [
  ['keys', 'Pianos and keys'],
  ['mallets', 'Bells and mallets'],
  ['strings', 'Strings'],
  ['wind', 'Wind, brass and voices'],
  ['synth', 'Synths'],
  ['fun', 'Just for fun'],
];
export const FUNNY = new Set(SOUNDS.filter((x) => x[2] === 'fun').map((x) => x[0]));

export const hz = (m) => 440 * Math.pow(2, (m - 69) / 12);
/** The same note, moved by octaves into lo–hi (a cat meows high whatever key you press). */
const into = (f, lo, hi) => {
  while (f < lo) f *= 2;
  while (f > hi) f /= 2;
  return f;
};

export function noiseBuffer(ctx) {
  const b = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  return b;
}
export function roomImpulse(ctx, secs) {
  const n = Math.round(ctx.sampleRate * secs);
  const b = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) {
    const d = b.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 3);
  }
  return b;
}
const waves = new WeakMap();
function wave(ctx, name, amps) {
  let m = waves.get(ctx);
  if (!m) waves.set(ctx, (m = new Map()));
  if (!m.has(name)) {
    const re = new Float32Array(amps.length + 1);
    const im = new Float32Array([0, ...amps]);
    m.set(name, ctx.createPeriodicWave ? ctx.createPeriodicWave(re, im) : { amps, turns: new Map() });
  }
  return m.get(name);
}
/** The Quest app can't make its own waves: one turn of it, to go round and round (no overtone too high to hear). */
function oneTurn(ctx, w, freq) {
  const top = Math.max(1, Math.min(w.amps.length, Math.floor(ctx.sampleRate / 2 / freq)));
  if (!w.turns.has(top)) {
    const n = 2048;
    const b = ctx.createBuffer(1, n, ctx.sampleRate);
    const d = b.getChannelData(0);
    // (as loud as the real thing: its highest point is 1, with every overtone in it)
    let peak = 0;
    for (let i = 0; i < n; i++) {
      let all = 0;
      w.amps.forEach((a, k) => {
        const v = a * Math.sin((2 * Math.PI * (k + 1) * i) / n);
        all += v;
        if (k < top) d[i] += v;
      });
      peak = Math.max(peak, Math.abs(all));
    }
    for (let i = 0; i < n; i++) d[i] /= peak || 1;
    w.turns.set(top, b);
  }
  return w.turns.get(top);
}

/** A two-pole resonance (a band-pass), run over samples in place of a filter node. */
function reson(x, fc, q, sr) {
  const w = (2 * Math.PI * fc) / sr;
  const al = Math.sin(w) / (2 * q);
  const a0 = 1 + al;
  const b0 = al / a0;
  const a1 = (-2 * Math.cos(w)) / a0;
  const a2 = (1 - al) / a0;
  const y = new Float32Array(x.length);
  let x1 = 0;
  let x2 = 0;
  let y1 = 0;
  let y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const v = b0 * x[i] - b0 * x2 - a1 * y1 - a2 * y2;
    x2 = x1;
    x1 = x[i];
    y2 = y1;
    y1 = v;
    y[i] = v;
  }
  return y;
}
function normalise(d, to = 0.9) {
  let m = 0;
  for (let i = 0; i < d.length; i++) m = Math.max(m, Math.abs(d[i]));
  if (m > 0) for (let i = 0; i < d.length; i++) d[i] *= to / m;
  return d;
}

/**
 * A plucked string (Karplus–Strong): a burst of noise going round a loop that loses its top.
 * Made a hair sharp and played back slower to land exactly in tune. Kept per note.
 */
const plucks = new WeakMap();
function pluck(ctx, kind, freq, { secs = 2.5, bright = 0.5, keep = 0.996 } = {}) {
  let m = plucks.get(ctx);
  if (!m) plucks.set(ctx, (m = new Map()));
  const key = `${kind}:${freq.toFixed(2)}`;
  if (m.has(key)) return m.get(key);
  const sr = ctx.sampleRate;
  const N = Math.max(2, Math.floor(sr / freq - 0.5));
  const made = sr / (N + 0.5);
  const n = Math.round(sr * secs);
  const b = ctx.createBuffer(1, n, sr);
  const d = b.getChannelData(0);
  const loop = new Float32Array(N);
  let lp = 0;
  for (let k = 0; k < N; k++) {
    lp += (Math.random() * 2 - 1 - lp) * bright; // a softer pluck: less top in the burst
    loop[k] = lp;
  }
  let p = 0;
  for (let i = 0; i < n; i++) {
    const a = loop[p];
    const q = (p + 1) % N;
    loop[p] = keep * 0.5 * (a + loop[q]);
    d[i] = a;
    p = q;
  }
  normalise(d, 0.8);
  const out = { buf: b, rate: freq / made };
  m.set(key, out);
  return out;
}

/**
 * A fart, made sample by sample: the lips let out puffs of air (a pulse train whose timing
 * wobbles), each one ringing the body's two hollow notes; it starts firm, flutters, and
 * sputters out at the end. Pitched to the key you press, moved into a fart's range.
 */
function fartBuffer(ctx, f0, vel) {
  const sr = ctx.sampleRate;
  const dur = 0.45 + Math.random() * 0.45 + vel * 0.25;
  const n = Math.round(sr * dur);
  const ex = new Float32Array(n);
  let i = 0;
  let k = 0;
  const flutterHz = 7 + Math.random() * 6;
  while (i < n) {
    const x = i / n; // how far through
    // the pitch: a little high at first, settling, sagging as it runs out
    const bend = x < 0.08 ? 1.18 - x * 2.2 : 1 - (x - 0.08) * 0.28;
    const jit = x > 0.75 ? 0.4 : 0.14;
    const per = (sr / (f0 * bend)) * (1 + (Math.random() - 0.5) * jit);
    const sputter = x > 0.75 && Math.random() < (x - 0.75) * 1.6; // towards the end some puffs don't come
    if (!sputter) {
      const flutter = 0.6 + 0.4 * Math.sin(2 * Math.PI * flutterHz * (i / sr) + Math.random() * 0.6);
      const env = Math.min(1, x / 0.03) * (x < 0.7 ? 1 : Math.max(0, 1 - (x - 0.7) / 0.3));
      const amp = env * flutter * (0.8 + Math.random() * 0.4);
      const w = Math.max(6, Math.round(per * (0.25 + Math.random() * 0.15))); // the puff: a quick push, a slower fall
      for (let j = 0; j < w && i + j < n; j++) ex[i + j] += amp * (j < w * 0.2 ? j / (w * 0.2) : Math.pow(1 - (j - w * 0.2) / (w * 0.8), 2));
    }
    // a little breath between the puffs
    if (k++ % 2 === 0) for (let j = 0; j < per && i + j < n; j++) ex[i + j] += (Math.random() * 2 - 1) * 0.04 * Math.min(1, (i + j) / n / 0.03);
    i += Math.max(8, Math.round(per));
  }
  const lo = reson(ex, 140 + Math.random() * 60, 3.5, sr);
  const mid = reson(ex, 420 + Math.random() * 180, 2.5, sr);
  const d = new Float32Array(n);
  for (let j = 0; j < n; j++) d[j] = lo[j] * 1.0 + mid[j] * 0.55 + ex[j] * 0.08;
  // round off the top: farts aren't bright
  let y = 0;
  for (let j = 0; j < n; j++) d[j] = y += (d[j] - y) * 0.35;
  normalise(d, 0.9);
  const b = ctx.createBuffer(1, n, sr);
  b.getChannelData(0).set(d);
  return b;
}

/**
 * 4.58: a blaster, as the films made theirs: a knock on a long steel cable, falling from a hiss to the note as
 * its lower parts arrive later and later, and coming round again, slower and duller, as it bounces off the end.
 */
function blasterBuffer(ctx, f0) {
  const sr = ctx.sampleRate;
  const n = Math.round(sr * 0.7);
  const d = new Float32Array(n);
  [1, 0.5, 0.26, 0.13].forEach((amp, r) => {
    const c = f0 * 0.05 * Math.pow(1 + r * 0.75, 2); // each bounce has further to run
    const t0 = Math.sqrt(c / 11000);
    const from = Math.round(r * 0.055 * sr);
    let ph = 0;
    let y = 0;
    for (let i = 0; from + i < n; i++) {
      const s = i / sr;
      const fr = f0 + c / Math.pow(s + t0, 2);
      ph += (2 * Math.PI * Math.min(fr, sr * 0.45)) / sr;
      const env = Math.min(1, s / 0.0015) * Math.exp(-s / (0.085 + r * 0.03));
      // a cable isn't clean: a grain of noise rides on the sweep, most of it at the start
      y += (Math.random() * 2 - 1 - y) * 0.6;
      d[from + i] += amp * env * Math.tanh(2.2 * Math.sin(ph) + 0.5 * Math.sin(2.01 * ph + 1) + y * 0.9 * Math.exp(-s / 0.03));
    }
  });
  normalise(d, 0.9);
  const b = ctx.createBuffer(1, n, sr);
  b.getChannelData(0).set(d);
  return b;
}

const TONE_DB = 12; // the most the low or high notes are turned up or down
/**
 * Where every piano sound goes on its way out (here, and in the Quest headset): the made-up sounds through a
 * squeeze and a lift, the recorded ones past it (`clean`), both through a small room and a limiter, into node.
 */
export function soundChain(ctx, node, vol, { lows = 0, highs = 0 } = {}) {
  // a little room around the sound, then a limiter so big chords don't clip
  const comp = ctx.createDynamicsCompressor();
  comp.threshold.value = -10;
  comp.ratio.value = 6;
  comp.attack.value = 0.003;
  comp.release.value = 0.2;
  const out = ctx.createGain();
  out.gain.value = vol;
  const dry = ctx.createGain();
  const wet = ctx.createGain();
  wet.gain.value = 0.18;
  dry.connect(comp);
  // (the Quest app has no room to put it in: there it's the plain sound)
  if (ctx.createConvolver) {
    const verb = ctx.createConvolver();
    verb.buffer = roomImpulse(ctx, 1.6);
    wet.connect(verb).connect(comp);
  }
  // 4.44: louder (it was far quieter than the song): lifted about 10 dB, with a limiter
  // after it so big chords and loud sounds can't crack
  const lift = ctx.createGain();
  lift.gain.value = 3.2;
  const limit = ctx.createDynamicsCompressor();
  limit.threshold.value = -3;
  limit.knee.value = 0;
  limit.ratio.value = 20;
  limit.attack.value = 0.001;
  limit.release.value = 0.12;
  // 4.61: more or less of the low and the high notes (each −1 to 1), before the limiter so a boost can't crack
  const low = ctx.createBiquadFilter();
  low.type = 'lowshelf';
  low.frequency.value = 270;
  const high = ctx.createBiquadFilter();
  high.type = 'highshelf';
  high.frequency.value = 1300;
  low.gain.value = lows * TONE_DB;
  high.gain.value = highs * TONE_DB;
  const setTone = (l, u) => {
    low.gain.setTargetAtTime(l * TONE_DB, ctx.currentTime, 0.02);
    high.gain.setTargetAtTime(u * TONE_DB, ctx.currentTime, 0.02);
  };
  comp.connect(lift).connect(low).connect(high).connect(limit).connect(out).connect(node);
  // 4.58: the recorded piano skips the squeezing the made-up sounds need, so soft stays soft and loud stays loud
  const clean = ctx.createGain();
  clean.gain.value = 1.3;
  clean.connect(low);
  return { ctx, out, dry, wet, clean, setTone, noise: noiseBuffer(ctx) };
}

/**
 * One note in one sound: sources → (filters) → its own gain → the room and the dry mix.
 * S: { ctx, dry, wet, noise }. Returns { release(t), stop(t, fade) }.
 */
export function makeVoice(S, kind, midi, vel, start = 0) {
  const ctx = S.ctx;
  const t = Math.max(ctx.currentTime, start); // (4.61: a note can be set ahead of time)
  const f = hz(midi);
  const g = ctx.createGain();
  g.gain.value = 0;
  g.connect(S.dry);
  g.connect(S.wet);
  const srcs = [];
  const osc = (type, freq, det = 0) => {
    if (type.turns) {
      const b = ctx.createBufferSource();
      b.buffer = oneTurn(ctx, type, freq);
      b.loop = true;
      b.playbackRate.value = (freq * b.buffer.length) / ctx.sampleRate;
      b.detune.value = det;
      b.start(t);
      srcs.push(b);
      return b;
    }
    const o = ctx.createOscillator();
    if (typeof type === 'string') o.type = type;
    else o.setPeriodicWave(type);
    o.frequency.value = freq;
    o.detune.value = det;
    o.start(t);
    srcs.push(o);
    return o;
  };
  const filt = (type, freq, q = 0.7) => {
    const fl = ctx.createBiquadFilter();
    fl.type = type;
    fl.frequency.value = freq;
    fl.Q.value = q;
    return fl;
  };
  const gain = (v) => {
    const x = ctx.createGain();
    x.gain.value = v;
    return x;
  };
  const noise = (loop = true) => {
    const n = ctx.createBufferSource();
    n.buffer = S.noise;
    n.loop = loop;
    n.start(t);
    srcs.push(n);
    return n;
  };
  const play = (buf, rate = 1) => {
    const b = ctx.createBufferSource();
    b.buffer = buf;
    b.playbackRate.value = rate;
    b.start(t);
    srcs.push(b);
    return b;
  };
  // struck: up at once, then dying away (tau: seconds to fall to about a third)
  const strike = (level, tau, at = 0.003) => {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + at);
    g.gain.setTargetAtTime(0, t + at, tau);
  };
  // held: rises, stays while the key is down
  const hold = (level, at) => {
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(level, t + at);
  };
  // a slow wobble in pitch (vibrato) that comes in after `after` seconds
  const vibrato = (o, rateHz, cents, after = 0.25) => {
    const l = osc('sine', rateHz);
    const lg = gain(0);
    lg.gain.setValueAtTime(0, t);
    lg.gain.linearRampToValueAtTime(cents, t + after + 0.3);
    l.connect(lg);
    for (const x of [].concat(o)) lg.connect(x.detune);
  };
  let rel = 0.25; // seconds to fade when let go
  let oneShot = 0; // a sound that plays to its end even if you let go at once (a bark, a quack): its length
  const peak = 0.22 * (0.35 + 0.65 * vel);
  const low = Math.max(0, 108 - midi); // low notes ring longer

  if (kind === 'grand') {
    // bright when struck hard, mellowing as it rings; two strings a hair apart
    const lp = filt('lowpass', Math.min(16000, f * (3 + 9 * vel)), 0.5);
    lp.frequency.setTargetAtTime(Math.max(f * 1.5, 300), t + 0.02, 0.6 + low / 60);
    const pw = wave(ctx, 'grand', [1, 0.55, 0.32, 0.22, 0.12, 0.09, 0.05, 0.035, 0.02]);
    osc(pw, f, -3).connect(lp);
    osc(pw, f, 3).connect(lp);
    lp.connect(g);
    const ring = 0.6 + low / 18;
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.003);
    g.gain.setTargetAtTime(peak * 0.35, t + 0.003, 0.12);
    g.gain.setTargetAtTime(0, t + 0.15, ring / 3);
    // the hammer: a tiny knock
    const nb = filt('bandpass', Math.min(6000, f * 4), 1.2);
    const ng = gain(0);
    ng.gain.setValueAtTime(peak * 0.25 * vel, t);
    ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.03);
    noise(false).connect(nb).connect(ng).connect(g);
    rel = 0.18;
  } else if (kind === 'upright') {
    // an old upright, out of tune with itself: three strings drifting apart, bright and short
    const lp = filt('lowpass', Math.min(15000, f * (4 + 8 * vel)), 0.6);
    lp.frequency.setTargetAtTime(Math.max(f * 2.5, 600), t + 0.02, 0.45);
    const pw = wave(ctx, 'upright', [1, 0.7, 0.45, 0.32, 0.2, 0.14, 0.09, 0.06]);
    for (const d of [-16, 0, 14]) osc(pw, f, d).connect(lp);
    lp.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 0.8, t + 0.003);
    g.gain.setTargetAtTime(peak * 0.3, t + 0.003, 0.1);
    g.gain.setTargetAtTime(0, t + 0.12, (0.4 + low / 26) / 3);
    rel = 0.15;
  } else if (kind === 'epiano') {
    // a tine: a sine shaped by another (FM), with a bell at the start
    const car = osc('sine', f);
    const mod = osc('sine', f);
    const mg = gain(0);
    mg.gain.setValueAtTime(f * (0.6 + 2.2 * vel), t);
    mg.gain.setTargetAtTime(f * 0.25, t, 0.25);
    mod.connect(mg).connect(car.frequency);
    const bg = gain(0);
    bg.gain.setValueAtTime(0.12 * vel, t);
    bg.gain.exponentialRampToValueAtTime(0.0001, t + 0.12);
    osc('sine', f * 14).connect(bg).connect(g);
    car.connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.004);
    g.gain.setTargetAtTime(0, t + 0.05, 1.4 + Math.max(0, 96 - midi) / 30);
    rel = 0.2;
  } else if (kind === 'harpsichord') {
    // a quill plucking: thin and bright, the same however hard you play
    const pw = wave(ctx, 'harpsi', [1, 0.95, 0.85, 0.75, 0.66, 0.58, 0.5, 0.44, 0.38, 0.33, 0.28, 0.24]);
    const hp = filt('highpass', f * 0.9, 0.7);
    osc(pw, f, -2).connect(hp);
    osc(pw, f * 2, 3).connect(gain(0.35)).connect(hp);
    hp.connect(g);
    strike(0.3 * (0.5 + 0.5 * vel), (0.5 + low / 40) / 2);
    rel = 0.08;
  } else if (kind === 'organ') {
    const pw = wave(ctx, 'organ', [1, 0.8, 0.5, 0.6, 0, 0.35, 0, 0.3]);
    osc(pw, f / 2).connect(g);
    osc(pw, f, 4).connect(g);
    hold(peak * 0.55, 0.01);
    rel = 0.06;
  } else if (kind === 'church') {
    // pipes: a breathy chiff as the air starts, then the pipe sings, three ranks together
    const pw = wave(ctx, 'pipe', [1, 0.45, 0.25, 0.18, 0.1, 0.06]);
    osc(pw, f / 2).connect(gain(0.6)).connect(g);
    osc(pw, f, 2).connect(g);
    osc(pw, f * 2, -3).connect(gain(0.35)).connect(g);
    const cg = gain(0);
    cg.gain.setValueAtTime(0.5, t);
    cg.gain.exponentialRampToValueAtTime(0.001, t + 0.09);
    noise(false).connect(filt('bandpass', Math.min(8000, f * 3), 2)).connect(cg).connect(g);
    hold(peak * 0.55, 0.07);
    rel = 0.35;
  } else if (kind === 'accordion') {
    // two reeds tuned a little apart, so they beat
    const bp = filt('lowpass', Math.min(9000, f * 5), 1.2);
    osc('sawtooth', f, -9).connect(bp);
    osc('sawtooth', f, 9).connect(bp);
    osc('square', f / 2, 0).connect(gain(0.3)).connect(bp);
    bp.connect(g);
    hold(peak * 0.55, 0.04);
    rel = 0.08;
  } else if (kind === 'musicbox') {
    // a tiny steel tooth, an octave up: a ping and a long, thin ring
    osc('sine', f * 2).connect(g);
    osc('sine', f * 4.02).connect(gain(0.25)).connect(g);
    osc('sine', f * 6.8).connect(gain(0.08)).connect(g);
    strike(peak * 0.7, 0.45 + low / 140, 0.002);
    rel = 0.6;
  } else if (kind === 'vibes') {
    // metal bars, with the slow pulsing of the motor
    const trem = gain(1);
    const l = osc('sine', 5.2);
    const lg = gain(0.35);
    l.connect(lg).connect(trem.gain);
    osc('sine', f).connect(trem);
    osc('sine', f * 4).connect(gain(0.18)).connect(trem);
    trem.connect(g);
    strike(peak * 0.75, 0.8 + low / 80);
    rel = 0.5;
  } else if (kind === 'marimba') {
    // a wooden bar: warm, short, with the mallet's knock
    osc('sine', f).connect(g);
    const hg = gain(0);
    hg.gain.setValueAtTime(0.5, t);
    hg.gain.exponentialRampToValueAtTime(0.001, t + 0.06);
    osc('sine', f * 4).connect(hg).connect(g);
    strike(peak * 0.9, 0.12 + low / 260);
    rel = 0.1;
  } else if (kind === 'glock') {
    // small steel bars: high, bright and ringing
    osc('sine', f * 2).connect(g);
    osc('sine', f * 5.4).connect(gain(0.2)).connect(g);
    osc('sine', f * 8.9).connect(gain(0.06)).connect(g);
    strike(peak * 0.9, 0.6, 0.001);
    rel = 0.7;
  } else if (kind === 'steeldrum') {
    // a pan: the note bends down into place as it's struck
    const os = [osc('sine', f), osc('sine', f * 2), osc('sine', f * 3)];
    for (const o of os) {
      o.frequency.setValueAtTime(o.frequency.value * 1.03, t);
      o.frequency.exponentialRampToValueAtTime(o.frequency.value, t + 0.04);
    }
    os[0].connect(g);
    os[1].connect(gain(0.45)).connect(g);
    os[2].connect(gain(0.18)).connect(g);
    strike(peak * 0.8, 0.3 + low / 300);
    rel = 0.2;
  } else if (kind === 'kalimba') {
    // a thumb piano: a soft round note with a little buzz at the start
    osc('sine', f).connect(g);
    const bg = gain(0);
    bg.gain.setValueAtTime(0.4, t);
    bg.gain.exponentialRampToValueAtTime(0.001, t + 0.08);
    osc('sine', f * 5.9).connect(bg).connect(g);
    strike(peak * 0.9, 0.35 + low / 200);
    rel = 0.3;
  } else if (kind === 'strings') {
    const lp = filt('lowpass', Math.min(9000, 2200 + f * 2), 0.6);
    const os = [-9, 0, 8].map((d) => osc('sawtooth', f, d));
    for (const o of os) o.connect(lp);
    vibrato(os, 5.5, 8, 0.4);
    lp.connect(g);
    hold(peak * 0.45, 0.28);
    rel = 0.7;
  } else if (kind === 'harp') {
    const p = pluck(ctx, 'harp', f, { secs: 3, bright: 0.35, keep: 0.998 });
    play(p.buf, p.rate).connect(g);
    strike(peak * 2.5, 1.2 + low / 40, 0.002);
    rel = 0.5;
  } else if (kind === 'guitar') {
    const p = pluck(ctx, 'guitar', f, { secs: 2.5, bright: 0.55, keep: 0.996 });
    play(p.buf, p.rate).connect(g);
    strike(peak * 2.6, 0.9 + low / 50, 0.002);
    rel = 0.12;
  } else if (kind === 'bass') {
    // a bass guitar, an octave down from the key you press, round and thick
    const p = pluck(ctx, 'bass', f / 2, { secs: 2.5, bright: 0.3, keep: 0.997 });
    play(p.buf, p.rate).connect(filt('lowpass', 1800, 0.8)).connect(g);
    strike(peak * 2, 0.9, 0.002);
    rel = 0.1;
  } else if (kind === 'trumpet') {
    // a buzzy horn: the brightness rises as the note speaks, then a slow vibrato
    const lp = filt('lowpass', f * 1.5, 2);
    lp.frequency.setValueAtTime(f * 1.5, t);
    lp.frequency.linearRampToValueAtTime(Math.min(12000, f * (4 + 6 * vel)), t + 0.06);
    lp.frequency.setTargetAtTime(Math.min(9000, f * (3 + 3 * vel)), t + 0.08, 0.3);
    const o = osc('sawtooth', f);
    vibrato(o, 5.5, 14, 0.2);
    o.connect(lp).connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 0.7, t + 0.035);
    g.gain.setTargetAtTime(peak * 0.55, t + 0.04, 0.15);
    rel = 0.09;
  } else if (kind === 'sax') {
    // a reed: reedy and a bit rough, warm in the middle
    const o = osc('sawtooth', f);
    const o2 = osc('square', f, 5);
    const lp = filt('lowpass', Math.min(8000, f * (3 + 4 * vel)), 1.5);
    const body = filt('peaking', 1400, 1.2);
    body.gain.value = 8;
    o.connect(lp);
    o2.connect(gain(0.4)).connect(lp);
    lp.connect(body).connect(g);
    const breath = gain(0.03);
    noise().connect(filt('bandpass', 2500, 1)).connect(breath).connect(g);
    vibrato([o, o2], 5, 18, 0.3);
    hold(peak * 0.55, 0.04);
    rel = 0.08;
  } else if (kind === 'flute') {
    // a pure tone with breath around it
    const o = osc('triangle', f);
    osc('sine', f * 2).connect(gain(0.12)).connect(g);
    o.connect(g);
    const bg = gain(0);
    bg.gain.setValueAtTime(0.16, t);
    bg.gain.setTargetAtTime(0.04, t + 0.05, 0.1);
    noise().connect(filt('bandpass', Math.min(9000, f * 2), 2)).connect(bg).connect(g);
    vibrato(o, 5, 12, 0.35);
    hold(peak * 0.8, 0.07);
    rel = 0.1;
  } else if (kind === 'ocarina') {
    // clay: almost nothing but the note itself, a puff of breath as it's tongued, and a slow warm wobble
    const o = osc('sine', f);
    osc('sine', f * 2).connect(gain(0.05)).connect(g);
    osc('sine', f * 3).connect(gain(0.025)).connect(g);
    o.connect(g);
    o.frequency.setValueAtTime(f * 0.965, t);
    o.frequency.setTargetAtTime(f, t, 0.018);
    const bg = gain(0);
    bg.gain.setValueAtTime(0.2, t);
    bg.gain.setTargetAtTime(0.035, t + 0.03, 0.05);
    noise().connect(filt('bandpass', Math.min(9000, f * 1.5), 1.5)).connect(bg).connect(g);
    vibrato(o, 4.6, 10, 0.45);
    hold(peak * 0.8, 0.045);
    rel = 0.09;
  } else if (kind === 'choir') {
    // voices singing "aah": three a little out of step, through the shape of the mouth
    const src = gain(1);
    const os = [-12, 0, 11].map((d) => osc('sawtooth', f, d));
    for (const o of os) o.connect(src);
    vibrato(os, 5.3, 15, 0.3);
    for (const [fc, q, a] of [[800, 6, 1], [1150, 7, 0.6], [2900, 9, 0.25]]) src.connect(filt('bandpass', fc, q)).connect(gain(a)).connect(g);
    hold(peak * 1.6, 0.25);
    rel = 0.5;
  } else if (kind === 'synth') {
    const lp = filt('lowpass', Math.min(14000, f * 8), 4);
    lp.frequency.setTargetAtTime(Math.min(8000, f * 3), t, 0.25);
    osc('sawtooth', f, -6).connect(lp);
    osc('square', f, 6).connect(lp);
    lp.connect(g);
    hold(peak * 0.45, 0.008);
    rel = 0.15;
  } else if (kind === 'pad') {
    // a slow, wide cloud that opens up as you hold it
    const lp = filt('lowpass', f * 1.5, 1);
    lp.frequency.setTargetAtTime(Math.min(6000, f * 6), t, 1.2);
    for (const d of [-14, -5, 5, 14]) osc('sawtooth', f, d).connect(lp);
    osc('sine', f / 2).connect(gain(0.5)).connect(lp);
    lp.connect(g);
    hold(peak * 0.5, 0.6);
    rel = 1.2;
  } else if (kind === 'chip') {
    osc('square', f).connect(g);
    g.gain.setValueAtTime(peak * 0.35, t);
    rel = 0.03;
  } else if (kind === 'theremin') {
    // the spooky one: slides into the note and wavers
    const o = osc('sine', f);
    o.detune.setValueAtTime(-60, t);
    o.detune.linearRampToValueAtTime(0, t + 0.12);
    osc('sine', f * 2).connect(gain(0.08)).connect(g);
    vibrato(o, 6.2, 28, 0.1);
    o.connect(g);
    hold(peak * 0.8, 0.1);
    rel = 0.25;
  } else if (kind === 'fart') {
    const fb = fartBuffer(ctx, into(f, 55, 130), vel);
    oneShot = fb.duration;
    play(fb).connect(g);
    g.gain.setValueAtTime(peak * 2.4, t);
    rel = 0.12;
  } else if (kind === 'cat') {
    // "mmmee-ooow", in a cat's voice (high, whichever key): the mouth opens from mm to ee to ow
    const fc = into(f, 430, 860);
    const o = osc('sawtooth', fc);
    o.frequency.setValueAtTime(fc * 0.9, t);
    o.frequency.linearRampToValueAtTime(fc * 1.15, t + 0.22);
    o.frequency.linearRampToValueAtTime(fc * 1.05, t + 0.4);
    o.frequency.linearRampToValueAtTime(fc * 0.78, t + 0.75);
    vibrato(o, 7, 25, 0.15);
    const src = gain(1);
    o.connect(src);
    noise().connect(filt('highpass', 3000)).connect(gain(0.08)).connect(src); // a bit of breath
    const track = (pts, q, a) => {
      const fl = filt('bandpass', pts[0][1], q);
      for (const [at, v] of pts.slice(1)) fl.frequency.linearRampToValueAtTime(v, t + at);
      src.connect(fl).connect(gain(a)).connect(g);
    };
    track([[0, 350], [0.08, 450], [0.25, 800], [0.45, 1100], [0.75, 650]], 7, 1); // the jaw: closed (m), open (ow)
    track([[0, 1800], [0.08, 2600], [0.25, 2400], [0.45, 1700], [0.75, 1000]], 9, 0.75); // the tongue: ee to ow
    track([[0, 3400], [0.75, 3000]], 10, 0.3);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 0.9, t + 0.05); // mm: quiet
    g.gain.linearRampToValueAtTime(peak * 3.6, t + 0.2);
    g.gain.setTargetAtTime(peak * 3, t + 0.2, 0.2);
    g.gain.setTargetAtTime(0, t + 0.6, 0.08);
    rel = 0.1;
    oneShot = 0.9;
  } else if (kind === 'dog') {
    // "woof": a short bark, dropping in pitch, the mouth snapping open
    const fd = into(f, 160, 330);
    const o = osc('sawtooth', fd * 1.2);
    o.frequency.exponentialRampToValueAtTime(fd * 0.8, t + 0.18);
    const src = gain(1);
    o.connect(src);
    noise().connect(gain(0.35)).connect(src); // the rough edge
    for (const [a, b, q, amp] of [[300, 700, 4, 1], [900, 1300, 5, 0.6], [2500, 2600, 6, 0.2]]) {
      const fl = filt('bandpass', a, q);
      fl.frequency.linearRampToValueAtTime(b, t + 0.05);
      src.connect(fl).connect(gain(amp)).connect(g);
    }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 6.5, t + 0.012);
    g.gain.setTargetAtTime(0, t + 0.08, 0.06);
    rel = 0.06;
    oneShot = 0.45;
  } else if (kind === 'duck') {
    // "quack": nasal and rasping, the pitch falling
    const fq = into(f, 280, 560);
    const o = osc('sawtooth', fq * 1.1);
    o.frequency.linearRampToValueAtTime(fq * 0.85, t + 0.2);
    const rasp = gain(0.5);
    const r = osc('square', 70 + Math.random() * 15);
    r.connect(gain(0.5)).connect(rasp.gain);
    o.connect(rasp);
    rasp.connect(filt('bandpass', 1100, 5)).connect(g);
    rasp.connect(filt('bandpass', 2600, 6)).connect(gain(0.6)).connect(g);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak * 7.5, t + 0.015);
    g.gain.setTargetAtTime(0, t + 0.16, 0.05);
    rel = 0.05;
    oneShot = 0.4;
  } else if (kind === 'kazoo') {
    // 4.58: someone humming (a voice that scoops up to the note and wavers a little) into a paper skin that
    // rattles on every push of air: the hum is still in there, with a rasp on top of it
    const o = osc('sawtooth', f);
    o.detune.setValueAtTime(-90, t);
    o.detune.setTargetAtTime(0, t, 0.035);
    vibrato(o, 5.2, 16, 0.25);
    const voice = gain(0);
    for (const [fr, q, a] of [[480, 3, 1], [1000, 4, 0.55], [2500, 6, 0.22]]) o.connect(filt('bandpass', fr, q)).connect(gain(a)).connect(voice);
    o.connect(filt('lowpass', Math.max(500, f * 1.5), 0.7)).connect(gain(0.5)).connect(voice);
    voice.gain.value = 1;
    const skin = ctx.createWaveShaper ? ctx.createWaveShaper() : gain(1); // it only slaps on the push, hardly on the pull (the Quest app: just the hum)
    const c = new Float32Array(2048);
    for (let i = 0; i < c.length; i++) {
      const x = (i / 1023.5 - 1) * 5;
      c[i] = x > 0.35 ? Math.tanh((x - 0.35) * 3) : x * 0.12;
    }
    skin.curve = c;
    skin.oversample = '4x';
    voice.connect(skin);
    const rasp = gain(1); // breath makes each slap a little different
    noise().connect(filt('lowpass', 900, 0.5)).connect(gain(1.4)).connect(rasp.gain);
    skin.connect(rasp);
    for (const [fr, q, a] of [[850, 1.6, 0.8], [2100, 2.2, 0.85], [3600, 2.5, 0.6], [6200, 1.5, 0.22]]) rasp.connect(filt('bandpass', fr, q)).connect(gain(a)).connect(g);
    voice.connect(gain(0.35)).connect(g);
    hold(peak * 0.62, 0.03);
    rel = 0.05;
  } else if (kind === 'boing') {
    // a spring: the note wobbles fast and settles
    const o = osc('sine', f);
    const w = osc('sine', 11);
    const wg = gain(0);
    wg.gain.setValueAtTime(f * 0.35, t);
    wg.gain.setTargetAtTime(0, t, 0.25);
    w.connect(wg).connect(o.frequency);
    o.frequency.setValueAtTime(f * 0.6, t);
    o.frequency.exponentialRampToValueAtTime(f, t + 0.06);
    osc('triangle', f * 2).connect(gain(0.15)).connect(g);
    o.connect(g);
    strike(peak * 0.9, 0.35);
    rel = 0.2;
  } else if (kind === 'bubble') {
    // a bubble popping up through water: a quick rising blip
    const o = osc('sine', f);
    o.frequency.setValueAtTime(f, t);
    o.frequency.exponentialRampToValueAtTime(f * 2.6, t + 0.09);
    o.connect(g);
    strike(peak * 2.2, 0.05, 0.004);
    rel = 0.05;
    oneShot = 0.3;
  } else if (kind === 'laser') {
    // 4.58: how film blasters are made: a hammer on a long steel cable. The high part of the knock runs down
    // the cable faster than the low, so it arrives as a falling "pyew", then again as it bounces back
    play(blasterBuffer(ctx, into(f, 180, 720))).connect(filt('lowpass', 2500 + vel * 12000, 0.7)).connect(g);
    g.gain.setValueAtTime(peak * 0.6, t);
    rel = 0.05;
    oneShot = 0.75;
  }

  let done = false;
  const end = (at, fade) => {
    if (done) return;
    done = true;
    if (at > ctx.currentTime + 0.01 && g.gain.cancelAndHoldAtTime) g.gain.cancelAndHoldAtTime(at); // let go later on: hold what it'll be then
    else {
      g.gain.cancelScheduledValues(at);
      g.gain.setValueAtTime(g.gain.value, at);
    }
    g.gain.setTargetAtTime(0, at, fade / 3);
    for (const s of srcs) s.stop(at + fade + 0.05);
    setTimeout(() => g.disconnect(), (Math.max(0, at - ctx.currentTime) + fade + 0.3) * 1000);
  };
  if (oneShot) setTimeout(() => end(ctx.currentTime, 0.05), (t - ctx.currentTime + oneShot) * 1000 + 50);
  return { release: (at) => (oneShot ? null : end(at, rel)), stop: (at, fade = 0.03) => end(at, fade) };
}
