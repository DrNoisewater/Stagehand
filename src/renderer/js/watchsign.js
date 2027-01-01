/**
 * 4.74: Watch, so you can't miss that it's on.
 *
 *   createWatchSign   a lit sign and a thin frame round the screen for as long as you're watching; it stays when the
 *                     buttons fade. Start playing along and it asks whether you want to be scored.
 *   watchMenu         the ways to watch, each with its picture: the highway, a real guitar, the ghost's hands
 */
import { h, icon, showMenu } from './ui.js';

const ART = new URL('../art/watch/', import.meta.url).href;
const NOTES = 8; // this many picks…
const WITHIN = 7; // …in this many seconds is playing along, not putting the guitar down

/** Counts picks while you watch. hear(t) → true once it's playing along. Pure. */
export class PlayingAlong {
  constructor() {
    this.at = [];
  }
  hear(t) {
    this.at = this.at.filter((x) => Math.abs(t - x) < WITHIN);
    this.at.push(t);
    return this.at.length >= NOTES;
  }
}

export function createWatchSign({ root, play, real }) {
  const say = h('b');
  const sub = h('span');
  const mine = h('button.btn.small.primary', { type: 'button' });
  const other = h('button.btn.small.ghost', { type: 'button' });
  const el = h('div.hw-watching', { hidden: true, role: 'status' }, h('i.hw-watching-lamp', { html: icon('eye') }), h('div.hw-watching-say', null, say, sub), mine, other);
  const S = { on: false, asking: false, asked: false, real: false };
  let along = new PlayingAlong();
  mine.onclick = () => play();
  other.onclick = () => (S.asking ? ((S.asking = false), words()) : real());
  function words() {
    el.classList.toggle('asking', S.asking);
    say.textContent = S.asking ? 'Hey, that’s you playing' : 'Watching';
    sub.textContent = S.asking ? 'None of it counts while you watch.' : 'Nothing you play is scored';
    mine.textContent = S.asking ? 'Count me in' : 'Play it myself';
    other.textContent = S.asking ? 'Just watching' : 'On a real guitar';
    other.hidden = !S.asking && !S.real;
  }
  return {
    el,
    /** on: watching now; real: this part can be seen on a real guitar. */
    paint(on, canReal) {
      if (on === S.on && canReal === S.real) return;
      if (!on || !S.on) (S.asking = S.asked = false), (along = new PlayingAlong());
      S.on = on;
      S.real = canReal;
      words();
      el.hidden = !on;
      root.classList.toggle('hw-watch-on', on);
    },
    /** A pick, a key or a drum went down while you're watching. sure: it's known to be playing. */
    heard(t, sure = false) {
      if (!S.on || S.asked || !(along.hear(t) || sure)) return;
      S.asking = S.asked = true;
      words();
    },
  };
}

/** ways: [{ pic, label, sub, onClick }] under `at`. */
export function watchMenu(at, ways) {
  const r = at.getBoundingClientRect();
  return showMenu(r.right, r.bottom + 6, ways.map((w) => ({ ...w, pic: w.pic.startsWith('<') ? w.pic : `<img src="${ART}${w.pic}" alt="" draggable="false">` })), { align: 'right' });
}
