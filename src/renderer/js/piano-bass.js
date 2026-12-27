import { detectPitch } from './pitch.js';

// Verify the fundamental under a Hann window. A mix of upper harmonics
// and vocal bleed can have a very clear period at an absent lower octave.
function amplitude(buf, window, rate, hz) {
  const step = 2 * Math.PI * hz / rate;
  const cos = Math.cos(step), sin = Math.sin(step);
  let re = 0, im = 0, x = 1, y = 0;
  for (let i = 0; i < buf.length; i++) {
    const v = buf[i] * window[i];
    re += v * x;
    im += v * y;
    const nx = x * cos - y * sin;
    y = x * sin + y * cos;
    x = nx;
  }
  return Math.hypot(re, im) * 4 / buf.length;
}

// Monophonic, isolated bass only. Average down to roughly 8 kHz for YIN.
// Demand three agreeing frames before introducing a left-hand attack.
export function bassFromAudio(read, sr, frames, onProgress = null) {
  const stride = Math.max(1, Math.floor(sr / 8000));
  const rate = sr / stride;
  const hop = Math.round(sr * 0.025);
  const buf = new Float32Array(Math.round(rate * 0.1));
  const raw = new Float32Array(buf.length * stride);
  const window = Float32Array.from(buf, (_, i) => 0.5 - 0.5 * Math.cos(2 * Math.PI * i / buf.length));
  // Attenuate high-frequency spill before estimating periodicity.
  const alpha = 1 - Math.exp(-2 * Math.PI * 190 / rate);
  const smooth = new Float32Array(buf.length);
  const out = [];
  // The click of a pluck is a better attack time than the first
  // periodic frame, especially on an upright bass with a noisy onset.
  const attacks = [];
  let lastRms = 0;
  let run;
  let k = 0;
  for (let i = 0; i < frames; i += hop) {
    if (onProgress && ++k % 400 === 0) onProgress(i / frames);
    read(i - (raw.length >> 1), raw);
    for (let j = 0; j < buf.length; j++) {
      let sum = 0;
      for (let k = j * stride; k < (j + 1) * stride; k++) sum += raw[k];
      buf[j] = sum / stride;
    }
    let power = 0;
    const center = raw.length >> 1;
    for (let j = center; j < center + hop; j++) power += raw[j] * raw[j];
    const rms = Math.sqrt(power / hop);
    if (rms > 0.01 && rms > 2.5 * lastRms) {
      const t = i / sr;
      if (!attacks.length || t - attacks.at(-1) > 0.075) attacks.push(t);
    }
    lastRms = rms;
    let one = buf[0], two = buf[0];
    for (let j = 0; j < buf.length; j++) {
      one += alpha * (buf[j] - one);
      two += alpha * (one - two);
      smooth[j] = two;
    }
    const pitch = detectPitch(smooth, rate, { minHz: 28, maxHz: 250 });
    if (!pitch || pitch.clarity < 0.82) continue;
    let midi = Math.round(69 + 12 * Math.log2(pitch.hz / 440));
    let strength = amplitude(buf, window, rate, pitch.hz);
    const octave = amplitude(buf, window, rate, pitch.hz * 2);
    if (strength < octave * 0.22 && amplitude(buf, window, rate, pitch.hz * 3) < octave * 0.15) {
      midi += 12;
      strength = octave;
    }
    if (strength < 0.004) continue;
    if (!(midi >= 23 && midi <= 59)) continue;
    if (!run || run.midi !== midi || i - run.last > 2 * hop)
      run = { t: Math.max(0, (i - hop) / sr), midi, count: 0, peak: 0 };
    run.peak = Math.max(run.peak, strength);
    run.last = i;
    run.end = Math.min(frames, i + hop) / sr;
    if (++run.count === 3) out.push(run);
  }
  // A short dropout between two measurements of a decaying note is
  // not another pluck. Keep a real re-attack with renewed amplitude.
  const clean = [];
  let cursor = 0;
  for (const n of out) {
    const prev = clean.at(-1);
    while (cursor < attacks.length && attacks[cursor] <= n.t + 0.025) cursor++;
    const onset = attacks[cursor - 1];
    if (onset != null && n.t - onset < 0.4 && (!prev || onset >= prev.end - 0.03)) {
      n.pluck = onset;
      n.delay = n.t - onset;
      if (n.delay > 0.05) n.t = onset;
    }
    // A low transient may briefly read an octave below the ringing
    // string. Keep one strike if there was no intervening pluck.
    if (prev?.delay > 0.1 && n.pluck == null && prev.midi + 12 === n.midi &&
        n.t - prev.end <= 0.03 && n.t - prev.t <= 0.45 && n.end - n.t >= 0.09) {
      n.t = prev.t;
      n.pluck = prev.pluck;
      clean[clean.length - 1] = n;
      continue;
    }
    if (prev && n.pluck == null && prev.midi === n.midi && n.t - prev.end < 0.11 && n.peak < prev.peak * 0.8)
      prev.end = n.end;
    else clean.push(n);
  }
  return clean.map(({ t, end, midi }) => ({ t, end, midis: [midi], low: midi, top: midi }));
}

let cache;
export async function bassFromStem(api, song, engine, onProgress = null) {
  const status = await api.stems.status(song.id);
  const url = status?.state === 'ready' && status.stems?.find(s => s.name === 'bass')?.url;
  if (!url) return [];
  if (cache?.id === song.id && cache.url === url) return cache.notes;
  const { loadTrackData } = await import('./audio-engine.js');
  const { buffer, wav } = await loadTrackData(url, undefined, { rate: engine.sampleRate, frames: engine.frames });
  const worker = new Worker(new URL('../workers/piano-bass-worker.js', import.meta.url), { type: 'module' });
  try {
    const notes = await new Promise((resolve, reject) => {
      worker.onmessage = e => (e.data.progress === undefined ? resolve(e.data) : onProgress && onProgress(e.data.progress));
      worker.onerror = reject;
      worker.postMessage({ buffer, wav }, [buffer]);
    });
    cache = { id: song.id, url, notes };
    return notes;
  } finally {
    worker.terminate();
  }
}
