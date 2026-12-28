/**
 * Your riffs: record something in Jam (over the drums, the metronome or
 * nothing), and it becomes a little song of its own on its own highway.
 *
 * Kept as your own parts under RIFFS (services/parts.js), each with:
 *  - the dry recording (what the chart is heard from),
 *  - play.wav: what you jammed over, rebuilt exactly (groove, tempo, swing),
 *    after a one-bar count-in (two quiet seconds for a riff over nothing),
 *  - learn.wav: the same with your recording in it. This is what Play plays; Play along leaves you out.
 * Played as the song 'riff:<id>:learn' (or 'riff:<id>'); main answers its audio
 * and chart. Listed in My riffs on the Jam page and on the Songs page.
 *
 * Nothing is hidden or lost: a riff being recorded is kept on disk as a draft,
 * and one that never got charted stays listed and is finished when there's time.
 */
import { api } from './api.js';
import { rig } from './rig.js';
import { emit, on, setPage, state } from './store.js';
import { h, icon, esc, toast, confirmDialog, showMenu } from './ui.js';
import { engine } from './stage.js';
import * as stage from './stage.js';
import { drums, PATTERNS } from './drums.js';
import { renderGroove, wav16, riffBeats } from './groove.js';

export { wav16, riffBeats };
import { DiRecorder } from './looper.js';
import { renderTone } from './render.js';
import { finishTake, thinMarks, keepTake, chartPart, dryTake, busy } from './takepart.js';
import { nextRiffName } from './riffname.js';
import { songTimeMap } from './transcribe.js';

export const RIFFS = '__riffs__';
const PRE_SILENCE = 2; // seconds before a riff over nothing
const DRAFT_EVERY = 3000; // ms between writes of the recording so far

// ------------------------------------------------------------- record --
const R = { rec: null, t0: 0, ctx: null, info: null, timer: null, id: null, sent: 0, writing: null, keep: null };

export const recording = () => !!R.rec;
export const recSeconds = () => (R.rec ? R.rec.seconds : 0);
export const recLevel = () => {
  const last = R.rec && R.rec.chunks[R.rec.chunks.length - 1];
  if (!last || !last.length) return 0;
  let e = 0;
  for (let i = 0; i < last.length; i++) e += last[i] * last[i];
  return Math.max(0, Math.min(1, (20 * Math.log10(Math.sqrt(e / last.length) + 1e-9) + 60) / 54));
};

/** Starts recording a riff on the drums' own clock (so your notes sit where you heard the beat). */
export async function startRiff() {
  if (R.rec) return;
  if (!rig.on) return toast({ title: 'Plug in first', message: 'Record riff records what you play.', kind: 'info' });
  const { ctx } = await engine.extraOut();
  const outLat = (ctx.outputLatency || 0) + (engine.extraLatency || 0);
  const groove = drums.on ? { pattern: drums.pattern, bpm: drums.bpm, volume: drums.volume, name: (PATTERNS.find((p) => p.id === drums.pattern) || {}).name || 'Drums' } : null;
  const pre = groove ? (60 / groove.bpm) * 4 : PRE_SILENCE; // a bar to count you in, or two quiet seconds
  const t0 = ctx.currentTime;
  // riff time: when you heard it, measured from when you pressed Record, after the count-in
  R.ctx = ctx;
  R.t0 = t0;
  R.info = { created: Date.now(), groove, pre, firstBeat: groove ? drums.startTime - t0 + pre : null };
  R.rec = new DiRecorder({ clock: () => [ctx.currentTime - t0 - outLat + pre, 1, true] });
  R.rec.start();
  R.id = crypto.randomUUID(); // the draft's and then the riff's
  R.sent = 0;
  R.writing = null;
  R.keep = setInterval(keepDraft, DRAFT_EVERY);
  emit('riff-rec');
  R.timer = setInterval(() => emit('riff-rec'), 90);
}

/** What's needed to make the riff, besides the sound itself. */
function riffInfo(info) {
  return {
    ...info,
    rate: rig.sampleRate || 48000,
    kind: rig.instrument === 'bass' ? 'bass' : 'guitar',
    drop: rig.dropAmount ? rig.dropAmount() : 0,
    delay: (rig.latencyMs || 20) / 1000 + 0.03,
  };
}

/** Writes what's been played since last time. Only the new part, never while the last write runs. */
function keepDraft() {
  const r = R.rec;
  if (!r || R.writing) return;
  const n = r.chunks.length;
  if (n <= R.sent) return;
  const fresh = r.chunks.slice(R.sent, n);
  const pcm = new Float32Array(fresh.reduce((a, c) => a + c.length, 0));
  let at = 0;
  for (const c of fresh) {
    pcm.set(c, at);
    at += c.length;
  }
  const meta = riffInfo(R.info);
  meta.marks = thinMarks(r.marks, meta.rate);
  R.writing = api.parts
    .draftAppend(R.id, new Uint8Array(pcm.buffer), meta)
    .then(() => (R.sent = n))
    .catch((e) => console.warn('riff draft', e))
    .finally(() => (R.writing = null));
}

/** The draft isn't needed any more (after any write still on its way). */
async function dropDraft(id, writing) {
  await writing;
  await api.parts.draftDrop(id).catch(() => {});
}

/** Everything about a riff's part, from its info, marks and length. */
function riffContext(info, marks, frames) {
  const { rate, delay, groove: g } = info;
  const toRiff = songTimeMap(marks, rate, delay);
  const seconds = Math.max(toRiff(frames / rate) + 1, info.pre + 1);
  return {
    kind: info.kind,
    drop: info.drop,
    physical: [0, 0, 0, 0, 0, 0], // in Jam your strings are as you keep them: standard, with the Drop if it's on
    capo: 0,
    cents: 0,
    songId: RIFFS,
    title: g ? `${g.name} · ${g.bpm} BPM` : 'Free time',
    songLength: seconds,
    beats: g ? riffBeats(info.firstBeat, g.bpm, seconds) : [],
    sections: [{ name: 'riff', n: 1, start: info.pre, end: seconds }],
    delay,
    riff: { groove: g, pre: info.pre, firstBeat: info.firstBeat, seconds },
    cardTitle: 'Your riff',
    name: (existing) => nextRiffName(existing.map((p) => p.name)),
  };
}

/** Your recording through your tone, as low as the Drop had it when you played (drop: semitones). */
const toneOf = (di, rate, drop = 0) => renderTone(rig.tone, di, rate, { ...rig.knobs, drop: drop || 0, volume: Math.max(0.35, rig.knobs.volume ?? 0.7) });

/**
 * A riff's sound, from the saved part and its recording: what you jammed over, and the same with
 * your recording in it. A learn version that won't render is left out, never stopping the chart.
 */
const making = new Map(); // riff id → its sound being made now
function makeBacking(part, ...rest) {
  const p = mixBacking(part, ...rest).finally(() => making.get(part.id) === p && making.delete(part.id));
  making.set(part.id, p);
  return p;
}
async function mixBacking(part, pcm, rate, toned = null) {
  const { groove: g, pre, firstBeat, seconds } = part.riff;
  const back = await renderGroove({ pattern: g ? g.pattern : null, bpm: g ? g.bpm : 120, volume: g ? g.volume : 0, firstBeat: firstBeat || 0, from: pre, seconds, rate });
  await api.parts.saveAudio(RIFFS, part.id, 'play', wav16(back.L, back.R, rate));
  try {
    const t = await (toned || toneOf(pcm, rate, part.take.drop));
    const L = Float32Array.from(back.L);
    const Rr = Float32Array.from(back.R);
    const off = Math.round(songTimeMap(part.take.marks, part.take.sr, part.take.delay)(0) * rate);
    for (let i = 0; i < t.L.length; i++) {
      const j = i + off;
      if (j < 0 || j >= L.length) continue;
      L[j] += t.L[i] * 0.85;
      Rr[j] += t.R[i] * 0.85;
    }
    await api.parts.saveAudio(RIFFS, part.id, 'learn', wav16(L, Rr, rate));
  } catch (err) {
    console.warn('riff learn version', err);
  }
}

/** Stop: the take card, the riff saved (with its backing), then charted. */
export async function stopRiff() {
  if (!R.rec) return;
  const r = R.rec;
  const info = riffInfo(R.info);
  const id = R.id;
  R.rec = null;
  clearInterval(R.timer);
  clearInterval(R.keep);
  const writing = R.writing;
  emit('riff-rec');
  const di = r.stop();
  const rate = info.rate;
  if (di.length < rate) {
    dropDraft(id, writing);
    return toast({ title: 'Too short to keep', message: 'Play at least a second.', kind: 'info' });
  }
  const ctx = riffContext(info, thinMarks(r.marks, rate), di.length);
  const seconds = ctx.songLength;
  ctx.id = id;
  ctx.onSaved = () => dropDraft(id, writing);
  // your recording through your tone: Listen on the card, and the Learn version
  const toneP = toneOf(di, rate, info.drop);
  toneP.catch(() => {});
  ctx.afterSave = (part) => makeBacking(part, di, rate, toneP).catch((err) => console.warn('riff sound', err));
  const card = finishTake({ di: di.slice(), rate, marks: r.marks, ctx }, { onPlay: (part) => playRiff({ id: part.id, name: part.name, length: seconds }) });
  toneP.then((t) => card.setAudio(t.L, t.R)).catch(() => {});
  emit('riffs');
}

export function toggleRiff() {
  return R.rec ? stopRiff() : startRiff();
}

// ---------------------------------------------------------------- play --
/** Your recording's sound is there to play: waited for while it's being made, made now if it never was. */
async function yourSound(id) {
  try {
    if (making.has(id)) await making.get(id);
    const has = async () => ((await api.parts.list(RIFFS)).find((p) => p.id === id) || {}).heard;
    if (await has()) return true;
    const { pcm, rate } = await dryTake(RIFFS, id);
    await makeBacking(await api.parts.get(RIFFS, id), pcm, rate);
    return !!(await has());
  } catch (err) {
    console.warn('riff sound', err);
    return false;
  }
}

/**
 * Plays a riff on its own highway. learn: with your recording in it, as you'd expect of a recording
 * (its sound is made first if it isn't there yet); without: only what you jammed over, to play it yourself.
 */
export async function playRiff(meta, { learn = true } = {}) {
  if (learn) learn = await yourSound(meta.id);
  const song = {
    id: learn ? `riff:${meta.id}:learn` : `riff:${meta.id}`,
    title: meta.name,
    artist: learn ? 'Your riff' : 'Your riff · you play it',
    length: meta.length || 0,
    arrangements: [],
    hasStems: false,
    riff: true,
  };
  try {
    (await import('./jam.js')).closeJam({ forSong: true });
    if (drums.on) drums.stop(); // the riff brings its own groove
    await stage.load(song, { autoplay: true, quiet: true });
    const open = stage.openHighway();
    played = meta.id;
    setPage('now'); // Back comes back to where you picked it
    await open;
  } catch (err) {
    toast({ title: 'Couldn’t play the riff', message: err.message, kind: 'err' });
  }
}

// -------------------------------------------------------------- finish --
const failed = new Set(); // didn't work this time: the button is there, no retrying in a loop
const unfinished = (p) => p.status !== 'ready' || p.playable === false;
const newest = (a, b) => b.created - a.created;

/** Charts a riff that never got there, and makes its sound. */
export async function finishRiff(id, { quiet = false } = {}) {
  if (busy.has(id)) return;
  busy.add(id);
  failed.delete(id);
  emit('riffs');
  try {
    const part = await api.parts.get(RIFFS, id);
    const { pcm, rate } = await dryTake(RIFFS, id);
    let soundError = null;
    await makeBacking(part, pcm, rate).catch((e) => (soundError = e));
    if (part.status !== 'ready') await chartPart(RIFFS, id, { pcm, rate });
    if (soundError) throw soundError;
  } catch (err) {
    failed.add(id);
    console.warn('riff finish', err);
    if (!quiet) toast({ title: 'Couldn’t write it down', message: `${err.message}. Your recording is kept.`, kind: 'err' });
  } finally {
    busy.delete(id);
    emit('riffs');
  }
}

/** Drafts left by a closed app become riffs. Once per start. */
let recovered = null;
const recover = () =>
  (recovered ||= (async () => {
    for (const { id } of (await api.parts.drafts().catch(() => [])) || []) {
      if (id === R.id || busy.has(id)) continue;
      try {
        const d = await api.parts.draftRead(id);
        const di = new Float32Array(new Uint8Array(d.pcm).buffer);
        const ctx = riffContext(d.meta, d.meta.marks || [], di.length);
        ctx.id = id;
        ctx.created = d.meta.created;
        await keepTake({ di, rate: d.meta.rate, marks: d.meta.marks || [], ctx });
        await api.parts.draftDrop(id);
      } catch (err) {
        console.warn('riff draft', err);
      }
    }
    emit('riffs');
  })());

/** Finishes the rest one at a time, only while nothing is recording or playing. */
let tidying = false;
let tidyT = null;
async function tidy() {
  if (tidying) return;
  tidying = true;
  clearTimeout(tidyT);
  try {
    for (;;) {
      if (recording() || engine.playing || busy.size) {
        tidyT = setTimeout(tidy, 5000);
        break;
      }
      await recover();
      const next = ((await api.parts.list(RIFFS).catch(() => [])) || []).sort(newest).find((p) => unfinished(p) && !busy.has(p.id) && !failed.has(p.id));
      if (!next || recording() || engine.playing) break;
      await finishRiff(next.id, { quiet: true });
    }
  } finally {
    tidying = false;
  }
}
tidyT = setTimeout(tidy, 6000);

let lit = null; // { id, until }: the riff being pointed at
let played = null; // the riff on the highway: back from it, it's the one lit up
on('page', () => {
  if (!played || state.page === 'now') return;
  lit = { id: played, until: Date.now() + 2600, scroll: true };
  played = null;
  emit('riffs');
});

/** Goes to the Jam page and lights this riff up. */
export async function showRiff(id) {
  const { jamOpen, closeJam } = await import('./jam.js');
  if (jamOpen()) closeJam();
  lit = { id, until: Date.now() + 2600, scroll: true };
  setPage('play');
  emit('riffs');
}

// ---------------------------------------------------------------- list --
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/**
 * My riffs: a card per riff (play, play along, rename, show the file, delete). Refreshes itself.
 * few: show only the newest this many until "Show all". onCount: told how many there are.
 */
export function riffList({ empty = 'No riffs yet. In Jam, press Record riff and play something.', few = 0 } = {}) {
  const box = h('div.rf-list');
  let all = false;
  const draw = async () => {
    const list = (await api.parts.list(RIFFS).catch(() => [])).sort(newest);
    if (box.querySelector('.rf-rename')) return; // not while you're typing a name
    if (lit && lit.until < Date.now()) lit = null;
    if (few && lit && list.findIndex((p) => p.id === lit.id) >= few) all = true;
    box.replaceChildren();
    if (!list.length) {
      box.append(h('p.rf-empty', { html: `${icon('record')}<span>${esc(empty)}</span>` }));
      return;
    }
    for (const p of few && !all ? list.slice(0, few) : list) {
      const g = p.backing && p.backing.groove;
      const play = h('button.btn.small.primary', { type: 'button', html: `${icon('play')}<span>Play</span>`, title: 'Your recording, on its own highway' });
      play.onclick = () => playRiff({ id: p.id, name: p.name, length: p.length });
      // (over nothing there'd be nothing to hear: only a riff you jammed over drums has this one)
      const along = g ? h('button.btn.small', { type: 'button', html: `${icon(p.kind === 'bass' ? 'bass' : 'guitar')}<span>Play along</span>`, title: 'Only the drums: your part is yours to play' }) : '';
      if (along) along.onclick = () => playRiff({ id: p.id, name: p.name, length: p.length }, { learn: false });
      const editB = h('button.btn.small.ghost', { type: 'button', html: `${icon('edit')}<span>Edit</span>`, title: 'Check and fix the chart' });
      editB.onclick = async () => (await import('./charteditor.js')).openEditor({ songId: RIFFS, partId: p.id });
      const more = h('button.btn.small.ghost.icon-only', { type: 'button', 'aria-label': 'More', html: icon('more') });
      const nameLine = h('b.rf-name-line', { text: p.name, title: 'Rename: click' });
      const rename = () => {
        // renamed right where it is: Enter keeps it, Esc puts it back
        const input = h('input.input.rf-rename', { value: p.name, maxlength: '80', 'aria-label': 'Riff name' });
        let over = false; // Enter, then the box closing: one save
        const done = async (keep) => {
          if (over) return;
          over = true;
          const v = input.value.trim();
          if (keep && v && v !== p.name) {
            await api.parts.rename(RIFFS, p.id, v).catch((e) => toast({ title: 'Couldn’t rename', message: e.message, kind: 'err' }));
            p.name = v;
          }
          if (input.isConnected) input.replaceWith(nameLine);
          nameLine.textContent = p.name;
          draw();
        };
        input.onkeydown = (e) => {
          if (e.key === 'Enter') done(true);
          else if (e.key === 'Escape') done(false);
          e.stopPropagation();
        };
        input.onblur = () => done(true);
        nameLine.replaceWith(input);
        input.focus();
        input.select();
      };
      nameLine.onclick = rename;
      const remove = async () => {
        if (await confirmDialog({ title: `Delete ${p.name}?`, message: 'The recording and its chart go. This can’t be undone.', confirm: 'Delete', danger: true })) {
          await api.parts.remove(RIFFS, p.id);
          emit('riffs');
        }
      };
      more.onclick = () => {
        const r = more.getBoundingClientRect();
        showMenu(r.right, r.bottom + 4, [
          { label: 'Rename', icon: 'edit', onClick: rename },
          { label: 'Show the file', icon: 'folder', onClick: () => api.parts.show(RIFFS, p.id).catch((e) => toast({ title: 'Couldn’t show it', message: e.message, kind: 'err' })) },
          ...(p.status === 'ready' ? [{ label: 'Export for Rocksmith…', icon: 'external', onClick: () => import('./rsexport.js').then((m) => m.exportForRocksmith(RIFFS, p.id)) }] : []),
          { label: 'Delete', icon: 'trash', danger: true, onClick: remove },
        ], { align: 'right' });
      };
      const spot = lit && lit.id === p.id ? '.rf-lit' : '';
      const when = `${fmt(p.seconds || 0)} · ${new Date(p.created).toLocaleDateString()}`;
      if (unfinished(p)) {
        const now = busy.has(p.id);
        const write = h('button.btn.small.primary', { type: 'button', disabled: now, html: `${icon('edit')}<span>Write it down</span>`, title: 'Listen to it and make its chart' });
        write.onclick = () => finishRiff(p.id);
        const del = h('button.btn.small.ghost.icon-only', { type: 'button', 'aria-label': 'Delete', title: 'Delete', html: icon('trash') });
        del.onclick = remove;
        box.append(
          h(`div.rf-card.rf-todo${now ? '.rf-busy' : ''}${spot}`, null,
            h('div.rf-dot', { html: icon(now ? 'ear' : 'record') }),
            h('div.rf-main', null, nameLine, h('span.rf-sub', { text: when }), h('div.rf-chips', null, h('span.rf-chip', { text: now ? 'Listening now…' : p.status === 'ready' ? 'Not ready yet' : 'Not charted yet' }))),
            h('div.rf-actions', null, del, write, more)
          )
        );
        continue;
      }
      const chips = [
        h('span.rf-chip', { html: `${icon('guitar')}<span>${p.kind === 'bass' ? 'Bass' : 'Guitar'}</span>` }),
        h('span.rf-chip', { text: g ? `${g.name} · ${g.bpm} BPM` : 'Free time' }),
        ...(p.chordNames || []).slice(0, 4).map((n) => h('span.rf-chip.rf-name', { text: n })),
        ...(p.unsure ? [h('span.rf-chip.rf-check', { html: `${icon('alert')}<span>${p.unsure} to check</span>` })] : []),
      ];
      box.append(
        h(`div.rf-card${spot}`, null,
          h('div.rf-dot', { html: icon('record') }),
          h('div.rf-main', null,
            nameLine,
            h('span.rf-sub', { text: `${fmt(p.seconds || 0)} · ${[p.notes ? `${p.notes} note${p.notes === 1 ? '' : 's'}` : '', p.chords ? `${p.chords} chord${p.chords === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ') || 'no notes'} · ${new Date(p.created).toLocaleDateString()}` }),
            h('div.rf-chips', null, ...chips)
          ),
          h('div.rf-actions', null, editB, along, play, more)
        )
      );
    }
    if (few && list.length > few) {
      const b = h('button.btn.small.ghost.rf-more', { type: 'button', text: all ? 'Show fewer' : `Show all ${list.length}` });
      b.onclick = () => {
        all = !all;
        draw();
      };
      box.append(b);
    }
    const found = few && lit && lit.scroll && box.querySelector('.rf-lit');
    if (found && found.offsetParent) {
      lit.scroll = false;
      found.scrollIntoView({ block: 'center' });
    }
  };
  draw();
  tidy();
  // only while it's on screen (an old list left behind stops listening in effect)
  const again = () => box.isConnected && draw();
  on('riffs', again);
  on('parts', again);
  return box;
}
