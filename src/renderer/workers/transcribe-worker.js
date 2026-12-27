/* Your own parts: works out the notes (and chords) in a recording, away from the page and the sound. */
import { transcribe } from '../js/transcribe.js';
import { notesFrom } from '../js/basicpitch.js';
import { mergeChords } from '../js/chordmerge.js';
import { engineProgram } from '../js/ortwasm.js';

let model = null; // { ort, session } once loaded; the chord listener (Basic Pitch) is built in
async function chordListener() {
  if (!model) {
    model = (async () => {
      const ort = await import('../vendor/onnxruntime/ort.wasm.min.mjs');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmPaths = new URL('../vendor/onnxruntime/', import.meta.url).href;
      ort.env.wasm.wasmBinary = await engineProgram();
      const bytes = new Uint8Array(await (await fetch(new URL('../vendor/basic-pitch/nmp.onnx', import.meta.url))).arrayBuffer());
      return { ort, session: await ort.InferenceSession.create(bytes) };
    })();
    model.catch(() => (model = null));
  }
  return model;
}

self.onmessage = async (e) => {
  const { id, pcm, sr, opts } = e.data;
  try {
    const x = new Float32Array(pcm);
    const mono = transcribe(x, sr, opts);
    let result = mono;
    let chords = 'on';
    if (opts.chords !== false) {
      try {
        const { ort, session } = await chordListener();
        const bp = await notesFrom(session, ort, x, sr);
        result = mergeChords(x, sr, mono, bp, { lowest: opts.lowest, highest: opts.highest });
      } catch (err) {
        chords = `off: ${String((err && err.message) || err)}`;
      }
    }
    self.postMessage({ id, result: { ...result, chords } });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
