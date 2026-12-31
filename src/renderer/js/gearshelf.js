/**
 * The gear shelf on the Tones page: it takes the lists' place while you add or swap a piece.
 *
 *   ┌ Add to Crunch ······· Done ┐   click a piece: it goes on the board and you hear it
 *   │ search                     │   swapping: every click takes the same spot, so you can try
 *   │ shelves (chips)            │   ten fuzzes; the one you had is pinned first
 *   │ photos                     │
 *   └────────────────────────────┘
 */
import { h, icon } from './ui.js';
import { GEAR_CATS, gearThumb, labSections } from './gearbench.js';
import { samePiece } from './rigedit.js';

const PEDAL_CATS = GEAR_CATS.filter((c) => !['amps', 'bassamps', 'cabs'].includes(c.id)).map((c) => c.id);

/** The shelves that make sense for the job: adding, or swapping a piece in `slot`. */
const catsFor = (slot) => (slot === 'amp' ? ['amps', 'bassamps'] : slot === 'cab' ? ['cabs'] : slot ? PEDAL_CATS : GEAR_CATS.map((c) => c.id));

export function gearShelf({ onPick, onClose }) {
  const S = { items: [], cats: [], cat: 'drive', q: '', kind: 'guitar', was: null, now: null, used: new Set() };
  const title = h('h2.gsh-title');
  const done = h('button.btn.small.primary.gsh-done', { type: 'button', title: 'Back to your tones (Esc)' });
  done.onclick = () => onClose();
  const find = h('input.input.gsh-find', { type: 'search', placeholder: 'Find gear: fuzz, echo, plexi…', 'aria-label': 'Find gear' });
  const chips = h('div.gsh-cats', { role: 'group', 'aria-label': 'Shelves' });
  const grid = h('div.gsh-grid');
  const el = h('section.gsh', { 'aria-label': 'Gear shelf', hidden: true }, h('div.gsh-head', null, title, done), find, chips, grid);
  find.oninput = () => {
    S.q = find.value.trim().toLowerCase();
    drawChips();
    drawGrid();
  };

  function drawChips() {
    chips.innerHTML = '';
    if (S.cats.length < 2) return;
    for (const c of GEAR_CATS) {
      if (!S.cats.includes(c.id)) continue;
      const on = !S.q && S.cat === c.id;
      const b = h('button.gsh-cat', { type: 'button', 'aria-pressed': String(on), title: c.hint, text: c.id === 'wacky' ? 'Lab pedals' : c.label });
      b.onclick = () => {
        S.cat = c.id;
        S.q = find.value = '';
        drawChips();
        drawGrid();
        chips.querySelector('[aria-pressed="true"]').focus({ preventScroll: true });
      };
      chips.append(b);
    }
  }

  function card(it, was) {
    const b = h(`button.gsh-card${was ? '.was' : ''}`, { type: 'button', 'data-key': it.key, title: it.name }, h('span.gsh-art', null, gearThumb(was ? S.was.key : it.key, it.slot)), h('span.gsh-name', { text: it.name }), was ? h('span.gsh-tag', { text: 'What you had' }) : '');
    b.onclick = () => onPick(it);
    return b;
  }

  function drawGrid() {
    const words = S.q.split(/\s+/).filter(Boolean);
    const bass = S.kind === 'bass';
    const mine = (it) => it.any || bass === !!it.bass;
    const found = S.items.filter((it) => S.cats.includes(it.cat) && (words.length ? words.every((w) => `${it.name} ${it.sub} ${it.key} ${GEAR_CATS.find((c) => c.id === it.cat).label}`.toLowerCase().includes(w)) : it.cat === S.cat));
    const list = [...found.filter(mine), ...found.filter((it) => !mine(it))];
    grid.innerHTML = '';
    const had = S.was && S.items.find((it) => samePiece(it, S.was));
    if (had) grid.append(card(had, true));
    for (const [head, items] of !words.length && S.cat === 'wacky' ? labSections(list) : [['', list]]) {
      if (head) grid.append(h('h4.lab-sec', { text: head }));
      for (const it of items) if (it !== had) grid.append(card(it, false));
    }
    if (!list.length) grid.append(h('p.gsh-none', { text: 'Nothing matches. The band hasn’t heard of it either.' }));
    mark();
  }

  /** Which card is the piece in the spot now, and which are on the board already. */
  function mark() {
    for (const b of grid.querySelectorAll('.gsh-card')) {
      const it = S.items.find((x) => x.key === b.dataset.key);
      const on = !!S.now && samePiece(it, S.now);
      b.classList.toggle('on', on);
      b.classList.toggle('used', !on && S.used.has(it.key));
      if (S.was) b.setAttribute('aria-pressed', String(on));
      else b.removeAttribute('aria-pressed');
    }
  }

  return {
    el,
    get open() {
      return !el.hidden;
    },
    /** o: { items, kind, heading, slot (swapping), was, cat } */
    show(o) {
      Object.assign(S, { items: o.items, kind: o.kind, cats: catsFor(o.slot), was: o.was || null, now: o.was || null, q: '' });
      S.cat = S.cats.includes(o.cat) ? o.cat : S.cats.includes(S.cat) ? S.cat : S.cats[0];
      find.value = '';
      title.textContent = o.heading;
      done.innerHTML = o.was ? `${icon('check')}<span>Done</span>` : `${icon('x')}<span>Close</span>`;
      el.hidden = false;
      drawChips();
      drawGrid();
      grid.scrollTop = 0;
    },
    /** After a change: the piece in the spot (swapping) and what's on the board. */
    update({ now = null, used = new Set(), heading } = {}) {
      S.now = now;
      S.used = used;
      if (heading) title.textContent = heading;
      mark();
    },
    hide() {
      el.hidden = true;
    },
    focus: () => find.focus({ preventScroll: true }),
  };
}
