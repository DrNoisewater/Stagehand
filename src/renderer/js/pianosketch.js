/**
 * 4.60: the picture on the piano's wait card: the part taking shape while it's being written.
 * Everything on it is the real thing, never an animation for show:
 *   grey    the band's own notes, off the song's chart (what the chords and the bass come from)
 *   blue    the singer's line, piece by piece as it's read off the recording
 *   gold and green   the finished part, right hand and left, once it's written
 * Left to right is the whole song, low to high is the pitch.
 *
 *   const s = createSketch(canvas)
 *   s.reset() · s.band([events, …], seconds) · s.sung({ from, to, midi }) · await s.finish(notes) · s.run(on)
 */
const LOW = 30;
const HIGH = 88;

export function createSketch(canvas) {
  const ctx = canvas.getContext('2d');
  const base = document.createElement('canvas'); // what's drawn for good; the moving light goes on top
  base.width = canvas.width;
  base.height = canvas.height;
  const g = base.getContext('2d');
  const W = canvas.width;
  const H = canvas.height;
  const y = (m) => H - 8 - ((Math.max(LOW, Math.min(HIGH, m)) - LOW) / (HIGH - LOW)) * (H - 16);
  let len = 1;
  let queue = []; // sung points still to draw: [x, y]
  let head = 0; // how far the picture has got
  let goal = 0;
  let raf = 0;
  let since = 0;
  let fin = null;

  function reset() {
    g.clearRect(0, 0, W, H);
    queue = [];
    head = goal = 0;
    since = raf ? performance.now() : 0;
    fin = null;
  }
  function band(lists, seconds) {
    len = Math.max(1, Number(seconds) || 0, ...lists.flat().map((e) => e.t || 0));
    lists.forEach((list, i) => {
      g.fillStyle = i ? 'rgba(120, 170, 130, 0.34)' : 'rgba(150, 160, 190, 0.22)';
      for (const e of list) for (const m of e.midis || []) g.fillRect((e.t / len) * W, y(m) - 1, Math.max(2, ((e.sus || 0.15) / len) * W), 2);
    });
  }
  function sung({ from, to, midi }) {
    goal = Math.max(goal, to);
    const n = midi.length;
    for (let i = 0; i < n; i++) if (Number.isFinite(midi[i])) queue.push([(from + ((to - from) * i) / n) * W, y(midi[i])]);
  }
  /** The finished notes wipe in from the left (about 0.7 s); nothing when the card was hardly up. */
  function finish(notes) {
    if (!raf || !since || performance.now() - since < 1200 || !notes || !notes.length) return Promise.resolve();
    return new Promise((done) => {
      fin = { at: performance.now(), x: 0, notes: [...notes].sort((a, b) => a.t - b.t), i: 0, done };
      setTimeout(done, 1200); // never keeps the song waiting (a hidden window draws nothing)
    });
  }
  function frame(now) {
    raf = requestAnimationFrame(frame);
    // the line catches up smoothly between pieces
    head += (goal - head) * 0.05;
    const x = head * W;
    g.fillStyle = '#4fdcff';
    while (queue.length && queue[0][0] <= x + 1) {
      const [px, py] = queue.shift();
      g.fillRect(px, py - 1.5, 2.5, 3);
    }
    if (fin) {
      const k = Math.min(1, (now - fin.at) / 700);
      fin.x = k * W;
      while (fin.i < fin.notes.length && (fin.notes[fin.i].t / len) * W <= fin.x) {
        const n = fin.notes[fin.i++];
        g.fillStyle = n.hand === 'L' ? '#5fe08a' : '#ffc446';
        g.fillRect((n.t / len) * W, y(n.midi) - 2, Math.max(2.5, ((n.d || 0.2) / len) * W), 4);
      }
      if (k >= 1) {
        fin.done();
        fin = null;
      }
    }
    ctx.clearRect(0, 0, W, H);
    ctx.drawImage(base, 0, 0);
    const lx = fin ? fin.x : x;
    if (lx > 1 && lx < W - 1) {
      const col = fin ? '255, 196, 70' : '79, 220, 255';
      const gr = ctx.createLinearGradient(lx - 60, 0, lx, 0);
      gr.addColorStop(0, `rgba(${col}, 0)`);
      gr.addColorStop(1, `rgba(${col}, 0.28)`);
      ctx.fillStyle = gr;
      ctx.fillRect(lx - 60, 0, 60, H);
      ctx.fillStyle = `rgba(${col}, 0.9)`;
      ctx.fillRect(lx - 1, 0, 2, H);
    }
  }
  function run(on) {
    if (on && !raf) {
      if (!since) since = performance.now();
      raf = requestAnimationFrame(frame);
    } else if (!on && raf) {
      cancelAnimationFrame(raf);
      raf = 0;
    }
  }
  return { reset, band, sung, finish, run };
}
