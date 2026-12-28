/**
 * Basic Pitch (Spotify, Apache 2.0; vendor/basic-pitch): a small trained model
 * that hears several notes at once. The model runs on the vendored ONNX
 * runtime (vendor/onnxruntime, MIT); everything around it (resampling,
 * windowing, turning its output into notes) is ported here from
 * basic_pitch/inference.py and note_creation.py (0.4.0), step for step.
 *
 * notesFrom(session, ort, x, sr) → [{ t, end, midi, amp, bends: [1/3 semitones per frame], attack }]
 */

const SR = 22050;
const HOP = 256;
const FPS = Math.floor(SR / HOP); // 86
const N_SAMPLES = SR * 2 - HOP; // 43844
const N_OLAP_FRAMES = 30;
const OLAP_LEN = N_OLAP_FRAMES * HOP;
const WIN_HOP = N_SAMPLES - OLAP_LEN;
const ANNOT_N_FRAMES = FPS * 2;
const MIDI_OFFSET = 21;
const N_NOTES = 88;
const MAX_FREQ_IDX = 87;
const N_CONTOUR = 264;

/** Band-limited resampling (windowed sinc), so nothing folds back from above the new top. */
export function resample(x, from, to = SR) {
  if (from === to) return Float32Array.from(x);
  const ratio = to / from;
  const n = Math.floor(x.length * ratio);
  const out = new Float32Array(n);
  const cut = Math.min(1, ratio) * 0.97; // cutoff as a fraction of the input's top frequency
  const half = 24; // zero crossings each side
  const reach = Math.ceil(half / cut);
  for (let i = 0; i < n; i++) {
    const c = i / ratio;
    const c0 = Math.floor(c);
    let s = 0;
    let w = 0;
    for (let k = c0 - reach + 1; k <= c0 + reach; k++) {
      if (k < 0 || k >= x.length) continue;
      const d = (k - c) * cut;
      const sinc = d === 0 ? 1 : Math.sin(Math.PI * d) / (Math.PI * d);
      const z = (k - c) / (reach + 1);
      const win = 0.42 + 0.5 * Math.cos(Math.PI * z) + 0.08 * Math.cos(2 * Math.PI * z); // Blackman
      const v = sinc * win;
      s += x[k] * v;
      w += v;
    }
    out[i] = w ? s / w : 0;
  }
  return out;
}

/** Runs the model over the whole recording: { note, onset, contour } as frames × bins. */
export async function runModel(session, ort, audio22k) {
  const pad = new Float32Array(audio22k.length + OLAP_LEN / 2);
  pad.set(audio22k, OLAP_LEN / 2);
  const outs = { note: [], onset: [], contour: [] };
  const names = { note: 'StatefulPartitionedCall:1', onset: 'StatefulPartitionedCall:2', contour: 'StatefulPartitionedCall:0' };
  const input = session.inputNames[0];
  for (let i = 0; i < pad.length; i += WIN_HOP) {
    const w = new Float32Array(N_SAMPLES);
    w.set(pad.subarray(i, i + N_SAMPLES));
    const r = await session.run({ [input]: new ort.Tensor('float32', w, [1, N_SAMPLES, 1]) });
    for (const k of Object.keys(names)) {
      const t = r[names[k]];
      const [, frames, bins] = t.dims;
      const half = N_OLAP_FRAMES / 2;
      for (let f = half; f < frames - half; f++) outs[k].push(t.data.slice(f * bins, (f + 1) * bins));
    }
  }
  const keep = Math.floor(audio22k.length * (FPS / SR));
  for (const k of Object.keys(outs)) outs[k] = outs[k].slice(0, keep);
  return outs;
}

/** Frame index → seconds, with the model's own window correction (note_creation.model_frames_to_time). */
export function frameTime(i) {
  const offset = (HOP / SR) * (ANNOT_N_FRAMES - N_SAMPLES / HOP) + 0.0018;
  return (i * HOP) / SR - offset * Math.floor(i / ANNOT_N_FRAMES);
}

/**
 * Seconds ↔ frames of runModel's answer. The model hears the take in windows, and each one's frames run a
 * little past where the next begins: counted straight through they'd be 0.15 s off after half a minute.
 */
const WIN_FRAMES = ANNOT_N_FRAMES - N_OLAP_FRAMES;
export function frameAt(t) {
  if (!Number.isFinite(t)) return t;
  const s = Math.max(0, t) * SR;
  const w = Math.floor(s / WIN_HOP);
  return w * WIN_FRAMES + Math.min(WIN_FRAMES - 1, (s - w * WIN_HOP) / HOP);
}
export function timeAt(i) {
  const w = Math.floor(i / WIN_FRAMES);
  return (w * WIN_HOP + (i - w * WIN_FRAMES) * HOP) / SR;
}

/** Model output → notes (note_creation.output_to_notes_polyphonic + pitch bends). */
export function decode(out, { onsetThresh = 0.5, frameThresh = 0.3, minNoteLen = 6, minMidi = 21, maxMidi = 108, energyTol = 11, melodia = true } = {}) {
  const frames = out.note.map((r) => Float32Array.from(r));
  let onsets = out.onset.map((r) => Float32Array.from(r));
  const T = frames.length;
  if (!T) return [];
  const lo = Math.max(0, minMidi - MIDI_OFFSET);
  const hi = Math.min(N_NOTES, maxMidi - MIDI_OFFSET + 1);
  for (let t = 0; t < T; t++) {
    for (let b = 0; b < N_NOTES; b++) {
      if (b < lo || b >= hi) {
        frames[t][b] = 0;
        onsets[t][b] = 0;
      }
    }
  }
  // Onsets also where a note's level jumps (get_infered_onsets, n_diff 2).
  let maxOn = 0;
  let maxDiff = 0;
  const diff = [];
  for (let t = 0; t < T; t++) {
    const row = new Float32Array(N_NOTES);
    for (let b = 0; b < N_NOTES; b++) {
      maxOn = Math.max(maxOn, onsets[t][b]);
      if (t < 2) continue;
      const d1 = frames[t][b] - (t >= 1 ? frames[t - 1][b] : 0);
      const d2 = frames[t][b] - (t >= 2 ? frames[t - 2][b] : 0);
      const d = Math.max(0, Math.min(d1, d2));
      row[b] = d;
      maxDiff = Math.max(maxDiff, d);
    }
    diff.push(row);
  }
  if (maxDiff > 0) onsets = onsets.map((r, t) => r.map((v, b) => Math.max(v, (maxOn * diff[t][b]) / maxDiff)));

  // Peaks of the onset map in time, strongest first is not needed: walk backwards in time.
  const starts = [];
  for (let t = 1; t < T - 1; t++) {
    for (let b = 0; b < N_NOTES; b++) {
      const v = onsets[t][b];
      if (v >= onsetThresh && v > onsets[t - 1][b] && v > onsets[t + 1][b]) starts.push([t, b]);
    }
  }
  starts.sort((p, q) => q[0] - p[0] || q[1] - p[1]);
  const energy = frames.map((r) => Float32Array.from(r));
  const notes = [];
  const clear = (t, b) => {
    energy[t][b] = 0;
    if (b < MAX_FREQ_IDX) energy[t][b + 1] = 0;
    if (b > 0) energy[t][b - 1] = 0;
  };
  for (const [s, b] of starts) {
    if (s >= T - 1) continue;
    let i = s + 1;
    let k = 0;
    while (i < T - 1 && k < energyTol) {
      if (energy[i][b] < frameThresh) k++;
      else k = 0;
      i++;
    }
    i -= k;
    if (i - s <= minNoteLen) continue;
    let sum = 0;
    for (let t = s; t < i; t++) {
      sum += frames[t][b];
      clear(t, b);
    }
    notes.push({ s, e: i, b, amp: sum / (i - s), attack: true });
  }
  // Notes with no clear attack of their own (the "melodia trick"): kept, but marked.
  if (melodia) {
    for (;;) {
      let best = frameThresh;
      let bt = -1;
      let bb = -1;
      for (let t = 0; t < T; t++) {
        for (let b = 0; b < N_NOTES; b++) {
          if (energy[t][b] > best) {
            best = energy[t][b];
            bt = t;
            bb = b;
          }
        }
      }
      if (bt < 0) break;
      energy[bt][bb] = 0;
      let i = bt + 1;
      let k = 0;
      while (i < T - 1 && k < energyTol) {
        if (energy[i][bb] < frameThresh) k++;
        else k = 0;
        clear(i, bb);
        i++;
      }
      const iEnd = i - 1 - k;
      i = bt - 1;
      k = 0;
      while (i > 0 && k < energyTol) {
        if (energy[i][bb] < frameThresh) k++;
        else k = 0;
        clear(i, bb);
        i--;
      }
      const iStart = i + 1 + k;
      if (iEnd - iStart <= minNoteLen) continue;
      let sum = 0;
      for (let t = iStart; t < iEnd; t++) sum += frames[t][bb];
      notes.push({ s: iStart, e: iEnd, b: bb, amp: sum / (iEnd - iStart), attack: false });
    }
  }
  // Pitch bends from the finer contour map (get_pitch_bends, ±25 bins, gaussian std 5).
  const tol = 25;
  const gauss = Array.from({ length: 2 * tol + 1 }, (_, i) => Math.exp(-0.5 * ((i - tol) / 5) ** 2));
  return notes
    .map((n) => {
      const midi = n.b + MIDI_OFFSET;
      const fi = Math.round(12 * 3 * Math.log2((440 * 2 ** ((midi - 69) / 12)) / 27.5));
      const f0 = Math.max(fi - tol, 0);
      const f1 = Math.min(N_CONTOUR, fi + tol + 1);
      const g0 = Math.max(0, tol - fi);
      const shift = tol - Math.max(0, tol - fi);
      const bends = [];
      for (let t = n.s; t < n.e; t++) {
        let arg = 0;
        let m = -1;
        for (let f = f0; f < f1; f++) {
          const v = out.contour[t][f] * gauss[g0 + (f - f0)];
          if (v > m) {
            m = v;
            arg = f - f0;
          }
        }
        bends.push(arg - shift);
      }
      return { t: frameTime(n.s), end: frameTime(n.e), midi, amp: Math.round(n.amp * 1000) / 1000, bends, attack: n.attack };
    })
    .sort((p, q) => p.t - q.t || p.midi - q.midi);
}

/** The whole thing: samples in, notes out. */
export async function notesFrom(session, ort, x, sr, opts) {
  return decode(await runModel(session, ort, resample(x, sr)), opts);
}
