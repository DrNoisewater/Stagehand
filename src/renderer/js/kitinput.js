/**
 * Drum hits, from anything that can make one: an electronic kit (MIDI), a game
 * drum set or other controller, or the computer keys. Opened only while
 * somebody needs it.
 *
 * Events: 'hit' { piece, vel 0–1, at (page time in ms, as performance.now()), from 'midi' | 'pad' | 'keys', open, foot
 * (the hi-hat pedal pressed on its own) }, sent the moment the input arrives; 'unknown' { pad, device, label } for a pad
 * nothing is tied to; 'change' (kits plugged, unplugged or picked, or the pads re-taught).
 */
import { PIECES, pieceOf } from './kitpieces.js';

const KEY = 'stagehand.kit';
const POLL = 4; // ms between looks at a game controller (they don't announce presses)
const DOUBLE_MS = 25;
const KIT_WORDS = /drum|kit|td-|dtx|alesis|nitro|roland td|yamaha dtx|percussion|pad/i;
const PIANO_WORDS = /piano|keyboard|clavinova|casio|keystation|arturia keylab|launchkey|\bkeys\b/i;
// 26 and 22: Roland and Alesis hi-hat edges; 79 and 78: Yamaha's
const OPEN_NOTES = [46, 26, 79];
const CLOSED_NOTES = [42, 22, 78];
// names that can only be drums, so a kit is still a kit if the piano was once set to it
const SURE_DRUMS = /drum|\bkit\b|td-|dtx|nitro|percussion/i;
const PEDAL_NOTES = [44, 21];

/* ------------------------------------------------ the rules (plain, testable) -- */

/** The usual numbers kits send: { note: piece }. */
export function defaultMap() {
  const map = {};
  for (const p of PIECES) for (const n of p.gm) map[n] = p.id;
  return map;
}

/** The usual numbers with your own on top ('' = that pad plays nothing). */
export function noteMap(custom = {}) {
  return { ...defaultMap(), ...custom };
}

/** Ties a pad to a piece: one pad plays one piece, a piece may have several pads. */
export function assign(custom, pad, piece) {
  return { ...custom, [pad]: piece };
}

/** No pad plays this piece any more, not even its usual ones. */
export function forgetPiece(custom, piece, usual = {}) {
  const out = { ...custom };
  for (const [pad, p] of Object.entries({ ...usual, ...custom })) if (p === piece) out[pad] = '';
  return out;
}

/** Is the hi-hat open? The pad's number says so on most kits; else how far down the pedal is (controller 4). */
export function isOpen(note, pedal = 127) {
  if (OPEN_NOTES.includes(note)) return true;
  if (CLOSED_NOTES.includes(note) || PEDAL_NOTES.includes(note)) return false;
  return pedal < 64;
}

/** A much softer second hit of the same piece straight away is the pad bouncing. */
export function isDouble(last, at, vel) {
  return !!last && at - last.at >= 0 && at - last.at < DOUBLE_MS && vel < last.vel * 0.6;
}

/**
 * 4.66: Rock Band kits (on an Xbox pad's buttons). A drum and a cymbal of one colour press the same button; another one
 * pressed with it says which: 11 a drum, 5 a cymbal, and up or down on the cross for the yellow and the blue cymbal. Read
 * one by one, a cymbal was two or three hits. Guitar Hero kits have a button for every pad, 5 among them.
 */
const RB_NAMES = { 1: 'Red pad', 3: 'Yellow pad', 2: 'Blue pad', 0: 'Green pad', c3: 'Yellow cymbal', c2: 'Blue cymbal', c0: 'Green cymbal', 4: 'Kick pedal', 10: 'Second pedal' };
/** What its colours are in the games, till you say otherwise. */
export const RB_MAP = { 1: 'snare', 3: 'tom1', 2: 'tom2', 0: 'floor', c3: 'hat', c2: 'ride', c0: 'crash', 4: 'kick', 10: 'kick' };
/** The pads hit at one look. fresh: buttons that just went down; now: every button, down or not; rb: known to be a Rock Band kit. */
export function gameHits(fresh, now, rb = false) {
  const colour = fresh.some((i) => i < 4);
  const is = rb || (colour && !!(now[11] || (now[5] && (now[12] || now[13]))));
  if (!is) return { rb: false, pads: fresh.map(String) };
  const both = now[5] && now[11];
  const cymbal = { 0: now[5] && !(both && (now[12] || now[13])), 1: false, 2: now[5] && (!both || now[13]), 3: now[5] && (!both || now[12]) };
  return { rb: true, pads: fresh.filter((i) => ![5, 11, 12, 13].includes(i)).map((i) => (cymbal[i] ? `c${i}` : String(i))) };
}

/** Sensitivity 0.5 (hit harder) to 2 (light touch), as a curve on 0–1. */
export function curve(vel, sensitivity = 1) {
  return Math.min(1, Math.max(0, vel)) ** (1 / clampSense(sensitivity));
}
const clampSense = (s) => Math.min(2, Math.max(0.5, Number(s) || 1));

/** A piano: no drum word in its name, and it is the piano's keyboard or calls itself one. */
export function looksLikePiano(dev, piano = {}) {
  const name = dev.name || '';
  const chosen = (!!piano.id && dev.id === piano.id) || (!!piano.name && name === piano.name);
  if (chosen && !SURE_DRUMS.test(name)) return true;
  return !KIT_WORDS.test(name) && PIANO_WORDS.test(name);
}

/** Which MIDI device plays the drums: the one you picked, else one that sounds like a kit, else any that isn't a piano. */
export function pickDevice(all, { id = '', label = '' } = {}, piano = {}) {
  const picked = all.find((d) => d.id === id) || (label && all.find((d) => d.name === label));
  if (picked) return picked;
  return all.find((d) => KIT_WORDS.test(d.name || '') && !looksLikePiano(d, piano)) || all.find((d) => !looksLikePiano(d, piano)) || null;
}

/* ------------------------------------------------------------- what's saved -- */

function saved() {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
}
function save(part) {
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...saved(), ...part }));
  } catch (_) {}
}
/** The piano's keyboard, so it is never taken for a kit. */
function pianoChoice() {
  try {
    const p = JSON.parse(localStorage.getItem('stagehand.midi') || '{}') || {};
    return { id: p.id || '', name: p.label || '' };
  } catch (_) {
    return {};
  }
}

/* ------------------------------------------------------------------ the kit -- */

const TEXT_INPUT = /^(checkbox|radio|range|button|submit|reset|color|file)$/;
/** Typing in a box, or a window or menu is open: the keys are not drums then. */
function keysBlocked() {
  if (typeof document === 'undefined') return false;
  const a = document.activeElement;
  if (a && (a.tagName === 'TEXTAREA' || a.tagName === 'SELECT' || a.isContentEditable || (a.tagName === 'INPUT' && !TEXT_INPUT.test(a.type)))) return true;
  if (document.querySelector('.menu[role="menu"], .hw-card:not([hidden]), .hw-syncbox:not([hidden])')) return true;
  // the window the setup itself sits in doesn't count
  return [...document.querySelectorAll('.modal-backdrop')].some((m) => !m.querySelector('.ks-root'));
}

export const kitInput = new (class extends EventTarget {
  constructor() {
    super();
    this.on = false;
    this.access = null;
    this.input = null; // the MIDI device being played
    this.error = null;
    this.users = new Map(); // who → { keys }
    this._heard = new Map(); // MIDI input → its listener
    this._pedal = new Map(); // MIDI device name → hi-hat pedal, 0 open to 127 closed
    this._last = new Map(); // piece → the last hit, against double triggering
    this._buttons = new Map(); // controller index → which buttons were down
    this._learn = null;
    this._timer = 0;
    this._keydown = (e) => this._key(e);
    this._keyup = (e) => this._keyUp(e);
    this._pads = () => this._padsChanged();
    this._keysOn = false;
  }

  /* ---- who is listening ---- */

  /** keys: the computer's keys play too. spare(piece): true leaves that key to the app just now. */
  start(who, { keys = false, spare = null } = {}) {
    this.users.set(who, { keys, spare });
    this._syncKeys();
    if (this.on) return;
    this.on = true;
    if (typeof window !== 'undefined') {
      window.addEventListener('gamepadconnected', this._pads);
      window.addEventListener('gamepaddisconnected', this._pads);
    }
    this._poll();
    this._openMidi();
  }

  stop(who) {
    this.users.delete(who);
    this._syncKeys();
    if (this.users.size || !this.on) return;
    this.on = false;
    if (typeof window !== 'undefined') {
      window.removeEventListener('gamepadconnected', this._pads);
      window.removeEventListener('gamepaddisconnected', this._pads);
    }
    clearInterval(this._timer);
    this._timer = 0;
    this._buttons.clear();
    this._unhear();
    this.input = null;
    this._changed();
  }

  _changed() {
    this.dispatchEvent(new Event('change'));
  }

  /* ---- MIDI kits ---- */

  async _openMidi() {
    try {
      if (!this.access) {
        if (!globalThis.navigator?.requestMIDIAccess) return;
        this.access = await navigator.requestMIDIAccess({ sysex: false });
        this.access.onstatechange = () => {
          if (this.on) this._listen();
          this._changed();
        };
      }
      this.error = null;
      if (this.on) this._listen();
    } catch (_) {
      this.error = 'Windows isn’t letting Stagehand use the drum kit.';
    }
    this._changed();
  }

  _inputs() {
    return this.access ? [...this.access.inputs.values()].filter((i) => i.state !== 'disconnected') : [];
  }

  /** Plays the picked device; while a pad is being taught, every device is heard. */
  _listen() {
    const all = this._inputs();
    this.input = pickDevice(all, { id: saved().id, label: saved().label }, pianoChoice());
    const want = this._learn ? all : this.input ? [this.input] : [];
    for (const [input, fn] of this._heard)
      if (!want.includes(input)) {
        input.removeEventListener('midimessage', fn);
        this._heard.delete(input);
      }
    for (const input of want)
      if (!this._heard.has(input)) {
        const fn = (e) => this._midi(input, e);
        input.addEventListener('midimessage', fn);
        this._heard.set(input, fn);
      }
  }

  _unhear() {
    for (const [input, fn] of this._heard) input.removeEventListener('midimessage', fn);
    this._heard.clear();
  }

  _midi(input, e) {
    const d = e.data;
    if (!d || d.length < 3) return;
    const kind = d[0] & 0xf0;
    const name = input.name || 'Drum kit';
    if (kind === 0xb0 && d[1] === 4) {
      this._pedal.set(name, d[2]);
      return;
    }
    if (kind !== 0x90 || d[2] < 5) return; // note-off, or the faint tap of one pad shaking another
    const note = d[1];
    const at = e.timeStamp || performance.now();
    if (this._learn && !this._teach({ from: 'midi', device: `midi:${name}`, pad: String(note), label: `Pad ${note}`, input })) return;
    if (input !== this.input) return;
    const piece = this._map(`midi:${name}`)[note];
    // '' is a pad you told to stay quiet; nothing at all is one we've never heard of
    if (piece === undefined) this._unknown(`midi:${name}`, String(note), `Pad ${note}`);
    if (!piece) return;
    const open = piece === 'hat' && isOpen(note, this._pedal.has(name) ? this._pedal.get(name) : 127);
    const foot = piece === 'hat' && PEDAL_NOTES.includes(note);
    this._emit(piece, d[2] / 127, at, 'midi', open, true, foot);
  }

  /* ---- game drums and other controllers ---- */

  _gamepads() {
    try {
      return [...(globalThis.navigator?.getGamepads?.() || [])].filter((p) => p && p.connected !== false);
    } catch (_) {
      return [];
    }
  }

  _padsChanged() {
    this._buttons.clear();
    this._poll();
    this._changed();
  }

  /** Looks at the controllers only while there is one. */
  _poll() {
    const any = this.on && this._gamepads().length > 0;
    if (any && !this._timer) {
      this._readPads();
      this._timer = setInterval(() => this._readPads(), POLL);
    } else if (!any && this._timer) {
      clearInterval(this._timer);
      this._timer = 0;
    }
  }

  _readPads() {
    for (const gp of this._gamepads()) {
      const before = this._buttons.get(gp.index);
      const now = gp.buttons.map((b) => b.pressed);
      this._buttons.set(gp.index, now);
      if (!before) continue; // the first look: what is already held down isn't a hit
      const fresh = now.flatMap((down, i) => (down && !before[i] ? [i] : []));
      if (!fresh.length) continue;
      const kits = saved().rb || {};
      const { rb, pads } = gp.mapping === 'standard' ? gameHits(fresh, now, !!kits[gp.id]) : { rb: false, pads: fresh.map(String) };
      if (rb && !kits[gp.id]) save({ rb: { ...kits, [gp.id]: 1 } });
      for (const pad of pads) this._button(gp, pad, rb);
    }
  }

  _button(gp, pad, rb = false) {
    const device = `pad:${gp.id}`;
    const at = performance.now();
    const i = Number(pad.replace('c', ''));
    const label = (rb && RB_NAMES[pad]) || `Button ${i + 1}`;
    if (this._learn && !this._teach({ from: 'pad', device, pad, label })) return;
    const piece = this._map(device)[pad];
    if (piece === undefined) this._unknown(device, pad, label);
    if (!piece) return;
    const v = gp.buttons[i].value;
    this._emit(piece, v > 0 && v < 1 ? v : 0.8, at, 'pad', false);
  }

  /* ---- the computer keys ---- */

  _syncKeys() {
    const want = [...this.users.values()].some((u) => u.keys);
    if (want === this._keysOn || typeof window === 'undefined') return;
    this._keysOn = want;
    const how = want ? 'addEventListener' : 'removeEventListener';
    window[how]('keydown', this._keydown, true);
    window[how]('keyup', this._keyup, true);
  }

  _keyPiece(e) {
    if (e.ctrlKey || e.altKey || e.metaKey) return null;
    const p = PIECES.find((x) => x.code === e.code);
    if (!p || [...this.users.values()].some((u) => u.spare && u.spare(p.id))) return null;
    return !keysBlocked() ? p : null;
  }

  _key(e) {
    const p = this._keyPiece(e);
    if (!p) return;
    e.preventDefault(); // Space mustn't pause the song or press a button while the drums listen
    e.stopPropagation();
    if (e.repeat) return;
    this._emit(p.id, e.shiftKey ? 1 : 0.8, e.timeStamp || performance.now(), 'keys', false, false);
  }

  _keyUp(e) {
    if (!this._keyPiece(e)) return;
    e.preventDefault();
    e.stopPropagation();
  }

  /* ---- a hit ---- */

  _emit(piece, raw, at, from, open, shape = true, foot = false) {
    const vel = shape ? curve(raw, this.sensitivity) : raw;
    if (from !== 'keys' && !foot) {
      if (isDouble(this._last.get(piece), at, vel)) return;
      this._last.set(piece, { at, vel });
    }
    this.dispatchEvent(Object.assign(new Event('hit'), { detail: { piece, vel, at, from, open, foot } }));
  }

  _unknown(device, pad, label) {
    if (this._learn) return;
    this.dispatchEvent(Object.assign(new Event('unknown'), { detail: { pad, device, label } }));
  }

  /* ---- teaching it your pads ---- */

  _map(device) {
    const mine = saved().maps?.[device] || {};
    return device.startsWith('midi:') ? noteMap(mine) : saved().rb?.[device.slice(4)] ? { ...RB_MAP, ...mine } : mine;
  }

  /** Ties one pad on one device to a piece ('' = it plays nothing). */
  tie(device, pad, piece) {
    const maps = saved().maps || {};
    save({ maps: { ...maps, [device]: assign(maps[device] || {}, pad, piece || '') } });
    this._changed();
  }

  /**
   * Waits for the next pad on any kit or controller and ties it to `piece`.
   * `skip`: a Set of pads to pay no attention to (onHeard's `key`). Returns a way to cancel.
   */
  learn(piece, onHeard, { skip } = {}) {
    if (this._learn) this._learn.cancel();
    const who = 'learn';
    const job = { piece, onHeard, skip };
    job.cancel = () => {
      if (this._learn !== job) return;
      this._learn = null;
      if (this.access && this.on) this._listen();
      this.stop(who);
    };
    this._learn = job;
    this.start(who);
    if (this.access) this._listen();
    return job.cancel;
  }

  /** A pad came in while learning. False: it has been dealt with and plays nothing. */
  _teach({ from, device, pad, label, input }) {
    const job = this._learn;
    const key = `${device}|${pad}`;
    if (job.skip?.has(key)) return true;
    if (from === 'midi') {
      // the hi-hat pedal clicks whenever your foot moves: only the hi-hat may take it
      if (job.piece !== 'hat' && PEDAL_NOTES.includes(Number(pad))) return true;
      // a key on the piano isn't a drum while a kit is there
      if (this.input && input !== this.input && looksLikePiano(input, pianoChoice())) return false;
      if (input !== this.input) {
        save({ id: input.id, label: input.name || '' });
        this.input = input;
      }
    }
    const maps = saved().maps || {};
    save({ maps: { ...maps, [device]: assign(maps[device] || {}, pad, job.piece) } });
    job.cancel();
    this._last.delete(job.piece);
    this._changed();
    job.onHeard?.({ piece: job.piece, from, pad: label, key });
    return true; // and it sounds as the piece it now is
  }

  /** The devices a hit can be taught for right now. */
  _devices() {
    return [...(this.input ? [`midi:${this.input.name || 'Drum kit'}`] : []), ...this._gamepads().map((g) => `pad:${g.id}`)];
  }

  forget(piece) {
    const maps = { ...(saved().maps || {}) };
    for (const d of new Set([...Object.keys(maps), ...this._devices()])) maps[d] = forgetPiece(maps[d] || {}, piece, d.startsWith('midi:') ? defaultMap() : saved().rb?.[d.slice(4)] ? RB_MAP : {});
    save({ maps });
    this._changed();
  }

  resetMap() {
    save({ maps: {} });
    this._changed();
  }

  /** The pads that play a piece, for showing: the ones you taught, else the usual ones of a MIDI kit. */
  padsFor(piece) {
    if (!pieceOf(piece)) return [];
    const out = [];
    for (const device of this._devices()) {
      const midi = device.startsWith('midi:');
      const mine = Object.entries(saved().maps?.[device] || {}).filter(([, p]) => p === piece);
      const list = mine.length ? mine : Object.entries(this._map(device)).filter(([, p]) => p === piece);
      for (const [pad] of list) out.push(midi ? `Pad ${pad}` : (saved().rb?.[device.slice(4)] && RB_NAMES[pad]) || `Button ${Number(pad) + 1}`);
    }
    return out;
  }

  /* ---- what is plugged in ---- */

  /** MIDI devices that are plugged in: [{ id, label }]. */
  async devices() {
    if (!this.access && this.on) await this._openMidi();
    return this._inputs().map((i) => ({ id: i.id, label: i.name || 'Drum kit' }));
  }

  /** The device you picked ('' = whichever looks like a kit). */
  get deviceId() {
    return saved().id || '';
  }
  setDevice(id) {
    const dev = this._inputs().find((i) => i.id === id);
    save({ id: id || '', label: dev?.name || '' });
    if (this.on && this.access) this._listen();
    this._changed();
  }

  /** What is plugged in: { kind: 'midi' | 'pad', name }, or null. */
  get connected() {
    if (this.input) return { kind: 'midi', name: this.input.name || 'Drum kit' };
    const gp = this.on ? this._gamepads()[0] : null;
    // controllers put their maker's numbers in brackets after the name
    return gp ? { kind: 'pad', name: gp.id.replace(/\s*\(.*$/, '') || 'Controller' } : null;
  }
  get name() {
    return this.connected?.name || '';
  }

  get sensitivity() {
    return clampSense(saved().sensitivity);
  }
  set sensitivity(v) {
    save({ sensitivity: clampSense(v) });
    this._changed();
  }
})();
