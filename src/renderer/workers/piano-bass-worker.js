import { pcmReader } from '../js/vocal-pitch.js';
import { bassFromAudio } from '../js/piano-bass.js';

self.onmessage = ({ data: { buffer, wav } }) => {
  const { dataOffset, sampleRate, channels } = wav;
  const frames = Math.min(wav.frames, Math.floor((buffer.byteLength - dataOffset) / (2 * channels)));
  const pcm = dataOffset % 2 ? new Int16Array(buffer.slice(dataOffset, dataOffset + frames * channels * 2))
    : new Int16Array(buffer, dataOffset, frames * channels);
  self.postMessage(bassFromAudio(pcmReader(pcm, channels, frames), sampleRate, frames, (progress) => self.postMessage({ progress })));
};
