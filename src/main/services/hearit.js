'use strict';
/**
 * Hear it first: asks Deezer's open search (no key) for a 30-second clip of a song on Discover.
 * core/hearmatch.js decides whether it really is the song. Only Deezer's own addresses are
 * fetched, and the clip is handed to the page without being written to disk.
 */
const { judge, split } = require('../core/hearmatch');
const { tidy, plainTitle } = require('../finder/results');

const API = 'https://api.deezer.com/search?q=';
const LIMIT_MS = 8000;
const GAP_MS = 250;
const BUSY_MS = 2000;
const KEEP_MS = 10 * 60 * 1000; // the clip's address runs out
const CLIP_MAX = 3 * 1024 * 1024;

const parse = (url) => {
  try {
    return new URL(String(url));
  } catch (_) {
    return null;
  }
};
const web = (u) => !!u && (u.protocol === 'https:' || u.protocol === 'http:') && !u.username && !u.password && !u.port;
/** May this be fetched? Deezer's search, and its clips. */
function allowed(url) {
  const u = parse(url);
  return web(u) && (u.hostname === 'api.deezer.com' || u.hostname.endsWith('.dzcdn.net'));
}
/** A song's page on Deezer, safe to open in the browser. */
function deezerPage(url) {
  const u = parse(url);
  return web(u) && (u.hostname === 'www.deezer.com' || u.hostname === 'deezer.com') ? u.href : '';
}

class Busy extends Error {}

class HearIt {
  constructor({ fetchImpl, userAgent, log = () => {}, wait = (ms) => new Promise((r) => setTimeout(r, ms)), now = () => Date.now() }) {
    Object.assign(this, { fetchImpl, userAgent, log, wait, now });
    this.known = new Map(); // song → { at, answer }
    this.line = Promise.resolve(); // one search at a time
    this.last = 0;
  }

  async get(url) {
    if (!allowed(url)) throw new Error('Not a Deezer address');
    const res = await this.fetchImpl(url, { headers: { 'User-Agent': this.userAgent }, redirect: 'error', signal: AbortSignal.timeout(LIMIT_MS) });
    if (res.url && !allowed(res.url)) throw new Error('Not a Deezer address');
    return res;
  }

  /** One search, 250 ms after the one before; "busy" gets one more go. */
  async search(q) {
    for (let attempt = 0; ; attempt++) {
      const due = this.last + GAP_MS - this.now();
      if (due > 0) await this.wait(due);
      this.last = this.now();
      const res = await this.get(API + encodeURIComponent(q));
      const json = res.ok ? await res.json() : null;
      const busy = res.status === 429 || res.status === 503 || (json && json.error && json.error.code === 4);
      if (!busy) {
        if (!json || json.error || !Array.isArray(json.data)) throw new Busy('Deezer answered oddly');
        return json.data;
      }
      if (attempt) throw new Busy('Deezer is busy');
      await this.wait(BUSY_MS);
    }
  }

  async look(want) {
    const artist = tidy(want.artist.replace(/\s*[([]?\b(feat\.?|ft\.|featuring)\s.*$/i, ''));
    const title = tidy(plainTitle(want.title));
    const first = await this.search(`${artist} ${title}`);
    let answer = judge(want, first);
    if (answer.verdict !== 'sure') {
      const again = await this.search(`artist:"${artist}" track:"${title}"`);
      answer = judge(want, [...first, ...again]);
    }
    return { ...answer, link: deezerPage(answer.link) };
  }

  /** { artist, title, album, length (ms) } → { verdict, why, clip, album, seconds, link, same } */
  find(song = {}) {
    const text = (v) => String(v || '').slice(0, 200).trim();
    const want = { artist: text(song.artist), title: text(song.title), album: text(song.album), length: Number(song.length) > 0 ? Number(song.length) : null };
    const not = (verdict, why) => ({ verdict, why, clip: '', album: '', seconds: 0, link: '', same: null });
    if (!want.artist || !split(want.title).key) return Promise.resolve(not('none', 'I need the artist and the title.'));
    const key = JSON.stringify(want);
    const run = this.line.then(async () => {
      const kept = this.known.get(key);
      if (kept && this.now() - kept.at < KEEP_MS) return kept.answer;
      try {
        const answer = await this.look(want);
        this.known.set(key, { at: this.now(), answer });
        return answer;
      } catch (err) {
        this.log(`Hear it: ${err.message}`);
        return err instanceof Busy ? not('busy', 'Deezer is busy. Try again in a moment.') : not('offline', 'I can’t reach Deezer. Is the internet on?');
      }
    });
    this.line = run.catch(() => {});
    return run;
  }

  /** The clip's sound, as bytes (never written to disk). */
  async clip(url) {
    const res = await this.get(url);
    if (!res.ok) throw new Error('The clip didn’t come');
    const big = () => new Error('The clip is too big');
    if (Number(res.headers && res.headers.get('content-length')) > CLIP_MAX) throw big();
    const parts = [];
    let size = 0;
    if (res.body && res.body.getReader) {
      const reader = res.body.getReader();
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > CLIP_MAX) {
          reader.cancel().catch(() => {});
          throw big();
        }
        parts.push(value);
      }
    } else {
      const all = new Uint8Array(await res.arrayBuffer());
      if (all.byteLength > CLIP_MAX) throw big();
      parts.push(all);
      size = all.byteLength;
    }
    const out = new Uint8Array(size);
    let at = 0;
    for (const p of parts) {
      out.set(p, at);
      at += p.byteLength;
    }
    return out.buffer;
  }
}

module.exports = { HearIt, allowed, deezerPage };
