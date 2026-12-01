/**
 * The edit screen's highway preview: your chart as it will come at you on the
 * highway, live while you edit. Frets across, time coming toward you, the
 * strings at the bottom in their colours, fret numbers on the gems, chords in
 * a frame with their name, sustains as tails, the hand's fret window lit, and
 * the spots still to check in amber. Drawn on a plain canvas (no 3D engine),
 * so it costs nothing next to the tab.
 */
const STRING = ['#ff4b55', '#ffcf3a', '#3da5ff', '#ff9a3c', '#45d07c', '#b67dff'];
const AHEAD = 2.6; // seconds of chart coming at you
const FRETS = 24;

export function createPreview(canvas) {
  const ctx = canvas.getContext('2d');
  let W = 0;
  let H = 0;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  function size() {
    const r = canvas.getBoundingClientRect();
    if (Math.round(r.width) === W && Math.round(r.height) === H) return;
    W = Math.round(r.width);
    H = Math.round(r.height);
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  }

  /** tab: the chart (buildTab), t: song seconds now, unsureAt: Set of pick times to check. */
  function draw(tab, t, { lanes = 6, unsureAt = new Set(), selT = null } = {}) {
    size();
    if (!W || !H) return;
    ctx.clearRect(0, 0, W, H);
    // the board: where the strings are (now), and the vanishing point far up
    const boardY = H - 34;
    const horizon = 18;
    const vx = W / 2;
    // the fret window: around the hand (anchors), so the frets in use are wide
    const anchor = (tab.anchors || []).filter((a) => a.t <= t + 0.05).pop() || (tab.anchors || [])[0] || { fret: 1, width: 4 };
    const lo = Math.max(0, Math.min(anchor.fret - 3, FRETS - 12));
    const hi = Math.min(FRETS, lo + 13);
    const fx = (f) => 40 + ((f - lo) / (hi - lo)) * (W - 80); // a fret's x at the board
    const depth = (dt) => 1 / (1 + Math.max(0, dt) * 0.85); // 1 at the board, smaller far away
    const project = (x, dt) => {
      const k = depth(dt);
      return { x: vx + (x - vx) * k, y: horizon + (boardY - horizon) * k, k };
    };
    // the highway: fret lanes running into the distance
    const g = ctx.createLinearGradient(0, horizon, 0, boardY);
    g.addColorStop(0, 'rgba(255,255,255,0)');
    g.addColorStop(1, 'rgba(255,255,255,0.05)');
    ctx.fillStyle = g;
    ctx.beginPath();
    const a0 = project(fx(lo), AHEAD);
    const a1 = project(fx(hi), AHEAD);
    ctx.moveTo(fx(lo), boardY);
    ctx.lineTo(fx(hi), boardY);
    ctx.lineTo(a1.x, a1.y);
    ctx.lineTo(a0.x, a0.y);
    ctx.closePath();
    ctx.fill();
    // the hand's window, lit
    const w0 = fx(Math.max(lo, anchor.fret - 1));
    const w1 = fx(Math.min(hi, anchor.fret - 1 + (anchor.width || 4)));
    const b0 = project(w0, AHEAD);
    const b1 = project(w1, AHEAD);
    const lg = ctx.createLinearGradient(0, horizon, 0, boardY);
    lg.addColorStop(0, 'rgba(255,181,71,0)');
    lg.addColorStop(1, 'rgba(255,181,71,0.13)');
    ctx.fillStyle = lg;
    ctx.beginPath();
    ctx.moveTo(w0, boardY);
    ctx.lineTo(w1, boardY);
    ctx.lineTo(b1.x, b1.y);
    ctx.lineTo(b0.x, b0.y);
    ctx.closePath();
    ctx.fill();
    for (let f = lo; f <= hi; f++) {
      const far = project(fx(f), AHEAD);
      ctx.strokeStyle = f === 0 ? 'rgba(255,255,255,.35)' : 'rgba(255,255,255,.09)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(fx(f), boardY);
      ctx.lineTo(far.x, far.y);
      ctx.stroke();
    }
    // beat lines coming toward you
    for (const b of tab.beats || []) {
      const dt = b.t - t;
      if (dt < 0 || dt > AHEAD) continue;
      const p0 = project(fx(lo), dt);
      const p1 = project(fx(hi), dt);
      ctx.strokeStyle = b.m > 0 ? 'rgba(255,255,255,.22)' : 'rgba(255,255,255,.07)';
      ctx.lineWidth = b.m > 0 ? 1.5 : 1;
      ctx.beginPath();
      ctx.moveTo(p0.x, p0.y);
      ctx.lineTo(p1.x, p1.y);
      ctx.stroke();
    }
    // the strings at the board, thin at the top as you look down at the neck
    for (let s = 0; s < lanes; s++) {
      ctx.fillStyle = STRING[s];
      ctx.globalAlpha = 0.9;
      ctx.fillRect(fx(lo), boardY + 4 + (lanes - 1 - s) * 3.2, fx(hi) - fx(lo), 1.6);
    }
    ctx.globalAlpha = 1;
    // fret numbers under the board
    ctx.font = `800 11px ${getComputedStyle(document.body).getPropertyValue('--font') || 'Archivo, sans-serif'}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let f = Math.max(1, lo); f < hi; f++) {
      ctx.fillStyle = f >= anchor.fret && f < anchor.fret + (anchor.width || 4) ? '#ffcf3a' : 'rgba(255,255,255,.4)';
      ctx.fillText(String(f), (fx(f - 1) + fx(f)) / 2, H - 9);
    }
    // what's coming: chords, then notes, far ones first
    const items = [];
    for (const n of tab.notes || []) items.push({ t: n.t, sus: n.sus || 0, strings: [{ s: n.s, f: n.f }], unsure: !!n.unsure });
    for (const c of tab.chordEvents || []) items.push({ t: c.t, sus: c.sus || 0, strings: c.strings, chord: (tab.chords[c.chord] || {}).name || '', unsure: !!c.unsure });
    items.sort((a, b) => b.t - a.t);
    const xOfFret = (f) => (f === 0 ? null : (fx(f - 1) + fx(f)) / 2);
    for (const it of items) {
      const dt = it.t - t;
      if (dt > AHEAD || dt + it.sus < -0.05) continue;
      const amber = it.unsure || unsureAt.has(it.t);
      const sel = selT !== null && Math.abs(selT - it.t) < 0.0015;
      // a chord: a frame across its frets, its name above
      if (it.strings.length > 1 && dt >= -0.05) {
        const fr = it.strings.filter((x) => x.f > 0).map((x) => x.f);
        const f0 = fr.length ? Math.min(...fr) : 1;
        const f1 = fr.length ? Math.max(...fr) : 1;
        const p0 = project(fx(f0 - 1), Math.max(0, dt));
        const p1 = project(fx(f1), Math.max(0, dt));
        const hh = 9 * lanes * p0.k;
        ctx.strokeStyle = amber ? '#ffb547' : 'rgba(255,255,255,.75)';
        ctx.lineWidth = 2 * p0.k + 0.5;
        if (amber) ctx.setLineDash([5 * p0.k + 1, 3 * p0.k + 1]);
        ctx.strokeRect(p0.x - 3, p0.y - hh, p1.x - p0.x + 6, hh + 3);
        ctx.setLineDash([]);
        if (it.chord && p0.k > 0.3) {
          ctx.fillStyle = amber ? '#ffb547' : '#fff';
          ctx.font = `800 ${Math.round(9 + 7 * p0.k)}px Archivo, sans-serif`;
          ctx.fillText(it.chord, (p0.x + p1.x) / 2, p0.y - hh - 8 * p0.k);
        }
      }
      for (const x of it.strings) {
        const cx = x.f === 0 ? null : xOfFret(x.f);
        const p = project(cx === null ? (fx(f0of(it)) + fx(f1of(it))) / 2 : cx, Math.max(0, dt));
        const lift = (x.s / Math.max(1, lanes - 1)) * 9 * lanes * 0.8 * p.k; // higher strings sit higher in a chord
        const y = p.y - (it.strings.length > 1 ? lift : 0);
        // sustain: a tail back up the highway (an open string's is the bar itself)
        if (it.sus > 0.2 && x.f > 0) {
          const e = project(cx === null ? p.x : cx, Math.max(0, dt + it.sus));
          ctx.strokeStyle = STRING[x.s];
          ctx.globalAlpha = 0.55;
          ctx.lineWidth = 6 * p.k + 1;
          ctx.beginPath();
          ctx.moveTo(p.x, y);
          ctx.lineTo(e.x, e.y - (it.strings.length > 1 ? lift * (e.k / p.k) : 0));
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        if (dt < -0.05) continue;
        // the gem: an open string is a bar across the window, a fretted note a rounded gem
        const r = 17 * p.k + 2;
        if (x.f === 0) {
          const q0 = project(fx(lo) + 6, Math.max(0, dt));
          const q1 = project(fx(hi) - 6, Math.max(0, dt));
          ctx.fillStyle = STRING[x.s];
          ctx.globalAlpha = 0.8;
          ctx.fillRect(q0.x, y - 3 * p.k - 1, q1.x - q0.x, 6 * p.k + 2);
          ctx.globalAlpha = 1;
          continue;
        }
        ctx.save();
        ctx.shadowColor = STRING[x.s];
        ctx.shadowBlur = dt < 0.08 ? 18 : 8 * p.k;
        ctx.fillStyle = STRING[x.s];
        roundRect(ctx, p.x - r, y - r * 0.72, r * 2, r * 1.44, r * 0.45);
        ctx.fill();
        ctx.restore();
        if (amber || sel) {
          ctx.strokeStyle = sel ? '#fff' : '#ffb547';
          ctx.lineWidth = sel ? 3 : 2;
          if (amber && !sel) ctx.setLineDash([4, 3]);
          roundRect(ctx, p.x - r - 3, y - r * 0.72 - 3, r * 2 + 6, r * 1.44 + 6, r * 0.5);
          ctx.stroke();
          ctx.setLineDash([]);
        }
        if (p.k > 0.32) {
          ctx.fillStyle = '#10131a';
          ctx.font = `900 ${Math.round(8 + 9 * p.k)}px Archivo, sans-serif`;
          ctx.fillText(String(x.f), p.x, y + 0.5);
        }
      }
    }
    // the now line
    ctx.fillStyle = 'rgba(255,255,255,.55)';
    ctx.fillRect(fx(lo), boardY - 1, fx(hi) - fx(lo), 2);
  }
  const f0of = (it) => Math.max(1, Math.min(...it.strings.filter((x) => x.f > 0).map((x) => x.f), 99) % 99 || 1) - 1;
  const f1of = (it) => Math.max(1, ...it.strings.map((x) => x.f));
  return { draw };
}

function roundRect(c, x, y, w, h, r) {
  c.beginPath();
  c.moveTo(x + r, y);
  c.arcTo(x + w, y, x + w, y + h, r);
  c.arcTo(x + w, y + h, x, y + h, r);
  c.arcTo(x, y + h, x, y, r);
  c.arcTo(x, y, x + w, y, r);
  c.closePath();
}
