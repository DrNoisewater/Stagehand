/**
 * Runs audio through a tone away from the live rig: the WebAssembly build of
 * the same amp engine, run in a worker. Used for tone demos and
 * for turning recorded takes (the dry guitar) into what you heard.
 */
import { P, rig, GATE_MODES } from './rig.js';
import { toSpec, loadGear, ampGain, labLatch, labVals, LAB_VAL0 } from './gearspec.js';
import { resolveCapture } from './captures.js';
import { cabinetFor, cabSamples } from './cabinets.js';
import { loopView } from './loopswitch.js';

let worker = null;
let seq = 0;
const waiting = new Map();

/**
 * tone: a gear chain; di: Float32Array of the dry guitar (mono); knobs: the
 * rig's knob values (input, volume, gain, bass, mid, treble, fx), and drop: semitones, if the Drop was on.
 * Returns { L, R } at the same rate. Runs in a worker, so the page (and the
 * live guitar) never waits for it.
 */
export async function renderTone(tone, di, rate, knobs = {}) {
  await loadGear();
  tone = loopView(tone, rig._sideOf(tone)); // a Loop switcher: the loop you were playing
  if (!worker) {
    worker = new Worker(new URL('../workers/render-worker.js', import.meta.url));
    worker.onmessage = (e) => {
      const w = waiting.get(e.data.id);
      if (!w) return;
      waiting.delete(e.data.id);
      if (e.data.error) w.reject(new Error(e.data.error));
      else w.resolve({ L: e.data.L, R: e.data.R });
    };
  }
  const k = { input: 0.5, volume: 0.7, bass: 0.5, mid: 0.5, treble: 0.5, fx: 0.5, ...knobs };
  const params = ['input', 'volume', 'bass', 'mid', 'treble', 'fx'].map((name) => [P[name], Number(k[name])]);
  params.push([P.gain, k.gain === undefined || k.gain === null ? -1 : Number(k.gain)]);
  params.push([P.room, k.room ?? rig.room ?? 0.5]);
  if (k.drop) params.push([P.drop, Number(k.drop)]); // semitones the Drop lowered the guitar by when it was played
  params.push([P.gate, GATE_MODES[rig.gate] ?? 0]);
  params.push([P.labLatch, labLatch(tone)]);
  for (const [n, v] of Object.entries(labVals(tone))) params.push([LAB_VAL0 + Number(n), v]);
  const id = ++seq;
  const copy = new Float32Array(di);
  // the real amp, as the live rig would play it
  let nam = null;
  const cap = resolveCapture(tone);
  if (cap) {
    try {
      const r = await fetch(cap.url);
      if (r.ok) nam = { bytes: new Uint8Array(await r.arrayBuffer()), fullRig: cap.fullRig, gainRef: cap.gainRef };
    } catch (_) {}
  }
  // …and its cabinet. (4.69: this was left out, so a recorded riff came back through a plainer speaker than
  // you played through. Your own cabinet file can't be read here: the drawn speaker stands in for it.)
  const cab = tone.ir ? null : cabinetFor(tone, cap);
  const ir = cab ? await cabSamples(cab, rate).catch((e) => (console.warn('Cabinet for the recording:', e.message), null)) : null;
  const transfer = [copy.buffer];
  if (nam) transfer.push(nam.bytes.buffer);
  if (ir) transfer.push(ir.buffer);
  return new Promise((resolve, reject) => {
    waiting.set(id, { resolve, reject });
    worker.postMessage({ id, wasmUrl: new URL('../worklets/rig-dsp.wasm', import.meta.url).href, spec: toSpec(tone), di: copy, rate, params, nam, ir }, transfer);
  });
}

/** How driven a tone is (0 clean – 1 high gain), from the amp's gain and any drive pedals. */
function driveOf(tone) {
  if (!tone) return 0.5;
  let d = typeof tone.gain === 'number' ? tone.gain : 0.5;
  try {
    d = ampGain(tone);
  } catch (_) {}
  for (const g of tone.gear || []) if (/drive|distort|fuzz|buzz|metal|boost|screamer|od\b/i.test(g.key || '')) d += 0.25;
  return Math.max(0, Math.min(1, d));
}

/**
 * The riffs you hear through gear: a real guitar played dry into a cable, and a real bass
 * (sounds/di/, who played them is in its CREDITS.txt).
 */
export const RIFFS = [
  ['clean-chords', 'clean', 'Ringing chords'], ['clean-ring', 'clean', 'Let it ring'], ['clean-bigchord', 'clean', 'One big chord'], ['clean-high', 'clean', 'Up high'],
  ['crunch-stabs', 'crunch', 'Rock stabs'], ['crunch-funk', 'crunch', 'Funk chops'], ['crunch-octaves', 'crunch', 'Octave riff'],
  ['high-gallop', 'high', 'Low E gallop'], ['high-chugs', 'high', 'Chugs'], ['high-stops', 'high', 'Stop and start'],
  ['lead-line', 'lead', 'Singing line'], ['lead-minor', 'lead', 'Minor wander'], ['lead-bends', 'lead', 'Slow bends'],
  ['bass-groove', 'bass', 'Finger groove'], ['bass-slow', 'bass', 'Slow and round'], ['bass-picked', 'bass', 'Picked drive'],
].map(([id, feel, name]) => ({ id, feel, name, kind: feel === 'bass' ? 'bass' : 'guitar' }));

const CHOICE = 'stagehand.demoRiff';

/** The riff you picked, or 'auto'. */
export function riffChoice() {
  try {
    return localStorage.getItem(CHOICE) || 'auto';
  } catch (_) {
    return 'auto';
  }
}

export function setRiffChoice(id) {
  try {
    localStorage.setItem(CHOICE, id);
  } catch (_) {}
}

/** What kind of playing suits the tone. */
function feelOf(tone) {
  if (tone && tone.kind === 'bass') return 'bass';
  // one effect on its own (the Gear page's test rig): a single line shows it off better than chords
  const extra = ((tone && tone.gear) || []).filter((g) => g.slot !== 'amp' && g.slot !== 'cab');
  if (extra.length === 1 && /delay|echo|wah|fuzz|chorus|flang|phas|trem|vibe/i.test(extra[0].key || '')) return 'lead';
  const drive = driveOf(tone);
  return drive < 0.34 ? 'clean' : drive < 0.67 ? 'crunch' : 'high';
}

const turns = new Map(); // subject and feel -> which riff it got
const taken = {}; // feel -> how many have been handed out

/**
 * The riff to play: your pick (for the same instrument), or on Auto one that suits the tone,
 * a different one for each new subject (a piece, a tone).
 */
export function riffFor(tone, subject = '') {
  const kind = tone && tone.kind === 'bass' ? 'bass' : 'guitar';
  const chosen = RIFFS.find((r) => r.id === riffChoice() && r.kind === kind);
  if (chosen) return chosen;
  const feel = feelOf(tone);
  const pool = RIFFS.filter((r) => r.feel === feel);
  const key = `${feel}|${subject}`;
  if (!turns.has(key)) {
    taken[feel] = (taken[feel] || 0) + 1;
    turns.set(key, taken[feel] - 1);
  }
  return pool[turns.get(key) % pool.length];
}

const clips = new Map();

/** A riff at the given rate, with a second of quiet after it for echoes to ring into. */
export async function demoClip(rate, riff) {
  const key = `${riff.id}|${rate}`;
  let clip = clips.get(key);
  if (!clip) {
    const r = await fetch(new URL(`../sounds/di/${riff.id}.flac`, import.meta.url));
    if (!r.ok) throw new Error('The demo recording is missing.');
    const ctx = new OfflineAudioContext(1, 1, rate);
    const x = (await ctx.decodeAudioData(await r.arrayBuffer())).getChannelData(0);
    clip = new Float32Array(x.length + rate);
    clip.set(x);
    clips.set(key, clip);
  }
  return clip;
}
