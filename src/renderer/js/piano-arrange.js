/**
 * Piano: the shared rules for a part written from the song itself: the song's
 * beats as a ruler, the guitar and bass parts as keys, chord names, the key,
 * spelling on a staff, and the judge that scores a keyboard. No page and no
 * keyboard here, so they can be tested on their own. The part itself is
 * written by piano-pianist.js.
 */
/** Steps per beat: sixteenths when a beat is a quarter note. */
export const TPB = 4;

export const KEYS_LEVELS = {
  easy: { name: 'Easy', hint: 'The tune, with a bass note under each chord' },
  medium: { name: 'Medium', hint: 'The tune, and the chord roots in your left hand' },
  hard: { name: 'Hard', hint: 'The singer’s tune and the guitar’s licks and solos, the bass line in your left hand' },
  expert: { name: 'Expert', hint: 'The tune and guitar with chords under every strum, the bass line in octaves' },
};

const NAMES_SHARP = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const NAMES_FLAT = ['C', 'D♭', 'D', 'E♭', 'E', 'F', 'G♭', 'G', 'A♭', 'A', 'B♭', 'B'];
const NAMES_PLAIN = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'B♭', 'B'];
/** Key signatures: the number of sharps (+) or flats (−) of each major key's tonic. */
const MAJOR_FIFTHS = [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5];

/** A note's name in a key (sharps in sharp keys, flats in flat keys, the usual mix in C major and A minor). */
export function noteName(midi, fifths = 0) {
  const pc = ((Math.round(midi) % 12) + 12) % 12;
  return (fifths < 0 ? NAMES_FLAT : fifths > 0 ? NAMES_SHARP : NAMES_PLAIN)[pc];
}

/** The note a fretted string sounds, as a piano key (the song's tuning, capo; the nearest key for off-pitch songs). */
export function concertMidi(tab, s, f) {
  const base = tab.type === 'bass' ? [28, 33, 38, 43] : [40, 45, 50, 55, 59, 64];
  const tun = Number((tab.tuning || [])[s]) || 0;
  const fret = f === 0 && tab.capo ? tab.capo : f;
  return Math.round(base[s] + tun + fret + (tab.cents || 0) / 100);
}

// ------------------------------------------------------------- the grid --
/**
 * The song's beats as a ruler: song time ↔ steps (sixteenths), and its bars.
 * beats: [{ t, m }] where m >= 0 starts a bar (as in the charts).
 */
export function makeGrid(beats, length = 0) {
  let B = (beats || []).map((b) => b.t).filter(Number.isFinite);
  if (B.length < 2) {
    // no beat map: a steady 120 a minute
    B = [];
    for (let t = 0; t <= Math.max(4, length) + 2; t += 0.5) B.push(t);
  }
  const first = B[1] - B[0];
  const last = B[B.length - 1] - B[B.length - 2];
  /** Song time → steps (not rounded). */
  const stepOf = (t) => {
    if (t <= B[0]) return ((t - B[0]) / first) * TPB;
    if (t >= B[B.length - 1]) return (B.length - 1 + (t - B[B.length - 1]) / last) * TPB;
    let a = 0;
    let b = B.length - 1;
    while (b - a > 1) {
      const m = (a + b) >> 1;
      if (B[m] <= t) a = m;
      else b = m;
    }
    return (a + (t - B[a]) / (B[a + 1] - B[a])) * TPB;
  };
  /** Steps → song time. */
  const timeOf = (k) => {
    const i = Math.floor(k / TPB);
    const f = k / TPB - i;
    if (i < 0) return B[0] + (k / TPB) * first;
    if (i >= B.length - 1) return B[B.length - 1] + (k / TPB - (B.length - 1)) * last;
    return B[i] + f * (B[i + 1] - B[i]);
  };
  // bars: where the chart marks a downbeat; a few beats before the first one make a pickup bar
  const starts = [];
  (beats || []).forEach((b, i) => b.m >= 0 && starts.push(i));
  if (!starts.length) for (let i = 0; i < B.length; i += 4) starts.push(i);
  if (starts[0] > 0) starts.unshift(0);
  const bars = starts
    .map((b0, i) => {
      const b1 = i + 1 < starts.length ? starts[i + 1] : B.length - 1;
      return { k0: b0 * TPB, k1: b1 * TPB, beats: b1 - b0, pickup: i === 0 && starts.length > 2 && b1 - b0 < starts[2] - starts[1] };
    })
    .filter((b) => b.beats > 0); // the chart's last downbeat has nothing after it
  /** The bar a step falls in. */
  const barAt = (k) => {
    let a = 0;
    let b = bars.length - 1;
    if (k < bars[0].k0) return 0;
    while (a < b) {
      const m = (a + b + 1) >> 1;
      if (bars[m].k0 <= k) a = m;
      else b = m - 1;
    }
    return a;
  };
  /** Song time → the step a note there is written on . */
  const q = (t) => Math.round(stepOf(t));
  return { stepOf, timeOf, bars, barAt, q, steps: (B.length - 1) * TPB, beatTimes: B };
}

// --------------------------------------------------------- the parts --
/** A guitar or bass part as sounding events: { t, end, midis[], top, low }. Muted notes are left out; held-on notes lengthen the note before. */
export function partEvents(tab, { followPitch = false } = {}) {
  if (!tab) return [];
  const out = [];
  const lastOn = new Map(); // string → last event and fret
  const all = [];
  for (const n of tab.notes || []) all.push({ t: n.t, sus: n.sus || 0, strings: [n] });
  for (const c of tab.chordEvents || []) all.push({ t: c.t, sus: c.sus || 0, strings: c.strings || [], chord: c.chord });
  all.sort((a, b) => a.t - b.t);
  for (const e of all) {
    if (!Number.isFinite(e.t)) continue;
    const fresh = [];
    for (const x of e.strings) {
      if (x.mute || !Number.isInteger(x.f) || x.f < 0 || !Number.isFinite(concertMidi(tab, x.s, x.f))) continue;
      const prev = lastOn.get(x.s);
      // A slide to a new pitch is one pick on guitar, but two keys on piano.
      if (!x.linked || (followPitch && prev?.f !== x.f)) fresh.push(x);
      else if (prev) prev.event.end = Math.max(prev.event.end, e.t + Math.max(e.sus, x.sus || 0));
    }
    if (!fresh.length) continue;
    const midis = [...new Set(fresh.map((x) => concertMidi(tab, x.s, x.f)))].sort((a, b) => a - b);
    const ev = { t: e.t, end: e.t + e.sus, midis, top: midis[midis.length - 1], low: midis[0], chord: e.chord, held: e.sus > 0 };
    if (followPitch && fresh.length === 1) ev.string = fresh[0].s;
    out.push(ev);
    for (const x of fresh) lastOn.set(x.s, { event: ev, f: x.f });
  }
  return out;
}

// -------------------------------------------------------- the chords --
const QUALITIES = [
  ['', [0, 4, 7]],
  ['m', [0, 3, 7]],
  ['5', [0, 7]],
  ['7', [0, 4, 7, 10]],
  ['maj7', [0, 4, 7, 11]],
  ['m7', [0, 3, 7, 10]],
  ['sus4', [0, 5, 7]],
  ['sus2', [0, 2, 7]],
  ['dim', [0, 3, 6]],
];

/**
 * The chord that fits a weighting of the twelve notes best, and the one the
 * bass plays (bassPc) counts for the root. Returns { root, q, pcs } or null.
 */
export function bestChord(w, bassPc = null) {
  const total = w.reduce((a, b) => a + b, 0);
  if (total < 1e-6) return null;
  let best = null;
  for (let r = 0; r < 12; r++) {
    for (const [q, iv] of QUALITIES) {
      const pcs = iv.map((x) => (r + x) % 12);
      let inside = 0;
      for (const p of pcs) inside += w[p];
      let score = inside - (total - inside) * 1.1;
      // the root and the fifth carry a chord; a chord whose root isn't sounding is a guess
      score += w[r] * 0.5 + w[(r + 7) % 12] * 0.15;
      if (w[r] < total * 0.08) score -= total * 0.5;
      if (bassPc === r) score += total * 0.35;
      // every note in the chord should be heard, and simpler names win ties
      for (const p of pcs) if (w[p] < total * 0.04) score -= total * 0.3;
      score -= (pcs.length - 2) * total * 0.02;
      const heard = pcs.filter((p) => w[p] >= total * 0.08).length;
      if (!best || score > best.score) best = { root: r, q, pcs, score, inside: inside / total, heard };
    }
  }
  // a riff walking through notes that make no chord isn't one (sheet music writes N.C. there)
  // and a chord needs its notes: three of them, or both for a power chord
  return best && best.inside >= 0.72 && best.heard >= Math.min(3, best.pcs.length) ? best : null;
}

/** A chord's name as on a lead sheet (E5, F♯m, B♭7). */
export function chordName(c, fifths = 0) {
  return c ? noteName(c.root, fifths) + c.q : '';
}

// ----------------------------------------------------------- the key --
const KS_MAJ = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MIN = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** The key, from how long each note sounds: { tonic, minor, fifths, name }. */
export function findKey(w) {
  const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length;
  const corr = (prof, r) => {
    const mw = mean(w);
    const mp = mean(prof);
    let num = 0;
    let dw = 0;
    let dp = 0;
    for (let i = 0; i < 12; i++) {
      const a = w[(i + r) % 12] - mw;
      const b = prof[i] - mp;
      num += a * b;
      dw += a * a;
      dp += b * b;
    }
    return dw && dp ? num / Math.sqrt(dw * dp) : 0;
  };
  let best = { tonic: 0, minor: false, r: -Infinity };
  const top = Math.max(...w) || 1;
  for (let r = 0; r < 12; r++) {
    // how well the notes fit the key, and how much its home note is heard (which tells C major from A minor)
    const home = (w[r] / top) * 0.15;
    const a = corr(KS_MAJ, r) + home;
    const b = corr(KS_MIN, r) + home;
    if (a > best.r) best = { tonic: r, minor: false, r: a };
    if (b > best.r) best = { tonic: r, minor: true, r: b };
  }
  const rel = best.minor ? (best.tonic + 3) % 12 : best.tonic;
  let fifths = MAJOR_FIFTHS[rel];
  const name = `${noteName(best.tonic, fifths)} ${best.minor ? 'minor' : 'major'}`;
  return { tonic: best.tonic, minor: best.minor, fifths, name };
}

// --------------------------------------------------------- the staff --
/** Where a note sits on a staff: { step (diatonic, C4 = 28), acc: -1|0|1 } in a key. */
export function spell(midi, fifths = 0) {
  const m = Math.round(midi);
  const pc = ((m % 12) + 12) % 12;
  const oct = Math.floor(m / 12) - 1;
  // letter for each pitch class, sharps or flats by the key
  const sharp = [[0, 0], [0, 1], [1, 0], [1, 1], [2, 0], [3, 0], [3, 1], [4, 0], [4, 1], [5, 0], [5, 1], [6, 0]];
  const flat = [[0, 0], [1, -1], [1, 0], [2, -1], [2, 0], [3, 0], [4, -1], [4, 0], [5, -1], [5, 0], [6, -1], [6, 0]];
  const [letter, acc] = (fifths < 0 ? flat : sharp)[pc];
  return { step: oct * 7 + letter, acc, letter, oct };
}

/** The accidental the key signature gives each letter (C=0 … B=6). */
export function keyAccidentals(fifths) {
  const acc = new Array(7).fill(0);
  const sharps = [3, 0, 4, 1, 5, 2, 6]; // F C G D A E B
  const flats = [6, 2, 5, 1, 4, 0, 3]; // B E A D G C F
  for (let i = 0; i < Math.abs(fifths); i++) acc[(fifths > 0 ? sharps : flats)[i]] = fifths > 0 ? 1 : -1;
  return acc;
}

// ---------------------------------------------------------- the judge --
/**
 * Scores playing on a keyboard: every note counts on its own. A key pressed
 * within the window of a note's start hits it; holding it fills it. Wrong
 * keys are noted (for the picture) but don't take points away.
 */
export class KeysJudge {
  constructor(notes, { early = 0.12, late = 0.16 } = {}) {
    this.notes = notes;
    this.early0 = early;
    this.late0 = late;
    this.early = early;
    this.late = late;
    this.reset(0);
  }
  setPace(speed) {
    const k = Math.max(1, Number(speed) || 1);
    this.early = this.early0 * k;
    this.late = this.late0 * k;
  }
  reset(t = 0) {
    this.result = new Array(this.notes.length).fill(null); // 'hit' | 'miss'
    this.heldTo = new Float32Array(this.notes.length); // song time the key was held to
    this.hits = 0;
    this.judged = 0;
    this.streak = 0;
    this.bestStreak = 0;
    this.wrong = [];
    this.down = new Map(); // key → index of the note it's playing
    this.events = [];
    this.next = 0;
    this.rewind(t);
  }
  /** The song jumped to t: forget from there on. */
  rewind(t) {
    let first = this.notes.length;
    for (let i = 0; i < this.notes.length; i++) {
      if (this.notes[i].t + this.late >= t) {
        first = i;
        break;
      }
    }
    for (let i = first; i < this.notes.length; i++) {
      if (this.result[i]) {
        this.judged--;
        if (this.result[i] === 'hit') this.hits--;
      }
      this.result[i] = null;
      this.heldTo[i] = 0;
    }
    this.streak = 0;
    this.next = first;
    this.down.clear();
  }
  get accuracy() {
    return this.judged ? this.hits / this.judged : null;
  }
  /** A key went down at song time t. */
  press(t, midi) {
    let best = -1;
    let bestD = Infinity;
    for (let i = this.next; i < this.notes.length; i++) {
      const n = this.notes[i];
      if (n.t - this.early > t) break;
      if (this.result[i] || n.midi !== midi) continue;
      const d = Math.abs(t - n.t);
      if (t >= n.t - this.early && t <= n.t + this.late && d < bestD) {
        best = i;
        bestD = d;
      }
    }
    if (best < 0) {
      this.wrong.push({ t, midi });
      if (this.wrong.length > 32) this.wrong.shift();
      this.events.push({ type: 'wrong', midi, t });
      return -1;
    }
    this.result[best] = 'hit';
    this.hits++;
    this.judged++;
    this.streak++;
    this.bestStreak = Math.max(this.bestStreak, this.streak);
    this.heldTo[best] = t;
    this.down.set(midi, best);
    this.events.push({ type: 'hit', i: best, t, off: t - this.notes[best].t });
    return best;
  }
  /** A key came up at song time t. */
  release(t, midi) {
    const i = this.down.get(midi);
    if (i !== undefined) {
      this.heldTo[i] = Math.min(this.notes[i].t + this.notes[i].d, Math.max(this.heldTo[i], t));
      this.down.delete(midi);
    }
  }
  /** Time passes: held keys fill their notes, notes whose time is over without a press are missed. */
  tick(t) {
    for (const [, i] of this.down) this.heldTo[i] = Math.min(this.notes[i].t + this.notes[i].d, Math.max(this.heldTo[i], t));
    while (this.next < this.notes.length) {
      const i = this.next;
      const n = this.notes[i];
      if (t <= n.t + this.late) break;
      if (!this.result[i]) {
        this.result[i] = 'miss';
        this.judged++;
        this.streak = 0;
        this.events.push({ type: 'miss', i });
      }
      this.next++;
    }
  }
  summary() {
    return { hit: this.hits, notes: this.judged, acc: this.accuracy, bestStreak: this.bestStreak };
  }
}
