'use strict';
/**
 * Rocksmith 2014 arrangement XML (song2014, version 7) from a chart in the
 * tab shape (sng.toTab / xmlarr.parseXml / tabfit.buildTab): the file DLC
 * Builder (and every Rocksmith charting tool) reads to build a song.
 *
 * One difficulty level, the whole chart (DLC Builder adds the easier levels
 * when you ask it to "Generate DD"). Phrases: COUNT, then one per section,
 * then END, as Rocksmith expects. A chart in free time gets a steady 120 BPM
 * grid for its beats (Rocksmith needs bars; nothing moves).
 */

const r3 = (x) => (Math.round(Number(x || 0) * 1000) / 1000).toFixed(3);
const esc = (s) => String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
// Rocksmith only knows these section names
const SECTIONS = new Set(['intro', 'outro', 'verse', 'chorus', 'bridge', 'solo', 'riff', 'breakdown', 'prechorus', 'postchorus', 'hook', 'interlude', 'modverse', 'modchorus', 'modbridge', 'ambient', 'melody', 'vamp', 'variation', 'tapping', 'buildup', 'transition', 'head', 'fadein', 'fadeout', 'noguitar', 'silence', 'postvs', 'prebrdg', 'postbrdg', 'stringbreak']);

function beatsFor(tab, length) {
  if (tab.beats && tab.beats.length) return tab.beats;
  // free time: a quiet 120 BPM grid so Rocksmith has bars to show
  const out = [];
  for (let t = 0, j = 0; t < length; t += 0.5, j++) out.push({ t: Math.round(t * 1000) / 1000, m: j % 4 === 0 ? j / 4 + 1 : -1 });
  return out;
}

function tech(n) {
  const a = [];
  const on = (k, v) => a.push(`${k}="${v}"`);
  on('linkNext', n.linkNext ? 1 : 0);
  on('accent', n.accent ? 1 : 0);
  on('bend', n.bend ? Number(n.bend) : 0);
  on('harmonic', n.harmonic ? 1 : 0);
  on('hopo', n.hammerOn || n.pullOff ? 1 : 0);
  on('hammerOn', n.hammerOn ? 1 : 0);
  on('pullOff', n.pullOff ? 1 : 0);
  on('ignore', 0);
  on('mute', n.mute ? 1 : 0);
  on('palmMute', n.palmMute ? 1 : 0);
  on('harmonicPinch', n.pinchHarmonic ? 1 : 0);
  on('slideTo', n.slideTo !== undefined && n.slideTo >= 0 ? n.slideTo : -1);
  on('slideUnpitchTo', n.slideUnpitchTo !== undefined && n.slideUnpitchTo >= 0 ? n.slideUnpitchTo : -1);
  on('tap', n.tap ? 1 : 0);
  on('tremolo', n.tremolo ? 1 : 0);
  on('vibrato', n.vibrato ? { 1: 40, 3: 120 }[n.vib] || 80 : 0);
  on('slap', n.slap ? 1 : -1);
  on('pluck', n.pop ? 1 : -1);
  return a.join(' ');
}

function bendValues(n) {
  if (!n.bends || !n.bends.length) return '';
  return `<bendValues count="${n.bends.length}">${n.bends.map((b) => `<bendValue time="${r3(b.t)}" step="${Number(b.step).toFixed(3)}" />`).join('')}</bendValues>`;
}

/**
 * tab: the chart. meta: { title, artist, album, year, arrangement ('Lead'|'Rhythm'|'Bass'), persistentId }.
 */
function toXml(tab, meta = {}) {
  const type = tab.type === 'bass' ? 'bass' : tab.type === 'rhythm' ? 'rhythm' : 'lead';
  const notes = (tab.notes || []).slice().sort((a, b) => a.t - b.t || a.s - b.s);
  const chords = (tab.chordEvents || []).slice().sort((a, b) => a.t - b.t);
  const lastT = Math.max(0, ...notes.map((n) => n.t + (n.sus || 0)), ...chords.map((c) => c.t + (c.sus || 0)));
  const length = Math.max(Number(tab.length) || 0, lastT + 2);
  const beats = beatsFor(tab, length);
  const firstNote = Math.min(...notes.map((n) => n.t), ...chords.map((c) => c.t), length);
  const bpm = (() => {
    const b = beats.filter((x) => x.t >= 0);
    if (b.length < 2) return 120;
    return 60 / ((b[b.length - 1].t - b[0].t) / (b.length - 1));
  })();
  // sections: the chart's own (if Rocksmith knows the names), else one riff from the first note
  let secs = (tab.sections || []).filter((s) => s.start < length).map((s) => ({ name: SECTIONS.has(String(s.name).toLowerCase()) ? String(s.name).toLowerCase() : 'riff', start: s.start }));
  if (!secs.length) secs = [{ name: 'riff', start: Math.max(0, firstNote - 0.01) }];
  const firstBeat = beats.length ? beats[0].t : 0;
  const end = Math.min(length - 0.01, lastT + 1);
  const phraseNames = ['COUNT', ...new Set(secs.map((s) => s.name)), 'END'];
  const phraseId = (n) => phraseNames.indexOf(n);
  const iters = [{ t: firstBeat, p: phraseId('COUNT') }, ...secs.map((s) => ({ t: Math.max(firstBeat + 0.001, s.start), p: phraseId(s.name) })), { t: end, p: phraseId('END') }].sort((a, b) => a.t - b.t);
  const tun = Array.from({ length: 6 }, (_, i) => Number((tab.tuning || [])[i]) || 0);
  const templates = tab.chords || [];
  const props = {
    represent: 1, bonusArr: 0, standardTuning: tun.every((x) => x === 0) ? 1 : 0, nonStandardChords: 0, barreChords: 0, powerChords: 0, dropDPower: 0, openChords: 0, fingerPicking: 0, pickDirection: 0,
    doubleStops: 0, palmMutes: notes.some((n) => n.palmMute) ? 1 : 0, harmonics: notes.some((n) => n.harmonic) ? 1 : 0, pinchHarmonics: 0, hopo: notes.some((n) => n.hammerOn || n.pullOff) ? 1 : 0, tremolo: 0, slides: notes.some((n) => n.slideTo >= 0) ? 1 : 0,
    unpitchedSlides: 0, bends: notes.some((n) => n.bend) ? 1 : 0, tapping: 0, vibrato: notes.some((n) => n.vibrato) ? 1 : 0, fretHandMutes: 0, slapPop: 0, twoFingerPicking: 0, fifthsAndOctaves: 0, syncopation: 0, bassPick: 0, sustain: notes.some((n) => n.sus > 0) ? 1 : 0,
    pathLead: type === 'lead' ? 1 : 0, pathRhythm: type === 'rhythm' ? 1 : 0, pathBass: type === 'bass' ? 1 : 0, routeMask: type === 'bass' ? 4 : type === 'rhythm' ? 2 : 1,
  };
  const L = [];
  L.push('<?xml version="1.0" encoding="utf-8"?>');
  L.push('<song version="7">');
  L.push(`  <title>${esc(meta.title || tab.name || 'My riff')}</title>`);
  L.push(`  <arrangement>${esc(meta.arrangement || (type === 'bass' ? 'Bass' : type === 'rhythm' ? 'Rhythm' : 'Lead'))}</arrangement>`);
  L.push('  <part>1</part>');
  L.push('  <offset>0.000</offset>');
  L.push(`  <centOffset>${Number(tab.cents || 0).toFixed(3)}</centOffset>`);
  L.push(`  <songLength>${r3(length)}</songLength>`);
  L.push(`  <startBeat>${r3(firstBeat)}</startBeat>`);
  L.push(`  <averageTempo>${bpm.toFixed(3)}</averageTempo>`);
  L.push(`  <tuning ${tun.map((x, i) => `string${i}="${x}"`).join(' ')} />`);
  L.push(`  <capo>${Number(tab.capo || 0)}</capo>`);
  L.push(`  <artistName>${esc(meta.artist || '')}</artistName>`);
  L.push(`  <artistNameSort>${esc(meta.artist || '')}</artistNameSort>`);
  L.push(`  <albumName>${esc(meta.album || '')}</albumName>`);
  L.push(`  <albumYear>${esc(meta.year || '')}</albumYear>`);
  L.push('  <crowdSpeed>1</crowdSpeed>');
  L.push(`  <arrangementProperties ${Object.entries(props).map(([k, v]) => `${k}="${v}"`).join(' ')} />`);
  L.push(`  <phrases count="${phraseNames.length}">`);
  for (const n of phraseNames) L.push(`    <phrase disparity="0" ignore="0" maxDifficulty="0" name="${esc(n)}" solo="${n === 'solo' ? 1 : 0}" />`);
  L.push('  </phrases>');
  L.push(`  <phraseIterations count="${iters.length}">`);
  for (const it of iters) L.push(`    <phraseIteration time="${r3(it.t)}" phraseId="${it.p}" variation="" />`);
  L.push('  </phraseIterations>');
  L.push('  <newLinkedDiffs count="0" />');
  L.push('  <linkedDiffs count="0" />');
  L.push('  <phraseProperties count="0" />');
  L.push(`  <chordTemplates count="${templates.length}">`);
  for (const c of templates) {
    const fr = Array.from({ length: 6 }, (_, i) => (c.frets && c.frets[i] !== undefined ? c.frets[i] : -1));
    const fi = Array.from({ length: 6 }, (_, i) => (c.fingers && c.fingers[i] !== undefined ? c.fingers[i] : -1));
    L.push(`    <chordTemplate chordName="${esc(c.name || '')}" displayName="${esc(c.name || '')}${c.arpeggio ? '-arp' : ''}" ${fi.map((x, i) => `finger${i}="${x}"`).join(' ')} ${fr.map((x, i) => `fret${i}="${x}"`).join(' ')} />`);
  }
  L.push('  </chordTemplates>');
  L.push('  <fretHandMuteTemplates count="0" />');
  L.push(`  <ebeats count="${beats.length}">`);
  let bar = 0;
  for (const b of beats) L.push(`    <ebeat time="${r3(b.t)}" measure="${b.m >= 0 ? ++bar : -1}" />`);
  L.push('  </ebeats>');
  L.push(`  <sections count="${secs.length}">`);
  const seen = {};
  for (const s of secs) L.push(`    <section name="${esc(s.name)}" number="${(seen[s.name] = (seen[s.name] || 0) + 1)}" startTime="${r3(s.start)}" />`);
  L.push('  </sections>');
  L.push('  <events count="0" />');
  L.push('  <transcriptionTrack difficulty="-1"><notes count="0" /><chords count="0" /><anchors count="0" /><handShapes count="0" /></transcriptionTrack>');
  L.push('  <levels count="1">');
  L.push('    <level difficulty="0">');
  L.push(`      <notes count="${notes.length}">`);
  for (const n of notes) L.push(`        <note time="${r3(n.t)}" ${tech(n)} string="${n.s}" fret="${n.f}" sustain="${r3(n.sus || 0)}"${n.bends && n.bends.length ? `>${bendValues(n)}</note>` : ' />'}`);
  L.push('      </notes>');
  L.push(`      <chords count="${chords.length}">`);
  for (const c of chords) {
    const sus = c.sus || 0;
    L.push(`        <chord time="${r3(c.t)}" linkNext="0" accent="0" chordId="${c.chord}" fretHandMute="${c.strings.every((x) => x.mute) ? 1 : 0}" highDensity="0" ignore="0" palmMute="${c.strings.some((x) => x.palmMute) ? 1 : 0}" hopo="0" strum="down">`);
    for (const x of c.strings) L.push(`          <chordNote time="${r3(c.t)}" ${tech(x)} string="${x.s}" fret="${x.f}" sustain="${r3(sus)}" />`);
    L.push('        </chord>');
  }
  L.push('      </chords>');
  L.push('      <fretHandMutes count="0" />');
  const anchors = (tab.anchors || []).length ? tab.anchors : [{ t: firstNote, fret: 1, width: 4 }];
  L.push(`      <anchors count="${anchors.length}">`);
  for (const a of anchors) L.push(`        <anchor time="${r3(a.t)}" fret="${Math.max(1, a.fret)}" width="${Number(a.width || 4).toFixed(3)}" />`);
  L.push('      </anchors>');
  const shapes = tab.handShapes || [];
  L.push(`      <handShapes count="${shapes.length}">`);
  for (const s of shapes) L.push(`        <handShape chordId="${s.chord}" startTime="${r3(s.start)}" endTime="${r3(s.end)}" />`);
  L.push('      </handShapes>');
  L.push('    </level>');
  L.push('  </levels>');
  L.push('</song>');
  return L.join('\n') + '\n';
}

module.exports = { toXml };
