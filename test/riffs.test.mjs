// Jam riffs: the beat grid, the audio the player reads, and the groove rebuilt on the beat.
// node test/riffs.test.mjs   (the groove part runs in Chromium: a few seconds)
import assert from 'node:assert/strict';
import { riffBeats, wav16 } from '../src/renderer/js/groove.js';
import { parseWav } from '../src/renderer/js/audio-engine.js';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';

// beats: a bar count-in at 120 BPM (2 s), the groove's first step on 2.0 s
{
  const b = riffBeats(2, 120, 6);
  assert.equal(b[0].t, 0, 'beats start with the count-in');
  assert.equal(b.filter((x) => x.m > 0).length, 3, 'bars at 0, 2 and 4 s');
  assert.deepEqual(b.filter((x) => x.m > 0).map((x) => x.t), [0, 2, 4]);
  assert.deepEqual(riffBeats(null, 0, 6), [], 'free time: no grid invented');
  // drums started earlier than Record: the grid still lines up with them
  const c = riffBeats(2.13, 100, 5);
  assert.ok(c.every((x) => Math.abs(((x.t - 2.13) / 0.6) - Math.round((x.t - 2.13) / 0.6)) < 1e-6));
}
// the player's own reader accepts what riffs write
{
  const L = Float32Array.from({ length: 4800 }, (_, i) => Math.sin(i / 7) * 0.5);
  const w = wav16(L, L, 48000);
  const info = parseWav(w.buffer);
  assert.equal(info.sampleRate, 48000);
  assert.equal(info.channels, 2);
  assert.equal(info.frames, 4800);
}
console.log('riffs: beats and audio format passed');

// the groove, rebuilt: in Chromium (OfflineAudioContext)
const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch (_) {
  console.log('riffs: Chromium not available here, groove check skipped');
  process.exit(0);
}
const dir = fileURLToPath(new URL('../src/renderer/', import.meta.url));
const server = http.createServer((req, res) => {
  const f = path.join(dir, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(dir) || !fs.existsSync(f)) return res.writeHead(404).end();
  res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }).end(fs.readFileSync(f));
}).listen(0);
const port = server.address().port;
const b = await chromium.launch();
try {
  const p = await b.newPage();
  await p.goto(`http://localhost:${port}/index.html`, { waitUntil: 'commit' }).catch(() => {});
  const r = await p.evaluate(async (port) => {
    const { renderGroove } = await import(`http://localhost:${port}/js/groove.js`);
    const rate = 48000;
    // rock at 120: count-in until 2 s, the groove from 2 s
    const g = await renderGroove({ pattern: 'rock', bpm: 120, volume: 0.8, firstBeat: 2, from: 2, seconds: 4, rate });
    const loud = (t) => {
      let m = 0;
      for (let i = Math.round(t * rate); i < Math.round((t + 0.03) * rate); i++) m = Math.max(m, Math.abs(g.L[i]));
      return m;
    };
    const quiet = (t) => {
      let m = 0;
      for (let i = Math.round((t - 0.04) * rate); i < Math.round((t - 0.005) * rate); i++) m = Math.max(m, Math.abs(g.L[i]));
      return m;
    };
    const s = await renderGroove({ pattern: null, bpm: 120, seconds: 1, rate });
    return { beats: [0, 0.5, 1, 1.5, 2, 2.5, 3].map(loud), before: quiet(0.5), silence: Math.max(...s.L.map(Math.abs)) };
  }, port);
  for (const [i, v] of r.beats.entries()) assert.ok(v > 0.05, `a hit on beat ${i} (${v})`);
  assert.ok(r.before < r.beats[1] * 0.3, 'nothing just before a count-in click');
  assert.equal(r.silence, 0, 'a riff over nothing: silence, no invented click');
  console.log('riffs: groove rebuilt on the beat passed');
} finally {
  await b.close();
  server.close();
}
