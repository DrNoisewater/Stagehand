/**
 * The edit screen's pictures: the timeline (ruler, chord names, your take's
 * waveform, strings with their notes), the overview strip over it and the
 * little neck. Only what's on screen is drawn, so a whole song is as quick as
 * a riff. charteditor.js decides everything; this only draws.
 */
import { gridLines } from './editgrid.js';

export const STRING = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff'];
export const GUT = 62; // the string names' column
export const RULER = 26;
export const CHORDS = 20;
export const WAVE = 48;
export const TOP = RULER + CHORDS + WAVE + 6;
const HOLD = 0.12; // seconds: a shorter note is just its disc

/** Loudest sample per 4 ms, so any zoom draws at once. */
export function wavePeaks(x, rate) {
  const step = Math.max(1, Math.round(rate * 0.004));
  const out = new Float32Array(Math.ceil(x.length / step));
  for (let i = 0; i < out.length; i++) {
    let m = 0;
    for (let j = i * step, e = Math.min(x.length, j + step); j < e; j += 2) m = Math.max(m, Math.abs(x[j]));
    out[i] = m;
  }
  let top = 0.05;
  for (const v of out) top = Math.max(top, v);
  return { v: out, per: step / rate, top };
}

function box(c, x, y, w, h, r) {
  const q = Math.min(r, w / 2, h / 2);
  c.beginPath();
  c.moveTo(x + q, y);
  c.arcTo(x + w, y, x + w, y + h, q);
  c.arcTo(x + w, y + h, x, y + h, q);
  c.arcTo(x, y + h, x, y, q);
  c.arcTo(x, y, x + w, y, q);
  c.closePath();
}

/** A colour with some see-through: '#rrggbb' + 0–1. */
const thin = (hex, a) => `${hex}${Math.round(Math.max(0, Math.min(1, a)) * 255).toString(16).padStart(2, '0')}`;

/** What a note is marked with, short: shown over it. */
export function marks(n) {
  const k = n.tech || {};
  const out = [];
  if (n.legato) out.push('H/P');
  if (k.palm) out.push('PM');
  if (k.accent) out.push('>');
  if (k.tremolo) out.push('≋');
  if (k.tap) out.push('T');
  return out;
}

/**
 * The timeline. c: 2D context, sized w × h (CSS pixels). V: {
 *   A, pxs, left (seconds at the left edge), lanes, lane (height), colors { ink, dim, rule, deck, well, acc, danger, font },
 *   beats, per, names (string names), flat (notes), picked(n), loop, wave, chords [{ t, name }], fit (the string a
 *   dragged note may land on), land (where dragged notes would land), drag, hover, clock: 'bars'|'time' }
 */
export function drawTimeline(c, w, h, V) {
  const { colors: K, lanes, lane } = V;
  const x = (t) => GUT + (t - V.left) * V.pxs;
  const y = (s) => TOP + (lanes - 1 - s) * lane + lane / 2;
  const t0 = V.left;
  const t1 = V.left + (w - GUT) / V.pxs;
  c.clearRect(0, 0, w, h);
  c.save();
  c.beginPath();
  c.rect(GUT, 0, w - GUT, h);
  c.clip();
  c.lineWidth = 1;
  c.textBaseline = 'middle';

  // the strings' lanes, every other one a touch lighter
  for (let s = 0; s < lanes; s++) {
    c.fillStyle = K.ink;
    c.globalAlpha = s % 2 ? 0.02 : 0.045;
    c.fillRect(GUT, y(s) - lane / 2, w - GUT, lane);
  }
  c.globalAlpha = 1;

  // the grid: bars, beats, and the parts of a beat notes snap to
  const spb = V.beats.length > 1 ? V.beats[1].t - V.beats[0].t : 0;
  const per = spb && (spb / Math.max(1, V.per)) * V.pxs >= 9 ? V.per : 1;
  let lastLabel = -1e9;
  for (const g of gridLines(V.beats, per, t0 - 1, t1 + 1)) {
    const gx = Math.round(x(g.t)) + 0.5;
    c.strokeStyle = K.ink;
    c.globalAlpha = g.k === 0 ? 0.34 : g.k === 1 ? 0.15 : 0.065;
    c.beginPath();
    c.moveTo(gx, g.k === 0 ? 0 : g.k === 1 ? RULER - 8 : TOP);
    c.lineTo(gx, h);
    c.stroke();
    if (g.k === 0 && gx - lastLabel > 34) {
      c.globalAlpha = 0.9;
      c.fillStyle = K.dim;
      c.font = `800 11px ${K.font}`;
      c.fillText(String(g.m), gx + 5, RULER / 2);
      lastLabel = gx;
    }
  }
  c.globalAlpha = 1;
  if (V.beats.length < 2) {
    const every = [0.5, 1, 2, 5, 10, 30].find((q) => q * V.pxs > 54) || 60;
    c.font = `700 11px ${K.font}`;
    for (let q = Math.floor(t0 / every) * every; q < t1; q += every) {
      const gx = Math.round(x(q)) + 0.5;
      c.globalAlpha = 0.12;
      c.fillStyle = K.ink;
      c.fillRect(gx, RULER - 8, 1, h);
      c.globalAlpha = 0.9;
      c.fillStyle = K.dim;
      const s = q - V.A;
      c.fillText(s < 0 ? '' : `${Math.floor(s / 60)}:${(s % 60).toFixed(every < 1 ? 1 : 0).padStart(every < 1 ? 4 : 2, '0')}`, gx + 5, RULER / 2);
    }
    c.globalAlpha = 1;
  }
  c.fillStyle = K.rule;
  c.fillRect(GUT, RULER - 0.5, w - GUT, 1);

  // the loop
  if (V.loop) {
    const [a, b] = V.loop.map(x);
    c.fillStyle = thin(K.acc, 0.09);
    c.fillRect(a, RULER, b - a, h);
    c.fillStyle = thin(K.acc, 0.9);
    box(c, a, 2, Math.max(4, b - a), 9, 4);
    c.fill();
    c.fillRect(a, 2, 2, h);
    c.fillRect(b - 2, 2, 2, h);
  }

  // chord names, once each time the chord changes
  c.font = `800 12px ${K.font}`;
  let was = '';
  let clear = -1e9;
  for (const q of V.chords) {
    if (q.name === was) continue;
    was = q.name;
    const gx = x(q.t);
    if (gx < GUT - 60 || gx > w || gx < clear) continue;
    const tw = c.measureText(q.name).width + 12;
    c.fillStyle = thin(K.acc, 0.16);
    box(c, gx - 2, RULER + 2, tw, CHORDS - 3, 4);
    c.fill();
    c.fillStyle = K.acc;
    c.fillText(q.name, gx + 4, RULER + CHORDS / 2 + 1);
    clear = gx + tw + 4;
  }

  // your take
  if (V.wave) {
    const mid = RULER + CHORDS + WAVE / 2;
    const P = V.wave;
    c.fillStyle = K.dim;
    c.globalAlpha = 0.6;
    for (let px = GUT; px < w; px++) {
      const a = Math.floor((V.left + (px - GUT) / V.pxs - V.A) / P.per);
      const b = Math.max(a + 1, Math.floor((V.left + (px + 1 - GUT) / V.pxs - V.A) / P.per));
      let m = 0;
      for (let i = Math.max(0, a); i < b && i < P.v.length; i++) m = Math.max(m, P.v[i]);
      const hh = Math.sqrt(m / P.top) * (WAVE / 2 - 3);
      c.fillRect(px, mid - hh, 1, Math.max(1, hh * 2));
    }
    c.globalAlpha = 1;
  }

  // strings; the one a dragged note would land on lights up
  const target = new Set((V.land || []).map((l) => l.s));
  for (let s = 0; s < lanes; s++) {
    const lit = V.land && V.drag.s !== undefined && target.has(s);
    c.fillStyle = STRING[s];
    if (lit) {
      c.globalAlpha = 0.16;
      c.fillRect(GUT, y(s) - lane / 2, w - GUT, lane);
    }
    c.globalAlpha = lit ? 0.95 : V.land ? 0.22 : 0.42;
    c.fillRect(GUT, y(s) - (lit ? 1.5 : 0.75), w - GUT, lit ? 3 : 1.5);
  }
  c.globalAlpha = 1;

  // where a double-click would put a note
  if (V.hover && !V.drag) {
    c.strokeStyle = STRING[V.hover.s];
    c.globalAlpha = 0.5;
    c.setLineDash([3, 3]);
    c.beginPath();
    c.arc(x(V.hover.t), y(V.hover.s), Math.min(12, lane * 0.3), 0, Math.PI * 2);
    c.stroke();
    c.setLineDash([]);
    c.globalAlpha = 1;
  }

  // the notes
  const full = Math.max(10, Math.min(16, lane * 0.36));
  // close together on a string: smaller discs, so a quick run still reads
  const room = new Map();
  const last = [];
  for (const n of [...V.flat].filter((q) => !q.maybe).sort((a, b) => a.t - b.t)) {
    const p = last[n.s];
    const gap = p ? (n.t - p.t) * V.pxs : 1e9;
    room.set(n, gap);
    if (p) room.set(p, Math.min(room.get(p), gap));
    last[n.s] = n;
  }
  let tag = null;
  c.textAlign = 'center';
  const list = V.flat.filter((n) => x(n.t + Math.max(n.dur || 0, 0.2)) > GUT - 40 && x(n.t) < w + 40);
  for (const n of list) {
    const l = V.land && V.land.find((q) => q.n === n);
    let { t, s, f, dur } = n;
    const r = Math.max(8, Math.min(full, (room.get(n) ?? 1e9) * 0.52));
    if (l) {
      c.strokeStyle = STRING[n.s];
      c.globalAlpha = 0.45;
      c.setLineDash([3, 3]);
      c.beginPath();
      c.arc(x(n.t), y(n.s), r, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.globalAlpha = 1;
      t = l.t;
      s = Math.max(0, Math.min(lanes - 1, l.s));
      f = l.f;
      if (n === V.drag.n) tag = { x: x(t), y: y(s), text: l.why || `${V.names[s]} · fret ${f}`, bad: !!l.why, col: STRING[s] };
    }
    if (V.drag && V.drag.mode === 'length' && V.drag.lens.has(n.ev)) dur = V.drag.lens.get(n.ev);
    const nx = x(t);
    const ny = y(s);
    const col = l && l.why ? K.danger : STRING[s];
    if (n.maybe) {
      // heard, not charted: click to take it in
      c.strokeStyle = K.ink;
      c.globalAlpha = 0.55;
      c.setLineDash([3, 3]);
      c.beginPath();
      c.arc(nx, ny, r - 1, 0, Math.PI * 2);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = K.ink;
      c.font = `800 11px ${K.font}`;
      c.fillText(`+${n.f}`, nx, ny + 0.5);
      c.globalAlpha = 1;
      continue;
    }
    const on = V.picked(n);
    const k = n.tech || {};
    const x1 = nx + Math.max(0, dur || 0) * V.pxs;
    const faint = n.unsure ? 0.75 : 1;
    // how long it rings: a bar of the string's colour, its shape saying how it's played
    if ((dur || 0) >= HOLD && x1 - nx > r) {
      const hh = Math.max(5, r * 0.62);
      c.fillStyle = thin(col, (on ? 0.62 : 0.36) * faint);
      if (k.slide) {
        const up = k.slide > 0 ? -1 : 1;
        c.beginPath();
        c.moveTo(nx, ny - (up < 0 ? -hh : hh));
        c.lineTo(x1, ny + up * hh * 1.2 - 2);
        c.lineTo(x1, ny + up * hh * 1.2 + 2);
        c.lineTo(nx, ny - (up < 0 ? -hh : hh) + (up < 0 ? -hh : hh));
        c.fill();
      } else if (k.vibrato) {
        c.strokeStyle = thin(col, 0.95 * faint);
        c.lineWidth = 3;
        c.beginPath();
        for (let q = nx + r; q < x1; q += 2) c[q === nx + r ? 'moveTo' : 'lineTo'](q, ny + Math.sin((q - nx) * 0.42) * hh * 0.5);
        c.stroke();
        c.lineWidth = 1;
      } else {
        box(c, nx, ny - hh, x1 - nx, hh * 2, 5);
        c.fill();
        c.strokeStyle = thin(col, 0.85 * faint);
        c.stroke();
      }
      // the grip at its end
      c.fillStyle = on ? K.ink : thin(col, 0.95);
      c.fillRect(x1 - 3, ny - hh + 3, 2, hh * 2 - 6);
    }
    if (k.bend) {
      const bx = Math.min(x1, nx + r + 26);
      c.strokeStyle = K.ink;
      c.lineWidth = 2;
      c.beginPath();
      c.moveTo(nx + r, ny);
      c.quadraticCurveTo(bx, ny, bx, ny - lane * 0.36);
      c.moveTo(bx - 4, ny - lane * 0.36 + 5);
      c.lineTo(bx, ny - lane * 0.36 - 1);
      c.lineTo(bx + 4, ny - lane * 0.36 + 5);
      c.stroke();
      c.lineWidth = 1;
      c.fillStyle = K.ink;
      c.font = `800 10px ${K.font}`;
      c.textAlign = 'left';
      c.fillText({ 1: '½', 2: 'full', 3: '1½', 4: '2' }[k.bend * 1] || String(k.bend / 2), bx + 6, ny - lane * 0.34);
      c.textAlign = 'center';
    }
    // the disc with its fret
    const label = l && l.why ? '✕' : k.mute ? '×' : k.harmonic ? `◇${f}` : k.slide ? `${f}${k.slide > 0 ? '↗' : '↘'}${f + k.slide}` : String(f);
    c.font = `900 ${r > 13 ? 15 : r > 10 ? 13 : 11}px ${K.font}`;
    const dw = Math.max(r * 2, c.measureText(label).width + (r > 10 ? 12 : 6));
    c.shadowColor = on ? K.ink : col;
    c.shadowBlur = on || l ? 14 : 4;
    c.fillStyle = col;
    c.globalAlpha = faint;
    box(c, nx - r, ny - r, dw, r * 2, r);
    c.fill();
    c.shadowBlur = 0;
    c.globalAlpha = 1;
    c.fillStyle = '#0d0f13';
    c.fillText(label, nx - r + dw / 2, ny + 0.5);
    if (n.unsure) {
      c.strokeStyle = K.acc;
      c.lineWidth = 2;
      c.setLineDash([5, 3]);
      box(c, nx - r - 4, ny - r - 4, dw + 8, r * 2 + 8, r + 4);
      c.stroke();
      c.setLineDash([]);
    }
    if (on) {
      c.strokeStyle = K.ink;
      c.lineWidth = 2.5;
      box(c, nx - r - 1.5, ny - r - 1.5, dw + 3, r * 2 + 3, r + 2);
      c.stroke();
    }
    c.lineWidth = 1;
    const m = marks(n);
    if (m.length) {
      c.font = `800 9.5px ${K.font}`;
      c.fillStyle = K.ink;
      c.fillText(m.join(' '), nx - r + dw / 2, ny - r - 6);
    }
  }

  // a box round notes, to pick them all
  if (V.drag && V.drag.mode === 'box') {
    const d = V.drag;
    const [bx, by, bw, bh] = [Math.min(d.x0, d.x), Math.min(d.y0, d.y), Math.abs(d.x - d.x0), Math.abs(d.y - d.y0)];
    c.fillStyle = thin(K.acc, 0.13);
    c.fillRect(bx, by, bw, bh);
    c.strokeStyle = K.acc;
    c.strokeRect(bx + 0.5, by + 0.5, bw, bh);
  }
  // while dragging: which string and fret, in plain words
  if (tag) {
    c.font = `800 12px ${K.font}`;
    const tw = c.measureText(tag.text).width + 18;
    const tx = Math.max(GUT + 4, Math.min(w - tw - 4, tag.x - tw / 2));
    const ty = tag.y - 48 < TOP - 20 ? tag.y + 24 : tag.y - 48;
    c.fillStyle = tag.bad ? K.danger : '#0d0f13';
    box(c, tx, ty, tw, 25, 6);
    c.fill();
    c.strokeStyle = tag.bad ? '#fff' : tag.col;
    c.stroke();
    c.fillStyle = '#fff';
    c.fillText(tag.text, tx + tw / 2, ty + 13);
  }
  c.restore();

  // the string names stay put at the left
  c.textAlign = 'left';
  c.fillStyle = K.deck;
  c.fillRect(0, 0, GUT, h);
  c.fillStyle = K.rule;
  c.fillRect(GUT - 1, 0, 1, h);
  c.font = `700 10px ${K.font}`;
  c.fillStyle = K.dim;
  c.fillText(V.beats.length > 1 ? 'BAR' : 'TIME', 10, RULER / 2);
  c.fillText('CHORD', 10, RULER + CHORDS / 2 + 1);
  c.fillText('TAKE', 10, RULER + CHORDS + WAVE / 2);
  for (let s = 0; s < lanes; s++) {
    c.fillStyle = STRING[s];
    box(c, 9, y(s) - 9, 4, 18, 2);
    c.fill();
    c.fillStyle = K.ink;
    c.font = `800 14px ${K.font}`;
    c.fillText(V.names[s].replace(/ string$/, '').replace(/^(Low|High) /, ''), 20, y(s) + 0.5);
  }
}

/** The whole take in one strip: its sound, its notes, the loop, and the part on screen. */
export function drawOverview(c, w, h, V) {
  const { colors: K } = V;
  const x = (t) => ((t - V.A) / V.span) * w;
  c.clearRect(0, 0, w, h);
  if (V.wave) {
    c.fillStyle = K.dim;
    c.globalAlpha = 0.35;
    const P = V.wave;
    for (let px = 0; px < w; px++) {
      const a = Math.floor(((px / w) * V.span) / P.per);
      const b = Math.max(a + 1, Math.floor((((px + 1) / w) * V.span) / P.per));
      let m = 0;
      for (let i = a; i < b && i < P.v.length; i += 1 + ((b - a) >> 6)) m = Math.max(m, P.v[i]);
      const hh = Math.sqrt(m / P.top) * h * 0.46;
      c.fillRect(px, h / 2 - hh, 1, Math.max(1, hh * 2));
    }
    c.globalAlpha = 1;
  }
  const row = (h - 8) / V.lanes;
  for (const n of V.flat) {
    if (n.maybe) continue;
    c.fillStyle = V.picked(n) ? K.ink : STRING[n.s];
    c.fillRect(x(n.t), 4 + (V.lanes - 1 - n.s) * row, Math.max(2, ((n.dur || 0) / V.span) * w), Math.max(2, row - 1));
    if (n.unsure) {
      c.fillStyle = K.acc;
      c.fillRect(x(n.t), h - 2, 3, 2);
    }
  }
  if (V.loop) {
    c.fillStyle = thin(K.acc, 0.22);
    c.fillRect(x(V.loop[0]), 0, x(V.loop[1]) - x(V.loop[0]), h);
  }
  const a = Math.max(0, x(V.left));
  const b = Math.min(w, x(V.left + V.wide));
  c.fillStyle = 'rgba(0,0,0,.5)';
  c.fillRect(0, 0, a, h);
  c.fillRect(b, 0, w - b, h);
  c.strokeStyle = K.acc;
  c.lineWidth = 2;
  box(c, a + 1, 1, Math.max(6, b - a - 2), h - 2, 5);
  c.stroke();
  c.lineWidth = 1;
}

/** Which stretch of neck to show for these frets: 13 of them. */
export function neckFrom(frets) {
  const f = frets.filter((v) => v > 0);
  if (!f.length || Math.max(...f) <= 12) return 0;
  return Math.max(1, Math.min(12, Math.max(...f) - 11));
}

/**
 * The little neck: where the picked notes are (solid), and everywhere else the same
 * note can be played (rings). N: { lanes, lo (first fret shown, 0 open), solid, rings, hover, colors }.
 */
export function neckSpot(w, h, lanes, lo) {
  const cols = lo ? 12 : 13;
  const left = lo ? 6 : 26;
  const cw = (w - left - 6) / (lo ? cols : cols - 1);
  const row = (h - 26) / lanes;
  return {
    x: (f) => (f === 0 ? 13 : left + (f - (lo || 1) + 0.5) * cw),
    y: (s) => 6 + (lanes - 1 - s) * row + row / 2,
    at(px, py) {
      const s = lanes - 1 - Math.floor((py - 6) / row);
      const f = !lo && px < left ? 0 : (lo || 1) + Math.floor((px - left) / cw);
      return s >= 0 && s < lanes && f >= 0 && f <= 24 && px <= w - 4 ? { s, f } : null;
    },
    left,
    cw,
    row,
    cols,
  };
}
export function drawNeck(c, w, h, N) {
  const { colors: K, lanes, lo } = N;
  const G = neckSpot(w, h, lanes, lo);
  c.clearRect(0, 0, w, h);
  const bot = 6 + lanes * G.row;
  const wood = c.createLinearGradient(0, 6, 0, bot);
  wood.addColorStop(0, '#3a2417');
  wood.addColorStop(0.5, '#2c1a10');
  wood.addColorStop(1, '#22130b');
  c.fillStyle = wood;
  box(c, G.left, 6, w - G.left - 6, bot - 6, 4);
  c.fill();
  const first = lo || 1;
  const n = lo ? 12 : 12;
  c.font = `700 10px ${K.font}`;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  for (let i = 0; i <= n; i++) {
    const fx = G.left + i * G.cw;
    c.fillStyle = i === 0 && !lo ? '#efe2c4' : '#9a8f7c';
    c.fillRect(fx - (i === 0 && !lo ? 2 : 0.5), 6, i === 0 && !lo ? 4 : 1.2, bot - 6);
    const f = first + i;
    if (i < n) {
      if ([3, 5, 7, 9, 12, 15, 17, 19, 21, 24].includes(f)) {
        c.fillStyle = 'rgba(240, 226, 196, .3)';
        const mid = (6 + bot) / 2;
        for (const dy of f % 12 === 0 ? [-G.row, G.row] : [0]) {
          c.beginPath();
          c.arc(G.x(f), mid + dy, 3.4, 0, Math.PI * 2);
          c.fill();
        }
        c.fillStyle = K.dim;
        c.fillText(String(f), G.x(f), h - 8);
      }
    }
  }
  for (let s = 0; s < lanes; s++) {
    c.fillStyle = thin(STRING[s], 0.8);
    c.fillRect(lo ? G.left : 4, G.y(s) - 0.8, w - (lo ? G.left : 4) - 6, 1 + (lanes - s) * 0.22);
  }
  const r = Math.min(10, G.row * 0.44, G.cw * 0.48);
  const dot = (p, how) => {
    if (p.f !== 0 && (p.f < first || p.f >= first + n)) return;
    if (p.f === 0 && lo) return;
    c.beginPath();
    c.arc(G.x(p.f), G.y(p.s), how === 'hover' ? r * 0.8 : r, 0, Math.PI * 2);
    if (how === 'solid') {
      c.shadowColor = STRING[p.s];
      c.shadowBlur = 10;
      c.fillStyle = STRING[p.s];
      c.fill();
      c.shadowBlur = 0;
      c.strokeStyle = '#fff';
      c.lineWidth = 1.6;
      c.stroke();
    } else {
      c.fillStyle = how === 'ring' ? 'rgba(13, 15, 19, .78)' : 'rgba(255, 255, 255, .22)';
      c.fill();
      c.strokeStyle = how === 'ring' ? STRING[p.s] : '#fff';
      c.lineWidth = how === 'ring' ? 2 : 1;
      c.stroke();
    }
    c.lineWidth = 1;
    if (how === 'hover') return;
    c.fillStyle = how === 'solid' ? '#0d0f13' : '#fff';
    c.font = `800 ${r > 8 ? 10.5 : 9}px ${K.font}`;
    c.fillText(String(p.f), G.x(p.f), G.y(p.s) + 0.5);
  };
  for (const p of N.rings) dot(p, 'ring');
  if (N.hover && !N.solid.some((p) => p.s === N.hover.s && p.f === N.hover.f)) dot(N.hover, 'hover');
  for (const p of N.solid) dot(p, 'solid');
}
