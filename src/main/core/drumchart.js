'use strict';
/**
 * Community drum charts, read from bytes (no files, no network):
 *  - the .sng container (header, song facts, file index, one masked file);
 *  - notes.mid and notes.chart, Expert drums only, as Stagehand drum notes:
 *    notes [{ t (seconds), p, v, g?, a? }] sorted, beats [{ t, m }] (m >= 0 starts a bar).
 * Times are the chart's own times (its tempo map and offset), not the player's audio.
 */

const MAX_FILES = 2000;
const MAX_PAIRS = 2000;
const MAX_HEADER = 4 * 1024 * 1024; // header, facts and file list
const MAX_NOTES = 60000;
const MAX_EVENTS = 1500000;
const MAX_SECONDS = 3 * 60 * 60;

const V = { normal: 0.8, accent: 1, ghost: 0.3 };

const bad = (why) => new Error(`This drum chart is damaged (${why}).`);

// ------------------------------------------------------------------- .sng --
/** A uint64 that must fit in a plain number. */
function u64(buf, at) {
  const n = buf.readBigUInt64LE(at);
  if (n > BigInt(Number.MAX_SAFE_INTEGER)) throw bad('a size is impossible');
  return Number(n);
}

/**
 * Read the front of a .sng file. Returns { need } (bytes wanted) when buf is
 * still too short, else { mask, meta, files: [{ name, size, offset }] }.
 */
function sngIndex(buf) {
  if (buf.length < 34) return { need: 34 };
  if (buf.toString('latin1', 0, 6) !== 'SNGPKG') throw bad('not a chart file');
  const mask = Buffer.from(buf.subarray(10, 26));
  const metaLen = u64(buf, 26);
  if (metaLen < 8 || metaLen > MAX_HEADER) throw bad('song facts');
  const metaEnd = 34 + metaLen;
  if (buf.length < metaEnd + 8) return { need: metaEnd + 8 };
  const listLen = u64(buf, metaEnd);
  if (listLen < 8 || listLen > MAX_HEADER) throw bad('file list');
  const listEnd = metaEnd + 8 + listLen;
  if (buf.length < listEnd) return { need: listEnd };

  const meta = Object.create(null);
  let at = 34;
  const pairs = u64(buf, at);
  at += 8;
  if (pairs > MAX_PAIRS) throw bad('song facts');
  const text = () => {
    if (at + 4 > metaEnd) throw bad('song facts');
    const n = buf.readInt32LE(at);
    at += 4;
    if (n < 0 || at + n > metaEnd) throw bad('song facts');
    at += n;
    return buf.toString('utf8', at - n, at);
  };
  for (let i = 0; i < pairs; i++) {
    const key = text().toLowerCase();
    meta[key] = text();
  }

  at = metaEnd + 8;
  const count = u64(buf, at);
  at += 8;
  if (count > MAX_FILES) throw bad('file list');
  const files = [];
  for (let i = 0; i < count; i++) {
    if (at + 1 > listEnd) throw bad('file list');
    const n = buf[at++];
    if (at + n + 16 > listEnd) throw bad('file list');
    const name = buf.toString('utf8', at, at + n);
    at += n;
    files.push({ name, size: u64(buf, at), offset: u64(buf, at + 8) });
    at += 16;
  }
  return { mask, meta, files };
}

/** Unmask one file's bytes (the whole file, from its first byte). */
function sngUnmask(bytes, mask) {
  const out = Buffer.allocUnsafe(bytes.length);
  for (let i = 0; i < bytes.length; i++) out[i] = bytes[i] ^ mask[i & 15] ^ (i & 0xff);
  return out;
}

// ------------------------------------------------------------- tempo, beats --
/** tick -> seconds. tempos: [{ tick, bpm }] */
function clock(tempos, res) {
  const map = [{ tick: 0, t: 0, spt: 60 / 120 / res }];
  for (const e of [...tempos].sort((a, b) => a.tick - b.tick)) {
    if (!(e.bpm > 0)) continue;
    const last = map[map.length - 1];
    const seg = { tick: e.tick, t: last.t + (e.tick - last.tick) * last.spt, spt: 60 / e.bpm / res };
    if (e.tick === last.tick) map[map.length - 1] = seg;
    else map.push(seg);
  }
  return (tick) => {
    let lo = 0;
    let hi = map.length - 1;
    while (lo < hi) {
      const mid = (lo + hi + 1) >> 1;
      if (map[mid].tick <= tick) lo = mid;
      else hi = mid - 1;
    }
    return map[lo].t + (tick - map[lo].tick) * map[lo].spt;
  };
}

const ms = (t) => Math.round(t * 1000) / 1000;

/** Put the notes and beats on the clock. hits: [{ tick, p, g, a }] */
function finish(hits, { tempos, sigs, res, shift, pro }) {
  const time = clock(tempos, res);
  let lastTick = 0;
  for (const h of hits) if (h.tick > lastTick) lastTick = h.tick;
  if (time(lastTick) > MAX_SECONDS) throw bad('far too long');

  const seen = new Set();
  const notes = [];
  for (const h of [...hits].sort((a, b) => a.tick - b.tick)) {
    const key = `${h.tick}|${h.p}`; // a kick and a double kick together are one
    if (seen.has(key)) continue;
    seen.add(key);
    const n = { t: ms(time(h.tick) + shift), p: h.p, v: h.a ? V.accent : h.g ? V.ghost : V.normal };
    if (h.g) n.g = true;
    if (h.a) n.a = true;
    notes.push(n);
  }

  const marks = [{ tick: 0, num: 4, den: 4 }];
  for (const s of [...sigs].sort((a, b) => a.tick - b.tick)) {
    if (!(s.num > 0 && s.num <= 64 && s.den > 0 && s.den <= 64)) continue;
    if (marks[marks.length - 1].tick === s.tick) marks[marks.length - 1] = s;
    else marks.push(s);
  }
  const beats = [];
  let bar = 0;
  for (let i = 0; i < marks.length; i++) {
    const { tick, num, den } = marks[i];
    const step = Math.max(1, (res * 4) / den);
    const end = i + 1 < marks.length ? marks[i + 1].tick : lastTick + step * num;
    for (let k = 0, at = tick; at < end && at <= lastTick + step * num; k++, at += step) {
      if (beats.length >= MAX_NOTES) throw bad('too many beats');
      beats.push({ t: ms(time(at) + shift), m: k % num === 0 ? bar++ : -1 });
    }
  }
  return { notes, beats, pro };
}

// -------------------------------------------------------------------- .mid --
const EXPERT_MID = { 95: 'kick', 96: 'kick', 97: 'red', 98: 'yellow', 99: 'blue', 100: 'green' };
const TOM_MARK = { 110: 'yellow', 111: 'blue', 112: 'green' };
const CYMBAL = { yellow: 'hat', blue: 'ride', green: 'crash' };
const TOM = { yellow: 'tom1', blue: 'tom2', green: 'floor' };

/** One MIDI track: { name, notes: [{ tick, key, vel }] (vel 0 = off), texts, tempos, sigs }. */
function midiTrack(buf, start, end, count) {
  const out = { name: '', notes: [], texts: [], tempos: [], sigs: [] };
  let at = start;
  let tick = 0;
  let status = 0;
  const byte = () => {
    if (at >= end) throw bad('the notes end too soon');
    return buf[at++];
  };
  const varlen = () => {
    let n = 0;
    for (let i = 0; i < 4; i++) {
      const b = byte();
      n = n * 128 + (b & 0x7f);
      if (b < 0x80) return n;
    }
    throw bad('a number in the notes');
  };
  while (at < end) {
    if (++count.events > MAX_EVENTS) throw bad('too many events');
    tick += varlen();
    let s = byte();
    if (s < 0x80) {
      if (!status) throw bad('notes out of order');
      at--;
      s = status;
    }
    if (s === 0xff) {
      const type = byte();
      const len = varlen();
      if (at + len > end) throw bad('the notes end too soon');
      if (type === 0x03 && !out.name) out.name = buf.toString('latin1', at, at + len).replace(/\0/g, '').trim();
      else if (type === 0x01 || type === 0x05) out.texts.push({ tick, text: buf.toString('latin1', at, at + Math.min(len, 200)) });
      else if (type === 0x51 && len >= 3) out.tempos.push({ tick, bpm: 60000000 / buf.readUIntBE(at, 3) });
      else if (type === 0x58 && len >= 2) out.sigs.push({ tick, num: buf[at], den: 2 ** Math.min(buf[at + 1], 7) });
      at += len;
      if (type === 0x2f) break;
      status = 0;
    } else if (s === 0xf0 || s === 0xf7) {
      const len = varlen();
      at += len;
      status = 0;
    } else if (s >= 0xf0) {
      throw bad('an unknown event');
    } else {
      status = s;
      const kind = s & 0xf0;
      const a = byte();
      const b = kind === 0xc0 || kind === 0xd0 ? 0 : byte();
      if (kind === 0x90 || kind === 0x80) out.notes.push({ tick, key: a, vel: kind === 0x90 ? b : 0 });
    }
  }
  return out;
}

function drumHits(track) {
  const marks = { yellow: [], blue: [], green: [] };
  const open = {};
  const raw = [];
  for (const n of track.notes) {
    const colour = TOM_MARK[n.key];
    if (colour) {
      if (n.vel) open[colour] ??= n.tick;
      else if (open[colour] !== undefined) {
        marks[colour].push([open[colour], Math.max(n.tick, open[colour] + 1)]);
        delete open[colour];
      }
    } else if (EXPERT_MID[n.key] && n.vel) {
      if (raw.length >= MAX_NOTES) throw bad('too many notes');
      raw.push({ tick: n.tick, colour: EXPERT_MID[n.key], vel: n.vel });
    }
  }
  for (const c of Object.keys(open)) marks[c].push([open[c], Infinity]);
  const pro = Object.values(marks).some((m) => m.length);

  // marks and notes both go forward in time: walk them together
  raw.sort((a, b) => a.tick - b.tick);
  const next = { yellow: 0, blue: 0, green: 0 };
  const isTom = (c, tick) => {
    const m = marks[c];
    while (next[c] < m.length && m[next[c]][1] <= tick) next[c]++;
    return next[c] < m.length && m[next[c]][0] <= tick;
  };

  const texts = [...track.texts].sort((a, b) => a.tick - b.tick);
  const dynamics = texts.some((e) => e.text.includes('ENABLE_CHART_DYNAMICS'));
  let ti = 0;
  let flip = false;
  const hits = raw.map((r) => {
    for (; ti < texts.length && texts[ti].tick <= r.tick; ti++) flip = discoFlip(texts[ti].text, flip);
    let p;
    if (r.colour === 'kick') p = 'kick';
    else if (r.colour === 'red') p = flip ? 'hat' : 'snare';
    else if (r.colour === 'yellow' && flip) p = 'snare';
    else p = (isTom(r.colour, r.tick) ? TOM : CYMBAL)[r.colour];
    const dyn = dynamics && p !== 'kick';
    return { tick: r.tick, p, a: dyn && r.vel === 127, g: dyn && r.vel === 1 };
  });
  return { hits, pro };
}

/** The Expert "mix 3 drums0d" events turn disco flip on; any other drum mix turns it off. */
function discoFlip(text, now) {
  const m = /^\[?mix[ _]3[ _]drums\d([a-z]*)\]?$/i.exec(String(text).replace(/["\0]/g, '').trim());
  return m ? m[1].toLowerCase() === 'd' : now;
}

function parseMid(buf, shift) {
  if (buf.length < 14 || buf.toString('latin1', 0, 4) !== 'MThd') throw bad('not a MIDI file');
  const res = buf.readUInt16BE(12);
  if (!res || res & 0x8000) throw bad('its timing');
  const tracks = [];
  const count = { events: 0 };
  let at = 8 + buf.readUInt32BE(4);
  while (at + 8 <= buf.length) {
    const type = buf.toString('latin1', at, at + 4);
    const end = at + 8 + buf.readUInt32BE(at + 4);
    if (end > buf.length) throw bad('the file is cut off');
    if (type === 'MTrk') tracks.push(midiTrack(buf, at + 8, end, count));
    at = end;
  }
  if (!tracks.length) throw bad('no tracks');
  const tempos = tracks[0].tempos;
  const sigs = tracks[0].sigs;
  for (const name of ['PART DRUMS', 'PART REAL_DRUMS_PS']) {
    const track = tracks.find((t) => t.name.toUpperCase() === name);
    if (!track) continue;
    const { hits, pro } = drumHits(track);
    if (hits.length) return finish(hits, { tempos, sigs, res, shift, pro });
  }
  throw new Error('This chart has no Expert drum part.');
}

// ------------------------------------------------------------------ .chart --
const LANE_CHART = { 0: 'kick', 1: 'red', 2: 'yellow', 3: 'blue', 4: 'green', 32: 'kick' };
const CYMBAL_FLAG = { 66: 'yellow', 67: 'blue', 68: 'green' };
const ACCENT_FLAG = { 34: 'red', 35: 'yellow', 36: 'blue', 37: 'green' };
const GHOST_FLAG = { 40: 'red', 41: 'yellow', 42: 'blue', 43: 'green' };

function chartSections(text) {
  const sections = Object.create(null);
  let lines = null;
  let count = 0;
  for (const rawLine of text.split(/\r?\n|\r/)) {
    const line = rawLine.trim();
    const head = /^\[([^\]]*)\]$/.exec(line);
    if (head) lines = sections[head[1].toLowerCase()] = [];
    else if (lines && line !== '{' && line !== '}') {
      const eq = line.indexOf('=');
      if (eq < 0) continue;
      if (++count > MAX_EVENTS) throw bad('too many lines');
      lines.push([line.slice(0, eq).trim(), line.slice(eq + 1).trim()]);
    }
  }
  return sections;
}

function parseChartText(buf, shift) {
  let text;
  if (buf[0] === 0xff && buf[1] === 0xfe) text = buf.toString('utf16le', 2);
  else text = buf.toString('utf8').replace(/^\uFEFF/, '');
  const s = chartSections(text);
  if (!s.song || !s.synctrack) throw bad('not a chart');
  const fact = (name) => {
    const f = s.song.find(([k]) => k.toLowerCase() === name);
    return f ? Number(f[1].replace(/"/g, '')) : NaN;
  };
  const res = fact('resolution') || 192;
  if (!(res > 0 && res <= 100000)) throw bad('its timing');

  const tempos = [];
  const sigs = [];
  for (const [k, value] of s.synctrack) {
    const tick = Number(k);
    const [type, a, b] = value.split(/\s+/);
    if (!(tick >= 0)) continue;
    if (type === 'B') tempos.push({ tick, bpm: Number(a) / 1000 });
    else if (type === 'TS') sigs.push({ tick, num: Number(a), den: 2 ** (b === undefined ? 2 : Number(b)) });
  }

  const at = new Map(); // tick -> { lanes, cym, acc, gho }
  const events = [];
  let pro = false;
  for (const [k, value] of s.expertdrums || []) {
    const tick = Number(k);
    if (!(tick >= 0)) continue;
    const [type, a] = value.split(/\s+/);
    if (type === 'E') events.push({ tick, text: value.slice(1).trim() });
    if (type !== 'N') continue;
    const n = Number(a);
    let c = at.get(tick);
    if (!c) {
      if (at.size >= MAX_NOTES) throw bad('too many notes');
      at.set(tick, (c = { lanes: [], cym: new Set(), acc: new Set(), gho: new Set() }));
    }
    if (LANE_CHART[n]) c.lanes.push(LANE_CHART[n]);
    else if (CYMBAL_FLAG[n]) {
      c.cym.add(CYMBAL_FLAG[n]);
      pro = true;
    } else if (ACCENT_FLAG[n]) c.acc.add(ACCENT_FLAG[n]);
    else if (GHOST_FLAG[n]) c.gho.add(GHOST_FLAG[n]);
  }

  events.sort((a, b) => a.tick - b.tick);
  let ei = 0;
  let flip = false;
  const hits = [];
  for (const [tick, c] of [...at].sort((a, b) => a[0] - b[0])) {
    for (; ei < events.length && events[ei].tick <= tick; ei++) flip = discoFlip(events[ei].text, flip);
    for (const colour of c.lanes) {
      let p;
      if (colour === 'kick') p = 'kick';
      else if (colour === 'red') p = flip ? 'hat' : 'snare';
      else if (colour === 'yellow' && flip) p = 'snare';
      else p = (c.cym.has(colour) ? CYMBAL : TOM)[colour];
      hits.push({ tick, p, a: c.acc.has(colour), g: c.gho.has(colour) });
    }
  }
  if (!hits.length) throw new Error('This chart has no Expert drum part.');
  const offset = fact('offset') || 0; // seconds
  return finish(hits, { tempos, sigs, res, shift: shift || offset, pro });
}

/**
 * notes.mid or notes.chart to { notes, beats, pro }. meta: the song.ini facts
 * (delay, in milliseconds, and pro_drums). pro is false when the chart never says which hits
 * are cymbals and which are toms.
 */
function parseNotes(name, buf, meta = {}) {
  const delay = Number(meta.delay) / 1000;
  const shift = Number.isFinite(delay) && Math.abs(delay) < 600 ? delay : 0;
  if (/\.mid$/i.test(name)) {
    const part = parseMid(buf, shift);
    // a part with no toms at all has nothing to mark: song.ini says it's a pro chart (every pad is a cymbal then)
    if (/^(true|1|yes)$/i.test(String(meta.pro_drums || '').trim())) part.pro = true;
    return part;
  }
  if (/\.chart$/i.test(name)) return parseChartText(buf, shift);
  throw bad('unknown notes file');
}

module.exports = { sngIndex, sngUnmask, parseNotes };
