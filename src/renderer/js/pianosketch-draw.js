/**
 * The drawing behind the piano's wait card (pianosketch.js): an audio-analysis instrument listening to the song.
 *   the hero     the spectrum, its last few seconds receding behind it; strong tones get locked and read out
 *   the lanes    the sound pulled apart: voice, guitar, bass
 *   the column   which notes are sounding (the ring), the chord, key, tempo and a feed of what was found
 *   the bottom   the whole song, filling in as it's listened to
 * It runs real FFTs on the song's own audio (audio url), read faster than real time. Until that arrives, or if
 * it never does, a stand-in sound is made from the charted notes and analysed the very same way.
 * Runs in a worker (workers/piano-sketch-worker.js), or on the page where that isn't possible.
 */
const BG = '#040711';
const CYAN = '#4fdcff';
const VIOLET = '#9d7bff';
const GREEN = '#5fe08a';
const GOLD = '#ffc446';
const DIM = '#7f8cb8';
const WHITE = '#eaf0ff';
const MONO = 'ui-monospace, "Cascadia Mono", Consolas, monospace';
const PCS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];
const F_LO = 40;
const F_HI = 6000;
const N = 220; // points along the spectrum
const K = 28; // older spectra kept behind the front one
const EVERY = 0.085; // real seconds between them
const WAVE = 260; // points along each lane
const SIZE = 8192; // the longest window analysed

const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
const ease = (dt, tau) => 1 - Math.exp(-dt / tau);
const smooth = (v) => {
  const x = clamp(v, 0, 1);
  return x * x * (3 - 2 * x);
};
const hash = (n) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
const across = (f) => Math.log(f / F_LO) / Math.log(F_HI / F_LO); // 0..1 along the axis
const noteOf = (f) => {
  const m = Math.round(69 + 12 * Math.log2(f / 440));
  return `${PCS[((m % 12) + 12) % 12]}${Math.floor(m / 12) - 1}`;
};
const clock = (t) => `${Math.floor(t / 60)}:${(t % 60).toFixed(1).padStart(4, '0')}`;
/** The first row (of `step` numbers, sorted by its first) at or after time t. */
function lower(a, step, t) {
  let lo = 0;
  let hi = a.length / step;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (a[mid * step] < t) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}
function layer(w, h) {
  if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** An FFT of one size: windowed samples in, magnitudes out. */
function makeFft(n) {
  const re = new Float32Array(n);
  const im = new Float32Array(n);
  const mag = new Float32Array(n / 2);
  const win = new Float32Array(n);
  const cos = new Float32Array(n / 2);
  const sin = new Float32Array(n / 2);
  const rev = new Uint16Array(n);
  const bits = Math.log2(n);
  for (let i = 0; i < n; i++) {
    win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (n - 1));
    let r = 0;
    for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b);
    rev[i] = r;
  }
  for (let i = 0; i < n / 2; i++) (cos[i] = Math.cos((2 * Math.PI * i) / n)), (sin[i] = -Math.sin((2 * Math.PI * i) / n));
  function run(samples, from) {
    for (let i = 0; i < n; i++) {
      re[rev[i]] = samples[from + i] * win[i];
      im[i] = 0;
    }
    for (let size = 2; size <= n; size *= 2) {
      const half = size / 2;
      const step = n / size;
      for (let s = 0; s < n; s += size) {
        for (let j = 0; j < half; j++) {
          const a = s + j;
          const b = a + half;
          const tr = re[b] * cos[j * step] - im[b] * sin[j * step];
          const ti = re[b] * sin[j * step] + im[b] * cos[j * step];
          re[b] = re[a] - tr;
          im[b] = im[a] - ti;
          re[a] += tr;
          im[a] += ti;
        }
      }
    }
    for (let i = 0; i < n / 2; i++) mag[i] = Math.hypot(re[i], im[i]) * (4 / n);
    return mag;
  }
  return { n, run };
}

export function createRenderer(canvas, post = () => {}) {
  const ctx = canvas.getContext('2d', { alpha: false });
  let W = 0;
  let H = 0;
  let dpr = 1;
  let u = 1; // one design pixel
  let G = null; // the layout
  let bg = null;
  let tl = null; // the song along the bottom, drawn once per column
  let tg = null;
  let hue = null; // the colour of each frequency
  let calm = false;
  let raf = 0;
  let last = 0;
  let token = 0; // which audio fetch is current
  let abort = null;
  const fftA = makeFft(4096);
  const fftB = makeFft(SIZE);
  const sound = new Float32Array(SIZE); // the window being analysed, newest sample last
  const glow = { [CYAN]: sprite(CYAN), [VIOLET]: sprite(VIOLET), [GREEN]: sprite(GREEN), [GOLD]: sprite(GOLD) };

  function sprite(col) {
    const c = layer(64, 64);
    const g = c.getContext('2d');
    const gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    gr.addColorStop(0, col);
    gr.addColorStop(0.25, `${col}70`);
    gr.addColorStop(1, `${col}00`);
    g.fillStyle = gr;
    g.fillRect(0, 0, 64, 64);
    return c;
  }
  // three sizes, one family each for words and numbers
  const small = () => Math.max(9, 10.5 * u);
  const mid = () => Math.max(11, 13.5 * u);
  const big = () => Math.max(17, 28 * u);
  const sans = (size, weight = 600) => `${weight} ${size.toFixed(1)}px Archivo, "Segoe UI", system-ui, sans-serif`;
  const mono = (size) => `500 ${size.toFixed(1)}px ${MONO}`;

  // ------------------------------------------------------------ state
  let D;
  let S;
  const level = new Float32Array(N); // the front spectrum, smoothed
  const target = new Float32Array(N);
  const past = new Float32Array(K * N);
  const pastPeak = new Int16Array(K * 3);
  const pastVoice = new Float32Array(K);
  const chroma = new Float32Array(12);
  const heard = new Float32Array(12); // chroma added up over the song, for the key
  const lane = [new Float32Array(WAVE), new Float32Array(WAVE), new Float32Array(WAVE)]; // voice, guitar, bass
  const xs = new Float32Array(N);
  const ys = new Float32Array(N);

  function reset() {
    drop();
    D = {
      band: [new Float32Array(0), new Float32Array(0), new Float32Array(0)], // [t, end, midi]
      notes: new Float32Array(0), // [t, d, midi, hand, from]
      chords: new Float32Array(0), // [t, d, root, mask]
      names: [],
      bars: new Float32Array(0),
      key: '',
      given: 0,
      pcm: null,
      sung: [], // [from, to, midi]
      hasAudio: false,
    };
    S = {
      age: 0,
      now: 0,
      pass: 0,
      stage: 'read',
      mix: 0, // 0 stand-in sound, 1 the real song
      top: -20, // the loudest level lately (dB)
      acc: 0,
      head: 0, // the newest row of `past`
      rows: 0,
      tracks: [], // tones being followed
      found: 0,
      feed: [],
      fed: 0,
      chord: '',
      chordSure: 0,
      chords: 0,
      pending: '',
      wait: 0,
      key: '',
      keySure: 0,
      keyWait: 0,
      bpm: 0,
      pulse: 0,
      env: [], // loudness every 40 ms of song, for the tempo
      envAt: 0,
      col: -1,
      wave: 0,
      scrolled: 0, // lane points gone by
      written: 0,
      seen: 0,
      fin: -1,
      finSaid: false,
    };
    level.fill(0);
    past.fill(0);
    pastPeak.fill(-1);
    pastVoice.fill(0);
    chroma.fill(0);
    heard.fill(0);
    lane.forEach((a) => a.fill(0));
    if (tg) tg.clearRect(0, 0, W, H);
  }
  function drop() {
    token++;
    if (abort) abort.abort();
    abort = null;
    if (D) D.pcm = null;
  }

  // ------------------------------------------------------------ the song's audio
  async function load(url) {
    drop();
    const mine = token;
    abort = typeof AbortController !== 'undefined' ? new AbortController() : null;
    try {
      const res = await fetch(url, { signal: abort?.signal });
      if (!res.ok) throw new Error(`status ${res.status}`);
      const buf = await res.arrayBuffer();
      if (mine !== token || S.fin >= 0) return;
      D.pcm = wav(buf);
      D.hasAudio = true;
      post({ type: 'audio', ok: true, seconds: D.pcm.seconds });
    } catch (e) {
      if (mine === token) post({ type: 'audio', ok: false, message: String(e && e.message) });
    }
  }
  /** A 16-bit PCM WAV, mono or stereo: walk the chunks to the sound. */
  function wav(buf) {
    const v = new DataView(buf);
    const tag = (at) => String.fromCharCode(v.getUint8(at), v.getUint8(at + 1), v.getUint8(at + 2), v.getUint8(at + 3));
    if (buf.byteLength < 44 || tag(0) !== 'RIFF' || tag(8) !== 'WAVE') throw new Error('not a WAV');
    let channels = 0;
    let rate = 0;
    for (let at = 12; at + 8 <= buf.byteLength; ) {
      const id = tag(at);
      const size = v.getUint32(at + 4, true);
      if (id === 'fmt ') {
        const format = v.getUint16(at + 8, true);
        channels = v.getUint16(at + 10, true);
        rate = v.getUint32(at + 12, true);
        if ((format !== 1 && format !== 0xfffe) || v.getUint16(at + 22, true) !== 16) throw new Error('not 16-bit');
      } else if (id === 'data' && channels) {
        const start = at + 8;
        const count = Math.floor(Math.min(size, buf.byteLength - start) / 2);
        const data = start % 2 ? new Int16Array(buf.slice(start, start + count * 2)) : new Int16Array(buf, start, count);
        const frames = Math.floor(count / channels);
        return { data, channels, rate, frames, seconds: frames / rate };
      }
      at += 8 + size + (size % 2);
    }
    throw new Error('no sound in it');
  }
  const rate = () => (D.pcm ? D.pcm.rate : 44100);

  function duration() {
    if (D.pcm) return D.pcm.seconds;
    let len = D.given;
    for (const a of D.band) if (a.length) len = Math.max(len, a[a.length - 2]);
    const n = D.notes.length;
    if (n) len = Math.max(len, D.notes[n - 5] + D.notes[n - 4]);
    return len || 180;
  }
  function voiceAt(t) {
    const p = t / duration();
    for (const s of D.sung) {
      if (p < s.from || p >= s.to) continue;
      const m = s.midi[Math.floor(((p - s.from) / (s.to - s.from)) * s.midi.length)];
      return m > 0 ? hz(m) : 0;
    }
    return 0;
  }

  // ------------------------------------------------------------ the sound at one moment
  /** A tone added to the window: cheap (each sample from the two before it). */
  function tone(f, amp, phase) {
    const w = (2 * Math.PI * f) / 44100;
    const c = 2 * Math.cos(w);
    let a = Math.sin(phase - w) * amp;
    let b = Math.sin(phase - 2 * w) * amp;
    for (let i = 0; i < SIZE; i++) {
      const s = c * a - b;
      sound[i] += s;
      b = a;
      a = s;
    }
  }
  function note(t, end, midi, loud) {
    const age = S.now - t;
    if (age < 0 || S.now > end + 0.25) return;
    const amp = loud * Math.exp(-age * 1.4) * (S.now > end ? 1 - (S.now - end) * 4 : 1);
    const f = hz(midi);
    for (let h = 1; h <= 6 && f * h < 9000; h++) tone(f * h, amp / (h * h * 0.4 + 0.6), f * h * S.now * 6.283);
  }
  /** Made from the charted notes (and drums-like noise on the beats), while there's no real audio. */
  function standIn() {
    for (let i = 0; i < SIZE; i++) sound[i] = (Math.random() - 0.5) * 0.004;
    let voices = 0;
    D.band.forEach((a, li) => {
      for (let i = lower(a, 3, S.now - 4); i < a.length / 3 && a[i * 3] <= S.now && voices < 14; i++) {
        if (S.now <= a[i * 3 + 1] + 0.25) (voices++, note(a[i * 3], a[i * 3 + 1], a[i * 3 + 2], li === 1 ? 0.3 : 0.14));
      }
    });
    if (!voices) {
      for (let i = lower(D.notes, 5, S.now - 4); i < D.notes.length / 5 && D.notes[i * 5] <= S.now && voices < 12; i++) {
        (voices++, note(D.notes[i * 5], D.notes[i * 5] + D.notes[i * 5 + 1], D.notes[i * 5 + 2], 0.16));
      }
    }
    const sing = voiceAt(S.now);
    S.idle = !voices && !sing;
    if (sing) (tone(sing, 0.2, sing * S.now * 6.283), tone(sing * 2, 0.07, 0), tone(sing * 3, 0.04, 1));
    const beat = D.bars.length > 2 ? (D.bars[1] - D.bars[0]) / 4 : 0.5;
    const since = ((S.now % beat) + beat) % beat;
    if (voices) {
      const hit = Math.exp(-since * 14);
      tone(58, 0.35 * hit, 0);
      for (let i = 0; i < SIZE; i++) sound[i] += (Math.random() - 0.5) * 0.06 * hit;
    } else {
      // waking up: a soft tone sweeping up the range
      tone(70 * 2 ** ((S.age * 0.9) % 6), 0.02 + 0.03 * Math.min(1, S.age), 0);
    }
  }
  function listen(dt) {
    if (D.pcm) S.mix = Math.min(1, S.mix + dt / 0.8);
    else S.mix = 0;
    if (S.mix < 1) standIn();
    else sound.fill(0), (S.idle = false);
    if (!D.pcm) return;
    const { data, channels, frames, rate: sr } = D.pcm;
    const end = clamp(Math.floor(S.now * sr), 0, frames);
    const k = S.mix / (32768 * channels);
    for (let i = 0; i < SIZE; i++) {
      const j = end - SIZE + i;
      let v = 0;
      if (j >= 0) for (let c = 0; c < channels; c++) v += data[j * channels + c];
      sound[i] = sound[i] * (1 - S.mix) + v * k;
    }
  }

  // ------------------------------------------------------------ analysis
  function analyse(dt) {
    listen(dt);
    const fft = S.pass ? fftB : fftA;
    const mag = fft.run(sound, SIZE - fft.n);
    const per = rate() / fft.n; // Hz per bin
    let loud = -90;
    for (let i = 0; i < N; i++) {
      const f0 = F_LO * (F_HI / F_LO) ** ((i - 0.5) / (N - 1));
      const f1 = F_LO * (F_HI / F_LO) ** ((i + 0.5) / (N - 1));
      const a = f0 / per;
      const b = f1 / per;
      let m = 0;
      if (b - a < 1) {
        const c = (a + b) / 2;
        const j = Math.floor(c);
        m = mag[j] + (mag[j + 1] - mag[j]) * (c - j);
      } else for (let j = Math.floor(a); j <= b && j < mag.length; j++) if (mag[j] > m) m = mag[j];
      // highs carry less energy: tilt them up so the whole range reads
      const db = 20 * Math.log10(m + 1e-6) + 2.6 * Math.log2(f0 / 250);
      target[i] = db;
      if (db > loud) loud = db;
    }
    S.top = Math.max(loud, S.top - dt * 7, -34);
    for (let i = 0; i < N; i++) {
      const v = clamp((target[i] - S.top + 50) / 50, 0, 1) ** 1.6;
      const side = i > 0 && i < N - 1 ? (target[i - 1] + target[i + 1]) / 2 : target[i];
      const soft = (v + clamp((side - S.top + 50) / 50, 0, 1) ** 1.6) / 2;
      level[i] += (soft - level[i]) * ease(dt, soft > level[i] ? 0.045 : 0.2);
    }
    if (D.pcm) S.idle = false;
    if (S.idle) return;
    peaks(mag, per, dt);
    notesNow(mag, per, dt);
  }

  /** The strongest tones, followed from frame to frame so their read-outs hold still. */
  function peaks(mag, per, dt) {
    const found = [];
    const from = Math.ceil(50 / per);
    const to = Math.min(mag.length - 2, Math.floor(2600 / per));
    const floor = 10 ** ((S.top - 34) / 20);
    for (let j = from; j < to; j++) {
      const m = mag[j];
      if (m < floor || m <= mag[j - 1] || m < mag[j + 1]) continue;
      const a = Math.log(mag[j - 1] + 1e-9);
      const b = Math.log(m + 1e-9);
      const c = Math.log(mag[j + 1] + 1e-9);
      const off = clamp((0.5 * (a - c)) / (a - 2 * b + c || 1), -0.5, 0.5);
      const around = (mag[Math.max(0, j - 6)] + mag[Math.min(mag.length - 1, j + 6)]) / 2;
      found.push({ f: (j + off) * per, db: 20 * Math.log10(m), sure: clamp(1 - around / m, 0, 0.99), m });
    }
    found.sort((a, b) => b.m - a.m);
    found.length = Math.min(found.length, 10);
    for (const t of S.tracks) t.hit = false;
    for (const p of found) {
      let t = S.tracks.find((x) => !x.hit && Math.abs(Math.log2(x.f / p.f)) < 0.045);
      if (!t) {
        if (S.tracks.length > 18) continue;
        t = { f: p.f, db: p.db, sure: p.sure, age: 0, gone: 0, shown: 0, slot: 0, hit: false };
        S.tracks.push(t);
      }
      t.hit = true;
      t.gone = 0;
      const k = ease(dt, 0.12);
      t.f += (p.f - t.f) * k;
      t.db += (p.db - t.db) * k;
      t.sure += (p.sure - t.sure) * k;
    }
    for (const t of S.tracks) {
      if (t.hit) t.age += dt;
      else t.gone += dt;
      if (!t.logged && t.age > 0.14) {
        t.logged = true;
        S.found++;
        if (S.age - S.fed > 0.11) {
          S.fed = S.age;
          S.feed.unshift({ at: clock(S.now), note: noteOf(t.f), f: t.f.toFixed(1), db: Math.round(t.db), born: S.age });
          if (S.feed.length > 16) S.feed.pop();
        }
      }
    }
    S.tracks = S.tracks.filter((t) => t.gone < (t.until > S.age ? 0.8 : 0.3));
  }

  /** Which notes are sounding, and from them the chord and the key. */
  function notesNow(mag, per, dt) {
    const now = new Float32Array(12);
    for (let j = Math.ceil(55 / per); j < 1800 / per; j++) {
      const m = mag[j];
      if (m > mag[j - 1] && m >= mag[j + 1]) now[((Math.round(69 + 12 * Math.log2((j * per) / 440)) % 12) + 12) % 12] += m * m;
    }
    let max = 1e-9;
    for (let i = 0; i < 12; i++) max = Math.max(max, now[i]);
    for (let i = 0; i < 12; i++) {
      const v = Math.sqrt(now[i] / max);
      chroma[i] += (v - chroma[i]) * ease(dt, v > chroma[i] ? 0.08 : 0.25);
      heard[i] += v * dt;
    }
    const fit = (mask) => {
      let dot = 0;
      let size = 0;
      let n = 0;
      for (let i = 0; i < 12; i++) {
        size += chroma[i] * chroma[i];
        if (mask & (1 << i)) (dot += chroma[i]), n++;
      }
      return dot / Math.sqrt(size * n || 1);
    };
    let name = '';
    let sure = 0;
    if (D.chords.length) {
      const i = Math.max(0, lower(D.chords, 4, S.now + 0.01) - 1);
      name = D.names[i] || '';
      sure = fit(D.chords[i * 4 + 3]);
    } else {
      for (let r = 0; r < 12; r++) {
        for (const minor of [0, 1]) {
          const v = fit((1 << r) | (1 << ((r + (minor ? 3 : 4)) % 12)) | (1 << ((r + 7) % 12)));
          if (v > sure) (sure = v), (name = PCS[r] + (minor ? 'm' : ''));
        }
      }
    }
    // a new chord has to hold for a moment before it's believed
    if (name !== S.pending) (S.pending = name), (S.wait = 0);
    else S.wait += dt;
    if (name !== S.chord && (S.wait > 0.12 || D.chords.length)) (S.chord = name), S.chords++;
    S.chordSure += (clamp(sure, 0, 0.99) - S.chordSure) * ease(dt, 0.2);
    S.keyWait -= dt;
    if (S.keyWait <= 0 && S.age > 1) {
      S.keyWait = 0.5;
      let best = -2;
      let mean = 0;
      for (let i = 0; i < 12; i++) mean += heard[i] / 12;
      for (let r = 0; r < 12; r++) {
        for (const [shape, word] of [[MAJOR, 'major'], [MINOR, 'minor']]) {
          let ab = 0;
          let aa = 0;
          let bb = 0;
          const sm = shape.reduce((a, b) => a + b) / 12;
          for (let i = 0; i < 12; i++) {
            const a = heard[(i + r) % 12] - mean;
            const b = shape[i] - sm;
            ab += a * b;
            aa += a * a;
            bb += b * b;
          }
          const c = ab / Math.sqrt(aa * bb || 1);
          if (c > best) (best = c), (S.key = `${PCS[r]} ${word}`);
        }
      }
      S.keySure = clamp(best, 0, 0.99);
    }
  }

  /** The three lanes: how loud each part of the sound is right now. */
  const bands = [0, 0, 0];
  function separate(dt) {
    const sr = rate();
    const sing = voiceAt(S.now) || 1400;
    const pass = (f, q) => {
      // a band-pass over the newest samples
      const w = (2 * Math.PI * f) / sr;
      const al = Math.sin(w) / (2 * q);
      const a0 = 1 + al;
      const b0 = al / a0;
      const a1 = (-2 * Math.cos(w)) / a0;
      const a2 = (1 - al) / a0;
      let x1 = 0;
      let x2 = 0;
      let y1 = 0;
      let y2 = 0;
      let sum = 0;
      for (let i = SIZE - 2048; i < SIZE; i++) {
        const x = sound[i];
        const y = b0 * (x - x2) - a1 * y1 - a2 * y2;
        x2 = x1;
        x1 = x;
        y2 = y1;
        y1 = y;
        sum += y * y;
      }
      return Math.sqrt(sum / 2048);
    };
    const raw = [pass(sing, 2.2), pass(420, 1.1), pass(80, 0.9)];
    S.ref = Math.max(0.02, (S.ref || 0.05) * Math.exp(-dt / 6), ...raw);
    for (let i = 0; i < 3; i++) {
      const v = clamp(raw[i] / S.ref, 0, 1) ** 0.8;
      bands[i] += (v - bands[i]) * ease(dt, v > bands[i] ? 0.03 : 0.14);
    }
    // scroll the lanes at a steady pace
    S.wave += dt * 75;
    while (S.wave >= 1) {
      S.wave -= 1;
      S.scrolled++;
      lane.forEach((a, i) => {
        a.copyWithin(0, 1);
        a[WAVE - 1] = bands[i];
      });
    }
  }

  /** Loudness along the song, for the tempo; and the bottom strip's next column. */
  function along(was) {
    const all = Math.sqrt(bands[0] ** 2 + bands[1] ** 2 + bands[2] ** 2) / 1.6;
    let onset = 0;
    if (D.pcm) {
      const { data, channels, rate: sr, frames } = D.pcm;
      const step = Math.round(sr * 0.02);
      for (let n = 0; S.envAt + 0.02 <= S.now && n < 40; n++, S.envAt += 0.02) {
        const a = Math.floor(S.envAt * sr);
        let sum = 0;
        for (let j = a; j < a + step && j < frames; j += 4) sum += Math.abs(data[j * channels]);
        const prev = S.env.length ? S.env[S.env.length - 1].v : 0;
        const v = sum / (step / 4) / 32768;
        const rise = Math.max(0, v - prev);
        S.env.push({ v, rise });
        if (rise > (S.rise || 0) * 2.2 && rise > 0.015) onset = 1;
        S.rise = (S.rise || rise) * 0.97 + rise * 0.03;
      }
      if (S.env.length > 800) S.env.splice(0, S.env.length - 800);
      S.bpmWait = (S.bpmWait || 0) + (S.now - was);
      if (S.bpmWait > 3 && S.env.length > 300) {
        S.bpmWait = 0;
        tempo();
      }
    } else S.envAt = S.now;
    if (D.bars.length > 2) {
      const i = lower(D.bars, 1, S.now) - 1;
      const bar = i >= 0 && i + 1 < D.bars.length ? D.bars[i + 1] - D.bars[i] : D.bars[1] - D.bars[0];
      S.bpm = Math.round(240 / bar);
      const beat = bar / 4;
      const from = D.bars[Math.max(0, i)];
      if (Math.floor((S.now - from) / beat) !== Math.floor((was - from) / beat)) onset = 1;
    }
    S.pulse = Math.max(onset, S.pulse * 0.88);
    if (!tg || S.pass) return;
    const col = Math.floor((S.now / duration()) * G.cols);
    const who = bands[2] > bands[1] && bands[2] > bands[0] ? GREEN : bands[0] > bands[1] ? CYAN : VIOLET;
    for (let c = Math.max(S.col + 1, col - 12, 0); c <= col && c < G.cols; c++) {
      const h = Math.max(2, clamp(all, 0, 1) * (G.tlH - 6) * (0.8 + 0.2 * hash(c)));
      tg.fillStyle = who;
      tg.fillRect(G.x0 + c * G.colStep, (G.tlH - h) / 2, Math.max(1, G.colStep - 1), h);
    }
    S.col = Math.max(S.col, col);
  }
  function tempo() {
    const e = S.env;
    let best = 0;
    let lag = 0;
    for (let l = 17; l <= 50; l++) {
      // 0.34 to 1 s between beats (176 to 60 a minute)
      let sum = 0;
      for (let i = l; i < e.length; i++) sum += e[i].rise * e[i - l].rise;
      const weighted = sum * (1 - Math.abs(Math.log2(l / 25)) * 0.25);
      if (weighted > best) (best = weighted), (lag = l);
    }
    if (lag) S.bpm = Math.round(3000 / lag);
  }

  // ------------------------------------------------------------ layout
  function resize(w, h, ratio) {
    if (!(w > 40 && h > 40)) return;
    W = w;
    H = h;
    dpr = Math.min(2, ratio || 1);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    u = clamp(Math.min(W / 1150, H / 580), 0.7, 1.4);
    const pad = Math.round(16 * u);
    const colW = Math.round(clamp(W * 0.235, 170, 290));
    const tlH = Math.round(clamp(H * 0.075, 22, 44));
    const laneH = Math.round(clamp(H * 0.072, 17, 42));
    const x0 = pad;
    const x1 = W - colW - pad;
    const top = Math.round(Math.max(26, 34 * u));
    const tlY = H - tlH - Math.round(pad * 0.6);
    const lanesY = tlY - laneH * 3 - Math.round(pad * 0.7);
    const front = lanesY - Math.round(Math.max(22, 26 * u));
    const hh = front - top;
    const R = Math.min(colW * 0.31, (tlY - pad) * 0.19);
    const label = Math.round(Math.max(44, 52 * u));
    const colStep = 4;
    G = { pad, colW, tlH, laneH, x0, x1, top, tlY, lanesY, front, hh, amp: hh * 0.6, depth: hh * 0.47, cx: (x0 + x1) / 2, R, rx: W - colW / 2, ry: pad + R * 1.34, label, colStep, cols: Math.floor((W - pad * 2) / colStep) };
    hue = ctx.createLinearGradient(x0, 0, x1, 0);
    for (const [f, c] of [[40, GREEN], [150, GREEN], [330, VIOLET], [800, VIOLET], [1600, CYAN], [6000, '#b8f2ff']]) hue.addColorStop(across(f), c);
    tl = layer(canvas.width, Math.round(tlH * dpr));
    tg = tl.getContext('2d');
    tg.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (S) S.col = -1;
    bakeBg();
    if (!raf) draw();
  }
  const fx = (f) => G.x0 + across(f) * (G.x1 - G.x0);

  function bakeBg() {
    bg = layer(canvas.width, canvas.height);
    const g = bg.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = BG;
    g.fillRect(0, 0, W, H);
    g.globalAlpha = 0.16;
    g.drawImage(glow[VIOLET], G.cx - (G.x1 - G.x0) * 0.6, G.front - G.hh, (G.x1 - G.x0) * 1.2, G.hh * 1.6);
    g.globalAlpha = 0.1;
    g.drawImage(glow[CYAN], G.rx - G.R * 2.6, G.ry - G.R * 2.6, G.R * 5.2, G.R * 5.2);
    g.globalAlpha = 1;
    const line = (x0, y0, x1, y1, col) => {
      g.strokeStyle = col;
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(x0, y0);
      g.lineTo(x1, y1);
      g.stroke();
    };
    // the frequency axis, running back into the depth
    g.font = mono(small());
    g.textAlign = 'center';
    for (const f of [50, 100, 200, 500, 1000, 2000, 5000]) {
      const x = fx(f);
      line(x, G.front, G.cx + (x - G.cx) * 0.66, G.front - G.depth, '#8fa4ff17');
      line(x, G.front, x, G.front + 4, '#8fa4ff66');
      g.fillStyle = DIM;
      g.fillText(f < 1000 ? String(f) : `${f / 1000}k`, x, G.front + 4 + small());
    }
    g.textAlign = 'right';
    g.fillText('Hz', G.x1, G.front + 4 + small());
    line(G.x0, G.front + 0.5, G.x1, G.front + 0.5, '#8fa4ff33');
    // dividers
    const colX = Math.round(W - G.colW) + 0.5;
    line(colX, G.pad, colX, G.tlY - G.pad * 0.6, '#8fa4ff24');
    line(G.pad, G.tlY - Math.round(G.pad * 0.35) + 0.5, W - G.pad, G.tlY - Math.round(G.pad * 0.35) + 0.5, '#8fa4ff24');
    // lane names
    g.textAlign = 'left';
    g.font = sans(small(), 700);
    [['Voice', CYAN], ['Guitar', VIOLET], ['Bass', GREEN]].forEach(([name, col], i) => {
      const y = G.lanesY + i * G.laneH + G.laneH / 2;
      g.fillStyle = col;
      g.fillText(name, G.x0, y + small() * 0.36);
      line(G.x0 + G.label, Math.round(y) + 0.5, G.x1, Math.round(y) + 0.5, `${col}30`);
    });
    // the ring's note names
    g.textAlign = 'center';
    g.fillStyle = DIM;
    g.font = sans(small(), 600);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 - Math.PI / 2;
      g.fillText(PCS[i], G.rx + Math.cos(a) * G.R * 1.2, G.ry + Math.sin(a) * G.R * 1.2 + small() * 0.36);
    }
    g.strokeStyle = '#8fa4ff2b';
    g.beginPath();
    g.arc(G.rx, G.ry, G.R * 0.58, 0, Math.PI * 2);
    g.stroke();
  }

  // ------------------------------------------------------------ messages in
  function message(m) {
    if (m.type === 'size') resize(m.w, m.h, m.dpr);
    else if (m.type === 'calm') calm = m.calm;
    else if (m.type === 'run') run(m.on);
    else if (m.type === 'reset') {
      reset();
      if (!raf) draw();
    } else if (m.type === 'audio') load(m.url);
    else if (m.type === 'stage') S.stage = m.stage;
    else if (m.type === 'band') {
      D.band = m.lists;
      D.given = m.seconds;
      skipIntro();
    } else if (m.type === 'draft') part(m);
    else if (m.type === 'sung') D.sung.push({ from: m.from, to: m.to, midi: m.midi });
    else if (m.type === 'finish') {
      part(m);
      drop();
      S.fin = 0;
      S.finSaid = false;
    }
  }
  function part(m) {
    if (m.notes && m.notes.length) D.notes = m.notes;
    if (m.chords && m.chords.length) (D.chords = m.chords), (D.names = m.names);
    if (m.bars && m.bars.length) D.bars = m.bars;
    if (m.key) D.key = m.key;
  }
  /** Don't sit through a silent start. */
  function skipIntro() {
    if (S.now > 3 || S.pass) return;
    let first = Infinity;
    for (const a of D.band) if (a.length) first = Math.min(first, a[0]);
    if (Number.isFinite(first)) S.now = Math.max(S.now, first);
  }

  // ------------------------------------------------------------ one frame
  function run(on) {
    if (on && !raf) {
      last = 0;
      raf = requestAnimationFrame(frame);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }
  let spent = 0;
  let frames = 0;
  function frame(t) {
    raf = requestAnimationFrame(frame);
    const gap = last ? (t - last) / 1000 : 0.016;
    S.gap = (S.gap || 0.016) * 0.95 + Math.min(gap, 0.1) * 0.05;
    if (S.age > 2 && S.gap > 0.03) S.lite = true;
    const dt = clamp(gap, 0, 0.05);
    last = t;
    const t0 = performance.now();
    try {
      step(dt, gap);
      draw();
    } catch (e) {
      post({ type: 'error', message: String(e && e.message) });
      run(false);
    }
    spent += performance.now() - t0;
    if (++frames === 60) {
      post({ type: 'stat', ms: spent / frames, now: S.now, pass: S.pass, real: S.mix });
      spent = frames = 0;
    }
  }
  function step(dt, gap) {
    S.age += dt;
    if (S.fin >= 0) {
      S.fin += clamp(gap, 0, 0.25);
      if (S.fin > 1.2 && !S.finSaid) (S.finSaid = true), post({ type: 'finished' });
      return;
    }
    const was = S.now;
    // the whole song in about 50 s, then round again more slowly, looking closer
    const pace = clamp(duration() / 50, 2, 8) * (S.pass ? 0.5 : 1) * (calm ? 0.6 : 1);
    S.now += dt * pace * clamp(S.age / 1.5, 0.2, 1);
    if (S.now > duration()) {
      S.pass++;
      S.now = 0;
      S.envAt = 0;
    }
    analyse(dt);
    separate(dt);
    along(was);
    S.written = D.notes.length ? (S.pass ? D.notes.length / 5 : Math.max(S.written, lower(D.notes, 5, S.now))) : 0;
    S.seen += (S.written - S.seen) * ease(dt, 0.2);
    S.acc += dt * (calm ? 0.5 : 1);
    while (S.acc >= EVERY) {
      S.acc -= EVERY;
      S.head = (S.head + 1) % K;
      S.rows = Math.min(K, S.rows + 1);
      past.set(level, S.head * N);
      pastVoice[S.head] = voiceAt(S.now);
      // where this spectrum catches the light
      let n = 0;
      for (let i = 2; i < N - 2 && n < 3; i++) if (level[i] > 0.62 && level[i] > level[i - 2] && level[i] >= level[i + 2]) (pastPeak[S.head * 3 + n++] = i), (i += 8);
      while (n < 3) pastPeak[S.head * 3 + n++] = -1;
    }
  }

  // ------------------------------------------------------------ drawing
  function draw() {
    if (!G || !bg) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.globalAlpha = 1;
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(bg, 0, 0);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    ctx.textBaseline = 'alphabetic';
    const wake = clamp(S.age / 1.2, 0, 1);
    const e = S.fin < 0 ? 0 : smooth(S.fin / 0.5); // the spectrum folds down as it ends
    spectrum(wake, e);
    if (!e) locks(wake);
    if (S.fin < 0) lanes(wake, 1);
    ring(wake);
    readout(wake);
    header(wake);
    ctx.drawImage(tl, 0, G.tlY, W, G.tlH);
    cursor();
    if (S.fin >= 0) converge();
  }

  /** A smooth line through the points in xs / ys. */
  function curve() {
    ctx.moveTo(xs[0], ys[0]);
    for (let i = 1; i < N - 1; i++) ctx.quadraticCurveTo(xs[i], ys[i], (xs[i] + xs[i + 1]) / 2, (ys[i] + ys[i + 1]) / 2);
    ctx.lineTo(xs[N - 1], ys[N - 1]);
  }
  function shape(from, offset, z, amp) {
    const k = 1 - 0.34 * z;
    const base = G.front - G.depth * z;
    const w = G.x1 - G.x0;
    for (let i = 0; i < N; i++) {
      xs[i] = G.cx + (G.x0 + (i / (N - 1)) * w - G.cx) * k;
      // the edges ease down to the floor
      const edge = Math.min(1, i / 6, (N - 1 - i) / 6);
      ys[i] = base - from[offset + i] * amp * k * edge;
    }
    return base;
  }

  function spectrum(wake, e) {
    const frac = S.acc / EVERY;
    // oldest first, each one hiding what's behind it
    for (let r = Math.min(S.rows, K) - 1; r >= 0; r--) {
      const row = (S.head - r + K) % K;
      const z = ((r + frac) / K) * (1 - e * 0.85);
      if (z > 1 || (S.lite && row % 2)) continue;
      const fade = (1 - z) ** 1.25 * wake * (1 - e);
      const base = shape(past, row * N, z, G.amp * 0.86);
      ctx.beginPath();
      curve();
      ctx.lineTo(xs[N - 1], base + 2);
      ctx.lineTo(xs[0], base + 2);
      ctx.globalAlpha = (wake < 1 ? wake * 0.85 : 0.86) * (1 - e);
      ctx.fillStyle = BG;
      ctx.fill();
      ctx.beginPath();
      curve();
      ctx.globalAlpha = (0.12 + 0.76 * fade) * (1 - e);
      ctx.strokeStyle = hue;
      ctx.lineWidth = 1.1;
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.globalAlpha = 0.7 * fade;
      for (let p = 0; p < 3; p++) {
        const i = pastPeak[row * 3 + p];
        if (i >= 0) ctx.drawImage(glow[i / N < across(250) ? GREEN : i / N < across(1100) ? VIOLET : CYAN], xs[i] - 6 * u, ys[i] - 6 * u, 12 * u, 12 * u);
      }
      // the singer's note, traced back through time
      const f = pastVoice[row];
      if (f) {
        const at = across(f) * (N - 1);
        const i = clamp(Math.floor(at), 0, N - 2);
        ctx.globalAlpha = fade;
        ctx.drawImage(glow[CYAN], xs[i] + (xs[i + 1] - xs[i]) * (at - i) - 7 * u, ys[i] - 7 * u, 14 * u, 14 * u);
      }
      ctx.globalCompositeOperation = 'source-over';
    }
    // the front line
    const base = shape(level, 0, 0, G.amp);
    ctx.beginPath();
    curve();
    ctx.lineTo(xs[N - 1], base);
    ctx.lineTo(xs[0], base);
    const under = ctx.createLinearGradient(0, G.front - G.amp, 0, G.front);
    under.addColorStop(0, '#9d7bff70');
    under.addColorStop(1, '#9d7bff05');
    ctx.globalAlpha = wake * (1 - e);
    ctx.fillStyle = under;
    ctx.fill();
    ctx.beginPath();
    curve();
    ctx.strokeStyle = hue;
    ctx.globalCompositeOperation = 'lighter';
    for (const [width, alpha] of S.lite ? [[5, 0.2], [1.7, 1]] : [[9, 0.1], [4, 0.22], [1.7, 1]]) {
      ctx.lineWidth = width * u;
      ctx.globalAlpha = alpha * wake * (1 - e);
      ctx.stroke();
    }
    ctx.globalCompositeOperation = 'source-over';
    ctx.globalAlpha = 1;
  }

  /** Reticles on the strongest tones, their read-outs in a row above, and the harmonics joined up. */
  function locks(wake) {
    const lw = Math.max(88, 104 * u);
    const show = [];
    const ripe = S.tracks.filter((t) => t.age > 0.2 && t.sure > 0.35).sort((a, b) => b.sure * 30 + b.db - (a.sure * 30 + a.db));
    // keep the ones already showing, then add the strongest that have room
    const held = S.tracks.filter((t) => t.until > S.age);
    for (const t of [...held, ...ripe]) {
      if (show.length >= 4 || show.includes(t) || show.some((s) => Math.abs(fx(s.f) - fx(t.f)) < lw * 0.55)) continue;
      show.push(t);
    }
    for (const t of S.tracks) {
      const on = show.includes(t);
      if (on && !(t.until > 0)) t.until = S.age + 1.1;
      if (!on) t.until = 0;
      t.shown += ((on ? 1 : 0) - t.shown) * 0.22;
    }
    const at = (f) => {
      const p = across(f) * (N - 1);
      const i = clamp(Math.floor(p), 0, N - 2);
      return G.front - (level[i] + (level[i + 1] - level[i]) * (p - i)) * G.amp;
    };
    // harmonics of the lowest locked tone
    const root = [...show].sort((a, b) => a.f - b.f)[0];
    if (root) {
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1;
      for (let h = 2, arcs = 0; h <= 6 && arcs < 3 && root.f * h < F_HI; h++) {
        const m = S.tracks.find((t) => t !== root && Math.abs(Math.log2(t.f / (root.f * h))) < 0.03);
        if (!m) continue;
        arcs++;
        const ax = fx(root.f);
        const ay = at(root.f);
        const bx = fx(m.f);
        const by = at(m.f);
        ctx.globalAlpha = 0.75 * root.shown * wake;
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        ctx.quadraticCurveTo((ax + bx) / 2, Math.min(ay, by) - (14 + h * 7) * u, bx, by);
        ctx.stroke();
        ctx.fillStyle = GOLD;
        ctx.beginPath();
        ctx.arc(bx, by, 2 * u, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    // the read-outs sit in one row, pushed apart
    const row = G.top + mid() + 4;
    show.sort((a, b) => a.f - b.f);
    const lx = show.map((t) => clamp(fx(t.f) - lw * 0.3, G.x0, G.x1 - lw));
    for (let i = 1; i < lx.length; i++) lx[i] = Math.max(lx[i], lx[i - 1] + lw);
    for (let i = lx.length - 1; i >= 0; i--) lx[i] = Math.min(lx[i], (i === lx.length - 1 ? G.x1 : lx[i + 1]) - lw);
    show.forEach((t, i) => {
      const x = fx(t.f);
      const y = at(t.f);
      const a = clamp(t.shown * 1.4, 0, 1) * wake;
      t.lx = t.lx === undefined ? lx[i] : t.lx + (lx[i] - t.lx) * 0.18;
      const foot = row + small() + 9;
      ctx.globalAlpha = 0.45 * a;
      ctx.strokeStyle = GOLD;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(t.lx, row - mid());
      ctx.lineTo(t.lx, foot);
      ctx.lineTo(x, foot + 12 * u);
      ctx.lineTo(x, y - 11 * u);
      ctx.stroke();
      // the reticle closes in as it locks
      const r = (7 + 10 * (1 - clamp(t.shown, 0, 1))) * u;
      ctx.globalAlpha = a;
      ctx.beginPath();
      for (const [sx, sy] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) {
        ctx.moveTo(x + sx * r, y + sy * (r - 4 * u));
        ctx.lineTo(x + sx * r, y + sy * r);
        ctx.lineTo(x + sx * (r - 4 * u), y + sy * r);
      }
      ctx.stroke();
      ctx.globalCompositeOperation = 'lighter';
      ctx.drawImage(glow[GOLD], x - 9 * u, y - 9 * u, 18 * u, 18 * u);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = BG;
      ctx.globalAlpha = 0.82 * a;
      ctx.fillRect(t.lx + 1, row - mid(), lw - 8, mid() + small() + 8);
      ctx.globalAlpha = a;
      ctx.textAlign = 'left';
      ctx.font = sans(mid(), 800);
      ctx.fillStyle = GOLD;
      ctx.fillText(noteOf(t.f), t.lx + 7, row);
      const nw = ctx.measureText(noteOf(t.f)).width;
      ctx.font = mono(small());
      ctx.fillStyle = WHITE;
      ctx.fillText(`${t.f.toFixed(1)}`, t.lx + 13 + nw, row);
      ctx.fillStyle = DIM;
      ctx.fillText(`${Math.round(t.db)} dB · ${t.sure.toFixed(2)}`, t.lx + 7, row + small() + 4);
    });
    ctx.globalAlpha = 1;
  }

  function lanes(wake, fade) {
    const x = G.x0 + G.label;
    const w = G.x1 - x;
    const busy = { sing: 0, read: 1, bass: 2 }[S.stage];
    const e = S.fin < 0 ? 0 : smooth(S.fin / 0.8);
    [CYAN, VIOLET, GREEN].forEach((col, l) => {
      const home = G.lanesY + l * G.laneH + G.laneH / 2;
      const y = home + (H * 0.5 - home) * e;
      const amp = G.laneH * 0.46 * (1 + e * 1.6);
      const a = lane[l];
      const from = x - e * (x - G.pad);
      const wide = w + e * (W - G.pad * 2 - w);
      const loud = (i) => (a[i] + (a[i - 1] ?? a[i]) + (a[i + 1] ?? a[i]) + (a[i - 2] ?? a[i]) + (a[i + 2] ?? a[i])) / 5;
      const at = (i) => clamp(from + ((i - S.wave) / (WAVE - 1)) * wide, from, from + wide);
      const lit = (busy === l ? 1 : 0.82) * wake * fade;
      ctx.globalCompositeOperation = 'lighter';
      // the soft body of the sound
      ctx.beginPath();
      for (let i = 0; i < WAVE; i++) ctx.lineTo(at(i), y - 0.6 - loud(i) * amp);
      for (let i = WAVE - 1; i >= 0; i--) ctx.lineTo(at(i), y + 0.6 + loud(i) * amp);
      ctx.closePath();
      ctx.fillStyle = col;
      ctx.strokeStyle = col;
      ctx.globalAlpha = 0.17 * lit;
      ctx.fill();
      ctx.globalAlpha = 0.3 * lit;
      ctx.lineWidth = 1;
      ctx.stroke();
      // the wave running inside it: tight for the voice, slow for the bass
      const turns = [1.35, 0.85, 0.42][l];
      const moved = S.scrolled;
      ctx.beginPath();
      for (let i = 0; i < WAVE; i += 0.5) {
        const j = Math.floor(i);
        const v = loud(j) + (loud(Math.min(WAVE - 1, j + 1)) - loud(j)) * (i - j);
        ctx.lineTo(at(i), y + Math.sin((i + moved) * turns) * Math.sin((i + moved) * 0.093 + l) * v * amp);
      }
      ctx.globalAlpha = 0.9 * lit;
      ctx.stroke();
      if (!e) ctx.drawImage(glow[col], G.x1 - 10 * u, y - 10 * u, 20 * u, 20 * u);
      ctx.globalCompositeOperation = 'source-over';
    });
    ctx.globalAlpha = 1;
  }

  function ring(wake) {
    const { rx, ry, R } = G;
    const step = Math.PI / 6;
    let max = 0.2;
    for (let i = 0; i < 12; i++) max = Math.max(max, chroma[i]);
    for (let i = 0; i < 12; i++) {
      const v = chroma[i] / max;
      const a0 = (i - 0.5) * step - Math.PI / 2 + 0.035;
      const a1 = a0 + step - 0.07;
      const col = v > 0.6 ? GOLD : v > 0.3 ? CYAN : VIOLET;
      ctx.beginPath();
      ctx.arc(rx, ry, R * 0.66, a0, a1);
      ctx.arc(rx, ry, R * (0.71 + 0.33 * v), a1, a0, true);
      ctx.closePath();
      ctx.globalAlpha = (0.14 + 0.8 * v * v) * wake;
      ctx.fillStyle = col;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(rx, ry, R * (0.71 + 0.33 * v), a0, a1);
      ctx.globalAlpha = (0.3 + 0.7 * v) * wake;
      ctx.strokeStyle = col;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (v > 0.6) {
        ctx.globalCompositeOperation = 'lighter';
        const m = (a0 + a1) / 2;
        const r = R * (0.71 + 0.33 * v);
        ctx.globalAlpha = (v - 0.6) * 1.6 * wake;
        ctx.drawImage(glow[GOLD], rx + Math.cos(m) * r - 14 * u, ry + Math.sin(m) * r - 14 * u, 28 * u, 28 * u);
        ctx.globalCompositeOperation = 'source-over';
      }
    }
    ctx.globalAlpha = wake;
    ctx.textAlign = 'center';
    ctx.fillStyle = WHITE;
    ctx.font = sans(Math.min(big(), R * 0.46), 800);
    ctx.fillText(S.chord || '—', rx, ry + R * 0.08, R);
    ctx.font = mono(small());
    ctx.fillStyle = DIM;
    ctx.fillText(S.chordSure.toFixed(2), rx, ry + R * 0.36);
    ctx.globalAlpha = 1;
  }

  /** Key, tempo, and the feed of what was found. */
  function readout(wake) {
    const x = W - G.colW + G.pad;
    const r = W - G.pad;
    const line = Math.max(16, 19 * u);
    let y = G.ry + G.R * 1.2 + line * 1.5;
    ctx.globalAlpha = wake;
    const row = (name, value, sure, col) => {
      ctx.textAlign = 'left';
      ctx.font = sans(small(), 700);
      ctx.fillStyle = DIM;
      ctx.fillText(name, x, y);
      ctx.textAlign = 'right';
      ctx.font = sans(mid(), 800);
      ctx.fillStyle = WHITE;
      ctx.fillText(value, r, y);
      ctx.fillStyle = '#8fa4ff1f';
      ctx.fillRect(x, y + 5, r - x, 2);
      ctx.fillStyle = col;
      ctx.fillRect(x, y + 5, (r - x) * sure, 2);
      y += line * 1.35;
    };
    row('Key', D.key || S.key || '—', S.keySure, CYAN);
    row('Tempo', S.bpm ? `${S.bpm} BPM` : '—', S.pulse, GOLD);
    y += 2;
    const step = Math.max(13, 15 * u);
    ctx.font = mono(small());
    const tight = r - x < 190;
    for (let i = 0; i < S.feed.length && y + i * step < G.tlY - G.pad; i++) {
      const f = S.feed[i];
      const y2 = y + i * step;
      const a = Math.min(1, (S.age - f.born) * 6) * Math.max(0.12, 1 - (y2 - y) / (G.tlY - G.pad - y + 1));
      ctx.globalAlpha = a * wake;
      ctx.textAlign = 'left';
      ctx.fillStyle = DIM;
      if (!tight) ctx.fillText(f.at, x, y2);
      ctx.fillStyle = i ? CYAN : GOLD;
      ctx.fillText(f.note, tight ? x : x + (r - x) * 0.34, y2);
      ctx.textAlign = 'right';
      ctx.fillStyle = WHITE;
      ctx.fillText(f.f, x + (r - x) * 0.76, y2);
      ctx.fillStyle = DIM;
      ctx.fillText(String(f.db), r, y2);
    }
    ctx.globalAlpha = 1;
  }

  /** The real counts, along the top. */
  function header(wake) {
    const y = G.top - Math.max(9, 11 * u);
    let x = G.x0;
    ctx.textAlign = 'left';
    ctx.globalAlpha = wake;
    const items = [[S.found, 'tones found', CYAN], [S.chords, 'chords', VIOLET]];
    if (D.notes.length) items.push([Math.round(S.seen), 'notes written', GOLD]);
    for (const [v, name, col] of items) {
      ctx.fillStyle = col;
      ctx.fillRect(x, y - mid() * 0.75, 2, mid() * 0.85);
      ctx.font = sans(mid(), 800);
      ctx.fillStyle = WHITE;
      const num = v.toLocaleString('en-US');
      ctx.fillText(num, x + 8, y);
      x += 8 + ctx.measureText(num).width + 6;
      ctx.font = sans(small(), 600);
      ctx.fillStyle = DIM;
      ctx.fillText(name, x, y);
      x += ctx.measureText(name).width + 22 * u;
    }
    ctx.textAlign = 'right';
    ctx.font = mono(mid());
    ctx.fillStyle = WHITE;
    const at = `${clock(S.now)} / ${clock(duration()).slice(0, -2)}`;
    ctx.fillText(at, G.x1, y);
    if (S.pass) {
      ctx.font = sans(small(), 700);
      ctx.fillStyle = GOLD;
      ctx.fillText('looking closer', G.x1 - ctx.measureText(at).width * 1.4 - 24 * u, y);
    }
    ctx.globalAlpha = 1;
  }

  function cursor() {
    const w = G.cols * G.colStep;
    const x = G.x0 + clamp(S.now / duration(), 0, 1) * w;
    // what's still to come
    ctx.fillStyle = '#8fa4ff33';
    for (let c = S.pass ? G.cols : Math.max(0, S.col + 1); c < G.cols; c++) ctx.fillRect(G.x0 + c * G.colStep, G.tlY + G.tlH / 2 - 1, G.colStep - 2, 2);
    ctx.globalCompositeOperation = 'lighter';
    ctx.drawImage(glow[S.pass ? GOLD : CYAN], x - 16 * u, G.tlY + G.tlH / 2 - G.tlH * 0.8, 32 * u, G.tlH * 1.6);
    ctx.fillStyle = S.pass ? GOLD : WHITE;
    ctx.fillRect(x - 0.75, G.tlY, 1.5, G.tlH);
    ctx.globalCompositeOperation = 'source-over';
  }

  /** Finished: everything falls away and the three parts fold into one gold and green wave. */
  function converge() {
    const p = clamp(S.fin / 1.15, 0, 1);
    ctx.globalAlpha = smooth(S.fin / 0.45) * 0.97;
    ctx.fillStyle = BG;
    ctx.fillRect(0, 0, W, H);
    lanes(1, 1 - smooth((S.fin - 0.3) / 0.5));
    const e = smooth((S.fin - 0.25) / 0.6);
    const y = H / 2;
    ctx.globalCompositeOperation = 'lighter';
    ctx.globalAlpha = Math.sin(Math.PI * Math.min(1, p * 0.8)) * (calm ? 0.12 : 0.34);
    ctx.drawImage(glow[GOLD], -W * 0.1, y - H * 0.6, W * 1.2, H * 1.2);
    // shaped by the last spectrum heard
    const span = W - G.pad * 2;
    for (const [col, turns, size, speed] of [[GOLD, 46, 1, 5], [GOLD, 71, 0.55, -4], [GREEN, 29, 0.8, -6], [GREEN, 53, 0.4, 4]]) {
      ctx.beginPath();
      for (let i = 0; i <= 500; i++) {
        const k = i / 500;
        const at = k * (N - 9);
        const j = Math.floor(at);
        let heardHere = 0;
        for (let n = 0; n < 9; n++) heardHere += level[j + n] / 9;
        const env = (0.2 + 0.8 * heardHere) * Math.sin(Math.PI * k) ** 1.5 * H * 0.25 * e;
        ctx.lineTo(G.pad + k * span, y + Math.sin(k * turns + S.fin * speed) * env * size);
      }
      ctx.strokeStyle = col;
      for (const [width, alpha] of [[7, 0.14], [1.5, 0.95]]) {
        ctx.lineWidth = width * u;
        ctx.globalAlpha = alpha * e * (0.4 + 0.6 * size);
        ctx.stroke();
      }
    }
    ctx.globalCompositeOperation = 'source-over';
    if (D.notes.length) {
      ctx.globalAlpha = e;
      ctx.textAlign = 'center';
      ctx.fillStyle = WHITE;
      ctx.font = sans(big(), 800);
      ctx.fillText((D.notes.length / 5).toLocaleString('en-US'), W / 2, H * 0.84);
      ctx.fillStyle = GOLD;
      ctx.font = sans(mid(), 700);
      ctx.fillText('notes written', W / 2, H * 0.84 + mid() * 1.7);
    }
    ctx.globalAlpha = 1;
  }

  reset();
  return { message };
}
