/**
 * 4.58: the funny sounds, from real recordings (sounds/funny/, who made them is in its CREDITS.txt): real cats,
 * dogs, farts and water drops, a mallard, and a sproinging string. Each is tuned to the key you press by playing
 * it faster or slower; the recording closest to the note is used, so a big dog barks the low notes and a small
 * one the high ones, and the same key pressed again gets another cat. pianosound.js plays them; until they have
 * loaded (a moment, the first time) the sounds made on the fly fill in.
 */
import { hz } from './pianovoices.js';

/** Each kind: the recordings' own pitches (Hz), and the notes it can sing (others move in by octaves). */
const KINDS = {
  cat: { f: [364, 498, 604, 626, 612, 711, 760, 882], lo: 300, hi: 1100, amp: 1.15, fade: 0.09 },
  dog: { f: [242, 397, 469, 538, 558, 580, 760, 891], lo: 200, hi: 1100, amp: 1.35 },
  duck: { f: [152, 149, 151, 148, 142], lo: 105, hi: 230, amp: 1.25 },
  fart: { f: [148, 177, 182, 203, 217, 226, 252, 282, 293], lo: 95, hi: 340, amp: 1.2, fade: 0.05 },
  boing: { f: [1290], lo: 820, hi: 1900, amp: 1.1, fade: 0.25 },
  bubble: { f: [420, 483, 501, 533, 546, 588, 622], lo: 300, hi: 1300, amp: 1.3 },
};
export const RECORDED = new Set(Object.keys(KINDS));

const buffers = {}; // kind → [AudioBuffer]
const loading = {};
const turn = {}; // kind → how many notes so far (the next one takes another recording)

/** Loads one kind's recordings. */
export function loadFunny(ctx, kind, base = new URL('../sounds/funny/', import.meta.url)) {
  if (!KINDS[kind] || loading[kind]) return loading[kind];
  loading[kind] = Promise.all(
    KINDS[kind].f.map(async (_, i) => {
      const res = await fetch(new URL(`${kind}-${i + 1}.ogg`, base));
      if (!res.ok) throw new Error(`recording ${res.status}`);
      return ctx.decodeAudioData(await res.arrayBuffer());
    })
  )
    .then((l) => (buffers[kind] = l))
    .catch((err) => {
      delete loading[kind]; // tried again with the next note
      console.warn('The funny recordings didn’t load', err);
    });
  return loading[kind];
}

/** Which recording plays this note, and how much faster or slower: { i, rate }. n: the how-manieth note this is. */
export function pickFunny(kind, midi, n = 0) {
  const K = KINDS[kind];
  let f = hz(midi);
  while (f < K.lo) f *= 2;
  while (f > K.hi) f /= 2;
  const near = K.f.map((g, i) => ({ i, rate: f / g, off: Math.abs(12 * Math.log2(f / g)) })).sort((a, b) => a.off - b.off);
  const good = near.filter((x) => x.off <= near[0].off + 3).slice(0, 3);
  return good[n % good.length];
}

/** One note. S: { ctx, clean, wet }; vel 0 to 1. Null while the recordings haven't loaded. */
export function funnyVoice(S, kind, midi, vel, start = 0) {
  const K = KINDS[kind];
  const set = buffers[kind];
  if (!K || !set) return null;
  const ctx = S.ctx;
  const t = Math.max(ctx.currentTime, start);
  const { i, rate } = pickFunny(kind, midi, (turn[kind] = (turn[kind] || 0) + 1));
  const s = ctx.createBufferSource();
  s.buffer = set[i];
  s.playbackRate.value = rate;
  const g = ctx.createGain();
  g.gain.value = K.amp * Math.pow(Math.max(0.05, vel), 1.2);
  s.connect(g).connect(S.clean);
  const room = ctx.createGain();
  room.gain.value = 0.5;
  g.connect(room).connect(S.wet);
  s.start(t);
  s.onended = () => (g.disconnect(), room.disconnect());
  const end = (at, tau) => {
    g.gain.setTargetAtTime(0, at, tau);
    s.stop(at + tau * 7);
  };
  return {
    // the short ones (a bark, a quack, a drop) always finish; the long ones stop when you let go
    release: (at) => (K.fade ? end(Math.max(at, t + 0.12), K.fade) : null),
    stop: (at, fade) => end(at, Math.max(0.005, fade / 4)),
  };
}
