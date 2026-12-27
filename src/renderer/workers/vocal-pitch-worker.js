/* Sing along: reads each syllable's note off the vocals stem, away from the page. */
import { pcmReader } from '../js/vocal-pitch.js';
import { melodyFromAudio, readSyllable, singerLine, wholeLine } from '../js/vocal-melody.js';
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

/** The model's file, saying how much of it is in (it's 345 MB, a few seconds even from a fast disk). */
async function fetchModel(url, tell) {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`The singer reader couldn’t be loaded (${res.status})`);
  const size = Number(res.headers.get('content-length')) || 0;
  if (!size || !res.body) return new Uint8Array(await res.arrayBuffer());
  const out = new Uint8Array(size);
  const from = res.body.getReader();
  let at = 0;
  let told = 0;
  for (;;) {
    const { done, value } = await from.read();
    if (done) break;
    if (at + value.length > size) throw new Error('The singer reader’s file is damaged');
    out.set(value, at);
    at += value.length;
    if (at - told > size / 25) tell(((told = at) / size) * 0.8);
  }
  return at === size ? out : out.subarray(0, at);
}

function singerModel(url, where, tell = () => {}) {
  if (!models[where]) {
    models[where] = (async () => {
      const gpu = where === 'gpu';
      const ort = await import(gpu ? '../vendor/onnxruntime/ort.webgpu.min.mjs' : '../vendor/onnxruntime/ort.wasm.min.mjs');
      ort.env.wasm.numThreads = 1;
      ort.env.wasm.proxy = false;
      ort.env.wasm.wasmPaths = new URL('../vendor/onnxruntime/', import.meta.url).href;
      if (gpu) ort.env.webgpu.powerPreference = 'high-performance';
      const file = await fetchModel(url, tell);
      tell(0.85);
      const session = await ort.InferenceSession.create(file, gpu ? { executionProviders: ['webgpu', 'wasm'] } : {});
      const run = async (m, n) => (await session.run({ [session.inputNames[0]]: new ort.Tensor('float32', m, [1, 128, n]) }))[session.outputNames[0]].data;
      return run;
    })();
    models[where].catch(() => (models[where] = null));
  }
  return models[where];
}

// Readings nobody wants any more stop after the piece they're on (about 20 seconds of song). The piano's readings go
// at the pace they're told (readerPace in singlane.js): calm leaves a pause as long as the piece took before the next
// one, so the rest of the app stays quick; hold stops between pieces until it's told to go on.
// Singing doesn't wait like that (hurried): somebody is standing at the microphone.
const stopped = new Set();
const hurried = new Set();
let pace = 'full';
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const between = (run, id, piano) => {
  let took = 0;
  return async (m, n) => {
    const easy = () => piano && !hurried.has(id);
    await wait(easy() && pace !== 'full' ? Math.min(1500, took) : 0); // (also lets a stop arrive)
    while (easy() && pace === 'hold' && !stopped.has(id)) await wait(200);
    if (stopped.has(id)) throw new Error('stopped');
    const t = performance.now();
    const out = await run(m, n);
    took = performance.now() - t;
    return out;
  };
};

/** The singer's line with the model: on the card if it's there and free, else (or if that fails) on the processor. */
async function trackSinger(url, audio, gpu, onPiece, id, piano, tell) {
  if (gpu && (await gpuThere())) {
    try {
      const run = await singerModel(url, 'gpu', tell);
      tell(1);
      return await trackWithModel(audio, between(run, id, piano), onPiece);
    } catch (err) {
      if (stopped.has(id)) throw err;
      gpuFine = false;
      models.gpu = null;
      console.warn(`The singer reader is back on the processor: ${(err && err.message) || err}`);
    }
  }
  const run = await singerModel(url, 'cpu', tell);
  tell(1);
  return trackWithModel(audio, between(run, id, piano), onPiece);
}

self.onmessage = async (e) => {
  if (e.data.stop) return void stopped.add(e.data.stop);
  if (e.data.hurry) return void hurried.add(e.data.hurry);
  if (e.data.pace) return void (pace = e.data.pace);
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
        const tell = (p) => wantTrack && self.postMessage({ id, step: 'reader', progress: p });
        const track = await trackSinger(modelUrl, resample(read, sampleRate, frames), gpu !== false, (p, piece) => self.postMessage({ id, progress: p, piece: wantTrack ? piece : undefined }), id, !!wantTrack, tell);
        // 4.56: the whole line, for the Melody piano part to read its own notes from
        if (wantTrack) {
          self.postMessage({ id, notes: [], line: null, track, by: 'model' }, [track.midi.buffer, track.clear.buffer]);
          return;
        }
        self.postMessage({ id, notes: syl.map((s) => readSyllable(track, s)), line: singerLine(track, syl), by: 'model' });
        return;
      } catch (err) {
        if (stopped.delete(id)) return; // nobody is waiting for an answer
        self.postMessage({ id, warn: String((err && err.message) || err) });
      }
    }
    if (wantTrack) {
      if (!syl.length) return void self.postMessage({ id, error: 'The singer reader add-on is needed' });
      // no add-on: Stagehand's own reader follows the voice wherever there are words
      const seconds = frames / sampleRate;
      const track = await wholeLine(read, sampleRate, seconds, syl, async (p, piece) => {
        self.postMessage({ id, progress: p, piece });
        await wait(0);
        if (stopped.has(id)) throw new Error('stopped');
      });
      self.postMessage({ id, track, by: 'own' }, [track.midi.buffer, track.clear.buffer]);
      return;
    }
    // 4.19: the singer's whole line through each syllable ({ p, c, q }), the lead voice only
    const line = [];
    const notes = melodyFromAudio(read, sampleRate, syl, line);
    self.postMessage({ id, notes, line, by: 'own' });
  } catch (err) {
    if (stopped.delete(id)) return;
    self.postMessage({ id, error: String((err && err.message) || err) });
  } finally {
    hurried.delete(id);
  }
};
