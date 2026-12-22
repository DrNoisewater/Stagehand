/**
 * 4.61: the words in the headset, as they are on the PC (renderer/js/lyricstage.js): the line being sung big, each word
 * filling with light while it's sung, the next line under it, three lights to count you in after a break.
 * lines: [[t, how long, text, joined to the next], …] for every line. Drawn on a canvas, only when something changed.
 */
const LEAD = 3;
const BREAK = 3.5;
const STEPS = 8; // how finely a word fills

/** Which line shows at t (or -1), and how long until it starts. Pure. */
export function lineAt(lines, t) {
  const n = lines ? lines.length : 0;
  if (!n) return { i: -1, wait: 0 };
  const start = (k) => lines[k][0][0];
  const end = (k) => {
    const w = lines[k][lines[k].length - 1];
    return w[0] + w[1];
  };
  let i = 0;
  let hi = n;
  while (i < hi) {
    const mid = (i + hi) >> 1;
    if (start(mid) <= t) i = mid + 1;
    else hi = mid;
  }
  i = Math.max(0, i - 1); // the last one that has started (or the first)
  if (start(i) > t) return start(i) - t > LEAD ? { i: -1, wait: 0 } : { i, wait: start(i) - t, rest: true };
  if (t > end(i) + 0.1 && i + 1 < n && start(i + 1) - t < LEAD) return { i: i + 1, wait: start(i + 1) - t, rest: start(i + 1) - end(i) >= BREAK };
  return t > end(i) + 1.2 ? { i: -1, wait: 0 } : { i, wait: 0 };
}

const textOf = (line) => line.map((w) => w[2] + (w[3] ? '' : ' ')).join('').trim();

export function createLyricPane({ g, c, t: tex }) {
  const F = 'Archivo, system-ui, sans-serif';
  let sig = null;
  /** Every frame. Returns whether there's anything to show. */
  function update(lines, t) {
    const at = lineAt(lines, t);
    if (at.i < 0) {
      sig = null;
      return false;
    }
    const line = lines[at.i];
    const fill = line.map((w) => (t <= w[0] ? 0 : t >= w[0] + w[1] ? STEPS : Math.ceil(((t - w[0]) / w[1]) * STEPS)));
    const lights = at.rest ? Math.max(0, Math.min(3, Math.floor(LEAD - at.wait) + 1)) : 0;
    const now = `${at.i}|${fill.join('')}|${lights}`;
    if (now === sig && update.of === lines) return true;
    sig = now;
    update.of = lines;
    const W = c.width;
    const H = c.height;
    g.clearRect(0, 0, W, H);
    const back = g.createRadialGradient(W / 2, H * 0.52, 10, W / 2, H * 0.52, W / 2);
    back.addColorStop(0, 'rgba(4,5,10,.72)');
    back.addColorStop(0.6, 'rgba(4,5,10,.42)');
    back.addColorStop(1, 'rgba(4,5,10,0)');
    g.fillStyle = back;
    g.fillRect(0, 0, W, H);
    g.textBaseline = 'alphabetic';
    g.textAlign = 'left';
    g.lineJoin = 'round';
    g.font = `900 104px ${F}`;
    const wide = line.map((w) => g.measureText(w[2] + (w[3] ? '' : ' ')).width);
    const all = wide.reduce((x, y) => x + y, 0);
    const k = Math.min(1, (W - 80) / all);
    const y = H * 0.55;
    g.save();
    g.translate(W / 2 - (all * k) / 2, y);
    g.scale(k, k);
    let x = 0;
    line.forEach((w, j) => {
      const singing = fill[j] > 0 && fill[j] < STEPS;
      const lift = singing ? -9 : 0;
      g.lineWidth = 14;
      g.strokeStyle = 'rgba(0,0,0,.75)';
      g.strokeText(w[2], x, lift);
      g.fillStyle = '#ffffff';
      g.fillText(w[2], x, lift);
      if (fill[j]) {
        g.save();
        g.beginPath();
        g.rect(x - 14, -140, (wide[j] + 14) * (fill[j] / STEPS) + (singing ? 0 : 14), 200);
        g.clip();
        g.fillStyle = singing ? '#ffe39a' : '#e0ac42';
        if (singing) {
          g.shadowColor = '#ffb02e';
          g.shadowBlur = 26;
        }
        g.fillText(w[2], x, lift);
        g.restore();
      }
      x += wide[j];
    });
    g.restore();
    const next = lines[at.i + 1];
    const last = line[line.length - 1];
    if (next && next[0][0] - (last[0] + last[1]) < 8) {
      g.font = `700 58px ${F}`;
      g.textAlign = 'center';
      g.lineWidth = 9;
      g.strokeStyle = 'rgba(0,0,0,.7)';
      g.strokeText(textOf(next), W / 2, H * 0.84, W - 120);
      g.fillStyle = 'rgba(226,232,246,.78)';
      g.fillText(textOf(next), W / 2, H * 0.84, W - 120);
    }
    if (at.rest)
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(W / 2 + (i - 1) * 44, H * 0.13, i < lights ? 15 : 11, 0, 7);
        g.fillStyle = i < lights ? '#ffd35c' : 'rgba(255,255,255,.25)';
        g.fill();
      }
    tex.needsUpdate = true;
    return true;
  }
  return { update };
}
