/**
 * The card shown while Stagehand works out what there is to sing: up from the very first moment, five lamps for the
 * five steps, a bar, and the whole song left to right with the singer's line drawn on it as it's heard.
 *
 *   const w = createSingWait(root, { onGo, onStop })
 *   w.begin({ title, artist, seconds, lines: [{ t0, t1 }], big })   show it at once (big: karaoke, the stage is free)
 *   w.tell({ step, says, progress, left })   step: 'split' | 'open' | 'reader' | 'listen' | 'write';
 *                                            progress 0..1, or null while there's no number
 *   w.piece({ from, to, midi })              a stretch just heard (from/to: shares of the song; a pitch each 50 ms,
 *                                            NaN = silent)
 *   w.notes([{ t, d, p }])                   the finished notes, in place of the raw line
 *   w.done()                                 "ready", then it goes; w.hide() at once
 *
 * One drawing loop, only while it's on screen.
 */
import { h } from './ui.js';

// the sing lane's colours (the top of singlane.js)
const CYAN = '#33c8e0';
const CYAN_SOFT = '#9be9f5';
const GOLD = '#f1ce68';
const INK = '#f5edda';

const STEPS = [
  ['split', 'Split', 'Lifting the singer out of the band'],
  ['open', 'Open', 'Opening the song'],
  ['reader', 'Warm up', 'Warming up the ears'],
  ['listen', 'Listen', 'Listening to the singer'],
  ['write', 'Write', 'Writing your line'],
];
const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x));

export function createSingWait(root, { onGo = () => {}, onStop = () => {} } = {}) {
  const title = h('div.sgw-title');
  const song = h('div.sgw-song');
  const lamps = STEPS.map(([, label]) => h('li.sgw-lamp', null, h('i'), h('span', { text: label })));
  const canvas = h('canvas.sgw-strip', { 'aria-hidden': 'true' });
  const words = h('span.sgw-says');
  const left = h('span.sgw-left');
  const fill = h('div.sgw-fill');
  const bar = h('div.sgw-bar', { 'aria-hidden': 'true' }, fill);
  const pct = h('b.sgw-pct');
  const go = h('button.sgw-go', { type: 'button', text: 'Sing now' });
  const stop = h('button.sgw-stop', { type: 'button', text: 'Not now' });
  // read out on each new step only, never each percent
  const spoken = h('span.sgw-sr', { role: 'status' });
  const el = h('div.sgw', { hidden: true },
    h('div.sgw-head', null, title, song),
    h('ol.sgw-lamps', { 'aria-hidden': 'true' }, lamps),
    canvas,
    h('div.sgw-line', null, words, left),
    h('div.sgw-meter', null, bar, pct),
    h('div.sgw-foot', null, go, stop),
    spoken);
  root.append(el);
  go.onclick = () => { go.blur(); onGo(); };
  stop.onclick = () => { stop.blur(); onStop(); };

  const calm = globalThis.matchMedia?.('(prefers-reduced-motion: reduce)');
  const layer = document.createElement('canvas'); // the singer's line, redrawn only when it changes
  let J = null;
  let raf = 0;
  let gone = 0;

  const text = (node, s) => { if (node.textContent !== s) node.textContent = s; };

  function say(step, says) {
    const at = STEPS.findIndex(([id]) => id === step);
    if (at >= 0 && at !== J.at) {
      J.at = at;
      lamps.forEach((l, i) => (l.className = `sgw-lamp${i < at ? ' was' : i === at ? ' now' : ''}`));
    }
    const s = says || STEPS[Math.max(0, J.at)][2];
    if (words.textContent !== s) words.textContent = spoken.textContent = s;
  }

  /** Where the hearing has probably got to by now: on toward where the next piece should end, never past it. */
  const creep = (at, next, since, every, now) => at + (next - at) * 0.92 * (1 - Math.exp((-1.8 * (now - since)) / every));

  function draw(now) {
    raf = requestAnimationFrame(draw);
    const dt = clamp((now - (J.last || now)) / 1000, 0, 0.1);
    J.last = now;
    const ease = 1 - Math.exp(-7 * dt);

    // the bar
    const busy = J.progress === null && !J.ready;
    if (bar.classList.contains('busy') !== busy) bar.classList.toggle('busy', busy);
    if (!busy) {
      const aim = J.ready ? 1 : J.step > 0 ? creep(J.progress, Math.min(0.995, J.progress + J.step), J.since, J.every, now) : J.progress;
      J.shown = J.ready ? 1 : Math.max(J.shown, J.shown + (aim - J.shown) * ease);
      const w = `${(J.shown * 100).toFixed(1)}%`;
      if (fill.style.width !== w) fill.style.width = w;
      text(pct, `${Math.floor(J.shown * 100 + 1e-6)}%`);
    } else {
      if (fill.style.width) fill.style.width = '';
      text(pct, '');
    }

    // the strip
    const dpr = globalThis.devicePixelRatio || 1;
    const W = canvas.clientWidth;
    const H = canvas.clientHeight;
    if (!W || !H) return;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) {
      canvas.width = layer.width = Math.round(W * dpr);
      canvas.height = layer.height = Math.round(H * dpr);
      J.dirty = true;
    }
    if (J.dirty) paintLine(W, H, dpr);
    const g = canvas.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);

    // the words of the song, as faint blocks
    g.fillStyle = 'rgba(245, 237, 218, 0.085)';
    for (const l of J.lines) {
      const x = (l.t0 / J.seconds) * W;
      g.beginPath();
      g.roundRect(x, 6, Math.max(2, ((l.t1 - l.t0) / J.seconds) * W - 1), H - 12, 4);
      g.fill();
    }

    const moving = !(calm && calm.matches);
    const next = J.to > 0 ? Math.min(1, J.to + J.span) : 0;
    const head = J.ready || J.final ? 1 : J.to > 0 ? creep(J.to, next, J.heardAt, J.pace, now) : 0;
    J.head += (head - J.head) * ease;
    J.wipe += (J.to - J.wipe) * ease;
    const hx = J.head * W;

    // what's being heard now shimmers; before the first piece, the whole song does
    if (!J.ready && !J.final) {
      const a = J.to > 0 ? hx : 0;
      const b = J.to > 0 ? Math.max(next * W, hx + 24) : W;
      if (J.to > 0) {
        g.fillStyle = 'rgba(51, 200, 224, 0.10)';
        g.fillRect(a, 0, b - a, H);
      }
      if (moving) {
        const band = Math.max(36, (b - a) * 0.45);
        const x = a - band + (((now / (J.to > 0 ? 1100 : 2400)) % 1) * (b - a + band));
        const shine = g.createLinearGradient(x, 0, x + band, 0);
        shine.addColorStop(0, 'rgba(155, 233, 245, 0)');
        shine.addColorStop(0.5, `rgba(155, 233, 245, ${J.to > 0 ? 0.24 : 0.13})`);
        shine.addColorStop(1, 'rgba(155, 233, 245, 0)');
        g.save();
        g.beginPath();
        g.rect(a, 0, b - a, H);
        g.clip();
        g.fillStyle = shine;
        g.fillRect(x, 0, band, H);
        g.restore();
      }
    }

    // the line itself, uncovered up to what's been heard
    const upto = J.final ? W : J.wipe * W;
    if (upto > 0.5) g.drawImage(layer, 0, 0, Math.min(layer.width, Math.round(upto * dpr)), layer.height, 0, 0, Math.min(W, upto), H);

    // the playhead
    if (!J.ready && !J.final) {
      const x = clamp(hx, 1.5, W - 1.5);
      const beat = moving ? 0.5 + 0.5 * Math.sin(now / 220) : 0.5;
      g.fillStyle = `rgba(241, 206, 104, ${0.16 + 0.14 * beat})`;
      g.fillRect(x - 5, 0, 10, H);
      g.fillStyle = GOLD;
      g.fillRect(x - 1, 0, 2, H);
      g.beginPath();
      g.arc(x, H / 2, 3.5 + beat * 1.5, 0, Math.PI * 2);
      g.fillStyle = INK;
      g.fill();
    }
  }

  function paintLine(W, H, dpr) {
    J.dirty = false;
    const g = layer.getContext('2d');
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);
    // fit the height to where this singer sings (stray readings left out)
    const all = [];
    if (J.final) for (const n of J.final) Number.isFinite(n.p) && all.push(n.p);
    else for (const p of J.pieces) for (const v of p.midi) Number.isFinite(v) && all.push(v);
    if (!all.length) return;
    all.sort((a, b) => a - b);
    let lo = all[Math.floor(all.length * 0.005)];
    let hi = all[Math.floor((all.length - 1) * 0.995)];
    const spare = Math.max(0, 14 - (hi - lo)) / 2;
    lo -= spare;
    hi += spare;
    const y = (m) => H - 9 - clamp((m - lo) / (hi - lo)) * (H - 18);
    g.lineCap = g.lineJoin = 'round';
    if (J.final) {
      const tall = Math.max(4, Math.min(9, H / 18));
      g.fillStyle = CYAN;
      for (const n of J.final) {
        if (!Number.isFinite(n.p)) continue;
        g.beginPath();
        g.roundRect((n.t / J.seconds) * W, y(n.p) - tall / 2, Math.max(2.5, (n.d / J.seconds) * W - 0.5), tall, tall / 2);
        g.fill();
      }
      return;
    }
    g.beginPath();
    for (const p of J.pieces) {
      let was = null;
      for (let i = 0; i < p.midi.length; i++) {
        const v = p.midi[i];
        if (!Number.isFinite(v)) { was = null; continue; }
        const x = (p.from + ((p.to - p.from) * i) / p.midi.length) * W;
        if (was === null || Math.abs(v - was) > 4) { g.moveTo(x, y(v)); g.lineTo(x + 0.1, y(v)); } else g.lineTo(x, y(v));
        was = v;
      }
    }
    g.strokeStyle = 'rgba(51, 200, 224, 0.28)';
    g.lineWidth = 6;
    g.stroke();
    g.strokeStyle = CYAN_SOFT;
    g.lineWidth = 2;
    g.stroke();
  }

  const halt = () => {
    cancelAnimationFrame(raf);
    clearTimeout(gone);
    raf = gone = 0;
  };
  function hide() {
    halt();
    el.hidden = true;
    J = null;
  }

  return {
    el,
    get shown() {
      return !el.hidden;
    },
    begin({ title: name = '', artist = '', seconds = 0, lines = [], big = false } = {}) {
      halt();
      const now = performance.now();
      J = {
        seconds: seconds > 0 ? seconds : 1, lines: seconds > 0 ? lines : [], at: -1,
        progress: null, shown: 0, step: 0, since: now, every: 3000,
        pieces: [], to: 0, span: 0.05, heardAt: now, pace: 3000, head: 0, wipe: 0, final: null, ready: false, dirty: true, last: 0,
      };
      el.className = `sgw${big ? ' big' : ''}`;
      el.hidden = false;
      text(title, 'Finding the tune');
      text(song, [name, artist].filter(Boolean).join(' · '));
      text(left, '');
      text(words, '');
      lamps.forEach((l) => (l.className = 'sgw-lamp'));
      fill.style.width = '';
      text(words, (spoken.textContent = 'Getting ready')); // (no lamp until told: the first step may be the split)
      raf = requestAnimationFrame(draw);
    },
    tell({ step, says, progress = null, left: time = '' } = {}) {
      if (!J || J.ready) return;
      const was = J.at;
      say(step, says);
      const p = Number.isFinite(progress) ? clamp(progress) : null;
      const now = performance.now();
      if (was !== J.at || p === null || J.progress === null) {
        // a new step (or the first number): from here, not from the last one's
        if (was !== J.at || J.progress === null) J.shown = p || 0;
        J.step = 0;
        J.since = now;
      } else if (p > J.progress + 1e-4) {
        J.every = clamp(now - J.since, 300, 8000);
        J.step = Math.min(0.2, p - J.progress);
        J.since = now;
      }
      J.progress = p;
      text(left, time || '');
    },
    piece(p) {
      if (!J || J.ready || !p || !p.midi || !(p.to > p.from)) return;
      const now = performance.now();
      if (J.pieces.length) J.pace = clamp(now - J.heardAt, 800, 8000);
      J.heardAt = now;
      J.pieces.push({ from: clamp(p.from), to: clamp(p.to), midi: p.midi });
      J.span = p.to - p.from;
      J.to = Math.max(J.to, clamp(p.to));
      J.dirty = true;
    },
    notes(list) {
      if (!J || !list || !list.length) return;
      J.final = list;
      J.dirty = true;
    },
    done() {
      if (!J || J.ready) return;
      J.ready = true;
      J.progress = 1;
      J.to = 1;
      el.classList.add('ready');
      lamps.forEach((l) => (l.className = 'sgw-lamp was'));
      text(title, 'Ready. Your turn.');
      text(words, (spoken.textContent = 'Your line is ready'));
      text(left, '');
      gone = setTimeout(hide, 650);
    },
    hide,
  };
}
