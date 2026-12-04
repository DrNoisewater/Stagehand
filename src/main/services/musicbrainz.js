'use strict';
/**
 * MusicBrainz client: one request per second (their rule), identified by a
 * User-Agent, results cached on disk for 30 days.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const discog = require('../core/discog');

const BASE = 'https://musicbrainz.org/ws/2';
const TTL = 1000 * 60 * 60 * 24 * 30;
const GAP = 1100;

/** Text that's safe inside a quoted search phrase. */
function luceneSafe(x) {
  return String(x || '')
    .replace(/[’‘`]/g, "'")
    .replace(/["\\]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
/** Each word for a word-by-word search: search symbols removed, longer words allow a small typo. */
function words(x) {
  const w = String(x || '')
    .replace(/[’‘`']/g, '')
    .replace(/[+\-&|!(){}[\]^"~*?:\\/]/g, ' ')
    .split(/\s+/)
    .filter((t) => t && !/^(and|or|not)$/i.test(t));
  return w.length ? w.map((t) => (t.length >= 5 ? `${t.toLowerCase()}~1` : t.toLowerCase())).join(' ') : '""';
}

class MusicBrainz {
  constructor({ cacheDir, fetchImpl, userAgent, log = () => {} }) {
    this.dir = cacheDir;
    this.fetch = fetchImpl;
    this.ua = userAgent;
    this.log = log;
    this.next = 0;
    this.chain = Promise.resolve();
    this.fixtures = process.env.STAGEHAND_MB_FIXTURES || null; // tests: serve JSON from a folder
  }

  _cacheFile(url) {
    return path.join(this.dir, `${crypto.createHash('sha1').update(url).digest('hex').slice(0, 24)}.json`);
  }

  /** Test fixtures: artist-search_<name>, recording-search_<query>, release-groups_<artist>, releases_<group>. */
  async _fixture(url) {
    const u = new URL(url);
    const p = u.searchParams;
    const slug = (s) => String(s).toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
    let key;
    const lookup = /\/artist\/([0-9a-f-]{36})$/.exec(u.pathname);
    if (lookup) key = `artist_${lookup[1]}`;
    else if (u.pathname.endsWith('/artist')) key = `artist-search_${slug((/"([^"]*)"/.exec(p.get('query')) || [])[1] || '')}`;
    else if (u.pathname.endsWith('/recording')) {
      // named by the quoted title and artist: recording-search_recording-<title>[-and-artist-<artist>]-and-status-official
      const qs = p.get('query');
      const rec = (/recording:"([^"]*)"/.exec(qs) || [])[1] || '';
      const art = (/artist:"([^"]*)"/.exec(qs) || [])[1];
      key = `recording-search_${slug(`recording ${rec}${art ? ` and artist ${art}` : ''} and status official`)}`;
    }
    else if (u.pathname.endsWith('/release-group')) key = `release-groups_${p.get('artist')}`;
    else if (u.pathname.endsWith('/release')) key = `releases_${p.get('release-group')}`;
    else key = slug(u.pathname);
    const file = path.join(this.fixtures, `${key}.json`);
    if (!fs.existsSync(file)) {
      if (key.startsWith('artist-search') || key.startsWith('recording-search')) return { artists: [], recordings: [] };
      throw new Error(`MusicBrainz has no data for that (${key})`);
    }
    await new Promise((r) => setTimeout(r, 120)); // feel like the network
    return JSON.parse(await fsp.readFile(file, 'utf8'));
  }

  /** GET with cache + global 1 request/second spacing. */
  get(url, { fresh = false, stale = null } = {}) {
    // stale(): a newer search has started, so skip this one before it uses up a turn
    const job = this.chain.then(() => {
      if (stale && stale()) throw Object.assign(new Error('Replaced by a newer search'), { stale: true });
      return this._get(url, fresh);
    });
    this.chain = job.catch(() => {});
    return job;
  }

  async _get(url, fresh) {
    if (this.fixtures) return this._fixture(url);
    const file = this._cacheFile(url);
    if (!fresh) {
      try {
        const c = JSON.parse(await fsp.readFile(file, 'utf8'));
        if (Date.now() - c.at < TTL) return c.data;
      } catch (_) {}
    }
    for (let attempt = 0; attempt < 3; attempt++) {
      const wait = this.next - Date.now();
      if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      this.next = Date.now() + GAP;
      let res;
      try {
        res = await this.fetch(url, { headers: { 'User-Agent': this.ua, Accept: 'application/json' } });
      } catch (err) {
        if (attempt === 2) throw new Error('MusicBrainz could not be reached. Check your internet connection.');
        continue;
      }
      if (res.status === 503 || res.status === 429) {
        this.next = Date.now() + 3000 * (attempt + 1); // asked to slow down
        continue;
      }
      if (!res.ok) throw new Error(`MusicBrainz answered ${res.status}`);
      const data = await res.json();
      await fsp.mkdir(this.dir, { recursive: true });
      await fsp.writeFile(file, JSON.stringify({ at: Date.now(), url, data })).catch(() => {});
      return data;
    }
    throw new Error('MusicBrainz is busy right now. Try again in a minute.');
  }

  /** Free-text song search. Returns [{id,title,artist,artistId,album,albumId,year,length}]. */
  async searchRecordings(text, artist = null, opts = {}) {
    const phrase = luceneSafe(text);
    if (!phrase) return [];
    // the exact title counts most, but every word (with small typos) still finds it
    let q = `(recording:"${phrase}"^3 OR recording:(${words(text)}))`;
    if (artist) q += ` AND (artist:"${luceneSafe(artist)}" OR artist:(${words(artist)}))`;
    q += ' AND status:official';
    const json = await this.get(`${BASE}/recording?query=${encodeURIComponent(q)}&limit=40&fmt=json`, opts);
    return discog.recordingsFrom(json);
  }

  /** An artist's songs from their official albums (for a search that's just their name). */
  async searchArtistSongs(artistId, opts = {}) {
    if (!/^[0-9a-f-]{36}$/.test(String(artistId))) return [];
    const q = `arid:${artistId} AND status:official AND primarytype:album`;
    const json = await this.get(`${BASE}/recording?query=${encodeURIComponent(q)}&limit=60&fmt=json`, opts);
    return discog.recordingsFrom(json);
  }

  async artistInfo(id) {
    const a = await this.get(`${BASE}/artist/${id}?fmt=json`);
    return { id: a.id, name: a.name, disambiguation: a.disambiguation || '', country: a.country || '', type: a.type || '', lifeSpan: a['life-span'] || null };
  }

  async searchArtist(name, opts = {}) {
    const phrase = luceneSafe(name);
    if (!phrase) return [];
    // name or any other name they go by (Guns and Roses, GNR), whole or word by word, small typos allowed
    const q = `artist:"${phrase}"^4 OR alias:"${phrase}"^3 OR artist:(${words(name)}) OR alias:(${words(name)})`;
    return discog.pickArtists(await this.get(`${BASE}/artist?query=${encodeURIComponent(q)}&limit=12&fmt=json`, opts), name);
  }

  /**
   * Studio albums and EPs with tracklists. `progress(done, total, title, info)`
   * is called as each album is read. 4.26: `info` says what's being read
   * ({ albumId, year, type }) and the album just read with its song titles
   * (`last: { title, year, tracks }`), for Discover's live reading display.
   */
  async discography(artistId, progress = () => {}, { fresh = false } = {}) {
    let groups = [];
    for (let offset = 0; offset < 400; offset += 100) {
      const page = await this.get(`${BASE}/release-group?artist=${artistId}&type=album|ep&limit=100&offset=${offset}&fmt=json`, { fresh });
      groups = groups.concat(page['release-groups'] || []);
      if ((page['release-groups'] || []).length < 100) break;
    }
    const albums = discog.albumsFrom({ 'release-groups': groups });
    const out = [];
    for (let i = 0; i < albums.length; i++) {
      const a = albums[i];
      const prev = out[i - 1];
      progress(i, albums.length, a.title, { albumId: a.id, year: a.year || null, type: a.type || '', last: prev ? { title: prev.title, year: prev.year || null, tracks: prev.tracks.map((t) => t.title).slice(0, 40) } : null });
      try {
        const rel = await this.get(`${BASE}/release?release-group=${a.id}&status=official&inc=recordings&limit=100&fmt=json`, { fresh });
        out.push({ ...a, tracks: discog.tracksFrom(rel) });
      } catch (err) {
        this.log(`MusicBrainz: skipped ${a.title}: ${err.message}`);
        out.push({ ...a, tracks: [], error: err.message });
      }
    }
    const lastOne = out[out.length - 1];
    progress(albums.length, albums.length, '', { last: lastOne ? { title: lastOne.title, year: lastOne.year || null, tracks: lastOne.tracks.map((t) => t.title).slice(0, 40) } : null });
    return out;
  }
}

module.exports = { MusicBrainz, BASE };
