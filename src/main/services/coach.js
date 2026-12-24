'use strict';
/**
 * 4.37: what the Coach page works from.
 *
 * coachRuns(sessions): one line per song and part you've played: how many runs, your best
 *   at full speed, your best at a slower speed (and that speed), when you last played it,
 *   and how each section went over its last 5 runs that had a breakdown.
 *
 * ArtistTags: the styles of music each artist in your library plays (MusicBrainz tags,
 *   e.g. "grunge", "blues rock"), looked up one artist at a time in the background and kept
 *   in artist-tags.json, so "songs like the ones you've mastered" can go by style as well as
 *   by artist, tuning, tempo and difficulty. Nothing is sent but the artist's name.
 */
const fs = require('fs');
const fsp = fs.promises;
const { normArtist } = require('../core/discog');

const BASE = 'https://musicbrainz.org/ws/2';

function coachRuns(sessions) {
  const by = new Map();
  for (const s of sessions || []) {
    if (!s || !s.songId || s.accuracy === null || s.accuracy === undefined || (s.notes || 0) < 10) continue;
    const part = s.part || 'lead';
    if (part === 'vocals' || part === 'vocalsOld' || part === 'keys' || part === 'drums') continue;
    const k = `${s.songId}|${part}`;
    let o = by.get(k);
    if (!o) by.set(k, (o = { songId: s.songId, part, runs: 0, best: null, bestSlow: null, bestSlowSpeed: null, last: null, lastAt: 0, firstAt: s.at || 0, recent: [], secRuns: [] }));
    o.runs++;
    const speed = s.speed || 1;
    if (speed >= 0.999 && (s.notes || 0) >= 20) o.best = o.best === null ? s.accuracy : Math.max(o.best, s.accuracy);
    else if (speed < 0.999 && (o.bestSlow === null || s.accuracy > o.bestSlow)) {
      o.bestSlow = s.accuracy;
      o.bestSlowSpeed = speed;
    }
    if ((s.at || 0) >= o.lastAt) {
      o.lastAt = s.at || 0;
      o.last = s.accuracy;
    }
    o.recent.push(Math.round(s.accuracy * 100));
    if (o.recent.length > 8) o.recent.shift();
    if (Array.isArray(s.sections) && s.sections.length) {
      o.secRuns.push(s.sections);
      if (o.secRuns.length > 5) o.secRuns.shift();
    }
  }
  const out = [];
  for (const o of by.values()) {
    const agg = new Map();
    for (const run of o.secRuns)
      for (const [label, hit, notes] of run) {
        const a = agg.get(label) || { label, hit: 0, notes: 0, runs: 0, order: agg.size };
        a.hit += hit || 0;
        a.notes += notes || 0;
        a.runs++;
        agg.set(label, a);
      }
    const sections = [...agg.values()]
      .sort((a, b) => a.order - b.order)
      .map((a) => ({ label: a.label, acc: a.notes ? a.hit / a.notes : null, notes: Math.round(a.notes / a.runs), missed: Math.round((a.notes - a.hit) / a.runs) }));
    const { secRuns, ...rest } = o;
    out.push({ ...rest, sections });
  }
  return out;
}

class ArtistTags {
  constructor({ file, mb, log = () => {} }) {
    this.file = file;
    this.mb = mb;
    this.log = log;
    this.data = {}; // normArtist(name) -> { name, tags: [[tag, weight]], at }
    this.queue = [];
    this.running = false;
    this.done = 0;
    this.max = 400; // looked up per start of Stagehand at most (one a second or slower)
  }

  async load() {
    try {
      this.data = JSON.parse(await fsp.readFile(this.file, 'utf8')) || {};
    } catch (_) {
      this.data = {};
    }
  }

  saveSoon() {
    clearTimeout(this._t);
    this._t = setTimeout(() => fsp.writeFile(this.file, JSON.stringify(this.data)).catch(() => {}), 2000);
  }

  /** Tags for every artist known so far: { normName: [[tag, weight], …] }. */
  all() {
    const out = {};
    for (const [k, v] of Object.entries(this.data)) if (v && v.tags) out[k] = v.tags;
    return out;
  }

  /** Look up the artists not known yet, played ones first. Returns how many are left to learn. */
  learn(names) {
    const seen = new Set(this.queue.map((n) => normArtist(n)));
    for (const n of names || []) {
      const k = normArtist(n);
      if (!k || this.data[k] || seen.has(k)) continue;
      seen.add(k);
      this.queue.push(n);
    }
    if (!this.running) this._run();
    return this.queue.length;
  }

  async _run() {
    this.running = true;
    clearTimeout(this._retry);
    while (this.queue.length && this.done < this.max) {
      const name = this.queue.shift();
      const k = normArtist(name);
      if (this.data[k]) continue;
      let json;
      try {
        const q = encodeURIComponent(`artist:"${String(name).replace(/[\\"]/g, ' ').trim()}"`);
        json = await this.mb.get(`${BASE}/artist?query=${q}&limit=5&fmt=json`);
      } catch (err) {
        const msg = String((err && err.message) || err);
        if (/answered \d+/.test(msg)) {
          // MusicBrainz said no to this one name: skip it (remembered, so it isn't asked again)
          this.data[k] = { name, tags: [], at: Date.now(), failed: true };
          this.saveSoon();
        } else {
          // offline or busy: put it back and try again in a few minutes
          this.log(`artist styles: ${msg}`);
          this.queue.unshift(name);
          this._retry = setTimeout(() => this._run(), 5 * 60 * 1000);
          break;
        }
      }
      if (json) {
        const list = Array.isArray(json.artists) ? json.artists : [];
        const hit = list.find((a) => normArtist(a.name) === k) || (list[0] && Number(list[0].score) >= 95 ? list[0] : null);
        const tags = hit && Array.isArray(hit.tags) ? hit.tags.filter((t) => t && t.name && (t.count || 0) > 0).sort((a, b) => b.count - a.count).slice(0, 8) : [];
        const top = tags.length ? tags[0].count : 1;
        this.data[k] = { name, tags: tags.map((t) => [String(t.name).toLowerCase(), Math.round((t.count / top) * 100) / 100]), at: Date.now() };
        this.done++;
        this.saveSoon();
      }
      // leave room for anything you ask MusicBrainz for yourself (Discover)
      await new Promise((r) => setTimeout(r, 1500));
    }
    this.running = false;
  }

  /** How many artists are still to learn while it's learning (0 when it has stopped or is waiting to retry). */
  pending() {
    return this.running ? this.queue.length : 0;
  }
}

/**
 * 4.37: how each technique is going, per part, over the last 60 days of songs: { lead: { bend: [hit, notes], … } }.
 * The kinds are the score card's (single notes, chords, bends, slides, hammer-ons and pull-offs, held notes).
 */
function coachSkills(sessions, now = Date.now()) {
  const from = now - 60 * 86400000;
  const out = {};
  for (const s of sessions || []) {
    if (!s || !s.kinds || (s.at || 0) < from || !s.songId) continue;
    const part = s.part || 'lead';
    if (part === 'vocals' || part === 'vocalsOld' || part === 'keys' || part === 'drums') continue;
    const o = (out[part] = out[part] || {});
    for (const [k, v] of Object.entries(s.kinds)) {
      if (!Array.isArray(v)) continue;
      const a = (o[k] = o[k] || [0, 0]);
      a[0] += Number(v[0]) || 0;
      a[1] += Number(v[1]) || 0;
    }
  }
  return out;
}

/** 4.60: the days you played in the last two weeks, as 'YYYY-MM-DD' on this PC's clock. */
function coachDays(sessions, now = Date.now()) {
  const days = new Set();
  for (const s of sessions || []) {
    if (!s || !(s.at > now - 15 * 86400000)) continue;
    const d = new Date(s.at);
    days.add(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`);
  }
  return [...days];
}

module.exports = { coachRuns, coachSkills, coachDays, ArtistTags };
