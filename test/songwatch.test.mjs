// 4.66: a song never stops for no reason: speakers that go quiet are woken, and a jump back at the very end plays on.
import assert from 'node:assert/strict';
import { songWorld } from './helpers/song-world.mjs';

{
  // the speakers stop taking sound for a while, then come back
  const w = songWorld({ length: 60 });
  const { eng } = w;
  const did = [];
  eng.ctx.resume = async () => did.push('resume');
  eng.ctx.setSinkId = async (id) => did.push(typeof id === 'object' ? 'none' : `to ${id || 'windows'}`);
  eng.sinkId = 'my-speakers';
  const said = [];
  eng.addEventListener('sound', (e) => said.push(e.detail.on));
  await eng.play();
  w.run(3);
  for (let i = 0; i < 3; i++) await eng._check();
  assert.deepEqual([did, said, eng._quiet], [[], [], 0], 'a song that plays well is left alone');
  const take = eng._onMessage.bind(eng);
  eng._onMessage = () => {}; // nothing comes from the player any more
  w.run(1.4);
  await eng._check();
  assert.deepEqual(did, [], 'one quiet look is only a busy page');
  w.run(1);
  const stood = eng.position;
  eng.ctx.state = 'suspended';
  await eng._check();
  await eng._check();
  w.run(3);
  assert.ok(Math.abs(eng.position - stood) < 0.01, `the notes wait for the sound (${stood} → ${eng.position})`);
  assert.deepEqual(did, ['resume', 'resume', 'none', 'to my-speakers'], 'woken, then the speakers opened again');
  assert.deepEqual(said, [false], 'you are told once');
  for (let i = 0; i < 5; i++) await eng._check();
  assert.deepEqual(said, [false], '…and only once');
  assert.equal(eng.playing, true, 'it still means to play');
  eng._onMessage = take;
  eng.ctx.state = 'running';
  w.run(0.5);
  await eng._check();
  assert.deepEqual(said, [false, true], 'and when it is back');
  eng.pause();
  w.done();
  console.log('  ok  speakers that drop out are opened again, and the notes wait for them');
}
{
  // the song reaches its end just as you jump back: it goes on from there
  const w = songWorld({ length: 10, post: 0.06, latency: 0.001 });
  const { eng } = w;
  await eng.play();
  while (w.T < 20) {
    w.run(0.01);
    if (eng.position > 9.8) break;
  }
  let ended = 0;
  eng.addEventListener('ended', () => ended++);
  // (the player is done, the page hasn't heard yet)
  while (w.T < 20 && w.heard() !== null) w.run(0.002);
  assert.equal(ended, 0, 'the page has not heard of the end yet');
  {
    eng.seek(4);
    w.run(1);
    assert.equal(eng.playing, true);
    assert.ok(w.heard() > 4.5 && w.heard() < 5.1, `it sounds from where you went (${w.heard()})`);
  }
  assert.equal(ended, 0, 'the old end did not stop it');
  // and the real end still ends it
  eng.seek(9.5);
  w.run(1.5);
  assert.deepEqual([ended, eng.playing], [1, false]);
  eng.pause();
  w.done();
  console.log('  ok  jumping back at the very end plays on; the real end still ends it');
}
console.log('songwatch: all passed');
