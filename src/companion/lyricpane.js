/**
 * 4.61: the words in the headset, as they are on the PC (renderer/js/lyricstage.js): one line up front, the word being
 * sung gold at once with a bar running under it, the next line small below, three lights to count you in after a break.
 * lines: [[t, how long, text, joined to the next], …] for every line, already made ready by the PC (lyric-lines.js).
 * Drawn on a canvas, only when something changed.
 */
const LEAD = 3;
const BREAK = 3.5;
const STEPS = 12; // how finely the bar runs

/** Which line shows at t (or -1), and how long until it starts: the same rules as lineAt in lyric-lines.js. Pure. */
export function lineAt(lines, t) {
  let a = 0;
  let b = lines ? lines.length : 0;
  if (!b || !Number.isFinite(t)) return { i: -1, wait: 0 };
  const start = (k) => lines[k][0][0];
  const end = (k) => {
    const w = lines[k][lines[k].length - 1];
    return w[0] + w[1];
  };
  while (a < b) {
    const mid = (a + b) >> 1;
    if (start(mid) <= t) a = mid + 1;
    else b = mid;
  }
  const i = a - 1; // the last one that has begun
  const n = i + 1;
  if (n < lines.length && start(n) - t < LEAD && (i < 0 || t > end(i) + 0.1)) return { i: n, wait: start(n) - t, rest: i < 0 || start(n) - end(i) >= BREAK };
  return i < 0 || t > end(i) + 1.2 ? { i: -1, wait: 0 } : { i, wait: 0 };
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
    // -1 to come, 0 … STEPS being sung, STEPS + 1 done
    const fill = line.map((w) => (t < w[0] ? -1 : t >= w[0] + w[1] ? STEPS + 1 : Math.round(((t - w[0]) / w[1]) * STEPS)));
    const lights = at.rest ? Math.max(0, Math.min(3, Math.floor(LEAD - at.wait) + 1)) : 0;
    const now = `${at.i}|${fill.join()}|${lights}`;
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
    g.font = `640 90px ${F}`;
    const wide = line.map((w) => g.measureText(w[2] + (w[3] ? '' : ' ')).width);
    const only = line.map((w) => g.measureText(w[2]).width);
    const all = wide.reduce((x, y) => x + y, 0);
    const k = Math.min(1, (W - 80) / all);
    g.save();
    g.translate(W / 2 - (all * k) / 2, H * 0.52);
    g.scale(k, k);
    let x = 0;
    for (let j = 0; j < line.length; ) {
      // a whole word at a time: its syllables' bars stay until the word is done
      let to = j;
      while (line[to][3] && to + 1 < line.length) to++;
      const on = fill[j] >= 0 && fill[to] <= STEPS;
      for (; j <= to; j++) {
        const f = fill[j];
        const singing = f >= 0 && f <= STEPS;
        g.lineWidth = 12;
        g.strokeStyle = 'rgba(0,0,0,.75)';
        g.strokeText(line[j][2], x, 0);
        g.fillStyle = singing ? '#ffc648' : f < 0 ? '#ffffff' : on ? '#ffd98a' : '#aab1c0';
        if (singing) {
          // (the outline makes it bolder without moving its neighbours)
          g.lineWidth = 3;
          g.strokeStyle = '#ffc648';
          g.strokeText(line[j][2], x, 0);
        }
        g.fillText(line[j][2], x, 0);
        if (on && f > 0) {
          g.fillStyle = '#ffc648';
          g.fillRect(x, 20, (only[j] * Math.min(f, STEPS)) / STEPS, 10);
        }
        x += wide[j];
      }
    }
    g.restore();
    const next = lines[at.i + 1];
    const last = line[line.length - 1];
    if (next && next[0][0] - (last[0] + last[1]) < 8) {
      g.font = `560 50px ${F}`;
      g.textAlign = 'center';
      g.lineWidth = 8;
      g.strokeStyle = 'rgba(0,0,0,.7)';
      g.strokeText(textOf(next), W / 2, H * 0.83, W - 120);
      g.fillStyle = 'rgba(214,221,236,.76)';
      g.fillText(textOf(next), W / 2, H * 0.83, W - 120);
    }
    if (at.rest)
      for (let i = 0; i < 3; i++) {
        g.beginPath();
        g.arc(W / 2 + (i - 1) * 44, H * 0.13, i < lights ? 15 : 11, 0, 7);
        g.fillStyle = i < lights ? '#ffc648' : 'rgba(255,255,255,.25)';
        g.fill();
      }
    tex.needsUpdate = true;
    return true;
  }
  return { update };
}
