/** What you play and how it's shown: the one choice of instrument, and the ghost's hands on the finished part.
 *  node --no-warnings test/play.test.mjs */
import assert from 'node:assert/strict';

const store = { 'stagehand.playAs': 'karaoke' };
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] };
globalThis.window = Object.assign(new EventTarget(), { stagehand: {} });
globalThis.document = Object.assign(new EventTarget(), { documentElement: { dataset: {} } });
const pick = await import('../src/renderer/js/pick.js');
const { ghostNotes, handAt } = await import('../src/renderer/js/ghostplayer.js');

const test = (name, fn) => (fn(), console.log(`ok   ${name}`));
const song = (...types) => ({ id: types.join(), title: 'T', hasAudio: true, arrangements: types.map((type) => ({ type, id: type })) });

test('the choice from before is taken over: Karaoke was only the words', () => assert.equal(pick.picked().i, 'voice'));
test('an instrument and the voice are two choices: changing one leaves the other', () => {
  pick.setPick({ i: 'piano', v: false });
  pick.setPick({ v: true });
  assert.deepEqual([pick.picked().i, pick.picked().v], ['piano', true]);
  pick.setPick({ i: 'bass' });
  assert.deepEqual([pick.picked().i, pick.picked().v], ['bass', true]);
  assert.deepEqual(JSON.parse(store['stagehand.pick']), { i: 'bass', v: true }); // kept for next time
});
test('there and back: what a choice opens says the same choice', () => {
  const s = song('lead', 'rhythm', 'bass', 'vocals');
  for (const i of ['lead', 'rhythm', 'bass', 'piano', 'voice']) for (const v of [true, false]) {
    const back = pick.pickOf(pick.modeOf(s, { i, v }));
    assert.equal(back.i, i, `${i} ${v} came back as ${back.i}`);
  }
});

const N = (t, d, midi, hand = 'R') => ({ t, d, midi, hand });
test('a key struck again comes up first, and every note is there', () => {
  const g = ghostNotes([N(1, 0.5, 60), N(1.5, 0.5, 60), N(2, 1, 64), N(3, 1, 10)]);
  assert.equal(g.length, 3); // (10 isn't on a piano)
  assert.deepEqual(g.map((n) => n.start), [1, 1.5, 2]);
  assert.ok(g[0].start + g[0].duration <= 1.45 && g[0].duration > 0.4);
  assert.ok(ghostNotes([N(0, 0.2, 60), N(0.04, 0.2, 60)])[0].duration >= 0.03);
});
test('a hand sets off a moment early, keeps what it still holds, and leaves the other hand alone', () => {
  const g = ghostNotes([N(1, 1, 48, 'L'), N(1, 0.5, 60), N(1, 1.5, 64), N(1.5, 0.5, 67)]);
  const on = (hand, t) => handAt(g, hand, t).map((n) => n.midi);
  assert.deepEqual(on('right', 0.8), []);
  assert.deepEqual(on('right', 0.95), [60, 64]); // on its way
  assert.deepEqual(on('right', 1.2), [60, 64]);
  assert.deepEqual(on('right', 1.45), [64, 67]); // 60 is let go for 67, 64 stays down
  assert.deepEqual(on('left', 1.45), [48]);
});
