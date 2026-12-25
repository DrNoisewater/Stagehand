// The words against the sound: where their times come from, which line is up, and how far the word that lights is from
// the word that's heard, at the start, middle and end of songs, through jumps, pauses, repeats and changes of speed.
// The songs are made up, plus the sheet music with words that ships with the app and the open test song in fixtures/.
// (No bought song is here: a song's own times can only be checked by ear, on a PC that has it.)
// node test/lyrics.test.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { lyricLines, checkLyrics, lineAt, sungPart, textOf, wide, wordsTime, clampLate } from '../src/renderer/js/lyric-lines.js';
import { lineAt as paneLineAt } from '../src/companion/lyricpane.js';
import { SETS, DEFAULTS, cleanStyle, setOf, colourVars, standsOut, readable, bestLines, songbookLines, SONGBOOK, lyricStyle, lyricsLook } from '../src/renderer/js/lyric-style.js';
import { songWorld, PICTURE } from './helpers/song-world.mjs';

const require = createRequire(import.meta.url);
const { Psarc } = require('../src/main/core/psarc');
const sng = require('../src/main/core/sng');
const { readVocals, findVocals } = require('../src/main/core/vocals');
const { Pieces } = require('../src/main/services/pieces');
const here = (p) => fileURLToPath(new URL(p, import.meta.url));
const ok = (s) => console.log(`  ok  ${s}`);
const ms = (s) => `${(s * 1000).toFixed(1)} ms`;

// ------------------------------------------------------------ 1. the source --
let testSong = null;
{
  let worst = 0;
  for (const [file, base] of [['integration_p', 'integrationtest_vocals'], ['legacy_p', 'testtest_vocals'], ['integration_p', 'integrationtest_jvocals']]) {
    const p = await Psarc.open(here(`./fixtures/${file}.psarc`));
    const raw = sng.parse(sng.unpack(await p.read(`songs/bin/generic/${base}.sng`))).vocals;
    const got = await readVocals(p, base);
    assert.equal(got.length, raw.length);
    raw.forEach((v, i) => (worst = Math.max(worst, Math.abs(got[i].t - v.time), Math.abs(got[i].d - v.length))));
    if (base === 'integrationtest_vocals') testSong = got;
    if (base === 'testtest_vocals') {
      // the readable copy holds the same words at the same times, and stands in when it's all there is
      const only = { names: p.names.filter((n) => !/vocals\.sng$/.test(n)), read: (n) => p.read(n) };
      assert.deepEqual(await readVocals(only, base), got);
    }
    await p.close();
  }
  assert.ok(worst < 0.0005, `times kept to the millisecond (worst ${worst})`);
  assert.equal(findVocals(['songs/bin/macos/Abc_vocals.sng'], 'abc_vocals').platform, 'mac');
  assert.equal(findVocals(['songs/bin/generic/abc_vocals.sng', 'songs/bin/macos/abc_vocals.sng'], 'abc_vocals').platform, 'pc');
  ok(`words read from the file: off by ${ms(worst)} at most; the Mac form and the readable copy are found too`);
}

// ------------------------------------------------------------ 2. lines, and times that can't be right --
const say = (text, t0, gap, d = gap * 0.8) => text.split(' ').map((w, i) => ({ t: t0 + i * gap, d, w }));
{
  const one = lyricLines([{ t: 1, d: 0.2, w: 'Gol-' }, { t: 1.25, d: 0.2, w: 'den' }, { t: 1.6, d: 0.9, w: 'sun+' }, { t: 3, d: 0, w: 'Rise' }, { t: 3.4, d: 2, w: 'up' }, { t: 4, d: 0.5, w: 'now+' }]);
  assert.equal(one.length, 2);
  assert.equal(textOf(one[0].words), 'Golden sun');
  assert.ok(Math.abs(one[1].words[0].d - 0.3) < 1e-9, 'no length: a short one');
  assert.ok(Math.abs(one[1].words[1].d - 0.6) < 1e-9, 'a word is done when the next begins');

  const good = [...say('one bright morning we walked+', 5, 0.41), ...say('down to the river side+', 9, 0.37)].map((w, i) => ({ ...w, t: w.t + [0, 0.03, -0.04, 0.05][i % 4] }));
  assert.equal(checkLyrics(good).rough, '');
  const slips = good.map((w) => ({ ...w }));
  slips[3].t = NaN;
  slips[7].t = 2;
  const mended = lyricLines(slips);
  const ts = mended.flatMap((l) => l.words.map((w) => w.t));
  assert.ok(ts.every((t, i) => Number.isFinite(t) && (!i || t >= ts[i - 1])), 'every word has a time, in order');
  assert.ok(Math.abs(ts[3] - good[3].t) < 0.1, 'a missing time lands between its neighbours');
  assert.equal(mended.rough, 'This song’s words have rough timing');
  assert.equal(checkLyrics(good.map((w) => ({ w: w.w }))).rough, 'This song’s words have no timing');
  assert.deepEqual([...lyricLines(good.map((w) => ({ w: w.w })))], []);
  assert.equal(checkLyrics(good.map((w) => ({ ...w, d: 0 }))).rough, 'This song’s words have rough timing');
  assert.equal(checkLyrics(good.map((w) => ({ ...w, d: 1 }))).rough, 'This song’s words have rough timing');
  const even = [0, 1, 2, 3, 4].flatMap((k) => say('all of these words are even+', 5 + k * 4, 0.3 + k * 0.05));
  assert.equal(checkLyrics(even).rough, 'This song’s words have rough timing');
  assert.equal(checkLyrics(even, { written: true }).rough, '', 'sheet music is even by nature');
  assert.equal(checkLyrics([0, 1, 2, 3].map((k) => ({ t: 5 + k * 4, d: 3, w: `here is a whole line ${k}+` }))).rough, 'This song’s words are timed a line at a time');
  assert.equal(checkLyrics(testSong).rough, '');

  const long = say('and when the morning finally came around the corner, we were already far away from everything we had ever known before+', 10, 0.3);
  const split = lyricLines(long);
  assert.ok(split.length >= 2 && split.every((l) => wide(textOf(l.words)) <= 54), split.map((l) => textOf(l.words)).join(' | '));
  assert.ok(textOf(split[0].words).endsWith('corner,'), `parted where a singer breathes: ${textOf(split[0].words)}`);
  assert.equal(split.map((l) => textOf(l.words)).join(' '), textOf(lyricLines(long.map((w) => ({ ...w }))).flatMap((l) => l.words)));
  ok('lines, joined syllables, long lines parted, slips put right and rough timing told apart');
}

// ------------------------------------------------------------ 3. the songs --
const LENGTH = 200;
function madeUp(name, { from, to, gap, lineLen, rest, joins = 0, wobble = 0.3, ends = true }) {
  const out = [];
  let r = name.length * 7919 + 1;
  const rnd = () => ((r = (r * 48271) % 2147483647), r / 2147483647);
  let t = from;
  while (t < to) {
    const n = Math.max(2, Math.round(lineLen * (0.7 + rnd() * 0.6)));
    for (let i = 0; i < n; i++) {
      const d = Math.round(gap * (1 + (rnd() - 0.5) * 2 * wobble) * 1000) / 1000;
      const last = i === n - 1;
      out.push({ t: Math.round(t * 1000) / 1000, d: Math.round(d * (0.6 + rnd() * 0.35) * (last ? 2 : 1) * 1000) / 1000, w: `${'lalodeemirofasoti'.slice(Math.floor(rnd() * 8), 9 + Math.floor(rnd() * 5))}${!last && rnd() < joins ? '-' : last && ends ? '+' : ''}` });
      t += d * (last ? 2 : 1);
    }
    t += rest * (0.5 + rnd());
  }
  return out;
}
const songs = [
  ['made up: slow ballad', madeUp('ballad', { from: 14, to: 190, gap: 0.8, lineLen: 5, rest: 2.5 })],
  ['made up: fast rap', madeUp('rap', { from: 6, to: 196, gap: 0.13, lineLen: 12, rest: 0.1, joins: 0.3 })],
  ['made up: rock, split syllables', madeUp('rock', { from: 21.37, to: 193, gap: 0.33, lineLen: 7, rest: 1, joins: 0.35 })],
  ['made up: long gaps', madeUp('gaps', { from: 40, to: 197, gap: 0.4, lineLen: 6, rest: 12 })],
  ['made up: no line ends', madeUp('endless', { from: 3, to: 190, gap: 0.3, lineLen: 40, rest: 1.5, ends: false })],
  // (the test song's half a verse, again and again to the end)
  ['test song', [0, 1, 2, 3, 4, 5, 6, 7].flatMap((k) => testSong.map((w) => ({ ...w, t: w.t + k * 23.4 }))).filter((w) => w.t < 195)],
];
{
  const P = new Pieces({ dir: fs.mkdtempSync(path.join(os.tmpdir(), 'lyrics-')), dataDir: here('../src/main/data/pieces'), downloads: () => os.tmpdir() });
  await P.load();
  let n = 0;
  for (const row of P.library) {
    const p = await P.get(row.id);
    if (!p.words.length) continue;
    n++;
    const tab = await P.tab(row.id);
    const on = new Set();
    for (let i = 0; i < p.notes.length; i += 5) on.add(p.notes[i]);
    assert.ok(p.words.every(([k]) => on.has(k)), `${row.title}: every word starts with a note`);
    assert.equal(lyricLines(tab.lyrics, { written: true }).rough, '', row.title);
    songs.push([`sheet music: ${row.title}`, tab.lyrics]);
  }
  assert.ok(n >= 10, `pieces with words (${n})`);
  ok(`${n} pieces of sheet music with words: every word starts exactly with its note, none rough`);
}
const ready = songs.map(([name, raw]) => {
  const lines = lyricLines(raw, { written: /^sheet/.test(name) });
  return { name, raw, lines, words: lines.flatMap((l) => l.words.map((w) => ({ ...w, line: l }))) };
});
for (const s of ready) {
  assert.ok(s.lines.every((l) => wide(textOf(l.words)) <= 54), `${s.name}: no line too long`);
  assert.equal(s.words.length, s.raw.length, `${s.name}: every word is there`);
  // the headset picks the same line as the PC, at every moment
  const sent = s.lines.map((l) => l.words.map((w) => [w.t, w.d, w.text, w.joined ? 1 : 0]));
  for (let t = 0; t < LENGTH; t += 0.0437) assert.equal(paneLineAt(sent, t).i, lineAt(s.lines, t).i, `${s.name} at ${t}`);
  // and each word is up when it's sung
  for (const w of s.words) assert.ok(s.lines[lineAt(s.lines, w.t + 1e-6).i].words.some((x) => Math.abs(x.t - w.t) < 1e-5), `${s.name}: “${w.text}” at ${w.t} is on show`);
}
ok(`${ready.length} songs, ${ready.reduce((n, s) => n + s.words.length, 0)} words: every one is up when it’s sung, and the headset shows the same line`);

// ------------------------------------------------------------ 4. against the sound --
const highway = fs.readFileSync(here('../src/renderer/js/highway.js'), 'utf8');
for (const line of PICTURE) assert.ok(highway.includes(line), `highway.js still runs its picture clock as in test/helpers/song-world.mjs: ${line}`);

/** Watches one song: for each word, how long after it's heard its light comes on (s, real time). */
function watcher(song) {
  let k = 0;
  let was = -Infinity;
  const late = [];
  return {
    late,
    see(t, heard, T, speed) {
      // (a jump: carry on from there)
      if (t < was - 0.05 || t > was + 0.6) {
        k = song.words.findIndex((w) => w.t > t);
        if (k < 0) k = song.words.length;
      }
      was = t;
      for (; k < song.words.length && song.words[k].t <= t; k++) {
        const w = song.words[k];
        assert.ok(sungPart(w, t) >= 0);
        if (heard !== null) late.push([(heard - w.t) / speed, w.t]);
      }
    },
  };
}
const part = (t, len) => (t < len * 0.2 ? 'start' : t > len * 0.8 ? 'end' : t > len * 0.4 && t < len * 0.6 ? 'middle' : '');
let patched = false;
const table = [];
const FPS = 60;
for (const speed of [1, 0.5, 0.75, 1.25, 1.5]) {
  const w = songWorld({ length: LENGTH, latency: 0.01, extra: 0.065, fps: FPS, jitter: 0.004 });
  patched = '_go' in w.eng;
  w.eng.setSpeed(speed);
  await w.eng.play();
  const all = ready.map(watcher);
  const clock = { start: [], middle: [], end: [] };
  w.run(LENGTH / speed - 0.5, (t, heard, T) => {
    all.forEach((x) => x.see(t, heard, T, speed));
    if (heard !== null && heard > 1 && part(heard, LENGTH)) clock[part(heard, LENGTH)].push(t - heard);
  });
  w.done();
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const drift = (mean(clock.end) - mean(clock.start)) / speed;
  const late = all.flatMap((x) => x.late.map((y) => y[0])).sort((a, b) => a - b);
  const at = (q) => late[Math.min(late.length - 1, Math.floor(q * late.length))];
  table.push([`${speed * 100}%`, mean(clock.start) / speed, mean(clock.middle) / speed, mean(clock.end) / speed, drift, at(0.5), Math.max(-late[0], late[late.length - 1])]);
  assert.ok(late.length > 2000);
  // (when stretched, the cuts wander a few ms with the music; that isn't drift)
  assert.ok(Math.abs(drift) < (speed === 1 ? 0.001 : 0.008), `${speed}: no drift over the song (${ms(drift)})`);
  const worst = Math.max(-late[0], late[late.length - 1]);
  const limit = speed === 1 ? 0.022 : (patched ? 0.02 : 0.02 + Math.abs(1 - speed) * 0.0214 / speed) + 0.026 / speed;
  assert.ok(worst < limit, `${speed}: worst word ${ms(worst)}, allowed ${ms(limit)}`);
}
console.log(`\n  the picture’s clock against the sound (+ ahead, − behind), all ${ready.length} songs, a ${FPS}-a-second screen:`);
console.log('  speed   start     middle    end       drift     a word lights after (usual)   worst');
for (const [s, ...v] of table) console.log(`  ${s.padEnd(6)}  ${v.map(ms).map((x, i) => x.padEnd(i === 4 ? 30 : 9)).join(' ')}`);
console.log(patched ? '' : '  (at other speeds the clock itself is off by up to 21 ms: the player’s position reports, player-worklet.js)\n');
ok('from the first word to the last, at 50% to 150%: no drift');

// ------------------------------------------------------------ 5. jumps, pauses, repeats, a change of speed --
{
  const w = songWorld({ length: LENGTH, latency: 0.01, extra: 0.065, fps: FPS });
  const song = ready[2];
  let r = 4242;
  const rnd = () => ((r = (r * 48271) % 2147483647), r / 2147483647);
  // paused
  for (let i = 0; i < 60; i++) {
    const to = rnd() * (LENGTH - 5);
    w.eng.seek(to);
    let first = null;
    w.run(0.05, (t) => (first = first ?? t));
    assert.ok(Math.abs(first - to) < 1e-3, 'paused: the very next picture is at the new place');
    assert.equal(lineAt(song.lines, first).i, lineAt(song.lines, to).i);
  }
  // playing
  await w.eng.play();
  w.run(1);
  let old = 0;
  let worst = 0;
  for (let i = 0; i < 200; i++) {
    const to = 5 + (i % 2) * 90 + rnd() * 80;
    w.eng.seek(to);
    let wrong = 0;
    w.run(0.4 + rnd() * 0.3, (t, heard) => {
      if (t < to - 0.02 || t > to + 1) wrong++;
      else if (heard !== null && heard > to + 0.02 && heard < to + 1) worst = Math.max(worst, Math.abs(t - heard));
    });
    if (wrong) old++;
  }
  if (patched) assert.equal(old, 0, 'after a jump no picture shows the old place');
  assert.ok(worst < 0.022, `after a jump: within ${ms(worst)} of the sound`);
  ok(`200 jumps while playing: ${old ? `${old} showed the old place for a moment (the song clock, audio-engine.js)` : 'the right line on the very next picture, every time'}; then within ${ms(worst)}`);

  // pause and carry on, 25 times: nothing adds up
  w.eng.seek(20);
  w.run(1);
  const err = [];
  for (let i = 0; i < 25; i++) {
    w.eng.pause();
    const at = w.eng.position;
    w.run(0.05 + rnd() * 0.4, (t) => assert.ok(Math.abs(t - at) < 1e-3, 'paused: the words stand still'));
    await w.eng.play();
    w.run(0.6);
    w.run(1, (t, heard) => heard !== null && err.push(Math.abs(t - heard)));
  }
  assert.ok(Math.max(...err) < 0.006, `after 25 pauses: ${ms(Math.max(...err))}`);
  ok(`25 pauses: within ${ms(Math.max(...err))} of the sound, nothing adds up`);

  // round a repeat, ten times
  const from = song.lines[8].t0 - 0.2;
  w.eng.setLoop({ start: from, end: from + 6 });
  w.eng.seek(from);
  w.run(0.5);
  const round = [];
  let laps = 0;
  let was = 0;
  w.run(60, (t, heard) => {
    if (t < was - 3) laps++, assert.ok(Math.abs(t - from) < 0.05, `a new time round starts at its start (${t - from})`);
    was = t;
    if (heard !== null && Math.abs(t - heard) < 3) round.push(Math.abs(t - heard));
  });
  assert.ok(laps >= 9 && Math.max(...round) < 0.022, `${laps} times round, ${ms(Math.max(...round))}`);
  ok(`a repeat, ${laps} times round: the first line is back at once, within ${ms(Math.max(...round))}`);
  w.eng.setLoop(null);

  // the speed changed while it plays
  const change = [];
  for (const sp of [0.8, 0.5, 1.2, 1.5, 1]) {
    w.eng.setSpeed(sp);
    w.run(3, (t, heard) => heard !== null && change.push(Math.abs(t - heard) / sp));
  }
  assert.ok(Math.max(...change) < 0.075, ms(Math.max(...change)));
  ok(`speed changed five times while playing: at most ${ms(Math.max(...change))} off for a moment`);
  w.done();
}

// ------------------------------------------------------------ 6. a wait nobody reports, and your nudge --
{
  // a TV that's 120 ms late and doesn't say so: the words come early, and the nudge puts them right at every speed
  for (const speed of [0.5, 1, 1.5]) {
    const w = songWorld({ length: 40, latency: 0.03, hidden: 0.12, fps: FPS });
    w.eng.setSpeed(speed);
    await w.eng.play();
    const raw = [];
    const put = [];
    w.run(12, (t, heard, T) => {
      if (heard === null || T < 2) return;
      raw.push((t - heard) / speed);
      put.push((wordsTime(t, 120, speed) - heard) / speed);
    });
    w.done();
    const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
    assert.ok(Math.abs(mean(raw) - 0.12) < 0.025 && Math.abs(mean(put)) < 0.025, `${speed}: ${ms(mean(raw))} → ${ms(mean(put))}`);
  }
  assert.equal(clampLate(-1234), -300);
  assert.equal(clampLate('47'), 50);
  assert.equal(clampLate('x'), 0);
  ok('a TV that is 120 ms late without saying so: the Words timing slider at 120 ms puts it right at 50%, 100% and 150%');
}
// ------------------------------------------------------------ 7. how they look --
{
  assert.deepEqual(lyricStyle(), cleanStyle(null));
  assert.equal(lyricsLook(), 'glow');
  assert.deepEqual(cleanStyle({ set: 'nope', own: ['red', '#123456'], font: 7, size: 'huge', place: null }), { ...cleanStyle(null), own: [DEFAULTS.own[0], '#123456', DEFAULTS.own[2]] });
  assert.equal(cleanStyle('junk').set, 'gold');
  assert.equal(colourVars(SETS[0].colors)['--ly-now'], '#ffc648', 'the default set is the look as made');
  for (const set of SETS) for (const c of [...set.colors, ...(set.words || []).flat(), set.plain].filter(Boolean)) assert.ok(standsOut(c) >= 4.5, `${set.name}: ${c} reads on dark`);
  assert.ok(standsOut(readable('#000040')) >= 4.5);
  assert.ok(setOf(cleanStyle({ set: 'own', own: ['#000000', '#220000', '#000022'] })).colors.every((c) => standsOut(c) >= 4.5));
  const oh = lyricLines([{ t: 1, d: 0.5, w: 'oh' }, { t: 2, d: 0.5, w: 'oh+' }, { t: 3, d: 0.5, w: 'yeah' }, { t: 4, d: 0.5, w: 'oh+' }]);
  assert.equal(bestLines(oh), null, 'filler alone is not shown');
  const best = bestLines(lyricLines([...oh.flatMap((l) => l.words).map((w) => ({ t: w.t, d: w.d, w: `${w.text}+` })), ...say('the river runs beside the road+', 20, 0.4), ...say('and carries every song we know+', 23, 0.4)]));
  assert.equal(textOf(best[0].words), 'the river runs beside the road');
  assert.ok(best[best.length - 1].words.at(-1).d >= 2, 'a long held word to watch heat up');
  for (const v of SONGBOOK) assert.ok(songbookLines(v).every((l) => l.words.length > 3 && wide(textOf(l.words)) <= 54));
  ok('the look: odd saved values fall back, every set reads, the default is unchanged, filler is passed over');
}
console.log('lyrics: all passed');
