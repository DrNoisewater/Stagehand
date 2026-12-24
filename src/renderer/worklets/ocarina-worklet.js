/* Hears the ocarina on the sound thread, so a busy page never makes it late. The hearing itself is QuickEar
 * (js/ocarina.js). A new note is sent the moment it's heard; otherwise a reading goes out about 190 times a second. */
import { QuickEar } from '../js/ocarina.js';

class StagehandOcarina extends AudioWorkletProcessor {
  constructor() {
    super();
    this.ear = new QuickEar(sampleRate);
    this.on = true;
    this.n = 0;
    this.last = null;
    this.port.onmessage = (e) => {
      if (e.data.range) this.ear.setRange(e.data.range);
      if (e.data.stop) this.on = false;
    };
  }

  process(inputs) {
    const x = inputs[0] && inputs[0][0];
    if (!x) return this.on;
    const r = this.ear.push(x);
    const q = r.quick ? r.quick.midi : null;
    const news = (q === null) !== (this.last === null) || (q !== null && Math.abs(q - this.last) > 0.4);
    this.last = q;
    if (news || ++this.n >= 2) {
      this.n = 0;
      this.port.postMessage({ at: currentTime + x.length / sampleRate, q, m: r.tone ? r.tone.midi : null, level: r.level });
    }
    return this.on;
  }
}
registerProcessor('stagehand-ocarina', StagehandOcarina);
