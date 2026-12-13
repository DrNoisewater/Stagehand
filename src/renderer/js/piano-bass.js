import { detectPitch } from './pitch.js';

// Monophonic, isolated bass only. Average down to roughly 8 kHz for YIN.
// Demand three agreeing frames before introducing a left-hand attack.
export function bassFromAudio(read, sr, frames) {
  const stride = Math.max(1, Math.floor(sr / 8000));
  const rate = sr / stride;
  const hop = Math.round(sr * 0.025);
  const buf = new Float32Array(Math.round(rate * 0.1));
  const raw = new Float32Array(buf.length * stride);
  const out = [];
  let run;
  for (let i = 0; i < frames; i += hop) {
    read(i - (raw.length >> 1), raw);
    for (let j = 0; j < buf.length; j++) {
      let sum = 0;
      for (let k = j * stride; k < (j + 1) * stride; k++) sum += raw[k];
      buf[j] = sum / stride;
    }
    const pitch = detectPitch(buf, rate, { minHz: 28, maxHz: 250 });
    if (!pitch || pitch.clarity < 0.82) continue;
    const midi = Math.round(69 + 12 * Math.log2(pitch.hz / 440));
    if (!(midi >= 23 && midi <= 59)) continue;
    if (!run || run.midi !== midi || i - run.last > 2 * hop)
      run = { t: Math.max(0, (i - hop) / sr), midi, count: 0 };
    run.last = i;
    run.end = Math.min(frames, i + hop) / sr;
    if (++run.count === 3) out.push(run);
  }
  return out.map(({ t, end, midi }) => ({ t, end, midis: [midi], low: midi, top: midi }));
}

let cache;
export async function bassFromStem(api, song, engine) {
  const status = await api.stems.status(song.id);
  const url = status?.state === 'ready' && status.stems?.find(s => s.name === 'bass')?.url;
  if (!url) return [];
  if (cache?.id === song.id && cache.url === url) return cache.notes;
  const { loadTrackData } = await import('./audio-engine.js');
  const { buffer, wav } = await loadTrackData(url, undefined, { rate: engine.sampleRate, frames: engine.frames });
  const worker = new Worker(new URL('../workers/piano-bass-worker.js', import.meta.url), { type: 'module' });
  try {
    const notes = await new Promise((resolve, reject) => {
      worker.onmessage = e => resolve(e.data);
      worker.onerror = reject;
      worker.postMessage({ buffer, wav }, [buffer]);
    });
    cache = { id: song.id, url, notes };
    return notes;
  } finally {
    worker.terminate();
  }
}
