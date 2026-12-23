/**
 * 4.61: the words in the headset, as they are on the PC (renderer/js/lyricstage.js): one line up front, the word being
 * sung gold at once with a bar running under it, the next line small below, three lights to count you in after a break.
 * lines: [[t, how long, text, joined to the next], …] for every line, already made ready by the PC (lyric-lines.js).
 *
 * 4.65: a line is drawn once, in white, and the graphics chip colours it as it's sung and runs the bar (dress()). It was
 * drawn again for every step of the bar, up to 40 times a second, and a picture that size stops the headset each time.
 */
const LEAD = 3;
const BREAK = 3.5;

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
  const BASE = 0.52; // the line's foot, from the top
  let sig = null;
  let left = []; // where each syllable starts and ends, across the picture (0–1)
  let right = [];
  const sung = { value: { x: 0, y: 0, z: 0, w: 0 } }; // the word being sung: its start, the end of what's gold, how far the bar is, 1: there's one (x is where the words still to come begin otherwise)
  const bar = { value: { x: 1 - (BASE + 30 / c.height), y: 1 - (BASE + 20 / c.height), z: 1 - 0.7, w: 0 } }; // the bar's foot and top, and the foot of this line
  /** Has the material (a plain one with this picture on it) colour the line. Once, before it's first shown. */
  function dress(material) {
    material.onBeforeCompile = (sh) => {
      sh.uniforms.sung = sung;
      sh.uniforms.bar = bar;
      sh.fragmentShader = `uniform vec4 sung; uniform vec4 bar;\n${sh.fragmentShader}`.replace(
        '#include <map_fragment>',
        `#include <map_fragment>
        if (vMapUv.y > bar.z && vMapUv.y < 0.84) {
          float on = sung.w * step(sung.x, vMapUv.x) * step(vMapUv.x, sung.y);
          diffuseColor.rgb *= vMapUv.x < sung.x ? vec3(0.40, 0.44, 0.53) : mix(vec3(1.0), vec3(1.0, 0.565, 0.065), on);
          float b = sung.w * step(sung.x, vMapUv.x) * step(vMapUv.x, sung.z) * step(bar.x, vMapUv.y) * step(vMapUv.y, bar.y);
          diffuseColor = mix(diffuseColor, vec4(1.0, 0.565, 0.065, 1.0), b);
        }`
      );
    };
    return material;
  }
  /** Every frame. Returns whether there's anything to show. */
  function update(lines, t) {
    const at = lineAt(lines, t);
    if (at.i < 0) {
      sig = null;
      return false;
    }
    const line = lines[at.i];
    const lights = at.rest ? Math.max(0, Math.min(3, Math.floor(LEAD - at.wait) + 1)) : 0;
    const now = `${at.i}|${lights}`;
    if (now !== sig || update.of !== lines) {
      sig = now;
      update.of = lines;
      paint(lines, at, line, lights);
    }
    // where the singer is: the last syllable that has begun, with the whole word it's in
    let j = -1;
    while (j + 1 < line.length && line[j + 1][0] <= t) j++;
    const s = sung.value;
    if (j < 0) s.x = s.y = s.z = s.w = 0;
    else {
      const w = line[j];
      const over = t >= w[0] + w[1] && !(w[3] && j + 1 < line.length); // (said, and not only a part of a word)
      let from = j;
      while (from > 0 && line[from - 1][3]) from--;
      s.x = over ? right[j] : left[from];
      s.y = right[j];
      s.z = left[j] + (right[j] - left[j]) * Math.max(0, Math.min(1, (t - w[0]) / Math.max(0.05, w[1])));
      s.w = over ? 0 : 1;
    }
    return true;
  }
  /** A line, the next one and the lights, as they stand until the next line. */
  function paint(lines, at, line, lights) {
    const W = c.width;
    const H = c.height;
    g.clearRect(0, 0, W, H);
    const back = g.createRadialGradient(W / 2, H * BASE, 10, W / 2, H * BASE, W / 2);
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
    const x0 = W / 2 - (all * k) / 2;
    left = [];
    right = [];
    g.save();
    g.translate(x0, H * BASE);
    g.scale(k, k);
    g.lineWidth = 12;
    g.strokeStyle = 'rgba(0,0,0,.75)';
    g.fillStyle = '#ffffff';
    let x = 0;
    line.forEach((w, j) => {
      g.strokeText(w[2], x, 0);
      left.push((x0 + x * k) / W);
      right.push((x0 + (x + only[j]) * k) / W);
      x += wide[j];
    });
    x = 0;
    line.forEach((w, j) => {
      g.fillText(w[2], x, 0);
      x += wide[j];
    });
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
  }
  return { update, dress, sung };
}
