// Freestyle drums: tidying, triplets or straight, layers and undo, early or late, the loop going round.
globalThis.localStorage = { getItem: () => null, setItem: () => {} };
globalThis.document = { addEventListener() {} }; // the screen's helpers expect a page
globalThis.window = { addEventListener() {} };
const j = await import('../src/renderer/js/drumjam.js');
let bad = 0;
const ok = (c, msg) => { console.log(c ? 'ok  ' : 'FAIL', msg); if (!c) bad++; };
const h = (b, p = 'snare', v = 0.8) => ({ p, b, v, o: 0 });

ok(j.snap(1.27, 4) === 1.25 && j.snap(1.3, 3) === 4 / 3 && j.snap(3.95, 4, 4) === 0, 'snaps, and the very end is the start');
ok(j.gridFor([0.02, 0.26, 0.49, 0.77, 1.01].map((b) => h(b))) === 4, 'straight stays sixteenths');
ok(j.gridFor([0, 0.34, 0.66, 1.01, 1.32, 1.68].map((b) => h(b))) === 3, 'triplets when they clearly fit');
const raw = [h(0.03), h(3.97), h(1.02, 'kick', 0.4), h(0.98, 'kick', 0.9), h(5, 'hat')];
const t = j.shownHits(raw, 4, true);
ok(t.length === 2 && t[0].b === 0 && t[1].p === 'kick' && t[1].v === 0.9, 'tidied: doubles become one, the hardest; beyond the loop is left out');
ok(j.shownHits(raw, 4, false).length === 4 && raw[0].b === 0.03, 'and the times as played are kept');

let loop = j.newLoop();
loop = j.addHit(loop, h(0), '1:0');
loop = j.addHit(loop, h(1), '1:0');
loop = j.addHit(loop, h(2), '1:1');
ok(loop.hits.length === 3 && j.undo(loop).hits.length === 2 && j.undo(j.undo(loop)).hits.length === 0, 'undo takes a layer at a time');
loop = j.change(loop, { hits: [] });
ok(j.undo(loop).hits.length === 3, 'clearing can be undone');
ok(j.undo(j.newLoop()).hits.length === 0, 'nothing to undo is fine');

const ev = j.eventsBetween([h(0), h(3.5)], 4, 3, 8.5);
ok(ev.map((e) => e.beat).join() === '3.5,4,7.5,8', 'the loop goes round without a gap');
let all = [];
for (let from = 0; from < 40; from += 0.37) all = all.concat(j.eventsBetween([h(0), h(2)], 4, from, Math.min(40, from + 0.37)));
ok(all.length === 20 && all.every((e, i) => Math.abs(e.beat - i * 2) < 1e-9), 'bit by bit: each hit once, no drift');

ok(Math.round(j.offBy(1.05, 4, 100)) === 30 && j.offBy(0.98, 4, 120) < 0, 'how far off');
ok(j.timingWord(8) === 'Right on it' && j.timingWord(-40) === 'A touch early' && j.timingWord(40) === 'A touch late' && j.timingWord(-90) === 'Early', 'one friendly word');
ok(j.nextName([]) === 'Beat 1' && j.nextName([{ name: 'Beat 3' }, { name: 'Funky' }]) === 'Beat 4', 'names beats');
const r = await import('../src/renderer/js/looproad.js');
const on = (from, to, once) => { const out = []; r.eachNote([h(0, 'kick'), h(3.5)], 4, from, to, once, (x, b) => out.push(b)); return out.join(); };
ok(on(3, 8.5) === '8,7.5,4,3.5', 'the road shows the next time round before this one ends, furthest first');
ok(on(3, 8.5, true) === '3.5' && on(-4, 0.5) === '0', 'once through stops at the end, and nothing comes before the start');
ok(r.lineAt(0, 8) === 'loop' && r.lineAt(8, 8) === 'loop' && r.lineAt(4, 8) === 'bar' && r.lineAt(-4, 8) === 'bar' && r.lineAt(3, 8) === 'beat', 'where the loop starts over is marked');
ok(r.lanesFor([]).join() === 'hat,snare' && r.lanesFor([h(0, 'kick')]).join() === 'hat,snare' && r.lanesFor([h(0, 'ride'), h(1, 'crash')], ['tom1']).join() === 'crash,tom1,ride', 'the lanes, in the kit’s order');

if (bad) process.exit(1);
console.log('all ok');
