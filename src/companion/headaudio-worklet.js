/* 4.58: plays the song the PC sends, on time (headring.js does the work). */
import { HeadRing } from './headring.js';

class StagehandHead extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ring = new HeadRing(sampleRate);
    this.told = 0;
    this.port.onmessage = (e) => {
      const m = e.data;
      if (m.d) this.ring.push(m.i, m.at, m.rate, m.d);
      else if (m.k != null) this.ring.sync(m.k);
      else if (m.reset) this.ring.reset();
    };
  }
  process(_in, outputs) {
    const o = outputs[0];
    this.ring.pull(o[0], o[1] || o[0], currentTime);
    if (currentTime - this.told > 1) {
      this.told = currentTime;
      if (this.ring.late) this.port.postMessage({ late: this.ring.late / sampleRate });
      this.ring.late = 0;
    }
    return true;
  }
}
registerProcessor('stagehand-head', StagehandHead);
