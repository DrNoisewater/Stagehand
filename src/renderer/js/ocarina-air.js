/**
 * What's behind the ocarina and in the air around it: one quiet canvas under the hands, 30 times a second.
 * Each mood has a soft, out-of-focus place of its own, painted once; only the little things in the air move.
 */
const now = () => performance.now() / 1000;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.decoration === 'reduced';

// how many of them, for a middle-sized stage
const COUNT = { stars: 90, meadow: 36, forest: 30, sun: 30, time: 30, rain: 130, fire: 60, water: 36, shadow: 22, sand: 110, light: 46, moon: 56, wind: 36 };
// the sky, from the top down
const SKY = {
  stars: ['#050716', '#0b1130', '#1a2450'],
  moon: ['#060818', '#101735', '#232c50'],
  time: ['#070a1a', '#10193a', '#1d2444'],
  meadow: ['#101b33', '#24405a', '#5d6f63'],
  forest: ['#04100d', '#0d251c', '#1b3a28'],
  sun: ['#171c3a', '#4a3552', '#a4643f'],
  rain: ['#0b101a', '#1b2634', '#38465a'],
  fire: ['#0a0506', '#160a09', '#2a100a'],
  water: ['#0e3a4a', '#082434', '#030c18'],
  shadow: ['#08050f', '#181029', '#2b2040'],
  sand: ['#1c1830', '#553a46', '#a9734a'],
  light: ['#141328', '#33294a', '#6e5540'],
  wind: ['#0d1c36', '#264263', '#587590'],
};

/** A colour ('#rrggbb') as much see-through as you say. */
const tint = (c, a) => `rgba(${[1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16) || 0).join(',')},${a})`;

/** The place itself, painted small and soft: it's far away. */
function paintScene(bg, kind, colour, W, H) {
  const w = (bg.width = Math.max(2, Math.round(W / 3)));
  const h = (bg.height = Math.max(2, Math.round(H / 3)));
  const g = bg.getContext('2d');
  const u = h / 200; // one step, whatever the size
  let seed = 7 + kind.length * 131 + kind.charCodeAt(0);
  const R = (a = 0, b = 1) => a + (((seed = (seed * 16807) % 2147483647) - 1) / 2147483646) * (b - a);
  /** One layer, so far out of focus. */
  const soft = (blur, paint, a = 1) => {
    g.save();
    g.filter = `blur(${(blur * u).toFixed(1)}px)`;
    g.globalAlpha = a;
    paint();
    g.restore();
  };
  const light = (x, y, rx, ry, c, a) => {
    g.save();
    g.translate(x * w, y * h);
    g.scale(rx * w, ry * h);
    const r = g.createRadialGradient(0, 0, 0, 0, 0, 1);
    r.addColorStop(0, tint(c, a));
    r.addColorStop(0.45, tint(c, a * 0.45));
    r.addColorStop(1, tint(c, 0));
    g.fillStyle = r;
    g.fillRect(-1, -1, 2, 2);
    g.restore();
  };
  const disc = (x, y, r, c) => {
    g.fillStyle = c;
    g.beginPath();
    g.arc(x, y, Math.max(0.3, r), 0, 6.3);
    g.fill();
  };
  const shape = (c, pts) => {
    g.fillStyle = c;
    g.beginPath();
    pts.forEach(([x, y], i) => (i ? g.lineTo(x * w, y * h) : g.moveTo(x * w, y * h)));
    g.closePath();
    g.fill();
  };
  /** A line of hills across the bottom: rough is how jagged. */
  const hills = (y, tall, c, rough = 0) => {
    const a = R(0, 6);
    const b = R(0, 6);
    const pts = [[-0.1, 1.1]];
    for (let i = 0; i <= 60; i++) {
      const x = -0.1 + i * 0.02;
      pts.push([x, y - tall * (0.55 * Math.sin(x * 5.2 + a) + 0.3 * Math.sin(x * 11.7 + b)) + R(-rough, rough)]);
    }
    pts.push([1.1, 1.1]);
    shape(c, pts);
  };
  const specks = (n, y0, y1, c, r0, r1) => {
    for (let i = 0; i < n; i++) disc(R() * w, R(y0, y1) * h, R(r0, r1) * u, c);
  };
  /** Trunks, mostly off to the sides. */
  const trunks = (n, c, thick) => {
    for (let i = 0; i < n; i++) {
      const side = i % 2 ? 1 : -1;
      const x = 0.5 + side * R(0.2, 0.55);
      const t = R(thick * 0.6, thick * 1.4);
      const lean = R(-0.02, 0.02);
      shape(c, [[x - t + lean, -0.1], [x + t * 0.8 + lean, -0.1], [x + t, 0.86], [x + t * 2.2, 1.1], [x - t * 2.2, 1.1], [x - t, 0.86]]);
    }
  };
  const branch = (x, y, angle, len, thick) => {
    const x2 = x + Math.cos(angle) * len;
    const y2 = y + Math.sin(angle) * len;
    g.lineWidth = thick;
    g.beginPath();
    g.moveTo(x, y);
    g.quadraticCurveTo((x + x2) / 2 + R(-0.2, 0.2) * len, (y + y2) / 2, x2, y2);
    g.stroke();
    if (thick > 1.3 * u) for (const s of [-1, 1]) branch(x2, y2, angle + s * R(0.25, 0.8), len * R(0.62, 0.8), thick * 0.6);
  };

  const sky = g.createLinearGradient(0, 0, 0, h);
  SKY[kind].forEach((c, i) => sky.addColorStop([0, 0.52, 1][i], c));
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  // the song's own colour, low down behind it all
  light(0.5, 0.78, 0.75, 0.42, colour, 0.16);

  if (kind === 'stars' || kind === 'moon' || kind === 'time') {
    soft(10, () => {
      for (let i = 0; i < 26; i++) {
        const x = R(-0.05, 1.05);
        light(x, 0.62 - x * 0.5 + R(-0.08, 0.08), R(0.05, 0.14), R(0.04, 0.12), i % 3 ? colour : '#8f9cff', R(0.04, 0.11));
      }
    });
    soft(0.5, () => specks(150, 0, 0.7, 'rgba(225,232,255,0.55)', 0.25, 0.7));
    soft(1.6, () => specks(26, 0, 0.6, 'rgba(235,240,255,0.7)', 0.8, 1.5));
    if (kind === 'moon') {
      light(0.84, 0.24, 0.24, 0.44, '#b9c6ff', 0.3);
      soft(2.2, () => {
        disc(0.84 * w, 0.24 * h, 17 * u, '#d9d8c6');
        for (let i = 0; i < 7; i++) disc(0.84 * w + R(-10, 10) * u, 0.24 * h + R(-10, 10) * u, R(2, 5) * u, 'rgba(130,135,140,0.28)');
      });
    }
    light(0.5, 0.84, 0.62, 0.16, colour, 0.28);
    soft(5, () => hills(0.82, 0.06, '#0d1430'));
    soft(2.5, () => hills(0.93, 0.055, '#060a19', 0.004));
    if (kind === 'time') {
      // old standing stones and a broken arch
      soft(3.5, () => {
        for (const [x, t, top] of [[0.07, 0.028, 0.44], [0.16, 0.022, 0.58], [0.85, 0.022, 0.6], [0.93, 0.03, 0.4]]) shape('#070b1b', [[x - t, 1], [x - t * 0.8, top + 0.02], [x, top - 0.02], [x + t * 0.9, top + 0.03], [x + t, 1]]);
        g.strokeStyle = '#080d1f';
        g.lineWidth = 7 * u;
        g.beginPath();
        g.arc(0.115 * w, 0.54 * h, 0.05 * w, Math.PI, Math.PI * 1.8);
        g.stroke();
      });
    }
  } else if (kind === 'meadow') {
    light(0.18, 0.5, 0.45, 0.3, '#ffdca0', 0.3);
    soft(7, () => hills(0.62, 0.05, '#2c4a52'));
    soft(5, () => hills(0.73, 0.06, '#1f3a31'));
    soft(7, () => {
      for (let i = 0; i < 12; i++) disc((i % 2 ? R(0, 0.24) : R(0.76, 1)) * w, R(0.55, 0.68) * h, R(8, 17) * u, '#162c25');
    });
    soft(3.5, () => hills(0.85, 0.045, '#14291c'));
    soft(3, () => {
      for (let i = 0; i < 90; i++) disc(R() * w, R(0.86, 1) * h, R(0.8, 2.6) * u, ['rgba(255,226,150,0.5)', 'rgba(240,240,255,0.4)', 'rgba(230,150,140,0.45)', tint(colour, 0.4)][i % 4]);
    });
    soft(1.5, () => {
      g.strokeStyle = '#0a170f';
      for (let i = 0; i < 150; i++) {
        const x = R() * w;
        const tall = R(8, 26) * u * (0.4 + Math.abs(x / w - 0.5) * 1.6);
        g.lineWidth = R(0.8, 1.8) * u;
        g.beginPath();
        g.moveTo(x, h);
        g.quadraticCurveTo(x, h - tall * 0.7, x + R(-9, 9) * u, h - tall);
        g.stroke();
      }
    });
  } else if (kind === 'forest') {
    light(0.62, 0.2, 0.5, 0.6, '#b9e6a0', 0.24);
    soft(9, () => trunks(18, '#12291f', 0.012), 0.9);
    soft(8, () => {
      for (let i = 0; i < 70; i++) disc(R() * w, R(-0.05, 0.4) * h, R(4, 12) * u, i % 3 ? 'rgba(58,104,62,0.4)' : 'rgba(150,196,110,0.22)');
    });
    soft(9, () => {
      for (const [x, t, a] of [[0.52, 0.035, 0.11], [0.66, 0.07, 0.09], [0.84, 0.03, 0.12], [0.3, 0.022, 0.06]]) shape(`rgba(208,255,170,${a})`, [[x, -0.1], [x + t, -0.1], [x - 0.22 + t * 2.4, 1.1], [x - 0.22, 1.1]]);
    });
    soft(4, () => trunks(8, '#081710', 0.02));
    soft(6, () => hills(0.9, 0.035, '#0b1d12'));
    soft(3, () => {
      hills(0.97, 0.025, '#040d08', 0.008);
      for (let i = 0; i < 110; i++) {
        const x = R();
        disc(x * w, (R(-0.04, 0.06) + Math.abs(x - 0.5) ** 2 * R(0, 0.5)) * h, R(3, 10) * u, '#030b08');
      }
    });
  } else if (kind === 'sun') {
    light(0.8, 0.56, 0.55, 0.55, '#ffc46b', 0.55);
    soft(6, () => disc(0.8 * w, 0.54 * h, 14 * u, '#ffdc9a'), 0.9);
    soft(8, () => {
      for (let i = 0; i < 9; i++) {
        const a = 1.5 + i * 0.22 + R(-0.05, 0.05);
        shape('rgba(255,206,130,0.07)', [[0.8, 0.54], [0.8 + Math.cos(a) * 1.3, 0.54 + Math.sin(a) * 2.4 * (i % 2 ? 1 : -1)], [0.8 + Math.cos(a + 0.09) * 1.3, 0.54 + Math.sin(a + 0.09) * 2.4 * (i % 2 ? 1 : -1)]]);
      }
    });
    soft(5, () => {
      for (let i = 0; i < 9; i++) light(R(), R(0.12, 0.45), R(0.12, 0.28), R(0.012, 0.035), '#f0a074', R(0.2, 0.4));
    });
    soft(5, () => hills(0.64, 0.07, '#6b4152'));
    soft(3.5, () => hills(0.76, 0.06, '#40293f'));
    soft(2.5, () => hills(0.89, 0.05, '#1d1526', 0.004));
  } else if (kind === 'rain') {
    soft(11, () => {
      for (let i = 0; i < 46; i++) disc(R() * w, R(-0.05, 0.36) * h, R(12, 32) * u, i % 3 ? 'rgba(12,18,30,0.5)' : 'rgba(120,140,170,0.16)');
    });
    light(0.24, 0.56, 0.4, 0.2, '#a9c4e6', 0.22);
    soft(6, () => hills(0.66, 0.05, '#1c2838'));
    soft(3.5, () => {
      hills(0.78, 0.03, '#111a26', 0.012);
      for (let i = 0; i < 34; i++) {
        const x = i % 2 ? R(0, 0.25) : R(0.75, 1);
        const top = R(0.56, 0.72);
        shape('#0e1621', [[x - 0.016, 0.82], [x, top], [x + 0.016, 0.82]]);
      }
    });
    soft(3, () => {
      g.fillStyle = '#0a111b';
      g.fillRect(0, 0.82 * h, w, h);
      for (let i = 0; i < 60; i++) light(R(), R(0.84, 0.98), R(0.02, 0.09), R(0.003, 0.01), '#9bb6d8', R(0.08, 0.28));
    });
  } else if (kind === 'fire') {
    light(0.5, 1.02, 0.6, 0.6, '#ff7a2a', 0.42);
    light(0.08, 0.86, 0.26, 0.4, '#ff9a3d', 0.4);
    light(0.93, 0.8, 0.22, 0.38, '#ff6a24', 0.36);
    soft(9, () => {
      for (let i = 0; i < 60; i++) disc(R() * w, R(0, 1) * h, R(6, 22) * u, i % 3 ? 'rgba(10,4,4,0.3)' : 'rgba(150,62,28,0.14)');
    });
    // the mouth of the cave, rock all round
    const rock = (c, k) => {
      for (const s of [0, 1]) {
        const pts = [[s ? 1.1 : -0.1, -0.1]];
        for (let i = 0; i <= 10; i++) {
          const y = i / 10;
          const x = k * (0.7 + 0.9 * (y - 0.45) ** 2) + R(-0.025, 0.025);
          pts.push([s ? 1 - x : x, y]);
        }
        pts.push([s ? 1.1 : -0.1, 1.1]);
        shape(c, pts);
      }
      const roof = [[-0.1, -0.1]];
      for (let i = 0; i <= 24; i++) roof.push([i / 24, k * (i % 2 ? R(0.6, 2.2) : R(0.2, 0.8))]);
      roof.push([1.1, -0.1]);
      shape(c, roof);
    };
    soft(6, () => rock('#1c0b08', 0.14));
    soft(3, () => rock('#080303', 0.075));
    soft(4, () => hills(0.95, 0.03, '#0b0403', 0.01));
    soft(7, () => {
      for (const x of [0.11, 0.9]) for (let i = 0; i < 9; i++) disc((x + R(-0.025, 0.025)) * w, R(0.82, 0.93) * h, R(3, 7) * u, i % 2 ? 'rgba(255,150,50,0.6)' : 'rgba(255,205,110,0.45)');
    });
  } else if (kind === 'water') {
    light(0.42, -0.05, 0.6, 0.6, '#9ff0ff', 0.36);
    soft(8, () => {
      for (let i = 0; i < 8; i++) {
        const x = R(0.05, 0.85);
        const t = R(0.015, 0.06);
        shape(`rgba(170,240,255,${R(0.05, 0.11)})`, [[x, -0.1], [x + t, -0.1], [x + 0.16 + t * 2, R(0.6, 1)], [x + 0.16, R(0.6, 1)]]);
      }
    });
    soft(6, () => hills(0.86, 0.07, '#082431', 0.012));
    soft(3.5, () => {
      hills(0.95, 0.05, '#03101a', 0.01);
      g.strokeStyle = '#041620';
      for (let i = 0; i < 34; i++) {
        const x = (i % 2 ? R(0, 0.2) : R(0.8, 1)) * w;
        const top = R(0.5, 0.86) * h;
        g.lineWidth = R(2, 5) * u;
        g.beginPath();
        g.moveTo(x, h);
        g.bezierCurveTo(x - 14 * u, (h + top) / 2 + 12 * u, x + 14 * u, (h + top) / 2 - 12 * u, x + R(-8, 8) * u, top);
        g.stroke();
      }
    });
  } else if (kind === 'shadow') {
    light(0.5, 0.56, 0.45, 0.4, colour, 0.22);
    soft(9, () => {
      for (let i = 0; i < 40; i++) light(R(), R(0.55, 0.95), R(0.08, 0.2), R(0.03, 0.09), i % 2 ? '#8a74b8' : colour, R(0.06, 0.14));
    });
    g.lineCap = 'round';
    soft(5, () => {
      g.strokeStyle = '#1a1230';
      for (const x of [0.2, 0.31, 0.72, 0.8]) branch(x * w, h * 0.95, -Math.PI / 2 + R(-0.15, 0.15), R(30, 42) * u, 5 * u);
    });
    soft(2.5, () => {
      g.strokeStyle = '#070410';
      branch(0.07 * w, h * 1.02, -Math.PI / 2 + 0.12, 62 * u, 11 * u);
      branch(0.94 * w, h * 1.02, -Math.PI / 2 - 0.16, 55 * u, 9 * u);
    });
    soft(5, () => hills(0.93, 0.035, '#080511'));
  } else if (kind === 'sand') {
    light(0.2, 0.55, 0.5, 0.45, '#ffca80', 0.45);
    soft(5, () => disc(0.2 * w, 0.52 * h, 12 * u, '#ffdfa8'), 0.85);
    const dune = (y, a, b, tall) => {
      const fill = g.createLinearGradient(0, (y - tall) * h, 0, h);
      fill.addColorStop(0, a);
      fill.addColorStop(0.45, b);
      hills(y, tall, fill);
    };
    soft(6, () => dune(0.66, '#8a5c4a', '#5a3a3e', 0.045));
    soft(4, () => dune(0.77, '#7a4d38', '#38232a', 0.065));
    soft(3, () => dune(0.91, '#4c2e24', '#170e14', 0.06));
  } else if (kind === 'light') {
    light(0.5, 0.3, 0.6, 0.6, '#ffe6a8', 0.2);
    soft(8, () => {
      // tall windows with the day coming through
      for (const x of [0.08, 0.24, 0.76, 0.92]) {
        const t = 0.034;
        g.fillStyle = 'rgba(255,228,170,0.34)';
        g.beginPath();
        g.moveTo((x - t) * w, 0.8 * h);
        g.lineTo((x - t) * w, 0.26 * h);
        g.arc(x * w, 0.26 * h, t * w, Math.PI, 0);
        g.lineTo((x + t) * w, 0.8 * h);
        g.fill();
        shape('rgba(255,224,160,0.07)', [[x - t, 0.3], [x + t, 0.3], [x + (0.5 - x) * 0.55 + t * 2, 1.05], [x + (0.5 - x) * 0.55 - t * 2, 1.05]]);
      }
    });
    soft(4.5, () => {
      for (const x of [0.005, 0.16, 0.84, 0.995]) {
        shape('#1b1428', [[x - 0.024, -0.1], [x + 0.024, -0.1], [x + 0.024, 0.82], [x + 0.038, 0.85], [x + 0.038, 1.1], [x - 0.038, 1.1], [x - 0.038, 0.85], [x - 0.024, 0.82]]);
      }
      g.fillStyle = '#18111f';
      g.fillRect(0, 0.87 * h, w, h);
    });
    soft(6, () => light(0.5, 0.9, 0.4, 0.06, '#ffd692', 0.34));
  } else if (kind === 'wind') {
    light(0.76, 0.2, 0.5, 0.4, '#dff2ff', 0.24);
    soft(6, () => {
      for (let i = 0; i < 44; i++) {
        const y = R(0.04, 0.58);
        light(R(-0.1, 1.1), y, R(0.08, 0.28), R(0.008, 0.035), '#cfe6f7', R(0.08, 0.24));
      }
    });
    const peaks = (y, tall, c) => {
      const pts = [[-0.1, 1.1]];
      for (let i = 0; i <= 14; i++) {
        const x = -0.1 + (i * 1.2) / 14;
        pts.push([x, y - (i % 2 ? tall * R(0.5, 1.3) : -tall * R(0, 0.3)) * (0.35 + Math.abs(x - 0.5) * 1.5)]);
      }
      pts.push([1.1, 1.1]);
      shape(c, pts);
    };
    soft(5, () => peaks(0.72, 0.17, '#3b5878'));
    soft(3.5, () => peaks(0.84, 0.13, '#213650'));
    soft(2.5, () => hills(0.94, 0.045, '#0e1a2a', 0.004));
  }

  // keep the middle quiet, and dark where the words go
  light(0.5, 0.48, 0.42, 0.42, '#070a16', 0.3);
  light(0.02, 0, 0.55, 0.42, '#03050d', 0.72);
  light(0.5, 1.04, 0.42, 0.26, '#03050d', 0.6);
  const edge = g.createRadialGradient(w / 2, h / 2, h * 0.45, w / 2, h / 2, Math.hypot(w, h) * 0.6);
  edge.addColorStop(0, 'rgba(2,3,9,0)');
  edge.addColorStop(1, 'rgba(2,3,9,0.6)');
  g.fillStyle = edge;
  g.fillRect(0, 0, w, h);
}

/** The light that plays on things under water: a net of bright lines that can drift. */
function caustics(c, W, H) {
  const w = (c.width = Math.max(2, Math.round(W / 3) + 80));
  const h = (c.height = Math.max(2, Math.round(H / 6)));
  const g = c.getContext('2d');
  g.filter = 'blur(2px)';
  g.strokeStyle = '#bff6ff';
  for (let i = 0; i < 11; i++) {
    const k = i / 11;
    g.lineWidth = 1 + k * 3;
    g.globalAlpha = 0.5 * (1 - k);
    g.beginPath();
    for (let x = 0; x <= w; x += 6) {
      const y = k * h * 0.9 + Math.sin(x / (14 + i * 2) + i * 1.9) * (3 + k * 7) + Math.sin(x / 9 - i) * 3;
      if (x) g.lineTo(x, y);
      else g.moveTo(x, y);
    }
    g.stroke();
  }
}

/** One speck of light out of focus, kept to be drawn again and again. */
const sprites = new Map();
function bokeh(colour, far) {
  const key = colour + far;
  let c = sprites.get(key);
  if (c) return c;
  c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  // near: a bright point with a haze; far off: a flat round disc, a little brighter at its rim
  for (const [at, a] of far ? [[0, 0.5], [0.6, 0.55], [0.78, 0.68], [1, 0]] : [[0, 1], [0.22, 0.85], [0.45, 0.22], [1, 0]]) r.addColorStop(at, tint(colour, a));
  g.fillStyle = r;
  g.fillRect(0, 0, 64, 64);
  sprites.set(key, c);
  return c;
}

/** What's behind and around the ocarina. */
export function createAir(canvas) {
  const g = canvas.getContext('2d');
  const bg = document.createElement('canvas');
  const net = document.createElement('canvas');
  let kind = 'stars';
  let colour = '#5cc8ff';
  let base = ['stars', '#5cc8ff'];
  let until = 0;
  let parts = [];
  let timer = 0;
  let lively = 0;
  let flash = 0;
  let painted = '';
  let W = 0;
  let H = 0;
  const R = (a, b) => a + Math.random() * (b - a);
  // s: how near it is (most are far off)
  const make = () => ({ x: R(0, 1), y: R(0, 1), s: R(0.55, 1) ** 3, p: R(0, 6.3), v: R(0.5, 1.5) });
  const seed = () => {
    const n = Math.round(COUNT[kind] * Math.min(1.8, Math.max(0.6, (W * H) / 500000)));
    parts = Array.from({ length: n || COUNT[kind] }, make);
  };
  /** A speck r across: the big ones are the ones out of focus. */
  const speck = (x, y, r, fill, a) => {
    const far = r > 7;
    g.globalAlpha = Math.max(0, Math.min(1, a));
    g.drawImage(bokeh(fill, far), x - r, y - r, r * 2, r * 2);
  };
  /** Size and strength by depth: a few big faint ones close to the eye, lots of small ones far off. */
  const mote = (q, x, y, fill, a, small = 4) => {
    if (q.s > 0.7) speck(x, y, small * 2 + (q.s - 0.7) * small * 14, fill, a * 0.34);
    else speck(x, y, small * (0.7 + q.s * 1.6), fill, a);
  };
  function draw(t, dt) {
    if (canvas.clientWidth !== W || canvas.clientHeight !== H) {
      W = canvas.width = canvas.clientWidth;
      H = canvas.height = canvas.clientHeight;
      painted = '';
      seed();
    }
    if (!W || !H) return;
    if (until && t > until) {
      until = 0;
      set(...base);
    }
    if (painted !== kind + colour) {
      painted = kind + colour;
      paintScene(bg, kind, colour, W, H);
      if (kind === 'water') caustics(net, W, H);
    }
    g.globalAlpha = 1;
    g.drawImage(bg, 0, 0, W, H);
    const still = calm();
    const boost = 1 + lively * 1.6;
    const move = still ? 0 : dt * boost;
    const T = still ? 0 : t;
    lively = Math.max(0, lively - dt / 3);
    // well played: the place warms up for a moment
    if (lively > 0.02) speck(W / 2, H * 0.8, W * 0.45, colour, lively * 0.14);
    if (kind === 'water') {
      g.globalAlpha = 0.16;
      g.drawImage(net, -120 + Math.sin(T * 0.25) * 90, 0, net.width * 3, net.height * 3);
      g.globalAlpha = 0.09;
      g.drawImage(net, -120 - Math.sin(T * 0.19) * 100, H * 0.05, net.width * 3, net.height * 3);
    }
    if (kind === 'time') {
      g.strokeStyle = colour;
      for (let i = 0; i < 4; i++) {
        const k = (i / 4 + T * 0.035 * boost) % 1;
        g.beginPath();
        g.ellipse(W / 2, H / 2, k * W * 0.6, k * H * 0.6, 0, 0, 6.3);
        // wide and faint twice over, so it has no edge
        for (const [wide, a] of [[22, 0.05], [8, 0.08]]) {
          g.lineWidth = wide;
          g.globalAlpha = (1 - k) * Math.min(1, k * 4) * (a + lively * 0.08);
          g.stroke();
        }
      }
    }
    for (const q of parts) {
      const x = q.x * W;
      const y = q.y * H;
      const tw = 0.5 + 0.5 * Math.sin(T * q.v * 2 + q.p);
      if (kind === 'stars' || kind === 'moon' || kind === 'time') {
        q.x = (q.x + move * 0.004 * q.s) % 1;
        mote(q, x, y, q.p > 4.6 ? '#ffe9c4' : '#dfe8ff', (0.2 + 0.6 * tw) * (1 - q.y * 0.6) + lively * 0.2, 2.6);
      } else if (kind === 'meadow' || kind === 'light') {
        q.y = (q.y - move * 0.018 * q.v + 1) % 1;
        q.x = (q.x + Math.sin(T * 0.6 + q.p) * move * 0.02 + 1) % 1;
        mote(q, x, y, kind === 'meadow' ? '#f6e58d' : colour, 0.2 + 0.45 * tw, 4.2);
      } else if (kind === 'forest' || kind === 'sun') {
        q.x = (q.x + Math.sin(T * q.v * 0.7 + q.p) * move * 0.03 + 1) % 1;
        q.y = (q.y + Math.cos(T * q.v * 0.5 + q.p) * move * 0.025 + 1) % 1;
        mote(q, x, y, kind === 'forest' ? '#c9ff7a' : colour, tw * tw * 0.8, 4.2);
      } else if (kind === 'rain') {
        q.y = (q.y + move * 0.9 * q.v) % 1;
        const near = q.s > 0.7;
        g.globalAlpha = near ? 0.1 : 0.14 + q.s * 0.25;
        g.strokeStyle = '#a9c8ee';
        g.lineWidth = near ? 3.5 : 1.1;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x, y);
        g.lineTo(x - 3 - q.s * 3, y + 26 * q.s + 8);
        g.stroke();
      } else if (kind === 'fire') {
        q.y -= move * 0.11 * q.v;
        q.x += Math.sin(T * 2 + q.p) * move * 0.015;
        if (q.y < 0) Object.assign(q, make(), { y: 1 });
        mote(q, x, y, tw > 0.5 ? '#ffb347' : '#ff5a36', q.y * q.y * 0.95, 3.6);
      } else if (kind === 'water') {
        q.y -= move * 0.05 * q.v;
        if (q.y < 0) Object.assign(q, make(), { y: 1 });
        mote(q, x + Math.sin(T + q.p) * 6, y, '#9fe8ff', 0.18 + 0.3 * tw, 3.4);
      } else if (kind === 'shadow') {
        q.x = (q.x + move * 0.012 * q.v) % 1.2;
        speck(x, H * (0.45 + q.y * 0.55), 40 + q.s * 110, colour, 0.07 + 0.07 * tw + lively * 0.06);
      } else if (kind === 'sand') {
        q.x = (q.x + move * 0.22 * q.v) % 1;
        q.y = (q.y + Math.sin(T * 2 + q.p) * move * 0.02 + 1) % 1;
        mote(q, x, y, '#f0cc92', 0.2 + 0.35 * q.s, 2.2);
      } else if (kind === 'wind') {
        q.x = (q.x + move * 0.35 * q.v) % 1;
        g.globalAlpha = (0.04 + 0.1 * tw) * (q.s > 0.7 ? 0.6 : 1);
        g.strokeStyle = '#d6f4ff';
        g.lineWidth = q.s > 0.7 ? 5 : 1.6;
        g.lineCap = 'round';
        g.beginPath();
        g.moveTo(x, y);
        g.quadraticCurveTo(x + 40, y - 8 * q.s, x + 70 + q.s * 80, y);
        g.stroke();
      }
    }
    // lightning, rarely and softly
    if (kind === 'rain' && !still) {
      if (Math.random() < dt / (lively ? 2 : 11)) flash = 1;
      if (flash > 0) {
        g.globalAlpha = flash * 0.13;
        g.fillStyle = '#dbe8ff';
        g.fillRect(0, 0, W, H);
        flash = Math.max(0, flash - dt * 3);
      }
    }
    g.globalAlpha = 1;
  }
  function set(k, c) {
    kind = COUNT[k] ? k : 'stars';
    colour = c;
    canvas.dataset.mood = kind;
    if (W) seed();
  }
  return {
    /** secs: only for a while, then back to what it was. */
    mood(k, c, secs = 0) {
      if (secs) until = now() + secs;
      else {
        base = [k, c];
        until = 0;
      }
      set(k, c);
    },
    cheer: () => (lively = calm() ? 0.3 : 1.4),
    nudge: () => (lively = Math.min(0.5, lively + 0.2)),
    start() {
      if (!timer) timer = setInterval(() => !document.hidden && draw(now(), 1 / 30), 33);
    },
    stop() {
      clearInterval(timer);
      timer = 0;
    },
  };
}
