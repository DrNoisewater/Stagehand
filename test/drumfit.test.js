// A drum chart laid onto a recording (core/drumfit.js): made-up songs, no sound.
const assert = require('assert');
const { fit } = require('../src/main/core/drumfit');
const ok = (n, f) => (f(), console.log('  ok', n));
let seed = 7;
const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);

/** A song in the chart's own time: verses, choruses, fills; the groove repeats, the fills and crashes don't. */
function song(secs = 200, bpm = 124, s = 3) {
  seed = s;
  const b = 60 / bpm;
  const N = [];
  const grooves = Array.from({ length: 3 }, () => Array.from({ length: 8 }, (_, i) => i === 0 || rnd() < 0.35));
  for (let bar = 0; bar * 4 * b < secs; bar++) {
    const t = bar * 4 * b;
    const g = grooves[Math.floor(bar / 16) % 3];
    if (bar % 8 === 7) {
      for (let i = 0; i < 16; i++) if (rnd() < 0.7) N.push({ t: t + (i * b) / 4, p: ['snare', 'tom1', 'tom2', 'floor'][Math.floor(rnd() * 4)], v: 0.8 });
      continue;
    }
    if (bar % 8 === 0) N.push({ t, p: 'crash', v: 0.8 });
    for (let i = 0; i < 8; i++) {
      if (i || bar % 8) N.push({ t: t + (i * b) / 2, p: Math.floor(bar / 16) % 2 ? 'ride' : 'hat', v: 0.8 });
      if (g[i]) N.push({ t: t + (i * b) / 2, p: 'kick', v: 0.8 });
      if (i === 2 || i === 6) N.push({ t: t + (i * b) / 2, p: 'snare', v: 0.8 });
    }
  }
  return N.sort((x, y) => x.t - y.t);
}
/** ...and as it's read off a recording: at its own speed and start, a bit off, some missed, some made up, cymbals mixed up. */
function heard(N, { a = 1, b = 0, miss = 0.15, extra = 0.12, wobble = 0.008, drift = () => 0 } = {}) {
  const out = [];
  for (const n of N) {
    if (rnd() < miss) continue;
    const t = a * n.t + b + drift(n.t) + (rnd() + rnd() - 1) * wobble;
    if (t < 0) continue;
    const p = n.p === 'ride' && rnd() < 0.4 ? 'hat' : n.p;
    out.push({ t, p, v: 0.5 + rnd() * 0.4, c: 0.9, ...(p === 'hat' && rnd() < 0.2 ? { o: 1 } : {}) });
  }
  const end = out[out.length - 1].t;
  for (let i = 0; i < N.length * extra; i++) out.push({ t: rnd() * end, p: ['kick', 'snare', 'hat', 'crash'][Math.floor(rnd() * 4)], v: 0.4, c: 0.5 });
  return out.sort((x, y) => x.t - y.t);
}
const off = (f, N, map) => {
  const at = N.map((n) => [n.p, map(n.t)]);
  const d = f.notes.map((n) => at.reduce((m, [p, t]) => (p === n.p ? Math.min(m, Math.abs(t - n.t)) : m), 9)).sort((x, y) => x - y);
  return d[Math.floor(d.length * 0.9)];
};

ok('another start and speed: every note where it belongs', () => {
  const N = song();
  const f = fit(N, heard(N, { a: 1.0031, b: 2.43 }));
  assert.ok(f, 'fits');
  assert.equal(f.notes.length, N.length);
  assert.ok(f.good > 0.75 && f.own === 0, JSON.stringify([f.good, f.own]));
  assert.ok(off(f, N, (t) => 1.0031 * t + 2.43) < 0.012);
});
ok('a groove that repeats every bar still lands on the right bar', () => {
  for (let s = 1; s < 7; s++) {
    const N = song(150, 100 + s * 11, s * 31);
    const f = fit(N, heard(N, { b: -1.7 - s, miss: 0.25, extra: 0.2 }));
    assert.ok(f, `song ${s} fits`);
    assert.ok(Math.abs(f.shift - (-1.7 - s)) < 0.03, `song ${s}: ${f.shift}`);
  }
});
ok('a chart that drifts is followed', () => {
  const N = song(220);
  const drift = (t) => 0.07 * Math.sin(t / 35);
  const f = fit(N, heard(N, { b: 0.8, drift }));
  assert.ok(f && off(f, N, (t) => t + 0.8 + drift(t)) < 0.02);
});
ok('a stretch played differently keeps what was read', () => {
  const N = song(200);
  const other = song(200, 97, 99).filter((n) => n.t > 80 && n.t < 112);
  const H = [...heard(N.filter((n) => n.t < 80 || n.t > 112), { b: 1 }), ...heard(other, { b: 1, miss: 0, extra: 0 })].sort((x, y) => x.t - y.t);
  const f = fit(N, H);
  assert.ok(f && f.own > 0.05 && f.own < 0.3, JSON.stringify(f && [f.good, f.own]));
  const mid = f.notes.filter((n) => n.t > 90 && n.t < 105);
  const real = H.filter((n) => n.t > 90 && n.t < 105);
  assert.ok(mid.filter((n) => real.some((x) => x.p === n.p && x.t === n.t)).length > mid.length * 0.95);
});
ok('another song altogether is refused', () => {
  for (let s = 1; s < 6; s++) assert.equal(fit(song(200, 118 + s * 4, s * 13), heard(song(200, 131, 500 + s))), null, `song ${s}`);
});
ok('ghost notes and accents stay what the chart says, open hi-hats come from the recording', () => {
  const N = song().map((n, i) => (n.p === 'snare' && i % 5 === 0 ? { ...n, g: 1 } : n.p === 'kick' && i % 7 === 0 ? { ...n, a: 1 } : n));
  const f = fit(N, heard(N, { b: 1 }));
  assert.ok(f.notes.every((n, i) => (!N[i].g || n.v <= 0.32) && (!N[i].a || n.v >= 0.9)));
  assert.ok(f.notes.some((n) => n.o));
});
ok('and it is quick', () => {
  const N = song(420, 180, 8);
  const H = heard(N, { b: 3 });
  const t = Date.now();
  assert.ok(fit(N, H));
  console.log(`     ${N.length} notes in ${Date.now() - t} ms`);
});
console.log('drumfit: all good');
