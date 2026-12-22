/* Sing along: reads each syllable's note off the vocals stem, away from the page. */
import { pcmReader } from '../js/vocal-pitch.js';
import { melodyFromAudio, readSyllable, singerLine } from '../js/vocal-melody.js';
import { resample, trackWithModel } from '../js/rmvpe.js';

// 4.50: the singer reader add-on (when it's downloaded), loaded once and kept.
// 4.61: on the graphics card (WebGPU) when there is one, which is many times faster than the one processor core
// it ran on before. Anything wrong with the card, and it's done the old way.
const models = { gpu: null, cpu: null };
let gpuFine = true;

async function gpuThere() {
  if (!gpuFine || !self.navigator || !navigator.gpu) return false;
  const a = await navigator.gpu.requestAdapter({ powerPreference: 'high-performance' }).catch(() => null);
  // (a pretend card, worked out by the processor, is far slower than not using one)
  return !!a && !a.isFallbackAdapter && !/swiftshader|basic render/i.test(`${a.info?.architecture} ${a.info?.description}`);
}

function singerModel(url, where) {
  if (!models[where]) {
    models[where] = (async () => {
      const gpu = where === 'gpu';
      const ort = await import(gpu ? '../vendor/onnxruntime/ort.webgpu.min.mjs' : '../vendor/onnxruntime/ort.wasm.min.mjs');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmPaths = new URL('../vendor/onnxruntime/', import.meta.url).href;
      if (gpu) ort.env.webgpu.powerPreference = 'high-performance';
      const res = await fetch(url);
      if (!res.ok) throw new Error(`The singer reader couldn’t be loaded (${res.status})`);
      const session = await ort.InferenceSession.create(new Uint8Array(await res.arrayBuffer()), gpu ? { executionProviders: ['webgpu', 'wasm'] } : {});
      const run = async (m, n) => (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', m, [1, 128, n]) }))[session.outputNames[0]].data;
      return run;
    })();
    models[where].catch(() => (models[where] = null));
  }
  return models[where];
}

/** The singer's line with the model: on the card if it's there and free, else (or if that fails) on the processor. */
async function trackSinger(url, audio, gpu, onPiece) {
  if (gpu && (await gpuThere())) {
    try {
      const run = await singerModel(url, 'gpu');
      return await trackWithModel(audio, run, onPiece);
    } catch (err) {
      gpuFine = false;
      models.gpu = null;
      console.warn(`The singer reader is back on the processor: ${(err && err.message) || err}`);
    }
  }
  return trackWithModel(audio, await singerModel(url, 'cpu'), onPiece);
}

self.onmessage = async (e) => {
  const { id, dataOffset, channels, sampleRate, syl, modelUrl, wantTrack, gpu } = e.data;
  let { buffer, frames } = e.data;
  try {
    if (dataOffset % 2) buffer = buffer.slice(dataOffset);
    const at = dataOffset % 2 ? 0 : dataOffset;
    frames = Math.min(frames, Math.floor((buffer.byteLength - at) / (2 * channels)));
    const pcm = new Int16Array(buffer, at, frames * channels);
    const read = pcmReader(pcm, channels, frames);
    if (modelUrl) {
      try {
        const track = await trackSinger(modelUrl, resample(read, sampleRate, frames), gpu !== false, (p, piece) => self.postMessage({ id, progress: p, piece: wantTrack ? piece : undefined }));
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
