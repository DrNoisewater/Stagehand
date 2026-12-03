/**
 * Your riffs: record something in Jam (over the drums, the metronome or
 * nothing), and it becomes a little song of its own on its own highway.
 *
 * Kept as your own parts under RIFFS (services/parts.js), each with:
 *  - the dry recording (what the chart is heard from),
 *  - play.wav: what you jammed over, rebuilt exactly (groove, tempo, swing),
 *    after a one-bar count-in (two quiet seconds for a riff over nothing),
 *  - learn.wav: the same with your recording in it, to learn it by ear.
 * Played as the song 'riff:<id>' (or 'riff:<id>:learn'); main answers its audio
 * and chart. Listed in My riffs on the Jam page and on the Songs page.
 */
import { api } from './api.js';
import { rig } from './rig.js';
import { emit, on } from './store.js';
import { h, icon, esc, toast, confirmDialog, showMenu } from './ui.js';
import { engine } from './stage.js';
import * as stage from './stage.js';
import { drums, PATTERNS } from './drums.js';
import { renderGroove, wav16, riffBeats } from './groove.js';

export { wav16, riffBeats };
import { DiRecorder } from './looper.js';
import { renderTone } from './render.js';
import { finishTake, thinMarks } from './takepart.js';
import { songTimeMap } from './transcribe.js';

export const RIFFS = '__riffs__';
const PRE_SILENCE = 2; // seconds before a riff over nothing

// ------------------------------------------------------------- record --
const R = { rec: null, t0: 0, ctx: null, info: null, timer: null, scan: null };
const MAX_SECONDS = 600; // ten minutes, then it stops by itself
const AUTO_KEY = 'stagehand.riffAutoStop';

/** Stop when I stop playing (on unless you turned it off). */
export const autoStop = () => {
  try {
    return localStorage.getItem(AUTO_KEY) !== '0';
  } catch (_) {
    return true;
  }
};
export function setAutoStop(v) {
  try {
    localStorage.setItem(AUTO_KEY, v ? '1' : '0');
  } catch (_) {}
  emit('riff-rec');
}

export const recording = () => !!R.rec;
export const recSeconds = () => (R.rec ? R.rec.seconds : 0);
export const recLevel = () => {
  const last = R.rec && R.rec.chunks[R.rec.chunks.length - 1];
  if (!last || !last.length) return 0;
  let e = 0;
  for (let i = 0; i < last.length; i++) e += last[i] * last[i];
  return Math.max(0, Math.min(1, (20 * Math.log10(Math.sqrt(e / last.length) + 1e-9) + 60) / 54));
};

// how long a pause ends the riff: 3.5 s, or two bars over the drums if that's longer
const quietLimit = () => {
  const g = R.info && R.info.groove;
  return Math.max(3.5, g ? (60 / g.bpm) * 8 : 0);
};

/**
 * What the recorder hears so far: heard (you've played), the notes it caught
 * (for the live strip), the level history (for the wave) and, once you stop
 * playing, how long until it stops by itself.
 */
export function recState() {
  const S = R.scan;
  if (!R.rec || !S) return null;
  const rate = rig.sampleRate || 48000;
  const quiet = S.heard ? (S.n - S.last) / rate : 0;
  const lim = quietLimit();
  return {
    heard: S.heard,
    notes: S.notes,
    wave: S.wave,
    quiet,
    stopIn: autoStop() && S.heard && quiet > 1.2 ? Math.max(0, lim - quiet) : null,
    limit: lim,
  };
}

// reads the new pieces of sound: when you start and stop playing, and the notes
function scanRec(final = false) {
  const S = R.scan;
  const r = R.rec;
  if (!S || !r) return;
  const rate = rig.sampleRate || 48000;
  for (; S.i < r.chunks.length; S.i++) {
    const c = r.chunks[S.i];
    let e = 0;
    let pk = 0;
    for (let k = 0; k < c.length; k++) {
      const v = c[k];
      e += v * v;
      if (v > pk) pk = v;
      else if (-v > pk) pk = -v;
    }
    const db = 20 * Math.log10(Math.sqrt(e / (c.length || 1)) + 1e-9);
    // the cable's own hiss, learned as it goes: the quietest moments
    S.floor = S.floor == null ? db : Math.max(-90, db < S.floor ? db : S.floor + 0.002 * (db - S.floor));
    const loud = db > Math.max(-50, S.floor + 14);
    S.n += c.length;
    if (loud) {
      if (!S.heard) S.first = S.n - c.length;
      S.heard = true;
      S.last = S.n;
    }
    S.peak = Math.max(S.peak, pk);
    S.acc += c.length;
    if (S.acc >= rate * 0.05) {
      S.wave.push(Math.min(1, Math.sqrt(S.peak) * 1.15));
      if (S.wave.length > 240) S.wave.shift();
      S.acc = 0;
      S.peak = 0;
    }
  }
  // the note you're on, once it holds for two looks
  const p = S.heard && S.n - S.last < rate * 0.15 ? rig.pitch() : null;
  const name = p ? p.note : '';
  if (name && name === S.cand) {
    const lastNote = S.notes[S.notes.length - 1];
    if (!lastNote || lastNote.note !== name || S.gap) S.notes.push({ note: name, midi: p.midi });
    if (S.notes.length > 24) S.notes.shift();
    S.gap = false;
  } else if (!name) S.gap = true;
  S.cand = name;
  if (final) return;
  if (r.seconds >= MAX_SECONDS) return void stopRiff();
  if (autoStop() && S.heard && (S.n - S.last) / rate >= quietLimit()) stopRiff();
}

/**
 * Starts recording a riff on the drums' own clock (so your notes sit where you
 * heard the beat). One press: it listens, waits for you to play, and (unless
 * you turned it off) stops by itself when you stop playing.
 */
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
  R.info = { groove, pre, firstBeat: groove ? drums.startTime - t0 + pre : null };
  R.rec = new DiRecorder({ clock: () => [ctx.currentTime - t0 - outLat + pre, 1, true] });
  R.scan = { i: 0, n: 0, floor: null, heard: false, first: 0, last: 0, notes: [], wave: [], peak: 0, acc: 0, cand: '', gap: true };
  R.rec.start();
  emit('riff-rec');
  R.timer = setInterval(() => {
    scanRec();
    emit('riff-rec');
  }, 90);
}

/**
 * The silence before your first note and after your last goes. Over the drums
 * only whole bars go from the front, so your notes stay on the beat.
 */
function trimRiff(di, marks, info, S, rate) {
  const end = Math.min(di.length, S.last + Math.round(rate * 1.0)); // let the last note ring
  let cut = Math.max(0, S.first / rate - 0.3);
  if (info.groove) {
    const bar = (60 / info.groove.bpm) * 4;
    cut = Math.floor(cut / bar) * bar;
  }
  const a = Math.min(Math.round(cut * rate), end - 1);
  const len = end - a;
  const out = marks.filter((m) => m[0] - a > 0 && m[0] - a <= len + rate).map((m) => [m[0] - a, m[1] - cut, m[2], m[3]]);
  return { di: di.slice(a, end), marks: out.length ? out : marks, cut: out.length ? cut : 0 };
}

/** Stop: the take card, the riff saved (with its backing), then charted. */
export async function stopRiff() {
  if (!R.rec) return;
  const r = R.rec;
  scanRec(true);
  const S = R.scan;
  const info = { ...R.info };
  R.rec = null;
  R.scan = null;
  clearInterval(R.timer);
  emit('riff-rec');
  const raw = r.stop();
  const rate = rig.sampleRate || 48000;
  if (!S || !S.heard) return toast({ title: 'I didn’t hear anything', message: 'Check your guitar’s volume and the cable, then press Record riff and play.', kind: 'info' });
  const t = trimRiff(raw, r.marks, info, S, rate);
  const di = t.di;
  if (info.firstBeat != null) info.firstBeat -= t.cut;
  if (di.length < rate * 0.5) return toast({ title: 'Too short to keep', message: 'Play a little longer.', kind: 'info' });
  const kind = rig.instrument === 'bass' ? 'bass' : 'guitar';
  const delay = (rig.latencyMs || 20) / 1000 + 0.03;
  const marks = thinMarks(t.marks, rate);
  const toRiff = songTimeMap(marks, rate, delay);
  const seconds = Math.max(toRiff(di.length / rate) + 1, info.pre + 1);
  const g = info.groove;
  const drop = rig.dropAmount ? rig.dropAmount() : 0;
  const ctx = {
    kind,
    drop,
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
    name: (existing) => `Riff ${existing.length + 1}`,
    afterSave: async (part) => {
      // what you jammed over, and the same with your recording in it
      const back = await renderGroove({ pattern: g ? g.pattern : null, bpm: g ? g.bpm : 120, volume: g ? g.volume : 0, firstBeat: info.firstBeat || 0, from: info.pre, seconds, rate });
      await api.parts.saveAudio(RIFFS, part.id, 'play', wav16(back.L, back.R, rate));
      const toned = await toneP;
      const L = Float32Array.from(back.L);
      const Rr = Float32Array.from(back.R);
      const off = Math.round(toRiff(0) * rate);
      for (let i = 0; i < toned.L.length; i++) {
        const j = i + off;
        if (j < 0 || j >= L.length) continue;
        L[j] += toned.L[i] * 0.85;
        Rr[j] += toned.R[i] * 0.85;
      }
      await api.parts.saveAudio(RIFFS, part.id, 'learn', wav16(L, Rr, rate));
    },
  };
  // your recording through your tone: Listen on the card, and the Learn version
  const toneP = renderTone(rig.tone, di, rate, { ...rig.knobs, volume: Math.max(0.35, rig.knobs.volume ?? 0.7) });
  const card = finishTake({ di: di.slice(), rate, marks: t.marks, ctx }, { onPlay: (part) => playRiff({ id: part.id, name: part.name, length: seconds }) });
  toneP.then((t) => card.setAudio(t.L, t.R)).catch(() => {});
  emit('riffs');
}

export function toggleRiff() {
  return R.rec ? stopRiff() : startRiff();
}

// ---------------------------------------------------------------- play --
/** Plays a riff on its own highway. learn: with your recording in it. */
export async function playRiff(meta, { learn = false } = {}) {
  const song = {
    id: learn ? `riff:${meta.id}:learn` : `riff:${meta.id}`,
    title: meta.name,
    artist: learn ? 'Your riff · with your recording' : 'Your riff',
    length: meta.length || 0,
    arrangements: [],
    hasStems: false,
    riff: true,
  };
  try {
    const { jamOpen, closeJam } = await import('./jam.js');
    if (jamOpen()) closeJam();
    if (drums.on) drums.stop(); // the riff brings its own groove
    await stage.load(song, { autoplay: true, quiet: true });
    await stage.openHighway();
  } catch (err) {
    toast({ title: 'Couldn’t play the riff', message: err.message, kind: 'err' });
  }
}

// ---------------------------------------------------------------- list --
const fmt = (s) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, '0')}`;

/** My riffs: a card per riff (play, learn it, rename, delete). Refreshes itself. */
export function riffList({ empty = 'No riffs yet. In Jam, press Record riff and play something.', limit = 0 } = {}) {
  const box = h('div.rf-list');
  let all = false; // limit: the newest few, with a button for the rest
  const draw = async () => {
    const every = (await api.parts.list(RIFFS).catch(() => [])).filter((p) => p.status === 'ready').sort((a, b) => b.created - a.created);
    const list = limit && !all ? every.slice(0, limit) : every;
    box.replaceChildren();
    if (!list.length) {
      box.append(h('p.rf-empty', { html: `${icon('record')}<span>${esc(empty)}</span>` }));
      return;
    }
    for (const p of list) {
      const g = p.backing && p.backing.groove;
      const play = h('button.btn.small.primary', { type: 'button', html: `${icon('play')}<span>Play</span>`, title: 'On its highway, with what you jammed over' });
      play.onclick = () => playRiff({ id: p.id, name: p.name, length: p.length });
      const learn = h('button.btn.small', { type: 'button', html: `${icon('music')}<span>Learn it</span>`, title: 'With your recording in it, to learn it by ear' });
      learn.onclick = () => playRiff({ id: p.id, name: p.name, length: p.length }, { learn: true });
      const editB = h('button.btn.small.ghost', { type: 'button', html: `${icon('edit')}<span>Edit</span>`, title: 'Check and fix the chart' });
      editB.onclick = async () => (await import('./charteditor.js')).openEditor({ songId: RIFFS, partId: p.id });
      const more = h('button.btn.small.ghost.icon-only', { type: 'button', 'aria-label': 'Rename or delete', html: icon('more') });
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
      more.onclick = () => {
        const r = more.getBoundingClientRect();
        showMenu(r.right, r.bottom + 4, [
          { label: 'Rename', icon: 'edit', onClick: rename },
          { label: 'Export for Rocksmith…', icon: 'external', onClick: () => import('./rsexport.js').then((m) => m.exportForRocksmith(RIFFS, p.id)) },
          {
            label: 'Delete',
            icon: 'trash',
            danger: true,
            onClick: async () => {
              if (await confirmDialog({ title: `Delete ${p.name}?`, message: 'The recording and its chart go. This can’t be undone.', confirm: 'Delete', danger: true })) {
                await api.parts.remove(RIFFS, p.id);
                emit('riffs');
              }
            },
          },
        ], { align: 'right' });
      };
      const chips = [
        h('span.rf-chip', { html: `${icon('guitar')}<span>${p.kind === 'bass' ? 'Bass' : 'Guitar'}</span>` }),
        h('span.rf-chip', { text: g ? `${g.name} · ${g.bpm} BPM` : 'Free time' }),
        ...(p.chordNames || []).slice(0, 4).map((n) => h('span.rf-chip.rf-name', { text: n })),
        ...(p.unsure ? [h('span.rf-chip.rf-check', { html: `${icon('alert')}<span>${p.unsure} to check</span>` })] : []),
      ];
      box.append(
        h('div.rf-card', null,
          h('div.rf-dot', { html: icon('record') }),
          h('div.rf-main', null,
            nameLine,
            h('span.rf-sub', { text: `${fmt(p.seconds || 0)} · ${[p.notes ? `${p.notes} note${p.notes === 1 ? '' : 's'}` : '', p.chords ? `${p.chords} chord${p.chords === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ') || 'no notes'} · ${new Date(p.created).toLocaleDateString()}` }),
            h('div.rf-chips', null, ...chips)
          ),
          h('div.rf-actions', null, editB, learn, play, more)
        )
      );
    }
    if (limit && every.length > limit) {
      const more = h('button.btn.soft.small.rf-more', { type: 'button', text: all ? 'Show fewer' : `All ${every.length} riffs` });
      more.onclick = () => ((all = !all), draw());
      box.append(more);
    }
  };
  draw();
  // only while it's on screen (an old list left behind stops listening in effect)
  const again = () => box.isConnected && draw();
  on('riffs', again);
  on('parts', again);
  return box;
}
