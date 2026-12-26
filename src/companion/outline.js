/**
 * The dark edge round a word, so it reads on anything behind it. A browser draws one itself; the Quest app can't
 * (its strokeText draws nothing), so there the word is drawn dark a few times round about. For labels drawn once:
 * the words of a song change all the time, and that would be too much work.
 */
let can = null; // does strokeText draw anything here?
function tries() {
  const c = document.createElement('canvas');
  c.width = c.height = 24;
  const g = c.getContext('2d');
  g.font = '800 20px sans-serif';
  g.lineWidth = 6;
  g.strokeText('0', 6, 20);
  return g.getImageData(0, 0, 24, 24).data.some((v) => v > 0);
}

/** In place of g.strokeText(text, x, y, wide): the same colour (strokeStyle) and width (lineWidth). */
export function outline(g, text, x, y, wide) {
  if (can === null) {
    try {
      can = tries();
    } catch (_) {
      can = false;
    }
  }
  if (can) return void (wide ? g.strokeText(text, x, y, wide) : g.strokeText(text, x, y));
  const was = g.fillStyle;
  const r = g.lineWidth / 2;
  g.fillStyle = g.strokeStyle;
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    if (wide) g.fillText(text, x + Math.cos(a) * r, y + Math.sin(a) * r, wide);
    else g.fillText(text, x + Math.cos(a) * r, y + Math.sin(a) * r);
  }
  g.fillStyle = was;
}
