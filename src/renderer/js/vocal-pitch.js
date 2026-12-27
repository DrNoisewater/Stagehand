/** A reader over 16-bit PCM (interleaved; channels are averaged). */
export function pcmReader(pcm, channels, frames) {
  return (start, out) => {
    for (let i = 0; i < out.length; i++) {
      const k = start + i;
      if (k < 0 || k >= frames) {
        out[i] = 0;
        continue;
      }
      let v = 0;
      for (let c = 0; c < channels; c++) v += pcm[k * channels + c];
      out[i] = v / (channels * 32768);
    }
  };
}
