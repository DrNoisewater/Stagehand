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
import { songTimeMap, TRANSCRIBE_VERSION } from './transcribe.js';
import { buildTab, openStrings } from './tabfit.js';

let worker = null;
let seq = 0;
const waiting = new Map();
function work(pcm, sr, opts) {
  if (!worker) {
    worker = new Worker(new URL('../workers/transcribe-worker.js', import.meta.url), { type: 'module' });
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.error) w.reject(new Error(e.data.error));
      else w.resolve(e.data.result);
    };
    worker.onerror = (e) => {
      for (const w of waiting.values()) w.reject(new Error(e.message || 'Transcription stopped'));
      waiting.clear();
      worker = null;
    };
  }
  const id = ++seq;
  const copy = pcm.slice();
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, pcm: copy.buffer, sr, opts }, [copy.buffer]);
  });
}

/** Only the marks needed to follow the song: where it jumped, paused or changed speed. */
export function thinMarks(marks, sr) {
  const out = [];
  for (const m of marks) {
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

/**
 * Stop pressed: save the recording now, then chart it.
 * di: Float32Array of the dry input; marks from the DiRecorder.
 */
export async function keepTake({ di, rate, marks, ctx, takeId = null }) {
  if (!ctx.songId) return null;
  const existing = await api.parts.list(ctx.songId).catch(() => []);
  const part = {
    songId: ctx.songId,
    name: nameFor(ctx, existing.filter((p) => p.kind === ctx.kind).length + 1),
    kind: ctx.kind,
    type: ctx.kind === 'bass' ? 'bass' : 'lead',
    created: Date.now(),
    status: 'recorded',
    takeId,
    take: { sr: rate, seconds: di.length / rate, marks: thinMarks(marks, rate), delay: ctx.delay, drop: ctx.drop, physical: ctx.physical, cents: ctx.cents, backing: { songId: ctx.songId, title: ctx.title, length: ctx.songLength } },
    beats: ctx.beats,
    sections: ctx.sections,
  };
  const { id } = await api.parts.save(part, new Uint8Array(di.buffer, di.byteOffset, di.byteLength));
  part.id = id;
  emit('parts');
  return part;
}

/** Works out the notes and builds the chart. Keeps your corrections (events you changed by hand). */
export async function chartPart(songId, id, { pcm = null, rate = null } = {}) {
  const part = await api.parts.get(songId, id);
  if (!pcm) {
    const a = await api.parts.audio(songId, id);
    pcm = new Float32Array(a.pcm.buffer, a.pcm.byteOffset, a.pcm.byteLength / 4);
    rate = a.rate;
  }
  part.status = 'analysing';
  const open = openStrings(part.kind, part.take.physical);
  const res = await work(pcm, rate, { instrument: part.kind, lowest: open[0], highest: open[open.length - 1] + (part.maxFret || 24) });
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
    if (seen.has(k) && e.keep) {
      e.keep = false;
      e.unsure = { ...(e.unsure || {}), timing: 'Same moment as another note' };
    }
    seen.set(k, true);
  }
  part.analysis = { version: TRANSCRIBE_VERSION, gateDb: res.gateDb, noiseDb: res.noiseDb, chords: res.chords, at: Date.now() };
  part.heard = events; // straight from the audio, never edited
  if (!part.edited) part.events = events; // your corrections win over a fresh analysis
  part.tab = buildTab({ ...part, physical: part.take.physical, drop: part.take.drop, length: part.take.backing.length });
  part.tab.cents = part.take.cents || 0;
  part.status = 'ready';
  await api.parts.save(part);
  emit('parts');
  return part;
}

/** Stop → save → chart, with a toast that says what happened and what to do next. */
export async function finishTake(args, { onPlay } = {}) {
  let part;
  try {
    part = await keepTake(args);
  } catch (err) {
    toast({ title: 'Couldn’t keep the recording for a part', message: err.message, kind: 'err' });
    return;
  }
  if (!part) return;
  const run = async () => {
    try {
      const done = await chartPart(part.songId, part.id, { pcm: args.di, rate: args.rate });
      const n = done.tab.notes.length;
      const c = done.tab.chordEvents.length;
      const unsure = done.tab.notes.filter((x) => x.unsure).length + done.tab.chordEvents.filter((x) => x.unsure).length;
      if (!n && !c) {
        toast({ title: 'No notes heard', message: 'The recording is kept. Was your guitar plugged in and turned up?', kind: 'info' });
        return;
      }
      toast({
        title: `${done.name}: ${[n ? `${n} note${n === 1 ? '' : 's'}` : '', c ? `${c} chord${c === 1 ? '' : 's'}` : ''].filter(Boolean).join(', ')}`,
        message: unsure ? `${unsure} to check.` : 'Ready to play.',
        kind: 'ok',
        actions: onPlay ? [{ label: 'Play my part', onClick: () => onPlay(done) }] : [],
      });
    } catch (err) {
      toast({ title: 'Couldn’t chart the take', message: `${err.message} The recording is kept.`, kind: 'err', actions: [{ label: 'Try again', onClick: run }] });
    }
  };
  await run();
}
