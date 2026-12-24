/**
 * The music bar along the bottom of the Ocarina page: our own take on the song box in the games. Five lines, a clef,
 * and round glossy note buttons at their pitch. It shows a song to come (ghosted), the note due (ringed), the ones
 * you've hit (filled) and missed, or, when you just play, every note as you play it. Drawn on one canvas.
 */
import { BUTTON_AT } from './ocarina-songs.js';
import { noteName } from './ocarina.js';

const FREE_MAX = 12;
const INK = '#eef2ff';
const COLOURS = { button: ['#fff3a8', '#f5c531', '#a87a06'], a: ['#b8fff0', '#2fc7b4', '#0d6f73'], note: ['#ffffff', '#d7def0', '#8f9ab8'] };
// which line or space a note sits on, counted up from low A (sharps and flats sit with their letter)
const DIA = [0, 0, 1, 2, 2, 3, 3, 4, 4, 5, 6, 6]; // for C … B
const stepFor = (n) => DIA[((n % 12) + 12) % 12] + 7 * (Math.floor(n / 12) - 1) - 33;
// a treble clef in a box 44 × 100, its curl round the second line from the bottom
const CLEF = 'M14 89 C15 98 30 99 29 87 L21 22 C19 10 24 2 29 3 C35 6 34 18 27 26 C18 36 6 44 6 58 C6 70 15 77 26 77 C36 77 41 70 40 63 C39 55 33 51 27 52 C19 53 15 60 18 66 C19 69 22 71 24 71';

const still = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.decoration === 'reduced';

export function createMusicBar(host, { onNote = null } = {}) {
  const canvas = document.createElement('canvas');
  canvas.className = 'oc-barcanvas';
  canvas.setAttribute('role', 'img');
  canvas.setAttribute('aria-label', 'The music bar');
  host.append(canvas);
  const g = canvas.getContext('2d');
  const clef = new Path2D(CLEF);

  let notes = []; // { n, t, d, state, at (when it was hit), marked }
  let timed = false;
  let free = true;
  let current = -1;
  let head = null; // in the units of t
  let wrong = null; // { n, at }
  let labels = 'both';
  let gel = '#5cc8ff';
  let flash = null; // { gel, name, at }
  let scroll = 0;
  let freeSeq = 0;
  let raf = 0;
  let live = null; // the note sounding right now, shown at once
  let spots = []; // where each note was drawn, for clicking
  let lit = -1; // the one just clicked
  let litAt = 0;
  let last = 0;

  const size = () => {
    const k = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const ht = canvas.clientHeight;
    if (w && (canvas.width !== Math.round(w * k) || canvas.height !== Math.round(ht * k))) {
      canvas.width = Math.round(w * k);
      canvas.height = Math.round(ht * k);
    }
    g.setTransform(k, 0, 0, k, 0, 0);
    return [w, ht];
  };

  function frame(ms) {
    raf = requestAnimationFrame(frame);
    const dt = Math.min(0.1, (ms - (last || ms)) / 1000);
    last = ms;
    draw(ms / 1000, dt);
  }

  function draw(now, dt) {
    const [W, H] = size();
    if (!W || !H) return;
    g.clearRect(0, 0, W, H);
    const calm = still();
    // the panel
    const pad = 4;
    const fl = flash ? Math.max(0, 1 - (now - flash.at) / 7) : 0;
    g.beginPath();
    g.roundRect(pad, pad, W - pad * 2, H - pad * 2, 20);
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, 'rgba(20, 24, 44, 0.93)');
    bg.addColorStop(1, 'rgba(6, 8, 18, 0.95)');
    g.fillStyle = bg;
    g.fill();
    if (fl > 0) {
      g.save();
      g.globalAlpha = fl * (calm ? 0.2 : 0.2 + 0.1 * Math.sin(now * 8));
      g.fillStyle = flash.gel;
      g.fill();
      g.restore();
    }
    g.lineWidth = 2;
    g.strokeStyle = fl > 0 ? flash.gel : 'rgba(214, 226, 255, 0.5)';
    g.stroke();
    g.save();
    g.clip();

    // the lines: C, E, G, B, D
    const top = 16;
    const half = Math.min(11, (H - top - 20) / 12);
    const yOf = (n) => H - 18 - stepFor(n) * half;
    const yStep = (s) => H - 18 - s * half;
    g.strokeStyle = 'rgba(214, 226, 255, 0.28)';
    g.lineWidth = 1.2;
    for (const s of [2, 4, 6, 8, 10]) {
      g.beginPath();
      g.moveTo(18, yStep(s));
      g.lineTo(W - 18, yStep(s));
      g.stroke();
    }
    // the clef: its curl (y 62 of 100) on the G line
    const k = (half * 2) / 17;
    g.save();
    g.translate(24, yStep(6) - 62 * k);
    g.scale(k, k);
    g.strokeStyle = 'rgba(238, 242, 255, 0.85)';
    g.lineWidth = 3.4;
    g.lineCap = 'round';
    g.lineJoin = 'round';
    g.stroke(clef);
    g.beginPath();
    g.arc(16, 89, 3.6, 0, 7);
    g.fillStyle = g.strokeStyle;
    g.fill();
    g.restore();

    const left = 24 + 44 * k + 16;
    const right = W - 24;
    const avail = Math.max(60, right - left);
    const r = Math.max(10, Math.min(15, half * 1.55));

    // where each note sits along the line
    let xs;
    let total;
    let at = 0; // where "now" is along it
    if (free) {
      const step = Math.min(58, avail / FREE_MAX);
      xs = notes.map((x) => x.seq * step + r + 2);
      total = freeSeq * step + 6;
    } else if (timed) {
      let gap = 1;
      for (let i = 1; i < notes.length; i++) {
        const d = notes[i].t - notes[i - 1].t;
        if (d > 0.05) gap = Math.min(gap, d);
      }
      const ppb = Math.max(58, (r * 2 + 5) / gap);
      const t0 = notes.length ? notes[0].t : 0;
      xs = notes.map((x) => (x.t - t0) * ppb + r + 6);
      const lastNote = notes[notes.length - 1];
      total = lastNote ? (lastNote.t + lastNote.d - t0) * ppb + r * 2 : 0;
      if (head !== null) at = (head - t0) * ppb + r + 6;
      else if (current >= 0 && notes[current]) at = xs[current];
    } else {
      const step = Math.max(r * 2 + 10, Math.min(54, avail / Math.max(1, notes.length)));
      xs = notes.map((_, i) => i * step + r + 6);
      total = notes.length * step + 8;
      if (current >= 0 && notes[current]) at = xs[current];
    }
    let target = 0;
    if (free) target = Math.max(0, total + (live === null ? 0 : r * 2 + 8) - avail);
    else if (total > avail) target = Math.max(0, Math.min(total - avail * 0.7, at - avail / 3));
    scroll += (target - scroll) * (timed && head !== null ? 1 : Math.min(1, dt * 7 || 1));
    const ox = left - scroll;

    g.save();
    g.beginPath();
    g.rect(left - 8, 0, avail + 16, H);
    g.clip();

    // the sweeping line
    if (!free && timed && head !== null) {
      const x = ox + at;
      const lg = g.createLinearGradient(x - 26, 0, x, 0);
      lg.addColorStop(0, 'rgba(255,255,255,0)');
      lg.addColorStop(1, gel);
      g.globalAlpha = 0.28;
      g.fillStyle = lg;
      g.fillRect(x - 26, 8, 26, H - 16);
      g.globalAlpha = 1;
      g.shadowColor = gel;
      g.shadowBlur = 10;
      g.fillStyle = '#fff';
      g.fillRect(x - 1, 9, 2, H - 18);
      g.shadowBlur = 0;
    }

    const ball = (x, y, n, alpha, scale) => {
      const b = BUTTON_AT[n];
      const set = !b ? COLOURS.note : b.id === 'a' ? COLOURS.a : COLOURS.button;
      const rr = r * scale;
      g.globalAlpha = alpha;
      const fill = g.createRadialGradient(x - rr * 0.35, y - rr * 0.45, rr * 0.1, x, y, rr);
      fill.addColorStop(0, set[0]);
      fill.addColorStop(0.55, set[1]);
      fill.addColorStop(1, set[2]);
      g.fillStyle = fill;
      g.beginPath();
      g.arc(x, y, rr, 0, 7);
      g.fill();
      g.fillStyle = 'rgba(255,255,255,0.55)';
      g.beginPath();
      g.ellipse(x - rr * 0.18, y - rr * 0.52, rr * 0.5, rr * 0.24, -0.25, 0, 7);
      g.fill();
    };
    const write = (x, y, n, alpha, scale, colour) => {
      const b = BUTTON_AT[n];
      const rr = r * scale;
      const mark = b && labels !== 'names';
      const text = mark ? b.mark : noteName(n);
      g.globalAlpha = alpha;
      g.fillStyle = colour;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `800 ${Math.round(rr * (mark ? 1.02 : text.length > 1 ? 0.9 : 1.05))}px Archivo, system-ui, sans-serif`;
      g.fillText(text, x, y + 1);
      if (b && labels === 'both') {
        g.fillStyle = INK;
        g.font = `700 ${Math.round(Math.max(9, rr * 0.7))}px Archivo, system-ui, sans-serif`;
        g.fillText(noteName(n), x, y + rr + 8 < H - 6 ? y + rr + 8 : y - rr - 7);
      }
    };

    spots = [];
    for (let i = 0; i < notes.length; i++) {
      const x = ox + xs[i];
      if (x < left - 40 || x > right + 40) continue;
      const note = notes[i];
      const y = yOf(note.n);
      let fade = 1;
      if (free) {
        const age = notes.length - 1 - i;
        fade = Math.max(0.18, 1 - Math.max(0, age - 6) * 0.14);
        if (notes.length > FREE_MAX && i < notes.length - FREE_MAX) fade = 0.1;
      }
      spots.push({ x, y, n: note.n, i });
      const since = note.at ? now - note.at : 9;
      const pop = !calm && since < 0.35 ? 1 + Math.sin((since / 0.35) * Math.PI) * 0.45 : 1;
      // how long it lasts, in time
      if (timed && !free) {
        const nx = xs[i + 1] !== undefined ? ox + xs[i + 1] - r - 3 : Infinity;
        const end = Math.min(nx, x + Math.max(0, note.d * ((xs[1] !== undefined ? (xs[1] - xs[0]) / Math.max(0.05, notes[1].t - notes[0].t) : 58)) - 8));
        if (end > x + r) {
          g.globalAlpha = note.state === 'hit' ? 0.75 : 0.22;
          g.fillStyle = note.state === 'miss' ? '#a4474f' : BUTTON_AT[note.n] ? (note.n === 74 ? COLOURS.a[1] : COLOURS.button[1]) : COLOURS.note[1];
          g.beginPath();
          g.roundRect(x, y - 3, end - x, 6, 3);
          g.fill();
        }
      }
      g.globalAlpha = 1;
      if (note.state === 'hit') {
        ball(x, y, note.n, fade, pop);
        write(x, y, note.n, fade, pop, '#10142a');
      } else if (note.state === 'miss') {
        g.fillStyle = '#5a2630';
        g.strokeStyle = '#b25360';
        g.lineWidth = 2;
        g.beginPath();
        g.arc(x, y, r, 0, 7);
        g.fill();
        g.stroke();
        write(x, y, note.n, 0.8, 1, '#f0b6bd');
      } else {
        // still to come: its outline, with a breath of its colour
        ball(x, y, note.n, i === current ? 0.55 : 0.16, 1);
        g.globalAlpha = i === current ? 1 : 0.75;
        g.lineWidth = 2;
        g.strokeStyle = BUTTON_AT[note.n] ? (note.n === 74 ? COLOURS.a[1] : COLOURS.button[1]) : COLOURS.note[2];
        g.beginPath();
        g.arc(x, y, r - 1, 0, 7);
        g.stroke();
        write(x, y, note.n, i === current ? 1 : 0.85, 1, '#fff');
      }
      if (i === current && !free) {
        const p = calm ? 0.5 : (now * 1.2) % 1;
        g.globalAlpha = 1;
        g.lineWidth = 2.5;
        g.strokeStyle = '#fff';
        g.beginPath();
        g.arc(x, y, r + 4, 0, 7);
        g.stroke();
        if (!calm) {
          g.globalAlpha = 1 - p;
          g.lineWidth = 2;
          g.beginPath();
          g.arc(x, y, r + 4 + p * 9, 0, 7);
          g.stroke();
        }
      }
      // sounding right now and it's this one, or just clicked: lit
      if ((!free && i === current && live === note.n) || (i === lit && now - litAt < 0.6)) {
        ball(x, y, note.n, 1, 1.18);
        write(x, y, note.n, 1, 1.18, '#10142a');
        g.globalAlpha = 1;
      }
      if (note.marked) {
        g.globalAlpha = 1;
        g.fillStyle = '#ffb547';
        g.beginPath();
        g.arc(x, 13, 4, 0, 7);
        g.fill();
      }
      g.globalAlpha = 1;
    }

    // the note you're making, the instant you make it
    if (live !== null && (free || notes[current]?.n !== live)) {
      const step = Math.min(58, avail / FREE_MAX);
      const x = free ? ox + freeSeq * step + r + 2 : current >= 0 && xs[current] !== undefined ? ox + xs[current] + r * 1.7 : left + avail / 2;
      const y = yOf(live);
      if (free) {
        ball(x, y, live, 0.95, 1.05);
        write(x, y, live, 1, 1.05, '#10142a');
      } else {
        g.globalAlpha = 1;
        g.fillStyle = '#7b8194';
        g.beginPath();
        g.arc(x, y, r * 0.75, 0, 7);
        g.fill();
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.font = `800 ${Math.round(r * 0.75)}px Archivo, system-ui, sans-serif`;
        g.fillText(noteName(live), x, y + 1);
      }
      g.globalAlpha = 1;
    }
    // a note that wasn't the one: a small grey disc at its real pitch, for a moment
    if (wrong && live === null && now - wrong.at < 0.9) {
      const x = free || current < 0 || xs[current] === undefined ? left + avail / 2 : ox + xs[current] + r * 1.7;
      const y = yOf(wrong.n);
      g.globalAlpha = 1 - Math.max(0, now - wrong.at - 0.4) * 2;
      g.fillStyle = '#7b8194';
      g.beginPath();
      g.arc(x, y, r * 0.7, 0, 7);
      g.fill();
      g.fillStyle = '#fff';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `800 ${Math.round(r * 0.75)}px Archivo, system-ui, sans-serif`;
      g.fillText(noteName(wrong.n), x, y + 1);
      g.globalAlpha = 1;
    }
    g.restore();

    if (free && !notes.length && !flash) {
      g.fillStyle = 'rgba(238,242,255,0.66)';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = '600 15px Archivo, system-ui, sans-serif';
      g.fillText('Play something. The old songs wake it up.', left + avail / 2, yStep(5));
    }
    if (flash) {
      const age = now - flash.at;
      if (age > 8) flash = null;
      else {
        const a = Math.min(1, 0.4 + age * 10) * Math.min(1, (8 - age) / 1.2);
        const s = calm ? 1 : 1 + Math.max(0, 0.35 - age) * 1.2;
        g.save();
        g.globalAlpha = a;
        g.translate(left + avail / 2, H / 2);
        g.scale(s, s);
        g.font = `850 ${Math.round(Math.min(40, H * 0.27))}px Archivo, system-ui, sans-serif`;
        const tw = g.measureText(flash.name).width;
        g.fillStyle = 'rgba(8,10,22,0.82)';
        g.beginPath();
        g.roundRect(-tw / 2 - 22, -H * 0.22, tw + 44, H * 0.44, H * 0.22);
        g.fill();
        g.strokeStyle = flash.gel;
        g.lineWidth = 2;
        g.stroke();
        g.shadowColor = flash.gel;
        g.shadowBlur = 18;
        g.fillStyle = '#fff';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(flash.name, 0, 2);
        g.restore();
      }
    }
    g.restore();
  }

  const clock = () => performance.now() / 1000;
  const under = (e) => {
    const b = canvas.getBoundingClientRect();
    const x = e.clientX - b.left;
    const y = e.clientY - b.top;
    let best = null;
    for (const q of spots) {
      const d = Math.hypot(q.x - x, q.y - y);
      if (d < 22 && (!best || d < best.d)) best = { ...q, d };
    }
    return best;
  };
  canvas.addEventListener('pointermove', (e) => (canvas.style.cursor = under(e) ? 'pointer' : ''));
  canvas.addEventListener('pointerdown', (e) => {
    const q = under(e);
    if (!q || !onNote) return;
    lit = q.i;
    litAt = clock();
    onNote(q.n);
  });
  return {
    /** A song to show. timed: spaced by time, with tails and a sweeping line. */
    load(list, { timed: inTime = false, colour = '#5cc8ff' } = {}) {
      notes = list.map((x) => ({ n: x.n, t: x.t, d: x.d, state: null, at: 0, marked: false }));
      free = false;
      timed = inTime;
      gel = colour;
      current = -1;
      head = null;
      wrong = null;
      live = null;
      lit = -1;
      flash = null;
      scroll = 0;
    },
    /** Just play: an empty bar that fills as you go. */
    free() {
      notes = [];
      free = true;
      timed = false;
      current = -1;
      head = null;
      wrong = null;
      flash = null;
      scroll = 0;
      freeSeq = 0;
      live = null;
      lit = -1;
      spots = [];
    },
    add(n) {
      if (!free) return;
      notes.push({ n, t: 0, d: 0, state: 'hit', at: clock(), seq: freeSeq++ });
      // a few more than show are kept, so they can fade off to the left
      while (notes.length > FREE_MAX + 3) notes.shift();
    },
    set(i, state) {
      const x = notes[i];
      if (!x) return;
      x.state = state;
      x.at = state ? clock() : 0;
    },
    mark(i) {
      if (notes[i]) notes[i].marked = true;
    },
    current(i) {
      current = i;
    },
    head(t) {
      head = t;
    },
    live(n) {
      live = n;
    },
    wrong(n) {
      wrong = { n, at: clock() };
    },
    celebrate(colour, name) {
      flash = { gel: colour, name, at: clock() };
    },
    labels(mode) {
      labels = mode;
    },
    start() {
      if (!raf) {
        last = 0;
        raf = requestAnimationFrame(frame);
      }
    },
    stop() {
      cancelAnimationFrame(raf);
      raf = 0;
    },
    /** For the checks: what's on it. */
    peek: () => ({ free, timed, current, live, spots: spots.map((q) => [Math.round(q.x), Math.round(q.y), q.n]), notes: notes.map((x) => [x.n, x.state]) }),
  };
}
