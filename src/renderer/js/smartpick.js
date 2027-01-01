/**
 * It follows your hands: while a song on the highway is stopped, start playing another instrument (your piano, your
 * drum kit, or the guitar again) and the song is on that one, here and in the headset. Never in the middle of a song,
 * and one press puts it back and switches this off (Settings › Guitar, piano and more).
 */
import { h, toast } from './ui.js';
import { state, on, emit } from './store.js';
import * as stage from './stage.js';
import { rig } from './rig.js';
import { keyboard } from './midi.js';
import { pickDevice } from './kitinput.js';
import { canPlay, instrumentOf, want } from './pick.js';

const KEY = 'stagehand.smartPick';
const NEED = 4; // notes before it's you playing, not something leaning on the keys
const DIFFERENT = 3; // of them different ones (a drum may be the same one)
const WITHIN = 4000; // ms
const LOOK = 140; // ms between two listens to the guitar

/** Counts what each instrument plays. hear(kind, note, t) → true once it's being played for real. Pure. */
export class Hands {
  constructor() {
    this.clear();
  }
  clear() {
    this.was = {};
  }
  hear(kind, note, t) {
    const list = (this.was[kind] = (this.was[kind] || []).filter((x) => t - x.t < WITHIN));
    list.push({ note, t });
    if (list.length < NEED) return false;
    return kind === 'drums' || new Set(list.map((x) => x.note)).size >= DIFFERENT;
  }
  /** When this one was last heard. */
  last(kind) {
    const l = this.was[kind];
    return l && l.length ? l[l.length - 1].t : -Infinity;
  }
}

export const smartPick = {
  get on() {
    try {
      return localStorage.getItem(KEY) !== '0';
    } catch (_) {
      return true;
    }
  },
  set on(v) {
    try {
      localStorage.setItem(KEY, v ? '1' : '0');
    } catch (_) {}
    listen();
  },
};
/** Its switch, for Settings. */
export function smartPickSwitch() {
  const sw = h('input.toggle', { type: 'checkbox', 'aria-label': 'Switch to what you pick up' });
  sw.checked = smartPick.on;
  sw.onchange = () => (smartPick.on = sw.checked);
  return sw;
}

const hands = new Hands();
const HW = () => window.__shHighway || null;
const guitar = (i) => i === 'lead' || i === 'rhythm' || i === 'bass';
let lastGuitar = 'lead'; // which part to go back to

/** The song that could change instrument now: on the highway, open, and stopped. */
function stopped() {
  const hw = HW();
  const cur = stage.current();
  if (!smartPick.on || !hw || !hw.open() || !cur || stage.engine.playing || stage.loadInfo().phase !== 'ready') return null;
  if (hw.training && hw.training()) return null;
  return state.songs.get(cur.id) || null; // (riffs and sheet music have their own instrument)
}

function played(kind, note, t = performance.now()) {
  if (!hands.hear(kind, note, t)) return;
  emit('hands', kind); // (watching a song and playing along: watchsign.js asks)
  const song = stopped();
  const at = want().i;
  const to = kind === 'guitar' ? lastGuitar : kind;
  if (!song || at === to || (kind === 'guitar' && guitar(at)) || !canPlay(song, to)) return;
  hands.clear();
  HW().pickAs(to);
  const name = (i) => instrumentOf(i)[1];
  toast({
    title: `${name(to)} it is`,
    message: 'You started playing it, so the song is on it now.',
    kind: 'ok',
    timeout: 7000,
    actions: [{ label: `Back to ${name(at).toLowerCase()}, and don’t do this`, onClick: () => ((smartPick.on = false), HW() && HW().open() && HW().pickAs(at)) }],
  });
}

// ---- the piano and the kit, whether the song is on them or not
let access = null;
const heard = new Map(); // input → its listener
async function listen() {
  const want = smartPick.on && !!stage.current();
  if (want && !access) {
    access = await keyboard._access().catch(() => null);
    if (access) access.addEventListener('statechange', listen);
  }
  const all = access && want ? [...access.inputs.values()].filter((i) => i.state !== 'disconnected') : [];
  for (const [input, f] of heard) if (!all.includes(input)) input.removeEventListener('midimessage', f), heard.delete(input);
  for (const input of all) {
    if (heard.has(input)) continue;
    const f = (e) => {
      const d = e.data;
      if (!d || (d[0] & 0xf0) !== 0x90 || !(d[2] > 0)) return;
      const kit = pickDevice([input], {}, { id: keyboard.deviceId, name: keyboard.name }) === input || (d[0] & 0x0f) === 9;
      played(kit ? 'drums' : 'piano', d[1]);
    };
    input.addEventListener('midimessage', f);
    heard.set(input, f);
  }
}

// ---- the guitar: only while the song is on something else, and stopped
let ear = 0;
let note = null; // the one ringing now
function guitarEar() {
  const at = want().i;
  if (guitar(at)) lastGuitar = at;
  if (guitar(at) || !rig.on || !stopped()) return void (note = null);
  const p = rig.pitch();
  if (!p || p.clarity < 0.85) return void (note = null);
  if (note && note.midi === p.midi) {
    // (the same twice running: a note, not a scrape; and strings ring along with a piano beside them)
    if (++note.n === 2 && performance.now() - Math.max(hands.last('piano'), hands.last('drums')) > 3000) played('guitar', p.midi);
  } else note = { midi: p.midi, n: 1 };
}

on('stage-loaded', () => {
  hands.clear();
  listen();
  if (!ear) ear = setInterval(guitarEar, LOOK);
});
