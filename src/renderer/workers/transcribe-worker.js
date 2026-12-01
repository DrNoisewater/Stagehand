/* Your own parts: works out the notes in a recording, away from the page and the sound. */
import { transcribe } from '../js/transcribe.js';

self.onmessage = (e) => {
  const { id, pcm, sr, opts } = e.data;
  try {
    self.postMessage({ id, result: transcribe(new Float32Array(pcm), sr, opts) });
  } catch (err) {
    self.postMessage({ id, error: String((err && err.message) || err) });
  }
};
