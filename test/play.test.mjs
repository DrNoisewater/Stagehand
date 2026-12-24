/** What you play and how it's shown: the one choice of instrument, and the ghost's hands on the finished part.
 *  node --no-warnings test/play.test.mjs */
import assert from 'node:assert/strict';

const store = { 'stagehand.playAs': 'karaoke' };
globalThis.localStorage = { getItem: (k) => store[k] ?? null, setItem: (k, v) => (store[k] = String(v)), removeItem: (k) => delete store[k] };
globalThis.window = Object.assign(new EventTarget(), { stagehand: {} });
globalThis.document = Object.assign(new EventTarget(), { documentElement: { dataset: {} } });
const pick = await import('../src/renderer/js/pick.js');
const { ghostNotes, handAt, withSinger, createGhost } = await import('../src/renderer/js/pianoghost.js');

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
  for (const i of ['lead', 'rhythm', 'bass', 'piano', 'drums', 'voice']) for (const v of [true, false]) {
    const back = pick.pickOf(pick.modeOf(s, { i, v }));
    assert.equal(back.i, i, `${i} ${v} came back as ${back.i}`);
  }
});

test('drums: any song with audio, and sheet music has none', () => {
  assert.equal(pick.canPlay(song('lead'), 'drums'), true);
  assert.equal(pick.canPlay({ ...song('lead'), piece: 'x' }, 'drums'), false);
  assert.equal(pick.modeOf(song(), { i: 'drums', v: false }).mode, 'drums');
  assert.equal(pick.guitarAsideFor('nothing-open'), false);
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
test('the singer’s notes go into the draft where they sing, and nothing near the hands changes', () => {
  const draft = ghostNotes([0, 1, 2, 3, 4, 5, 6, 7, 8, 9].flatMap((t) => [N(t, 0.9, 60), N(t, 0.9, 40, 'L')]));
  const sung = [2.5, 5.5, 6].map((start) => ({ start, duration: 0.4, midi: 72, hand: 'right' }));
  const s = withSinger(draft, sung, 1); // the hands are at 1 s: up to 4 s is on the paper already
  const right = s.filter((n) => n.hand === 'right').map((n) => `${n.start}:${n.midi}`);
  assert.deepEqual(right, ['0:60', '1:60', '2:60', '3:60', '4:60', '5.5:72', '6:72', '7:60', '8:60', '9:60']);
  assert.equal(s.filter((n) => n.hand === 'left').length, 10);
});

// the hands on the wait card: the song's own speed, with nothing read yet and with everything read at once
{
  let next = null;
  globalThis.requestAnimationFrame = (f) => ((next = f), 1);
  globalThis.cancelAnimationFrame = () => (next = null);
  globalThis.document.createElement = () => ({ setAttribute() {}, remove() {}, style: {} });
  const seen = [];
  globalThis.connectGhostPiano = async () => ({ begin() {}, close() {}, accept: (e) => e.state && e.state.time !== undefined && seen.push(e.state.time), piano: { stop() {}, draw() {}, state: { notes: [] }, window: [] } });
  const g = createGhost({ replaceChildren() {} }, {});
  g.begin('song:1', { stage: 'chart' });
  await new Promise((go) => (g.show(true), setInterval(function () { if (g.ok) clearInterval(this), go(); }, 5)));
  g.chart('song:1', { beats: [] }, null, Array.from({ length: 240 }, (_, i) => N(10 + i / 2, 0.4, 60 + (i % 12))));
  let ms = 0;
  const run = (sec) => {
    for (const to = ms + sec * 1000; ms < to; ms += 1000 / 60) next && next(ms);
  };
  run(20);
  const piece = (k) => ({ from: k / 10, to: (k + 1) / 10, midi: Array.from({ length: 260 }, (_, i) => (i % 10 < 7 ? 64 : NaN)) });
  for (let k = 0; k < 10; k++) g.sung('song:1', piece(k));
  run(20);
  const steps = seen.slice(2).map((t, i) => t - seen[i + 1]);
  test('the ghost’s hands never stop and never rush while the part is written', () => {
    assert.ok(seen[0] === 9 && Math.abs(seen[seen.length - 1] - 49) < 0.3, `from ${seen[0]} to ${seen[seen.length - 1]}`);
    assert.ok(Math.min(...steps) > 0.01 && Math.max(...steps) < 0.06, `${Math.min(...steps)} to ${Math.max(...steps)}`);
  });
  g.leave();
  g.begin('song:2', { stage: 'tune' });
  seen.length = 0;
  g.chart('song:2', { beats: [] }, null, Array.from({ length: 240 }, (_, i) => N(10 + i / 2, 0.4, 60)));
  test('the next job for the same song carries on from where the hands were', () => assert.ok(seen[0] > 48));
  g.show(false);
}
