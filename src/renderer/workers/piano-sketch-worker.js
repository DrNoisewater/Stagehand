/** Draws the piano's wait card away from the page, so it stays smooth while the song is being read. */
import { createRenderer } from '../js/pianosketch-draw.js';

let r = null;
const early = []; // whatever arrives before the canvas

self.onmessage = (e) => {
  const m = e.data;
  if (m.type === 'canvas') {
    r = createRenderer(m.canvas, (x) => self.postMessage(x));
    early.splice(0).forEach((x) => r.message(x));
  } else if (r) r.message(m);
  else early.push(m);
};

// the app's own font, if it loads (system text until then)
try {
  const face = new FontFace('Archivo', `url(${new URL('../fonts/Archivo-Variable.ttf', import.meta.url)})`, { weight: '100 900' });
  self.fonts.add(face);
  face.load().catch(() => {});
} catch {}

self.postMessage({ type: 'ready' });
