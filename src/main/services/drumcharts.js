'use strict';
/**
 * Drum charts made by players, from Chorus Encore (enchor.us). Only the notes
 * file is ever fetched, never the song or video. Only the song's title, artist
 * and length leave this PC (length stays here: it is matched after the search).
 * What was found is kept for good: a song's charts never need the site a second time, also when it's gone.
 */
const crypto = require('crypto');
const fsp = require('fs/promises');
const path = require('path');
const { EventEmitter } = require('events');
const { fit } = require('../core/drumfit');
const drumlay = require('../core/drumlay');
const { readJson, writeTextAtomic } = require('../core/files');
const { sngIndex, sngUnmask, parseNotes } = require('../core/drumchart');

// Every address and field of the site is here.
const SITE = {
  search: 'https://api.enchor.us/v1/search/advanced',
  file: (md5, video) => `https://files.enchor.us/${md5}${video ? '_novideo' : ''}.sng`,
  body: (title, artist, reviewed) => ({
    instrument: 'drums',
    difficulty: 'expert',
    drumType: 'fourLanePro',
    drumsReviewed: reviewed, // true: only charts the site has checked
    name: { value: title, exact: false, exclude: false },
    artist: { value: artist, exact: false, exclude: false },
    per_page: 25,
    page: 1,
  }),
  rows: (json) => json && json.data,
  row: (r) => ({
    md5: String(r.md5 || ''),
    name: String(r.name || ''),
    artist: String(r.artist || ''),
    charter: plain(r.charter),
    seconds: r.song_length > 0 ? r.song_length / 1000 : 0,
    video: !!r.hasVideoBackground,
  }),
};

const AGENT = 'Stagehand';
const FROM = 'Chorus Encore';
const TRIES = 2;
const MAX_WAIT = 30000;
const TIMEOUT = 20000;
const CLOSE = 12; // seconds
const FOUND_TTL = 1000 * 60 * 60 * 24 * 30;
const NONE_TTL = 1000 * 60 * 60 * 24 * 14;
const FIRST = 64 * 1024;
const MAX_DOWNLOAD = 32 * 1024 * 1024;
const MAX_NOTES_FILE = 8 * 1024 * 1024;
const MAX_ANSWER = 4 * 1024 * 1024;
const PER = { seconds: 0.6, bytes: 55000 }; // one song looked up when many are, two at a time, with and without a chart (measured: 0.3 s on a very fast line)

/** A list that's short because the site couldn't be reached, not because there's nothing. */
const failed = (list) => Object.defineProperty(list, 'failed', { value: true, configurable: true });

/** Did it only not come this time (the site, the line), or can the chart itself not be used? */
const passing = (err) => err.status !== undefined || err.name === 'TimeoutError' || err.name === 'AbortError' || err instanceof TypeError || !!err.code;

const UNSURE = 'This chart doesn’t say which of its hits are cymbals, so it isn’t used.';
// (written by 4.66.2 and before, which also turned away pro charts of a part without toms: those get another look)
const UNSURE_OLD = 'This chart doesn’t say which hits are cymbals, so it isn’t used.';

/** Charter names can carry colour tags. */
function plain(s) {
  return String(s || '').replace(/<[^>]*>/g, '').trim();
}

// ---------------------------------------------------------------- matching --
const VERSIONS = ['live', 'acoustic', 'remix', 'instrumental', 'demo'];
const EXTRA = /\b(live|acoustic|remix|instrumental|demo|remaster|remastered|version|edit|mix|mono|stereo|deluxe)\b/i;

/** A name without "(Live)", "- Remastered 2011", "feat. X", punctuation and "The". */
function clean(s) {
  return short(s)
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/&/g, ' and ')
    .replace(/([a-z]{3}in)(?:g|['’])(?![a-z])/g, '$1') // (Believin’ and Believing, Livin’ and Living)
    .replace(/['’]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/^the /, '');
}

/** The name as typed, minus the bracketed and "feat." parts (what is searched for). */
function short(s) {
  const all = String(s || '').trim();
  const cut = all
    .replace(/\s*[([{][^)\]}]*[)\]}]/g, '')
    .replace(/\s+-\s+(.*)$/, (m, tail) => (EXTRA.test(tail) ? '' : m))
    .replace(/\s+(feat|ft|featuring)\b\.?.*$/i, '')
    .trim();
  return cut || all;
}

/** "live", "remix"... only where it names the version, never "Live and Let Die". */
function version(s) {
  const all = String(s || '');
  const tags = [...(all.match(/[([{][^)\]}]*[)\]}]/g) || []), ...(all.match(/\s-\s.*$/) || [])].join(' ');
  return VERSIONS.filter((v) => new RegExp(`\\b${v}\\b`, 'i').test(tags)).join(' ');
}

/** Where what was found for a song is kept. */
const findName = (song) => `find-${crypto.createHash('sha1').update(JSON.stringify([String(song.title || ''), String(song.artist || ''), Math.round(Number(song.seconds) || 0)])).digest('hex')}.json`;
const sameArtist = (a, b) => a === b || a.startsWith(`${b} and `) || b.startsWith(`${a} and `);
const same = (a, b) => String(a).trim().toLowerCase() === String(b).trim().toLowerCase();

/** null when the chart is not this song, else { score }: higher is better. */
function judge(song, chart) {
  if (!clean(chart.name) || clean(song.title) !== clean(chart.name)) return null;
  if (!sameArtist(clean(song.artist), clean(chart.artist))) return null;
  if (version(song.title) !== version(chart.name)) return null;
  const exact = same(song.title, chart.name) && same(song.artist, chart.artist);
  const known = song.seconds > 0 && chart.seconds > 0;
  const off = known ? Math.abs(song.seconds - chart.seconds) : CLOSE;
  if (off > CLOSE && !exact) return null;
  return { score: (chart.reviewed ? 1000 : 0) + Math.max(0, 500 - off * 10) + (exact ? 1 : 0) };
}

// ----------------------------------------------------------------- service --
class DrumCharts extends EventEmitter {
  constructor({ dir, log = () => {}, fetch = globalThis.fetch, wait = null, now = () => Date.now() }) {
    super();
    this.dir = dir;
    this.log = log;
    this.fetch = fetch;
    this.wait = wait || ((t) => new Promise((r) => setTimeout(r, t)));
    this.now = now;
    this.job = { state: 'idle', done: 0, total: 0, found: 0, left: null, bytes: 0, song: null, message: '' };
    this.line = []; // songs still to look up
  }

  async _keep(name, data) {
    try {
      await fsp.mkdir(this.dir, { recursive: true });
      const text = JSON.stringify(data);
      await writeTextAtomic(path.join(this.dir, name), text);
      return text.length;
    } catch (err) {
      this.log(`Drum charts: could not save: ${err.message}`);
    }
  }

  /** One search. Answers the site's rows, or throws. */
  async _search(body) {
    for (let attempt = 1; ; attempt++) {
      const res = await this.fetch(SITE.search, {
        method: 'POST',
        headers: { 'User-Agent': AGENT, 'Content-Type': 'application/json', Accept: 'application/json' },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(TIMEOUT),
      });
      if (res.status === 503 || res.status === 429) {
        const ms = Number(res.headers.get('x-search-backoff-ms')) || Number(res.headers.get('retry-after')) * 1000 || 1000;
        if (attempt >= TRIES || ms > MAX_WAIT) throw new Error('Chorus Encore is busy');
        await this.wait(ms);
        continue;
      }
      if (!res.ok) throw new Error(`Chorus Encore answered ${res.status}`);
      const text = await res.text();
      if (text.length > MAX_ANSWER) throw new Error('Chorus Encore sent too much');
      const rows = SITE.rows(JSON.parse(text));
      if (!Array.isArray(rows)) throw new Error('Chorus Encore sent an unexpected answer');
      return rows.filter((r) => r && typeof r === 'object');
    }
  }

  /** Up to 3 charts of this song, best first. Never throws: no answer is an empty list (with .failed on it). */
  async find({ title, artist, seconds } = {}) {
    const song = { title: String(title || ''), artist: String(artist || ''), seconds: Number(seconds) || 0 };
    if (!clean(song.title) || !clean(song.artist)) return [];
    const name = findName(song);
    const old = await readJson(path.join(this.dir, name), null);
    if (old && Array.isArray(old.found) && this.now() - old.at < (old.found.length ? FOUND_TTL : NONE_TTL)) return old.found;

    const had = old && Array.isArray(old.found) && old.found.length ? old.found : null; // (never lost, whatever the site says now)
    let found = [];
    try {
      // checked charts first; any chart only if none of those fits
      for (const reviewed of [true, false]) {
        const rows = await this._search(SITE.body(short(song.title), short(song.artist), reviewed));
        const seen = new Set();
        for (const r of rows) {
          const c = { ...SITE.row(r), reviewed };
          if (!/^[a-f0-9]{32}$/.test(c.md5) || seen.has(c.md5)) continue;
          seen.add(c.md5);
          const j = judge(song, c);
          if (j) found.push({ ...c, score: j.score });
        }
        if (found.length) break;
      }
    } catch (err) {
      this.log(`Drum charts: search failed: ${err.message}`);
      return had || failed([]);
    }
    if (!found.length && had) return had;
    found = found.sort((a, b) => b.score - a.score).slice(0, 3);
    await this._keep(name, { at: this.now(), found });
    return found;
  }

  /**
   * Read parts of one chart file. read(start, end) asks for just those bytes;
   * if the server sends the whole file instead, it is read only as far as needed.
   */
  _reader(url) {
    let stream = null; // the whole-file answer, when Range was ignored
    let have = Buffer.alloc(0);
    const stop = () => stream && Promise.resolve(stream.cancel()).catch(() => {});
    const readUpTo = async (end) => {
      if (end > MAX_DOWNLOAD) throw new Error('This chart file is too big.');
      const parts = [have];
      let size = have.length;
      while (size < end) {
        const { done, value } = await stream.read();
        if (done) break;
        parts.push(Buffer.from(value));
        size += value.length;
      }
      have = Buffer.concat(parts, size);
    };
    const read = async (start, end) => {
      if (!stream) {
        const res = await this.fetch(url, {
          headers: { 'User-Agent': AGENT, Range: `bytes=${start}-${end - 1}` },
          signal: AbortSignal.timeout(TIMEOUT * 3),
        });
        if (res.status !== 200 && res.status !== 206) {
          throw Object.assign(new Error(`The chart didn’t download (Chorus Encore answered ${res.status}).`), { status: res.status });
        }
        if (!res.body) throw new Error('The chart didn’t download.');
        stream = res.body.getReader();
        if (res.status === 206) {
          have = Buffer.alloc(0);
          await readUpTo(end - start);
          await stop();
          stream = null;
          return have.subarray(0, end - start);
        }
      }
      await readUpTo(end);
      return have.subarray(start, end);
    };
    return { read, stop };
  }

  async _notesFrom(url) {
    const file = this._reader(url);
    try {
      let head = await file.read(0, FIRST);
      let index = sngIndex(head);
      while (index.need) {
        const next = await file.read(0, index.need);
        if (next.length < index.need) throw new Error('This chart file is cut off.');
        head = next;
        index = sngIndex(head);
      }
      const entry = ['notes.mid', 'notes.chart'].map((n) => index.files.find((f) => f.name.toLowerCase() === n)).find(Boolean);
      if (!entry) throw new Error('This chart has no notes file.');
      if (!entry.size || entry.size > MAX_NOTES_FILE) throw new Error('This chart’s notes file is too big or empty.');
      const bytes = await file.read(entry.offset, entry.offset + entry.size);
      if (bytes.length !== entry.size) throw new Error('This chart file is cut off.');
      return { ...parseNotes(entry.name, sngUnmask(bytes, index.mask), index.meta), meta: index.meta };
    } finally {
      await file.stop();
    }
  }

  /** The drum notes of one candidate from find(). Throws a plain message if it can't be used. */
  async get(candidate) {
    const md5 = String((candidate && candidate.md5) || '');
    if (!/^[a-f0-9]{32}$/.test(md5)) throw new Error('That chart can’t be downloaded.');
    const name = `chart-${md5}.json`;
    const old = await readJson(path.join(this.dir, name), null);
    if (old && Array.isArray(old.notes) && old.notes.length) return old;
    if (old && old.bad && old.bad !== UNSURE_OLD) throw new Error(old.bad); // (looked at before: it can't be used)

    let got;
    try {
      try {
        got = await this._notesFrom(SITE.file(md5, candidate.video));
      } catch (err) {
        if (err.status !== 404) throw err;
        got = await this._notesFrom(SITE.file(md5, !candidate.video)); // the other file name
      }
      if (!got.pro) throw new Error(UNSURE);
    } catch (err) {
      if (!passing(err)) await this._keep(name, { bad: err.message });
      throw err;
    }
    const charter = plain(candidate.charter || got.meta.charter || got.meta.frets);
    const out = { notes: got.notes, beats: got.beats, charter, from: FROM };
    this.job.bytes += (await this._keep(name, out)) || 0;
    return out;
  }

  /** Charts for a song, opened and ready to try: at most three, the likeliest first. Never throws. */
  async open(song) {
    const out = [];
    const found = await this.find(song);
    if (found.failed) failed(out);
    for (const c of found) {
      try {
        out.push(await this.get(c));
      } catch (err) {
        // (a chart that can't be used stays that way; one that didn't come may come another time)
        if (passing(err)) failed(out);
        this.log(`Drum charts: ${c.md5}: ${err.message}`);
      }
    }
    return out;
  }

  /**
   * The main way to a drum part: a chart someone made for this very recording, lined up by the sound alone. sound() gives
   * { pcm, rate } (Int16, left and right taking turns) and is only asked for when there's a chart to try.
   * → { part: { seconds, notes, by, from, good, chart: true } or null, sure: false when the site couldn't be asked }
   */
  async write(song, sound) {
    const charts = await this.open(song);
    let best = null;
    if (charts.length) {
      const { pcm, rate } = await sound();
      const heard = await drumlay.listen(pcm, rate);
      for (const c of charts) {
        const f = drumlay.lay(c.notes, heard);
        if (f && (!best || f.good > best.good + 0.02)) best = { seconds: heard.seconds, notes: f.notes, by: c.charter || '', from: c.from, good: f.good, chart: true };
        await this.wait(0);
      }
      this.log(`Drum charts: ${charts.length} for “${song.title}”, ${best ? `the one by ${best.by || 'someone'} fits (${best.good})` : 'none fits this recording'}`);
    }
    return { part: best, sure: !!best || !charts.failed };
  }

  // ---------------------------------------------------------- many at once --
  /** 'have' its chart is here, 'none' the site had none when it was asked, 'new' not asked yet; null: no name to ask with. */
  async _state(song, files) {
    if (!clean(song.title) || !clean(song.artist)) return null;
    const name = findName(song);
    const old = files.has(name) ? await readJson(path.join(this.dir, name), null) : null;
    if (!old || !Array.isArray(old.found)) return 'new';
    if (!old.found.length) return this.now() - old.at < NONE_TTL ? 'none' : 'new';
    let open = false;
    for (const c of old.found) {
      if (!files.has(`chart-${c.md5}.json`)) open = true;
      else if ((await this._usable(c.md5))) return 'have';
    }
    return open ? 'new' : 'none';
  }
  async _usable(md5) {
    this.good = this.good || new Map();
    if (!this.good.has(md5)) this.good.set(md5, await fsp.stat(path.join(this.dir, `chart-${md5}.json`)).then((s) => s.size > 400, () => false)); // (a chart that can't be used is a few words)
    return this.good.get(md5);
  }

  /** For the Drums page: { songs: { id: 'have' | 'none' | 'new' }, per: { seconds, bytes } of one song to look up, job }. */
  async overview(songs) {
    const files = new Set(await fsp.readdir(this.dir).catch(() => []));
    this.good = new Map();
    const out = {};
    for (let i = 0; i < songs.length; i += 32) {
      const some = songs.slice(i, i + 32);
      const got = await Promise.all(some.map((s) => this._state(s, files)));
      some.forEach((s, k) => got[k] && (out[s.id] = got[k]));
    }
    return { songs: out, per: { ...PER }, job: this.status() };
  }

  status() {
    return { ...this.job };
  }
  _tell(news, now = true) {
    Object.assign(this.job, news);
    if (!now && this.now() - (this.told || 0) < 250) return;
    this.told = this.now();
    this.emit('update', this.status());
  }

  /** Look these up and keep their charts, two at a time, in the background. More can be added while it runs. */
  async grab(songs) {
    const files = new Set(await fsp.readdir(this.dir).catch(() => []));
    this.good = new Map();
    const names = new Set(this.line.map(findName));
    const add = [];
    for (const s of songs) {
      const n = findName(s);
      if (names.has(n) || (await this._state(s, files)) !== 'new') continue;
      names.add(n); // (the same song twice in the library is one to look up)
      add.push(s);
    }
    const on = this._busy();
    this.line.push(...add);
    if (on) this._tell({ total: this.job.total + add.length });
    else if (add.length) {
      this._tell({ state: 'running', done: 0, total: add.length, found: 0, left: add.length * PER.seconds, bytes: 0, song: null, message: '' });
      this._run((this.turn = (this.turn || 0) + 1));
    } else this._tell({ state: 'done', done: 0, total: 0, found: 0, left: 0, bytes: 0, song: null, message: '' });
    return this.status();
  }
  _busy() {
    return this.job.state === 'running' || this.job.state === 'waiting';
  }
  stop() {
    if (this._busy()) {
      this.turn++;
      this.line = [];
      this._tell({ state: 'stopped', left: null, song: null, message: '' });
    }
    return this.status();
  }

  async _run(turn) {
    const mine = () => turn === this.turn;
    const began = this.now();
    let rested = 0; // time spent waiting for the site isn't how fast it goes
    let slips = 0; // in a row
    const one = async () => {
      while (mine() && this.line.length) {
        const s = this.line.shift();
        this._tell({ song: { title: s.title, artist: s.artist } }, false);
        const got = await this.open(s);
        if (!mine()) return;
        if (got.failed && !got.length) {
          // the site is busy or out of reach: this song again after a rest, and give up when it goes on
          this.line.unshift(s);
          if (++slips > 8) {
            this.turn++;
            this.line = [];
            return this._tell({ state: 'error', left: null, song: null, message: 'Chorus Encore isn’t answering right now. What was found is kept: carry on later.' });
          }
          const rest = Math.min(60, 5 * slips) * 1000;
          this._tell({ state: 'waiting', message: 'The site is busy. It goes on by itself in a moment.' });
          await this.wait(rest);
          rested += rest / 2;
          if (!mine()) return;
          this._tell({ state: 'running', message: '' });
          continue;
        }
        slips = 0;
        const done = this.job.done + 1;
        const each = done < 8 ? PER.seconds : (this.now() - began - rested) / 1000 / done;
        this._tell({ done, found: this.job.found + (got.length ? 1 : 0), left: Math.max(0, this.job.total - done) * each }, done === this.job.total);
      }
    };
    await Promise.all([one(), one()]).catch((err) => this.log(`Drum charts: ${err.stack || err.message}`));
    if (!mine()) return;
    this.log(`Drum charts: looked up ${this.job.done} songs, found ${this.job.found}`);
    this._tell({ state: 'done', left: 0, song: null });
  }

  /**
   * The part read off the recording, with the best chart laid onto it: { …part, notes, read (what was read), by, good }.
   * No chart fits this recording: the part as it was.
   */
  static lay(part, charts) {
    let best = null;
    for (const c of charts || []) {
      const f = fit(c.notes, part.notes);
      if (f && (!best || f.good > best.good + 0.02)) best = { ...f, by: c.charter || '', from: c.from };
    }
    return best ? { ...part, notes: best.notes, read: part.notes, by: best.by, from: best.from, good: best.good } : part;
  }
}

module.exports = { DrumCharts, SITE };
