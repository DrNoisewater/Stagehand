/**
 * 4.58: the music on its way into the headset's speakers. The PC sends the song in small pieces, each saying when
 * its first sample should be heard (on the PC's clock); this keeps the last two seconds and reads them out at
 * exactly that moment, running a hair faster or slower when the two clocks drift, so the notes you see and the
 * song you hear stay together. Pure: headaudio-worklet.js runs it, test/companion-sound.test.mjs checks it.
 */
export class HeadRing {
  constructor(outRate) {
    this.outRate = outRate;
    this.rate = 48000; // the song's own
    this.cap = 96000;
    this.L = new Float32Array(this.cap);
    this.R = new Float32Array(this.cap);
    this.from = 0; // samples held: from … end
    this.end = 0;
    this.at0 = null; // the PC's time (ms) of sample 0
    this.k = null; // the PC's time heard when this worklet's clock was 0 (ms)
    this.pos = null; // where we're reading
    this.gain = 0;
    this.late = 0; // samples that weren't there in time (since asked)
    this.last = [0, 0];
  }
  reset() {
    this.from = this.end = 0;
    this.at0 = null;
    this.pos = null;
  }
  /** A piece: idx its first sample's number, at when that sample should be heard, d Int16 left and right in turn. */
  push(idx, at, rate, d) {
    if (rate !== this.rate || idx < this.end || idx > this.end + rate) {
      this.reset();
      this.rate = rate;
      this.from = this.end = idx;
    }
    const n = d.length >> 1;
    for (let i = this.end; i < idx; i++) (this.L[i % this.cap] = 0), (this.R[i % this.cap] = 0); // a piece lost
    for (let i = 0; i < n; i++) {
      const j = (idx + i) % this.cap;
      this.L[j] = d[i * 2] / 32768;
      this.R[j] = d[i * 2 + 1] / 32768;
    }
    this.end = idx + n;
    this.from = Math.max(this.from, this.end - this.cap);
    const a = at - (idx / rate) * 1000;
    if (this.at0 == null || Math.abs(a - this.at0) > 40) this.at0 = a;
    else this.at0 += (a - this.at0) * 0.03;
  }
  /** What the PC's clock says when this worklet's clock reads 0 and that sound reaches your ears. */
  sync(k) {
    this.k = this.k == null || Math.abs(k - this.k) > 40 ? k : this.k + (k - this.k) * 0.1;
  }
  /** Fills outL and outR (time: this worklet's clock at their first sample, seconds). */
  pull(outL, outR, time) {
    const n = outL.length;
    if (this.at0 == null || this.k == null) {
      this.gain = 0;
      return;
    }
    const want = ((time * 1000 + this.k - this.at0) / 1000) * this.rate;
    let err = this.pos == null ? Infinity : want - this.pos;
    if (Math.abs(err) > this.rate * 0.05) {
      this.pos = want; // a seek, a hiccup: straight there, fading in
      this.gain = 0;
      err = 0;
    }
    const step = (this.rate / this.outRate) * (1 + Math.max(-0.004, Math.min(0.004, (err / this.rate) * 0.6)));
    const up = 1 / (this.outRate * 0.004);
    for (let i = 0; i < n; i++) {
      const j = Math.floor(this.pos);
      if (j - 1 >= this.from && j + 2 < this.end) {
        const f = this.pos - j;
        this.gain = Math.min(1, this.gain + up);
        this.last[0] = this._read(this.L, j, f);
        this.last[1] = this._read(this.R, j, f);
      } else {
        if (this.pos > 0 && j + 2 >= this.end) this.late++;
        this.gain = Math.max(0, this.gain - up);
      }
      outL[i] = this.last[0] * this.gain;
      outR[i] = this.last[1] * this.gain;
      this.pos += step;
    }
  }
  /** Between samples: a smooth curve through four of them. */
  _read(b, j, f) {
    const c = this.cap;
    const a = b[(j - 1) % c];
    const x = b[j % c];
    const y = b[(j + 1) % c];
    const z = b[(j + 2) % c];
    return x + 0.5 * f * (y - a + f * (2 * a - 5 * x + 4 * y - z + f * (3 * (x - y) + z - a)));
  }
}
