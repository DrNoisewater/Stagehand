/* Sing along: reads each syllable's note off the vocals stem, away from the page. */
import { pcmReader } from '../js/vocal-pitch.js';
import { melodyFromAudio, readSyllable, singerLine } from '../js/vocal-melody.js';
import { resample, trackWithModel } from '../js/rmvpe.js';

// 4.50: the singer reader add-on (when it's downloaded), loaded once and kept
let model = null;
function singerModel(url) {
  if (!model) {
    model = (async () => {
      const ort = await import('../vendor/onnxruntime/ort.wasm.min.mjs');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmPaths = new URL('../vendor/onnxruntime/', import.meta.url).href;
      const res = await fetch(url);
      if (!res.ok) throw new Error(`The singer reader couldn’t be loaded (${res.status})`);
      const session = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()));
      const run = async (m, n) => (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', m, [1, 128, n]) }))[session.outputNames[0]].data;
      return run;
    })();
    model.catch(() => (model = null));
  }
  return model;
}

self.onmessage = async (e) => {
  const { id, dataOffset, channels, sampleRate, syl, modelUrl, wantTrack } = e.data;
  let { buffer, frames } = e.data;
  try {
    if (dataOffset % 2) buffer = buffer.slice(dataOffset);
    const at = dataOffset % 2 ? 0 : dataOffset;
    frames = Math.min(frames, Math.floor((buffer.byteLength - at) / (2 * channels)));
    const pcm = new Int16Array(buffer, at, frames * channels);
    const read = pcmReader(pcm, channels, frames);
    if (modelUrl) {
      try {
        const run = await singerModel(modelUrl);
        const track = await trackWithModel(resample(read, sampleRate, frames), run, (p, piece) => self.postMessage({ id, progress: p, piece: wantTrack ? piece : undefined }));
        // 4.56: the whole line, for the Melody piano part to read its own notes from
        if (wantTrack) {
          self.postMessage({ id, notes: [], line: null, track, by: 'model' }, [track.midi.buffer, track.clear.buffer]);
          return;
        }
        self.postMessage({ id, notes: syl.map((s) => readSyllable(track, s)), line: singerLine(track, syl), by: 'model' });
        return;
      } catch (err) {
        self.postMessage({ id, warn: String((err && err.message) || err) });
      }
    }
    if (wantTrack) {
      self.postMessage({ id, error: 'The singer reader add-on is needed' });
      return;
    }
    // 4.19: the singer's whole line through each syllable ({ p, c, q }), the lead voice only
    const line = [];
    const notes = melodyFromAudio(read, sampleRate, syl, line);
    self.postMessage({ id, notes, line, by: 'own' });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
