/**
 * Your own parts: a take you record along with a song becomes a chart you can
 * play. The dry recording is saved the moment you press Stop; the notes are
 * worked out afterwards (in a worker), lined up with the song, given strings
 * and frets, and the part appears with the song's own parts on the highway.
 */
import { api } from './api.js';
import { rig } from './rig.js';
import { emit } from './store.js';
import { toast } from './ui.js';
import { takeCard } from './takecard.js';
import { songTimeMap, steadyMarks, TRANSCRIBE_VERSION, loopPasses, passEvents } from './transcribe.js';
import { buildTab, openStrings, neckHabit } from './tabfit.js';
import { listen } from './listening.js';
import { loadWays, libraryWays } from './ways.js';

/** Only the marks needed to follow the song: where it jumped, paused or changed speed. */
export function thinMarks(marks, sr) {
  const out = [];
  for (const m of steadyMarks(marks, sr)) {
    const p = out[out.length - 1];
    if (p && p[2] === m[2] && p[3] === m[3]) {
      const expect = p[1] + (p[3] ? ((m[0] - p[0]) / sr) * p[2] : 0);
      if (Math.abs(expect - m[1]) < 0.004) continue;
    }
    out.push(m);
  }
  return out;
}

/** What you were playing on and how it was tuned, taken when you press Record. */
export function takeContext(song, tab) {
  const kind = rig.instrument === 'bass' ? 'bass' : 'guitar';
  const drop = rig.dropAmount ? rig.dropAmount() : 0;
  // With the Drop on, your strings stay in standard; without it, you tuned to the song.
  const songTun = tab && Array.isArray(tab.tuning) ? tab.tuning : [];
  const physical = Array.from({ length: 6 }, (_, i) => (drop ? 0 : Number(songTun[i]) || 0));
  return {
    kind,
    drop,
    physical,
    capo: 0,
    cents: tab ? tab.cents || 0 : 0,
    songId: song ? song.id : null,
    title: song ? song.title : '',
    songLength: tab ? tab.length : 0,
    beats: tab ? tab.beats || [] : [],
    sections: tab ? tab.sections || [] : [],
    delay: (rig.latencyMs || 20) / 1000 + 0.03, // the same input delay the highway allows for
  };
}

function nameFor(ctx, n) {
  return `My ${ctx.kind === 'bass' ? 'bass' : 'guitar'} part${n > 1 ? ` ${n}` : ''}`;
}

/** Ids being saved or listened to right now, so nothing is charted twice. */
export const busy = new Set();

/**
 * Stop pressed: save the recording now, then chart it.
 * di: Float32Array of the dry input; marks from the DiRecorder.
 */
export async function keepTake({ di, rate, marks, ctx, takeId = null }) {
  if (!ctx.songId) return null;
  const existing = await api.parts.list(ctx.songId).catch(() => []);
  const part = {
    songId: ctx.songId,
    name: ctx.name ? ctx.name(existing) : nameFor(ctx, existing.filter((p) => p.kind === ctx.kind).length + 1),
    kind: ctx.kind,
    hand: ctx.kind === 'bass' ? neckHabit('bass') : null, // on a guitar the strings say where you were (stiffness.js); on a bass, where you usually play
    type: ctx.kind === 'bass' ? 'bass' : 'lead',
    ...(ctx.id ? { id: ctx.id } : {}),
    created: ctx.created || Date.now(),
    status: 'recorded',
    takeId,
    take: { sr: rate, seconds: di.length / rate, marks: thinMarks(marks, rate), delay: ctx.delay, drop: ctx.drop, physical: ctx.physical, cents: ctx.cents, backing: { songId: ctx.songId, title: ctx.title, length: ctx.songLength } },
    beats: ctx.beats,
    sections: ctx.sections,
    ...(ctx.riff ? { riff: ctx.riff } : {}),
    ...(ctx.source ? { source: ctx.source } : {}),
  };
  const { id } = await api.parts.save(part, new Uint8Array(di.buffer, di.byteOffset, di.byteLength));
  part.id = id;
  if (ctx.onSaved) await ctx.onSaved(part); // it's on disk: say so before anything slower
  emit('parts');
  if (ctx.afterSave) await ctx.afterSave(part); // a riff's playable audio
  emit('parts');
  return part;
}

/** Makes another pass the chart (the others stay kept; your edits to the old one are replaced). */
export async function choosePass(songId, id, pass) {
  const part = await api.parts.get(songId, id);
  part.pass = pass;
  part.edited = false;
  part.events = passEvents(part);
  part.tab = buildTab({ ...part, physical: part.take.physical, drop: part.take.drop, length: part.take.backing.length });
  part.tab.cents = part.take.cents || 0;
  await api.parts.save(part);
  emit('parts');
  return part;
}

/** The dry recording of a part: { pcm, rate }. */
export async function dryTake(songId, id) {
  const a = await api.parts.audio(songId, id);
  return { pcm: new Float32Array(a.pcm.buffer, a.pcm.byteOffset, a.pcm.byteLength / 4), rate: a.rate };
}

// How stiff your strings are, worked out from your last good take (stiffness.js): the next one starts from there.
const STRINGS = 'stagehand.strings.guitar';
function yourStrings(part) {
  if (part.kind === 'bass') return null;
  try {
    const v = JSON.parse(localStorage.getItem(STRINGS) ?? 'null');
    return Array.isArray(v) && v.length === 6 && v.every((x) => x > 1e-6 && x < 1e-2) ? v : null;
  } catch (_) {
    return null;
  }
}
function keepStrings(part, res) {
  if (part.kind === 'bass' || !res.mine || res.events.filter((e) => e.keep && e.stiff).length < 16) return; // too little to go on
  try {
    localStorage.setItem(STRINGS, JSON.stringify(res.mine));
  } catch (_) {}
}

/** Was this part charted by an older Stagehand, that heard less? */
export const heardByOldEars = (part) => !!part.analysis && (part.analysis.version || 1) < TRANSCRIBE_VERSION;

/**
 * Listens to a part's recording: what was heard goes on the part (heard, passes, analysis).
 * The chart itself isn't touched. onProgress(0–1).
 */
export async function hearPart(part, pcm, rate, onProgress) {
  await loadWays(() => api.ways.get());
  const open = openStrings(part.kind, part.take.physical);
  const res = await listen(pcm, rate, { lib: libraryWays(), known: yourStrings(part), instrument: part.kind, lowest: open[0], highest: open[open.length - 1] + (part.maxFret || 24), open, tuning: part.take.physical, hand: part.hand ?? null }, onProgress);
  keepStrings(part, res);
  const toSong = songTimeMap(part.take.marks, rate, part.take.delay);
  const events = res.events.map((e) => {
    const t0 = toSong(e.t);
    const t1 = toSong(e.t + e.dur);
    return { ...e, rt: e.t, t: Math.round(t0 * 1000) / 1000, dur: Math.max(0, Math.round((t1 - t0) * 1000) / 1000) };
  });
  // Notes heard while the song stood still (paused) can't be placed: kept for review, not charted.
  const seen = new Map();
  for (const e of events) {
    if (e.dur === 0 && e.keep) {
      e.keep = false;
      e.unsure = { ...(e.unsure || {}), timing: 'Played while the song was paused' };
    }
    const k = `${e.t}`;
    if (!e.keep) continue;
    if (seen.has(k)) {
      e.keep = false;
      e.unsure = { ...(e.unsure || {}), timing: 'Same moment as another note' };
    }
    seen.set(k, true);
  }
  part.analysis = { version: TRANSCRIBE_VERSION, gateDb: res.gateDb, noiseDb: res.noiseDb, chords: res.chords, strings: !!res.mine, ear: !!res.ear, joined: res.joined || 0, holes: res.holes || 0, at: Date.now() };
  part.heard = events; // straight from the audio, never edited
  // looping a section: each time round is a pass of its own, kept; one becomes the chart
  part.passes = loopPasses(part.take.marks, rate, pcm.length / rate);
  if (part.passes.length > 1 && (part.pass === undefined || part.pass >= part.passes.length)) part.pass = part.passes.length - 1; // the last one: the most practised
  return part;
}

/** Works out the notes and builds the chart. Keeps your corrections (events you changed by hand). */
export async function chartPart(songId, id, { pcm = null, rate = null, onStep = null, onProgress = null } = {}) {
  const part = await api.parts.get(songId, id);
  if (!pcm) ({ pcm, rate } = await dryTake(songId, id));
  part.status = 'analysing';
  if (onStep) onStep(1);
  await hearPart(part, pcm, rate, onProgress);
  // renamed or deleted while we listened
  const now = await api.parts.get(songId, id).catch(() => null);
  if (!now) return part;
  part.name = now.name;
  if (onStep) onStep(2);
  if (!part.edited) part.events = passEvents(part);
  // your corrections win over a fresh analysis
  part.tab = buildTab({ ...part, physical: part.take.physical, drop: part.take.drop, length: part.take.backing.length });
  part.tab.cents = part.take.cents || 0;
  part.status = 'ready';
  await api.parts.save(part);
  emit('parts');
  return part;
}

/**
 * Stop → the take card straight away (your waveform), the recording kept, then charted.
 * Returns the card, so the caller can hand it the take as you heard it (card.setAudio).
 */
export function finishTake(args, { onPlay } = {}) {
  const card = takeCard({ kind: args.ctx.kind, title: args.ctx.cardTitle || `Your ${args.ctx.kind === 'bass' ? 'bass' : 'guitar'} take`, song: args.ctx.title, L: args.di, rate: args.rate, seconds: args.di.length / args.rate, riff: !!args.ctx.riff, stem: String(args.ctx.source || '').startsWith('stem') });
  const { ctx } = args;
  if (ctx.id) busy.add(ctx.id);
  const release = () => {
    if (ctx.id) busy.delete(ctx.id);
    emit('riffs');
  };
  const saved = ctx.onSaved;
  ctx.onSaved = async (part) => {
    if (saved) await saved(part);
    if (ctx.riff) card.saved(part);
  };
  (async () => {
    let part;
    try {
      part = await keepTake(args);
    } catch (err) {
      release();
      card.failed(`${err.message}.`, null);
      toast({ title: 'Couldn’t keep the recording for a part', message: err.message, kind: 'err' });
      return;
    }
    if (!part) return card.close();
    const run = async () => {
      if (ctx.id) busy.add(ctx.id);
      emit('riffs');
      try {
        const done = await chartPart(part.songId, part.id, { pcm: args.di, rate: args.rate, onStep: (n) => card.step(n), onProgress: (d) => card.listening(d) });
        card.done(done, { onPlay });
        // closed early: say when it's ready
        if (ctx.riff && !card.open) toast({ title: `${done.name} is ready`, kind: 'ok', timeout: 9000, actions: [
          { label: 'Play', onClick: () => onPlay && onPlay(done) },
          { label: 'Edit', onClick: async () => (await import('./charteditor.js')).openEditor({ songId: done.songId, partId: done.id }) },
        ] });
      } catch (err) {
        card.failed(err.message, run);
      } finally {
        release();
      }
    };
    await run();
  })();
  return card;
}
