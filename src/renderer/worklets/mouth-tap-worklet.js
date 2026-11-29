/* 4.36: Mouthpiece's ear. Sends the singer's microphone, as it is, to the sound engine in small
 * pieces (stereo, interleaved), as soon as each arrives. It plays nothing. */
class StagehandMouthTap extends AudioWorkletProcessor {
  constructor() {
    super();
    this.out = null;
    this.port.onmessage = (e) => {
      const m = e.data || {};
      if (m.type === 'port') {
        if (this.out) this.out.close();
        this.out = m.port || null;
      }
    };
  }

  process(inputs) {
    const a = inputs[0] && inputs[0][0];
    if (!this.out || !a) return true;
    const d = new Float32Array(a.length * 2);
    for (let i = 0; i < a.length; i++) d[2 * i] = d[2 * i + 1] = a[i];
    this.out.postMessage({ t: 'mouth', d }, [d.buffer]);
    return true;
  }
}

registerProcessor('stagehand-mouth-tap', StagehandMouthTap);
