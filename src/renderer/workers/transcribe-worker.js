/*
 * Works out the notes in a recording, away from the page and the sound. listening.js runs a few of
 * these at once and gives each a job:
 *   base    the exact picks (transcribe.js) and how long notes ring (Basic Pitch)
 *   ear     a stretch of the recording, to the guitar ear (guitarear.js)
 *   finish  all of it put together, and which strings it sounded like (whichstring.js)
 */
import { transcribe } from '../js/transcribe.js';
import { runModel, decode, resample } from '../js/basicpitch.js';
import { mergeChords } from '../js/chordmerge.js';
import { earNotes, mergeEar } from '../js/guitarear.js';
import { hearStrings, readFilters, SR as STRINGS_SR } from '../js/whichstring.js';
import { engineProgram } from '../js/ortwasm.js';

const bytesOf = async (path) => {
  const r = await fetch(new URL(`../vendor/${path}`, import.meta.url));
  if (!r.ok) throw new Error(`${path} is missing`);
  return r.arrayBuffer();
};
let engine = null;
function ortEngine() {
  if (!engine) {
    engine = (async () => {
      const ort = await import('../vendor/onnxruntime/ort.wasm.min.mjs');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmPaths = new URL('../vendor/onnxruntime/', import.meta.url).href;
      ort.env.wasm.wasmBinary = await engineProgram();
      return ort;
    })();
    engine.catch(() => (engine = null));
  }
  return engine;
}
const models = new Map();
function model(path) {
  if (!models.has(path)) {
    const p = (async () => (await ortEngine()).InferenceSession.create(new Uint8Array(await bytesOf(path))))();
    models.set(path, p);
    p.catch(() => models.delete(path));
  }
  return models.get(path);
}

const kept = new Map(); // what base() heard, for finish()

const jobs = {
  async base({ take, x, sr, opts }) {
    const mono = transcribe(x, sr, opts);
    const k = { x, sr, mono, out: null, y: null, chords: 'on' };
    try {
      k.y = resample(x, sr, STRINGS_SR);
      k.out = await runModel(await model('basic-pitch/nmp.onnx'), await ortEngine(), k.y);
    } catch (err) {
      k.chords = `off: ${String((err && err.message) || err)}`;
    }
    kept.set(take, k);
    return { ok: true };
  },
  async ear({ x, sr, bass }, say) {
    return earNotes(await model('guitar-ear/guitar-ear.bin'), await ortEngine(), x, sr, { bass, onPart: say });
  },
  async finish({ take, ear, opts }) {
    const { x, sr, mono, out, y, chords } = kept.get(take);
    kept.delete(take);
    const range = { lowest: opts.lowest, highest: opts.highest };
    const res = ear && mergeEar(mono, out && out.note, ear, range);
    // no ear, or it made nothing of a sound that plainly has notes (nothing like a guitar): the older way
    if (!res || (!res.events.some((e) => e.keep) && mono.events.some((e) => e.keep && e.midi !== null))) return { ...(out ? mergeChords(x, sr, mono, decode(out), range) : mono), chords };
    let strings = 'on';
    if (opts.instrument === 'bass') strings = 'off: a bass';
    else {
      try {
        const filters = readFilters(await bytesOf('tabcnn/cqt.bin'));
        await hearStrings(await model('tabcnn/tabcnn.bin'), await ortEngine(), filters, y || resample(x, sr, STRINGS_SR), res.events);
      } catch (err) {
        strings = `off: ${String((err && err.message) || err)}`;
      }
    }
    return { ...res, chords, strings, ear: true };
  },
};

self.onmessage = async (e) => {
  const { id, job, pcm, ...rest } = e.data;
  try {
    if (pcm) rest.x = new Float32Array(pcm);
    const result = await jobs[job](rest, (done) => self.postMessage({ id, done }));
    self.postMessage({ id, result });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
