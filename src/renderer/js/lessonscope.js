/**
 * 4.60: seeing the pitch. During a bend or vibrato lesson a small panel shows where the note should
 * go (gold) and where yours goes (white, green when they meet), scrolling past a "now" line; after
 * the lesson, one little picture per note, yours drawn over the target.
 */
import { wantAt } from './technique.js';
import { bendLabel } from './performance-math.js';

const GOLD = '#ffc446';
const GOOD = '#6dffa8';
const PAST = 1.6;
const NEXT = 1.9;

export function createScope(canvas) {
  const g = canvas.getContext('2d');
  let top = 2;
  function draw(ear, t, { mine = true } = {}) {
    const dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = canvas.clientWidth;
    const hh = canvas.clientHeight;
    if (!w || !hh) return;
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(hh * dpr)) {
      canvas.width = Math.round(w * dpr);
      canvas.height = Math.round(hh * dpr);
    }
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, w, hh);
    const spots = ear.spots.filter((s) => (s.kinds.includes('bend') || s.kinds.includes('vibrato')) && s.end > t - PAST && s.t < t + NEXT);
    // the range: from the plain note up to the furthest bend in the lesson
    const goal = Math.max(1, ...ear.spots.map((s) => s.top)) + 0.55;
    top += (goal - top) * 0.1;
    const X = (at) => ((at - t + PAST) / (PAST + NEXT)) * w;
    const Y = (p) => hh - 16 - ((p + 0.35) / (top + 0.35)) * (hh - 26);
    g.font = '700 10px Inter, system-ui, sans-serif';
    g.textBaseline = 'middle';
    for (let k = 0; k <= Math.floor(top); k++) {
      g.strokeStyle = k ? 'rgba(255,255,255,.12)' : 'rgba(255,255,255,.28)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(0, Y(k));
      g.lineTo(w, Y(k));
      g.stroke();
      g.fillStyle = 'rgba(255,255,255,.55)';
      g.fillText(k ? `↑${bendLabel(k)}` : 'note', 6, Y(k) - 7);
    }
    g.strokeStyle = 'rgba(255,255,255,.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(X(t), 4);
    g.lineTo(X(t), hh - 4);
    g.stroke();
    g.lineJoin = g.lineCap = 'round';
    for (const s of spots) {
      const a = Math.max(s.t, t - PAST);
      const b = Math.min(s.end, t + NEXT);
      const line = (from, to, style, width) => {
        if (to <= from) return;
        g.strokeStyle = style;
        g.lineWidth = width;
        g.beginPath();
        for (let x = from; ; x = Math.min(to, x + 0.012)) {
          const y = Y(wantAt(s, x, true));
          if (x === from) g.moveTo(X(x), y);
          else g.lineTo(X(x), y);
          if (x >= to) break;
        }
        g.stroke();
      };
      // the road: as wide as "in tune", and the line down its middle
      line(a, b, 'rgba(255,196,70,.2)', Math.max(8, Y(0) - Y(0.5)));
      line(a, b, GOLD, 2.5);
      const tr = mine && ear.traces.get(s.id);
      if (tr) {
        let prev = null;
        g.lineWidth = 3.5;
        for (const [x, p] of tr.pts) {
          if (x < t - PAST) continue;
          if (p !== null && prev) {
            const want = wantAt(s, x);
            const slack = s.kinds.includes('vibrato') ? 0.75 : 0.32;
            g.strokeStyle = Math.abs(p - want) < slack ? GOOD : '#ffffff';
            g.beginPath();
            g.moveTo(X(prev[0]), Y(prev[1]));
            g.lineTo(X(x), Y(p));
            g.stroke();
          }
          prev = p === null ? null : [x, p];
        }
        if (prev && t - prev[0] < 0.25) dot(X(prev[0]), Y(prev[1]), 5, '#ffffff');
      }
      if (t >= s.t && t <= s.end) dot(X(t), Y(wantAt(s, t, true)), 5, GOLD);
    }
  }
  function dot(x, y, r, c) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return { draw };
}

/** One note after the lesson: the target in gold, yours over it. Returns an SVG string, or '' with nothing heard. */
export function miniGraph(spot, trace, res) {
  if (!trace || !res) return '';
  const pts = trace.pts.filter((x) => x[1] !== null && x[0] >= spot.t && x[0] <= spot.end);
  if (pts.length < 4) return '';
  const W = 120;
  const H = 62;
  const hi = Math.max(1, spot.top, ...pts.map((x) => x[1])) + 0.3;
  const X = (t) => 4 + ((t - spot.t) / (spot.end - spot.t)) * (W - 8);
  const Y = (p) => H - 6 - ((Math.max(-0.4, p) + 0.4) / (hi + 0.4)) * (H - 12);
  const want = Array.from({ length: 81 }, (_, i) => spot.t + ((spot.end - spot.t) * i) / 80).map((t) => `${X(t).toFixed(1)},${Y(wantAt(spot, t, true)).toFixed(1)}`).join(' ');
  let d = '';
  let last = null;
  for (const [t, p] of pts) {
    d += `${last === null || t - last > 0.08 ? 'M' : 'L'}${X(t).toFixed(1)} ${Y(p).toFixed(1)}`;
    last = t;
  }
  const good = ['bend', 'vibrato'].every((k) => !res[k] || res[k].say === 'good');
  return `<svg viewBox="0 0 ${W} ${H}" class="${good ? 'good' : 'off'}" aria-hidden="true"><line x1="0" x2="${W}" y1="${Y(0)}" y2="${Y(0)}"/><polyline class="want" points="${want}"/><path class="you" d="${d}"/></svg>`;
}
