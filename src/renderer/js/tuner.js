/**
 * The tuner card (Jam page, and U on the highway): note, needle, cents, and a
 * button per string. 4.1.6: by default it follows the tuning you want to be in:
 * the open song's (less whatever the Drop is doing for you), or with no song,
 * the tuning Stagehand knows your instrument is in. Picking a tuning by hand
 * lasts until the next song.
 */
import { did } from './rewards.js';
import { h, icon } from './ui.js';
import { rig, TUNINGS } from './rig.js';
import { myTuning, myCents, tuningName } from './tuning.js';

/** One colour per string, low to high: every tuner and the tuning check use these. */
export const STRING_COLORS = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff'];
// note letters as tuning.js writes them, so a string is called the same thing everywhere
const LETTERS = ['C', 'C♯', 'D', 'E♭', 'E', 'F', 'F♯', 'G', 'A♭', 'A', 'B♭', 'B'];
const noteName = (midi) => LETTERS[((midi % 12) + 12) % 12];
/** Within this many cents a string is in tune (the needle turns green, the check ticks it). */
export const IN_TUNE = 2;

function load() {
  try {
    const p = { tuning: 'auto', ref: 440, ...(JSON.parse(localStorage.getItem('stagehand.tuner3') || '{}') || {}) };
    // 4.1.6: a tuning picked by hand used to stick forever (Drop D after you'd gone back to E Standard)
    if (!p.v416) p.tuning = 'auto';
    p.v416 = 1;
    return p;
  } catch (_) {
    return { tuning: 'auto', ref: 440, v416: 1 };
  }
}

/** 4.11: the tuner has two looks: 'bar' (a needle across) and 'tower' (a tall meter: up is sharp). */
export const TUNER_LOOKS = [
  ['bar', 'Needle', 'A needle across a bar'],
  ['tower', 'Tower', 'A tall meter: up is sharp, down is flat'],
];
export function tunerLook() {
  return load().look === 'tower' ? 'tower' : 'bar';
}
export function setTunerLook(look) {
  const p = load();
  p.look = look === 'tower' ? 'tower' : 'bar';
  try {
    localStorage.setItem('stagehand.tuner3', JSON.stringify(p));
  } catch (_) {}
  window.dispatchEvent(new CustomEvent('stagehand:tuner-look', { detail: p.look }));
}
const ORD = ['1st', '2nd', '3rd', '4th', '5th', '6th', '7th'];

/** 4.68.2: write text only when it changes, so the page isn't laid out again for nothing. */
export function putText(el, text) {
  if (el.textContent !== text) el.textContent = text;
}

const HEAR_MS = 33; // how often the tuner listens
const WORDS_MS = 100; // how often the small numbers change (faster can't be read)
const EASE_MS = 40; // how quickly the needle closes the gap

/** Can this tuner be seen? A covered or hidden one neither listens nor draws. */
function inSight(el) {
  if (!el.isConnected || (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true }))) return false;
  const b = document.body.classList;
  if (b.contains('modal-open') && !el.closest('.modal-backdrop')) return false; // a window is over it
  if (b.contains('jam-showing') && !el.closest('.jam, .highway, .modal-backdrop')) return false; // full-screen Jam is over it
  return !b.contains('hw-whole') || !!el.closest('.highway, .modal-backdrop'); // the highway is over it
}

/**
 * The meter every tuner shows (and the tuning check): note, needle or tower,
 * cents, and the button that changes the look. root is the .tuner3 it lives in.
 */
export function createMeter(root) {
  const M = { off: 0, to: 0, frame: 0, words: 0 };
  const note = h('div.tn-note', { text: '–' });
  const needle = h('i.tn-needle');
  const cents = h('span.c', { text: 'Play one open string' });
  // 4.11: two looks, yours to pick (here, or Settings › Look and screen)
  const lookBtn = h('button.icon-btn.tn-look', { type: 'button' });
  const tower = h('div.tn-tower', { 'aria-hidden': 'true' }, h('span.tn-t-lab.up', { text: '+50' }), h('span.tn-t-lab.dn', { text: '−50' }), h('div.tn-t-col', null, h('i.tn-t-fill'), h('i.tn-t-zero'), h('i.tn-t-dot')));
  const row = h('div.tn-row', null, note, h('div.tn-bar', { style: { flex: '1' } }, h('div.tn-scale', null, needle), h('div.tn-read', null, h('span', { text: '−50' }), cents, h('span', { text: '+50' }))), tower);
  const applyLook = () => {
    const look = tunerLook();
    root.classList.toggle('tower', look === 'tower');
    lookBtn.innerHTML = icon(look === 'tower' ? 'levels' : 'sliders');
    lookBtn.title = look === 'tower' ? 'Tower look. Click for the needle look' : 'Needle look. Click for the tower look';
    lookBtn.setAttribute('aria-label', 'Change how the tuner looks');
  };
  lookBtn.onclick = () => setTunerLook(tunerLook() === 'tower' ? 'bar' : 'tower');
  window.addEventListener('stagehand:tuner-look', applyLook);
  applyLook();
  const quiet = () => {
    root.classList.remove('heard', 'intune');
    needle.classList.remove('ok');
  };
  return {
    row,
    lookBtn,
    quiet,
    /** Nothing to hear yet: say why. */
    idle(text) {
      quiet();
      putText(note, '–');
      note.className = 'tn-note';
      putText(cents, text);
      cents.className = 'c';
    },
    /** A reading: the note's letter and how far off it is, in cents. */
    read(label, off, now = performance.now()) {
      const a = Math.abs(off);
      const ok = a <= IN_TUNE;
      const fresh = note.textContent !== label || !root.classList.contains('heard');
      putText(note, label);
      note.className = `tn-note${ok ? ' ok' : a < 8 ? ' near' : ''}`;
      if (fresh || ok !== needle.classList.contains('ok') || now - M.words >= WORDS_MS) {
        M.words = now;
        putText(cents, ok ? 'In tune' : `${Math.round(a)} cents ${off > 0 ? 'sharp' : 'flat'}`);
      }
      cents.className = `c${ok ? ' ok' : ''}`;
      M.to = Math.max(-50, Math.min(50, off));
      root.classList.add('heard');
      root.classList.toggle('intune', ok);
      root.classList.toggle('sharp', off > 0);
      needle.classList.toggle('ok', ok);
    },
    /** Once a picture: the needle (and the tower) glide to the last reading. */
    draw(now) {
      const dt = Math.min(100, now - M.frame);
      M.frame = now;
      if (M.off === M.to) return;
      M.off += (M.to - M.off) * (1 - Math.exp(-dt / EASE_MS));
      if (Math.abs(M.to - M.off) < 0.05) M.off = M.to;
      needle.style.transform = `translateX(${M.off.toFixed(2)}%)`;
      tower.style.setProperty('--off', M.off.toFixed(2));
    },
  };
}

let tunerWin = null;
/** The tuner in a window of its own, from anywhere (U, or Tuner on your guitar's card). */
export async function openTuner() {
  if (tunerWin) return tunerWin.close();
  const { modal } = await import('./ui.js');
  const t = createTuner();
  t.el.classList.add('tn-solo');
  tunerWin = modal({ title: 'Tuner', body: t.el, onClose: () => (t.hide(), (tunerWin = null)) });
  tunerWin.el.parentElement.classList.add('tn-backdrop'); // no blur behind a moving needle
  t.show();
  return tunerWin;
}

export function createTuner() {
  const prefs = load();
  const save = () => {
    try {
      prefs.look = tunerLook(); // the look is shared by every tuner in the app
      localStorage.setItem('stagehand.tuner3', JSON.stringify(prefs));
    } catch (_) {}
  };
  const T = { lock: null, last: 0, raf: 0, visible: false, tg: null, tgAt: 0, words: 0, seen: false, seenAt: 0 };
  const el = h('section.card.tint.tuner3', { 'aria-label': 'Tuner', style: { '--gel': '#6bd49a' } });
  const tuneSel = h('select.input', { 'aria-label': 'Tuning' });
  const refSel = h('select.input', { 'aria-label': 'Reference pitch' });
  const meter = createMeter(el);
  const hz = h('span', { text: '' });
  const strings = h('div.tn-strings');
  el.append(
    h('div.card-head', null, h('h2', { text: 'Tuner' }), tuneSel, refSel, meter.lookBtn),
    meter.row,
    h('div.tn-read.tn-hz', { style: { justifyContent: 'center' } }, hz),
    strings
  );

  function bass() {
    // what's plugged in, when Stagehand has heard it; else the tone you picked
    return (rig.instrument || (rig.tone && rig.tone.kind)) === 'bass';
  }

  /** What "Follow the song" means right now: { offs, cents, name, from }. */
  function wanted() {
    const kind = bass() ? 'bass' : 'guitar';
    const n = kind === 'bass' ? 4 : 6;
    const song = Array.isArray(rig.songTuning) && rig.songTuning.length ? rig.songTuning : null;
    if (song) {
      // with the Drop on, the pedal lowers your sound; your strings stay that much higher
      const drop = (rig.drop && rig.drop.on && rig.dropAmount ? rig.dropAmount() : 0) || 0;
      const offs = Array.from({ length: n }, (_, i) => (Math.round(Number(song[i]) || 0) + Math.round(drop)));
      const cents = Number(rig.songCents) || 0;
      return { offs, cents, name: tuningName(offs, kind), from: drop ? `the song, with the Drop −${Math.round(drop)}` : 'the song' };
    }
    return { offs: myTuning(kind), cents: myCents(kind), name: tuningName(myTuning(kind), kind), from: 'your guitar' };
  }

  function targets() {
    let refCents = 1200 * Math.log2(Number(prefs.ref || 440) / 440);
    if (prefs.tuning === 'chromatic') return { chromatic: true, refCents, list: [] };
    let o;
    if (prefs.tuning === 'auto') {
      const w = wanted();
      o = w.offs;
      if (Math.abs(w.cents) >= 8 && Number(prefs.ref || 440) === 440) refCents = w.cents; // the song's own reference (A425…)
    } else o = (TUNINGS.find((x) => x.id === prefs.tuning) || TUNINGS[0]).o;
    const base = bass() ? [28, 33, 38, 43] : [40, 45, 50, 55, 59, 64];
    const list = base.map((m, i) => {
      const midi = m + (o[i] || 0);
      const c = midi * 100 + refCents;
      return { midi, cents: c, name: noteName(midi), hz: 440 * Math.pow(2, (c - 6900) / 1200) };
    });
    return { chromatic: false, refCents, list };
  }

  function build() {
    T.tg = null;
    tuneSel.innerHTML = '';
    const w = wanted();
    tuneSel.append(h('option', { value: 'auto', text: `${w.name} (${w.from})` }));
    tuneSel.title = `Follows ${w.from}. Pick another tuning for now; the next song sets it back.`;
    tuneSel.append(h('option', { value: 'chromatic', text: 'Chromatic' }));
    for (const t of TUNINGS) tuneSel.append(h('option', { value: t.id, text: t.name }));
    tuneSel.value = prefs.tuning;
    refSel.innerHTML = '';
    for (const r of [440, 432, 442, 444]) refSel.append(h('option', { value: String(r), text: `A${r}` }));
    refSel.value = String(prefs.ref || 440);
    strings.innerHTML = '';
    const tg = targets();
    strings.style.setProperty('--n', String(tg.list.length || 6));
    strings.hidden = tg.chromatic;
    tg.list.forEach((x, s) => {
      const b = h('button', { type: 'button', title: `${x.name}: ${x.hz.toFixed(2)} Hz (click to tune only this string)`, style: { '--gel': STRING_COLORS[s] } });
      b.dataset.s = String(s);
      b.append(h('b', { text: x.name }), h('small', { text: ORD[tg.list.length - 1 - s] || '' }));
      b.classList.toggle('locked', T.lock === s);
      b.onclick = () => {
        T.lock = T.lock === s ? null : s;
        build();
      };
      strings.append(b);
    });
  }
  tuneSel.onchange = () => {
    prefs.tuning = tuneSel.value;
    T.lock = null;
    save();
    build();
  };
  refSel.onchange = () => {
    prefs.ref = Number(refSel.value);
    save();
    build();
  };

  /** Read the string once: what note, how far off. The meter draws it. */
  function hear(now) {
    const p = rig.on ? rig.pitch() : null;
    if (!p) {
      if (rig.on) meter.quiet();
      else {
        meter.idle('Plug in your guitar to tune');
        putText(hz, '');
      }
      return;
    }
    const c = 100 * (12 * Math.log2(p.hz / 440) + 69);
    if (!T.tg || now - T.tgAt > 250) {
      T.tg = targets();
      T.tgAt = now;
    }
    const tg = T.tg;
    let target = null;
    let off;
    let label;
    let targetHz;
    if (!tg.chromatic) {
      let best = Infinity;
      tg.list.forEach((x, s) => {
        if (T.lock != null && s !== T.lock) return;
        const d = c - x.cents;
        if (Math.abs(d) < Math.abs(best)) {
          best = d;
          target = s;
        }
      });
      if (Math.abs(best) <= 350 || T.lock != null) {
        off = best;
        label = tg.list[target].name;
        targetHz = tg.list[target].hz;
      } else target = null;
    }
    if (target === null) {
      const rel = c - tg.refCents;
      const m = Math.round(rel / 100);
      off = rel - m * 100;
      label = noteName(m);
      targetHz = 440 * Math.pow(2, (m * 100 + tg.refCents - 6900) / 1200);
    }
    meter.read(label, off, now);
    if (now - T.words >= WORDS_MS) {
      T.words = now;
      putText(hz, `${p.hz.toFixed(2)} Hz · target ${targetHz.toFixed(2)} Hz`);
    }
    for (const b of strings.children) b.classList.toggle('on', Number(b.dataset.s) === target);
  }

  function loop() {
    T.raf = 0;
    if (!T.visible) return;
    T.raf = requestAnimationFrame(loop);
    const now = performance.now();
    if (now - T.seenAt > 200) {
      T.seenAt = now;
      T.seen = inSight(el);
    }
    if (!T.seen) return;
    if (now - T.last >= HEAR_MS - 4) {
      T.last = now;
      hear(now);
    }
    meter.draw(now);
  }

  let lastKind = null;
  let lastWant = '';
  const refresh = () => {
    const k = bass();
    const sig = JSON.stringify([rig.songTuning || null, rig.songCents || 0]);
    const w = wanted();
    const want = JSON.stringify([w.offs, w.cents, w.from]);
    // a new song: back to following it
    if (sig !== refresh.sig) {
      refresh.sig = sig;
      if (prefs.tuning !== 'auto' && prefs.tuning !== 'chromatic') {
        prefs.tuning = 'auto';
        T.lock = null;
        save();
      }
    }
    if (k !== lastKind || want !== lastWant) {
      lastKind = k;
      lastWant = want;
      build();
    }
  };
  refresh.sig = JSON.stringify([rig.songTuning || null, rig.songCents || 0]);
  rig.addEventListener('change', refresh);
  rig.addEventListener('drop', refresh);
  window.addEventListener('storage', refresh);
  build();
  return {
    el,
    show() {
      refresh(); // what you're tuned to may have changed while it was hidden
      T.visible = true;
      T.seenAt = 0;
      did('tuner');
      if (!T.raf) T.raf = requestAnimationFrame(loop);
    },
    hide() {
      T.visible = false;
    },
  };
}
