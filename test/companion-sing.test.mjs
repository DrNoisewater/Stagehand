// Singing in the headset: the lane's sums, the words' marks, what the PC passes on, and the menu's row.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { AHEAD, BEHIND, NOW_X, WIDE, TALL, KIND, xAt, readPart, firstAt, viewMid, stepOf, yAt, laneBars } from '../src/companion/singvr.js';
import { layout, menuModel, W, H, PANEL_W } from '../src/companion/menu.js';
import { Marks } from '../src/companion/chart.js';
import { loadPlace } from '../src/companion/place.js';
import { singNews } from '../src/renderer/js/companion-singnews.js';

const require = createRequire(import.meta.url);
const { Companion } = require('../src/main/services/companion.js');

const notes = [[1, 0.5, 60, 0], [2, 0.5, null, 1], [3, 1, 64, 2], [30, 1, 79, 3]];
const bars = (t, words = new Map()) => {
  const R = readPart(notes);
  const mid = viewMid(R, null, t, 0);
  const out = new Float32Array(100 * 6);
  const n = laneBars(R, t, mid, words, 1.5, out);
  return { R, mid, list: Array.from({ length: n }, (_, i) => Array.from(out.slice(i * 6, i * 6 + 6))) };
};

test('the lane: now is 18% from the left, about three seconds ahead, everything inside it', () => {
  assert.ok(Math.abs(NOW_X - (-WIDE / 2 + 0.18 * WIDE)) < 1e-9);
  assert.ok(Math.abs(xAt(AHEAD) - WIDE / 2) < 1e-9);
  assert.ok(Math.abs(xAt(-BEHIND) + WIDE / 2) < 1e-9);
  for (const t of [0, 0.9, 1.2, 2.4, 3.5, 29]) for (const [x0, x1, y] of bars(t).list) assert.ok(x0 >= -WIDE / 2 && x1 <= WIDE / 2 && x1 > x0 && Math.abs(y) < TALL / 2);
});

test('a half step is always the same height; no note sits beside its neighbours; only what’s in sight is drawn', () => {
  const { R, mid, list } = bars(0.5);
  assert.ok(R.span >= 12 && R.span <= 19);
  assert.ok(Math.abs(yAt(R, mid, mid + 2) - yAt(R, mid, mid + 1) - stepOf(R)) < 1e-9);
  assert.equal(R.near[1], 60);
  assert.equal(firstAt(R, 25), 3);
  assert.equal(list[0][4], KIND.band, 'the room around the note to sing next, first (so it’s behind)');
  assert.ok(list.filter((b) => b[4] === KIND.any).length > 1, 'a word with no note: dashes');
  assert.ok(!list.some((b) => b[0] > xAt(AHEAD + 1)));
});

test('a word sung right turns, a missed one dims, and the view glides', () => {
  const kinds = bars(1, new Map([[0, 1], [2, 0]])).list.map((b) => b[4]);
  assert.ok(kinds.includes(KIND.hit) && kinds.includes(KIND.miss));
  const R = readPart([[1, 1, 50, 0], [5, 1, 74, 1], [9, 1, 50, 2]]);
  const a = viewMid(R, null, 0, 0);
  const b = viewMid(R, a, 4, 0.1);
  assert.ok(b > a && b - a < 6, 'a step towards it, not a jump');
});

test('the words’ marks: only the new ones, all again after a jump back or a new part', () => {
  let n = singNews([null, null, null], null);
  assert.deepEqual([n.ev, n.reset], [[], true]);
  n = singNews(['hit', null, null], n.seen);
  assert.deepEqual([n.ev, n.reset], [[[0, 1]], false]);
  n = singNews(['hit', 'miss', null], n.seen);
  assert.deepEqual([n.ev, n.reset], [[[1, 0]], false]);
  n = singNews(['hit', null, null], n.seen);
  assert.deepEqual([n.ev, n.reset], [[[0, 1]], true]);
  assert.equal(singNews(['hit'], n.seen).reset, true);
  const marks = new Marks();
  marks.sing({ ev: [[0, 1], [1, 0]] });
  assert.deepEqual([...marks.words], [[0, 1], [1, 0]]);
  marks.sing({ reset: true, ev: [[0, 1]] });
  assert.equal(marks.words.size, 1);
  marks.clear();
  assert.equal(marks.words.size, 0);
});

/** The PC's service with no network: what it sends to a paired headset. */
function service() {
  const got = [];
  const s = new Companion({ settings: { get: () => ({}), set() {} }, library: { get: () => null, list: () => [] }, staticDir: '.', dataDir: '.' });
  const conn = { device: { id: 'q' }, send: (t) => got.push(JSON.parse(t)) };
  s.conns.add(conn);
  const cmds = [];
  s.on('cmd', (c) => cmds.push(c));
  return { s, conn, got, cmds };
}

test('the PC passes on the part, your voice and the card, and a headset joining late gets every mark', () => {
  const { s, conn, got } = service();
  s.pushChart({ song: 's1', aside: true, sing: { notes }, canSing: true, singOn: true });
  assert.equal(got.at(-1).sing.notes.length, 4);
  const sing = { v: 61.25, ok: true, lines: 1, of: 2, streak: 3, acc: 0.5 };
  s.pushState({ song: { id: 's1' }, sing: { ...sing, ev: [[0, 1]], reset: true } });
  s.pushState({ song: { id: 's1' }, sing: { ...sing, ev: [[1, 0]] }, prep: { what: 'sing', says: 'Warming up', share: 0.4, left: '', holds: true } });
  assert.deepEqual(got.at(-1).sing.ev, [[1, 0]]);
  assert.equal(got.at(-1).sing.v, 61.25);
  assert.deepEqual(got.at(-1).prep, { what: 'sing', title: '', says: 'Warming up', left: '', share: 0.4, holds: true });
  s._catchUp(conn);
  assert.deepEqual(got.at(-1).sing.ev, [[0, 1], [1, 0]]);
  assert.equal(got.at(-1).sing.reset, true);
  s.pushState({ song: { id: 's1' }, prep: { what: 'piano', title: 'Creating your piano part', share: null } });
  assert.equal(got.at(-1).sing, undefined);
  assert.equal(got.at(-1).prep.share, null);
});

test('from the headset: only Sing along on or off, and its level', () => {
  const { s, conn, cmds } = service();
  const say = (m) => s._message(conn, m);
  say({ type: 'sing-set', k: 'on', v: true });
  say({ type: 'sing-set', k: 'level', v: 'hard' });
  say({ type: 'sing-set', k: 'level', v: 'expert' });
  say({ type: 'sing-set', k: 'on', v: 'yes' });
  say({ type: 'sing-set', k: 'mic', v: true });
  assert.deepEqual(cmds, [{ type: 'sing-set', k: 'on', v: true }, { type: 'sing-set', k: 'level', v: 'hard' }]);
});

test('the menu: a row for singing only on a song with words, and it all fits', () => {
  const ctx = { list: [], songId: 's', title: 'X', parts: [{ id: 'p', type: 'lead' }], partId: 'p', speed: 1, prefs: loadPlace(''), pos: 3, len: 100 };
  const page = (sing) => layout({ ...menuModel(), tab: 'play' }, { ...ctx, sing });
  assert.ok(!page(null).some((b) => /^(sing|slv)/.test(b.id)));
  const levels = [['easy', 'Easy'], ['medium', 'Medium'], ['hard', 'Hard']];
  for (const [sing, want] of [[{ on: false }, ['sing:on']], [{ on: true, level: 'easy', levels }, ['sing:off', 'slv:easy', 'slv:medium', 'slv:hard']], [{ on: true, karaoke: true, level: 'hard', levels }, ['slv:easy', 'slv:medium', 'slv:hard']]]) {
    const btns = page(sing);
    const press = btns.filter((b) => !['label', 'value', 'bar'].includes(b.kind));
    assert.deepEqual(press.filter((b) => /^(sing|slv):/.test(b.id)).map((b) => b.id), want);
    for (const b of btns) assert.ok(b.x >= 0 && b.x + b.w <= W && b.y + b.h <= H, `${b.id} on the panel`);
    for (const b of press) assert.ok(Math.min(b.w, b.h) >= 0.025 / (PANEL_W / W), `${b.id} ${b.w}×${b.h}`);
    for (const [i, a] of press.entries()) for (const c of press.slice(i + 1)) assert.ok(!(a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h), `${a.id} and ${c.id} overlap`);
  }
});
