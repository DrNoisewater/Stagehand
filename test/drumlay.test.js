// A drum chart laid onto a recording by the sound alone (core/drumlay.js): a made-up song with bass, a guitar and drums.
const assert = require('node:assert');
const { listen, lay } = require('../src/main/core/drumlay');

let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
/** A groove that changes from bar to bar: [{ t, p }] over so many seconds. */
function song(s, seconds, tempo) {
  seed = s;
  const notes = [];
  const step = 60 / tempo / 2;
  for (let i = 0, t = 0; t < seconds; i++, t += step) {
    notes.push({ t, p: 'hat' });
    if (i % 8 === 0 || rnd() < 0.25) notes.push({ t, p: 'kick' });
    if (i % 8 === 4 || rnd() < 0.08) notes.push({ t, p: 'snare' });
    if (i % 32 === 31) notes.push({ t: t + step / 2, p: 'tom1' });
  }
  return notes;
}
const RATE = 44100;
function sound(notes, seconds) {
  const x = new Float32Array(seconds * RATE);
  for (let i = 0; i < x.length; i++) {
    const t = i / RATE;
    x[i] = 0.12 * Math.sin(2 * Math.PI * (55 + 14 * (Math.floor(t * 1.9) % 3)) * t) + 0.08 * Math.sin(2 * Math.PI * 330 * t + Math.sin(t * 5)) + 0.01 * (rnd() - 0.5);
  }
  for (const n of notes) {
    const at = Math.round(n.t * RATE);
    const [len, f, noise] = { kick: [0.12, 60, 0.02], snare: [0.1, 220, 0.5], hat: [0.03, 0, 0.25], tom1: [0.15, 180, 0.05] }[n.p];
    let last = 0;
    for (let i = 0; i < len * RATE && at + i < x.length; i++) {
      const fall = Math.exp((-5 * i) / (len * RATE));
      const w = rnd() - 0.5;
      x[at + i] += fall * (0.5 * Math.sin((2 * Math.PI * f * i) / RATE) + noise * (n.p === 'hat' ? w - last : w));
      last = w;
    }
  }
  const pcm = new Int16Array(x.length * 2);
  for (let i = 0; i < x.length; i++) pcm[2 * i] = pcm[2 * i + 1] = Math.max(-32768, Math.min(32767, x[i] * 24000));
  return pcm;
}

(async () => {
  const played = song(11, 80, 118).map((n) => ({ ...n, t: n.t + 2.5 }));
  const heard = await listen(sound(played, 84), RATE);
  const by = (a, b) => played.map((n) => ({ ...n, t: (n.t - b) / a }));

  // the same song, charted to another copy of it: a bit faster, and starting earlier
  for (const [a, b] of [[1, 0], [1.003, 1.7], [0.996, -2.2]]) {
    const got = lay(by(a, b), heard);
    assert.ok(got, `speed ${a}, shift ${b}`);
    assert.equal(got.notes.length, played.length);
    const off = got.notes.map((n, i) => Math.abs(n.t - played[i].t)).sort((x, y) => x - y);
    assert.ok(off[off.length >> 1] < 0.01 && off[Math.floor(off.length * 0.98)] < 0.03, `speed ${a}: ${off[off.length >> 1]} ${off[Math.floor(off.length * 0.98)]}`);
  }
  // another song, even at the same tempo; and a version with eight bars left out in the middle: neither is this recording
  assert.equal(lay(song(99, 80, 118), heard), null);
  assert.equal(lay(song(5, 80, 131), heard), null);
  assert.equal(lay(played.filter((n) => n.t < 30 || n.t > 47).map((n) => (n.t > 47 ? { ...n, t: n.t - 16.6 } : n)), heard), null);
  // the right song, but a third of its kicks and snares are in the wrong place: not accurate enough
  assert.equal(lay(played.map((n) => (n.p !== 'hat' && rnd() < 0.34 ? { ...n, t: n.t + 0.12 } : n)), heard), null);
  // hardly any drums: nothing to go by
  assert.equal(lay(played.slice(0, 20), heard), null);
  console.log('drumlay: all good');
})();
