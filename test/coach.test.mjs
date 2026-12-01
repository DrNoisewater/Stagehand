// 4.37: the Coach picks: close songs, sections to fix, songs like your mastered ones, styles, today's plan.
import assert from 'node:assert/strict';
import { buildCoach, findSection, drillSpeed, likeness } from '../src/renderer/js/coach-math.js';
const { coachRuns } = await import('../src/main/services/coach.js').then((m) => m.default || m);

const song = (id, artist, o = {}) => ({ id, title: id, artist, length: 200, tempo: 120, year: 1994, tuning: 'E Standard',
  arrangements: [{ type: 'lead', notes: o.notes || 600, represent: true }],
  sections: [{ name: 'verse', label: 'Verse 1', start: 10, end: 30 }, { name: 'chorus', label: 'Chorus 1', start: 30, end: 50 }, { name: 'chorus', label: 'Chorus 2', start: 70, end: 90 }, { name: 'solo', label: 'Solo 1', start: 90, end: 110 }], ...o });
const songs = [song('a', 'Nirvana'), song('b', 'Nirvana'), song('c', 'Soundgarden', { tempo: 118 }), song('d', 'Pearl Jam'), song('e', 'Mozart Shredders', { notes: 3000, year: 2015, tempo: 200 }),
  song('f', 'Alice in Chains', { tuning: 'Eb Standard' }), song('g', 'Muddy Waters', { year: 1955, tempo: 90, notes: 400 })];
const now = Date.now();
const S = (songId, acc, secs, speed = 1, ago = 1) => ({ songId, part: 'lead', seconds: 200, accuracy: acc, notes: 300, hit: Math.round(acc * 300), speed, at: now - ago * 86400000, sections: secs });
const sessions = [
  S('a', 0.96, [['Verse 1', 40, 40], ['Chorus 1', 39, 40], ['Solo 1', 35, 40]]),
  S('b', 0.82, [['Verse 1', 40, 40], ['Chorus 2', 20, 40], ['Solo 1', 25, 40]]),
  S('b', 0.84, [['Verse 1', 40, 40], ['Chorus 2', 22, 40], ['Solo 1', 27, 40]]),
  S('c', 0.9, [['Solo 1', 30, 40]], 0.7),
];
const runs = coachRuns(sessions);
assert.equal(runs.find((r) => r.songId === 'b').best, 0.84);
assert.equal(runs.find((r) => r.songId === 'c').best, null, 'a slow run is not a full-speed best');
const tags = { nirvana: [['grunge', 1], ['alternative rock', 0.6]], soundgarden: [['grunge', 1], ['heavy metal', 0.4]], 'pearl jam': [['grunge', 1]], 'alice in chains': [['grunge', 0.8], ['heavy metal', 0.7]], 'mozart shredders': [['neoclassical', 1]], 'muddy waters': [['blues', 1]] };
const c = buildCoach({ songs, runs, tags, now });
assert.equal(c.part, 'lead');
assert.deepEqual(c.close.map((x) => x.song.id), ['b', 'c'], 'nearly mastered: b (84%), then c (90% but slower)');
assert.equal(c.drills[0].song.id, 'b');
assert.equal(c.drills[0].label, 'Chorus 2', 'the section costing the most notes first');
assert.deepEqual([c.drills[0].start, c.drills[0].end], [70, 90], 'found where Chorus 2 is');
assert.equal(c.drills[0].speed, 0.7);
const nextIds = c.next.map((p) => p.song.id);
assert.ok(nextIds.indexOf('d') < nextIds.indexOf('g') || !nextIds.includes('g'), 'grunge before blues for a grunge player');
assert.ok(!nextIds.includes('a'), 'mastered songs are not suggested');
assert.ok(likeness(songs[0], songs[4], 'lead', tags, 3).score < likeness(songs[0], songs[3], 'lead', tags, 3).score, 'far too hard scores low');
assert.deepEqual(c.today.map((x) => x.kind), ['warm', 'skill', 'fix', 'fix', 'run', 'new']);
// techniques: the weakest kind across your songs gets its lesson in today's plan
const sk = buildCoach({ songs, runs, tags, now, skills: { lead: { single: [95, 100], bend: [30, 60], slide: [5, 10] } } });
assert.equal(sk.techniques[0].kind, 'bend', 'weakest first');
assert.ok(!sk.techniques.some((x) => x.kind === 'slide'), 'too few notes to tell');
assert.equal(sk.today[1].lesson.id, 'bends');
assert.equal(sk.today[1].level, 1);
assert.equal(findSection(songs[0], 'Chorus 2').start, 70);
assert.equal(drillSpeed(0.95), 0.9);
const fresh = buildCoach({ songs, runs: [], tags, now });
assert.ok(fresh.starter.length && fresh.starter[0].song.id === 'g', 'a new player starts on the easiest song');
console.log('PASS coach: close songs, drills found in the song, likeness, styles, today’s plan, starter songs');
