import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSing, SingJudge, VoiceTracker, SING_SCORING, SING_LEVELS } from '../src/renderer/js/sing.js';
import { Stats } from '../src/main/services/stats.js';

const song = buildSing([60,64,67,65,62,65,64,60].map((p,i) =>
  ({ t: 1 + i * 0.55, d: 0.48, p, w: i % 4 === 3 ? 'la+' : 'la' })));
function run(level, sing, rate = 60, source = song) {
  const judge = new SingJudge(source.syl, source.lines, level);
  for (let frame = 0; frame < rate * 7; frame++) {
    const t = frame / rate;
    const midi = sing(t);
    judge.push(t, { voiced: midi != null, midi });
    judge.tick(t);
  }
  return judge;
}
test('late entry, low octave, pitch drift and a breath at 30, 60 and 120 fps', () => {
  const sing = t => {
    const n = song.syl.find(x => t >= x.t + 0.14 && t < x.t + 0.5);
    return n ? n.p - 12 + 1.9 + 0.4 * Math.sin(t * 31) : null;
  };
  for (const rate of [30,60,120]) {
    assert.equal(run('easy', sing, rate).hits, 8);
    assert.ok(run('hard', sing, rate).hits < 4);
  }
});
test('silence and unrelated pitches do not complete a line', () => {
  assert.equal(run('easy', () => null).hits, 0);
  const flat = buildSing(song.syl.map(x => ({...x, w: 'la', p: 60})));
  const j = run('easy', () => 66, 60, flat);
  assert.equal(j.hits, 0);
  assert.equal(j.goodLines, 0);
});
test('one burst cannot hit three short repeated syllables', () => {
  const quick = buildSing([1,1.15,1.3].map(t => ({ t, d: 0.15, w: 'go', p: 60 })));
  for (const level of Object.keys(SING_LEVELS)) {
    const j = run(level, t => t >= 1.17 && t < 1.27 ? 60 : null, 60, quick);
    assert.ok(j.hits <= 1);
    if (level === 'easy') assert.equal(j.hits, 1);
  }
});
test('a breath carries a note visually but cannot start another word', () => {
  const tracker = new VoiceTracker();
  tracker.push(1,60);
  const v = tracker.push(1.08,null);
  const j = new SingJudge(song.syl,song.lines,'easy');
  assert.equal(v.voiced,true);
  assert.equal(j.on(0,v),false);
});
test('a missed word leaves a strong line and streak intact', () => {
  const j = run('easy', t => song.syl.find((n,i) => i !== 1 && t >= n.t && t < n.t + n.d)?.p);
  assert.equal(j.hits,7);
  assert.equal(j.streak,2);
});
test('background vocal update preserves past and current targets and scores', () => {
  const j = new SingJudge(song.syl,song.lines,'easy');
  for (let t=0;t<3.48;t+=0.01) {
    const n = song.syl.find(x => t >= x.t && t < x.t + x.d);
    j.push(t,{ voiced: !!n, midi: n?.p });
    j.tick(t);
  }
  const before = j.summary();
  assert.equal(before.goodLines,1);
  j.updateTargets(song.syl.map(x => ({...x,p:75})));
  assert.deepEqual(j.summary(),before);
  assert.equal(j.syl[4].p,62);
  assert.equal(j.syl[5].p,75);
});
test('Easy aims at the steady note while Hard follows the slide', () => {
  const s = { p:60,c:[[0,60],[1,65]] };
  for (const level of ['easy','hard'])
    assert.equal(new SingJudge([],[],level).target(s,1),level === 'hard' ? 65 : 60);
});
test('The existing three levels retain their own best scores', () => {
  assert.deepEqual(Object.keys(SING_LEVELS), ['easy','medium','hard']);
  const stats = new Stats('');
  stats.saveSoon = () => {};
  stats.log({songId:'a',part:'vocals',notes:30,seconds:30,accuracy:0.8,vocal:{level:'easy',scoring:SING_SCORING}});
  assert.equal(stats.best().a.vocals_easy,0.8);
  assert.equal(stats.best().a.vocals_medium,undefined);
});
test('starting mid-line excludes skipped words from score and phrase totals', () => {
  const j=new SingJudge(song.syl,song.lines,'medium');
  j.rewind(2.08);
  for(let t=2.08;t<6;t+=0.01) {
    const n=song.syl.find(x=>t>=x.t && t<x.t+x.d);
    j.push(t,{voiced:!!n,midi:n?.p});
    j.tick(t);
  }
  assert.equal(j.judged,6);
  assert.equal(j.hits,6);
  assert.equal(j.doneLines,1);
  assert.equal(j.accuracy,1);
});
test('rewind applies newly analyzed pitches for the replayed verse', () => {
  const j=run('easy',()=>null);
  const shared=j.updateTargets(song.syl.map(s=>({...s,p:72})));
  assert.equal(shared[0].p,60);
  j.rewind(0);
  assert.equal(shared[0].p,72);
  assert.equal(j.judged,0);
  assert.equal(j.doneLines,0);
});
test('phrase meter agrees with settled Medium and Hard streaks', () => {
  for(const level of ['medium','hard']) {
    const j=run(level,t=>song.syl.find(n=>t>=n.t&&t<n.t+0.18)?.p);
    for(const i of [0,1]) assert.equal(j.phrase(i),j.lineResult[i]);
  }
});
