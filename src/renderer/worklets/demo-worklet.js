/* Plays the demo riff as it is made (workers/demo-worker.js): pieces come in on a port of their own,
 * straight from the worker, so a busy page never makes it stutter. It says how far it has played; if
 * it ever runs dry it fades out and back in instead of clicking. */
const FADE = 96;

class StagehandDemo extends AudioWorkletProcessor {
  constructor(opts) {
    super();
    this.q = [];
    this.at = 0;
    this.have = 0;
    this.played = 0;
    this.told = 0;
    this.g = 0; // the fade, 0..1
    this.go = false;
    this.last = false;
    this.dead = false;
    this.start = opts.processorOptions.start;
    this.l = this.r = 0;
    this.port.onmessage = (e) => {
      if (e.data.stop) this.stopping = true;
      if (!e.data.port) return;
      this.from = e.data.port;
      this.from.onmessage = (ev) => {
        this.q.push(ev.data);
        this.have += ev.data.L.length;
        if (ev.data.last) this.last = true;
      };
    };
  }

  process(_in, outputs) {
    if (this.dead) return false;
    const [L, R] = outputs[0];
    const n = L.length;
    if (!this.go && (this.have >= this.start || this.last)) this.go = true;
    let dry = false;
    for (let i = 0; i < n; i++) {
      const p = this.go && this.q[0];
      if (p) {
        this.l = p.L[this.at];
        this.r = p.R[this.at];
        this.have--;
        this.played++;
        if (++this.at >= p.L.length) this.q.shift(), (this.at = 0);
      } else if (this.go) {
        this.go = false; // nothing left: hold the last sample while it fades
        dry = !this.last;
      }
      // (faded over the end of what it has, and over a stop)
      const up = this.go && !this.stopping && !(this.have < FADE && this.g >= 1 && this.last);
      this.g = Math.max(0, Math.min(1, this.g + (up ? 1 : -1) / FADE));
      L[i] = this.l * this.g;
      if (R) R[i] = this.r * this.g;
    }
    if (this.from && (dry || this.played - this.told >= 256)) {
      this.told = this.played;
      this.from.postMessage({ played: this.played, dry });
    }
    if (this.g <= 0 && (this.stopping || (this.last && !this.q.length))) {
      this.dead = true;
      this.port.postMessage({ type: 'ended' });
      return false;
    }
    return true;
  }
}

registerProcessor('stagehand-demo', StagehandDemo);
