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
const R = { rec: null, t0: 0, ctx: null, info: null, timer: null };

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
  R.info = { groove, pre, firstBeat: groove ? drums.startTime - t0 + pre : null };
  R.rec = new DiRecorder({ clock: () => [ctx.currentTime - t0 - outLat + pre, 1, true] });
  R.rec.start();
  emit('riff-rec');
  R.timer = setInterval(() => emit('riff-rec'), 90);
}

/** Stop: the take card, the riff saved (with its backing), then charted. */
export async function stopRiff() {
  if (!R.rec) return;
  const r = R.rec;
  const info = R.info;
  R.rec = null;
  clearInterval(R.timer);
  emit('riff-rec');
  const di = r.stop();
  const rate = rig.sampleRate || 48000;
  if (di.length < rate) return toast({ title: 'Too short to keep', message: 'Play at least a second.', kind: 'info' });
  const kind = rig.instrument === 'bass' ? 'bass' : 'guitar';
  const delay = (rig.latencyMs || 20) / 1000 + 0.03;
  const marks = thinMarks(r.marks, rate);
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
  const card = finishTake({ di: di.slice(), rate, marks: r.marks, ctx }, { onPlay: (part) => playRiff({ id: part.id, name: part.name, length: seconds }) });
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
export function riffList({ empty = 'No riffs yet. In Jam, press Record riff and play something.' } = {}) {
  const box = h('div.rf-list');
  const draw = async () => {
    const list = (await api.parts.list(RIFFS).catch(() => [])).filter((p) => p.status === 'ready').sort((a, b) => b.created - a.created);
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
  };
  draw();
  // only while it's on screen (an old list left behind stops listening in effect)
  const again = () => box.isConnected && draw();
  on('riffs', again);
  on('parts', again);
  return box;
}
