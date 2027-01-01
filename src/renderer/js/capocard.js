/**
 * 4.74: the capo on the play screen (the rules and the pictures are in capo.js).
 *
 *   the card    where the capo goes, before a song starts. The song waits for it: “It’s on”, Space, or the count
 *               running out starts it. Nothing is said when it's already on from the song before; it says to take it
 *               off when the next one is played without.
 *   the chip    “Capo 2” in the top bar: how frets are counted, the chord boxes, the wait.
 *   the shapes  beside the road by the capo: this chord and the next one as chord boxes.
 *
 *   want() → { id, capo, kind } for the song as you play it now, or null when a capo is none of its business
 *   here() → the capo of the part on screen (0: none), watched or played
 */
import { h, esc, showMenu } from './ui.js';
import { ordinal } from './songbadges.js';
import { COUNTS, capoPicture, chordPicture } from './capo.js';

const WAIT = 12000; // ms to put it on
const WAIT_SEEN = 4000; // the card was up already, over a song being split
const ALONG = 6000; // it stays this long when the song goes ahead without waiting

export const CAPO_ICON = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><path d="M3 7h18M3 12h18M3 17h18" opacity=".45" stroke-width="1.5"/><rect x="9.5" y="3" width="5" height="18" rx="2.5" fill="currentColor" stroke="none"/></svg>';

/** The chords of a song near its capo, in order, each once until it changes: [{ t, i }] (i: its chord). */
export function shapeRun(tab, targets, anchorAt) {
  const C = tab.chords || [];
  const all = [];
  const add = (t, i) => C[i] && (C[i].frets || []).filter((f) => f >= 0).length > 1 && all.push({ t, i, near: !!anchorAt(t).near, key: C[i].frets.join() });
  for (const x of targets || []) if (x.kind === 'chord' && x.chord !== undefined) add(x.t, x.chord);
  for (const s of tab.handShapes || []) add(s.start, s.chord);
  all.sort((a, b) => a.t - b.t);
  return all.filter((x, n) => !n || x.key !== all[n - 1].key || x.near !== all[n - 1].near);
}

export function createCapoCard({ stage, prefs, setPref, want, here, recount }) {
  const on = { guitar: 0, bass: 0 }; // where the capo is now, as far as we know
  const S = { key: '', upAt: 0, left: 0, held: false, wait: false, timer: 0, at: 0, shown: -2 };
  const el = h('div.hw-capo', { hidden: true, role: 'status' });
  const chip = h('button.hw-chip.hw-capo-chip', { type: 'button', hidden: true, 'aria-haspopup': 'menu' });
  const shapes = h('div.hw-shapes', { hidden: true, 'aria-hidden': 'true' });

  const due = () => {
    const w = want();
    return w && w.capo !== on[w.kind] ? w : null;
  };
  function words(w) {
    const was = on[w.kind];
    if (!w.capo) return ['Take the capo off', 'This one’s played without it.', 'It’s off'];
    const line = prefs.capoCount === 'off' ? 'Fret numbers are the guitar’s own.' : prefs.capoCount === 'all' ? 'Every fret is counted from it.' : 'Close to it, chords read like the shapes you know.';
    return [`${was > 0 ? 'Move the capo to' : 'Capo on'} the ${ordinal(w.capo)} fret`, line, 'It’s on'];
  }
  function paint(w) {
    const [title, line, ok] = words(w);
    const pic = h('div.hw-capo-pic', { html: capoPicture(w.capo || Math.max(1, on[w.kind]), w.kind === 'bass' ? 4 : 6, { off: !w.capo, lowTop: prefs.lowTop !== false }) });
    const go = h('button.btn.primary.hw-capo-go', { type: 'button' }, h('span', { text: ok }), h('i'));
    go.onclick = () => settle();
    const hold = h('button.btn.ghost.hw-capo-hold', { type: 'button', text: 'Hold on', hidden: true });
    hold.onclick = () => {
      S.wait = true;
      tick();
    };
    el.replaceChildren(pic, h('div.hw-capo-say', null, h('b', { text: title }), h('span', { text: line }), h('div.hw-capo-acts', null, go, hold)));
  }
  function look() {
    const w = due();
    paintChip();
    if (!w) return hide();
    const key = `${w.id}|${w.kind}|${w.capo}|${prefs.capoCount || ''}`;
    if (key !== S.key || el.hidden) {
      if (key !== S.key) S.upAt = performance.now();
      S.key = key;
      paint(w);
      el.hidden = false;
    }
    if (!S.timer) {
      S.at = performance.now();
      S.timer = setInterval(tick, 100);
    }
    tick();
  }
  function hide() {
    clearInterval(S.timer);
    S.timer = 0;
    el.hidden = true;
    S.key = '';
    S.wait = false;
    if (S.held) {
      // (it turned out not to need one: its notes were still being read when it wanted to start)
      S.held = false;
      begin();
    }
  }
  function begin() {
    const i = stage.loadInfo ? stage.loadInfo() : null;
    if (stage.engine.playing || (i && (i.phase !== 'ready' || i.waiting))) return;
    stage.engine.play();
  }
  /** It's where it should be: on with the song. */
  function settle() {
    const w = want();
    if (w) on[w.kind] = w.capo;
    look();
  }
  function tick() {
    const now = performance.now();
    const dt = now - S.at;
    S.at = now;
    const w = due();
    if (!w) return hide();
    const playing = stage.engine.playing;
    const busy = !!document.querySelector('.modal-backdrop, .menu[role="menu"]'); // tuning first, say
    if (playing) {
      // pressed play yourself while it waited: you know. It went ahead by itself: a few seconds to see it
      if (S.held || now - S.upAt > ALONG) {
        S.held = false;
        return settle();
      }
    } else if (S.held && !S.wait && !busy && (S.left -= dt) <= 0) return settle();
    const counting = S.held && !S.wait && !playing;
    el.classList.toggle('counting', counting);
    const hold = el.querySelector('.hw-capo-hold');
    if (hold && hold.hidden === counting) hold.hidden = !counting;
    if (counting) el.style.setProperty('--left', String(Math.max(0, Math.min(1, S.left / S.whole))));
  }
  /** The song is about to start by itself: does it wait for the capo? */
  function holds() {
    if (!due() || prefs.capoWait === false) return false;
    look();
    S.held = true;
    S.left = S.whole = performance.now() - S.upAt > WAIT_SEEN ? WAIT_SEEN : WAIT;
    return true;
  }

  // ----------------------------------------------------------------- chip --
  function paintChip() {
    const n = here();
    if (chip.hidden === n > 0) chip.hidden = !n;
    if (n && chip.dataset.n !== String(n)) {
      chip.dataset.n = String(n);
      chip.innerHTML = `${CAPO_ICON}<span>Capo ${n}</span>`;
      chip.title = `Capo on the ${ordinal(n)} fret. How its frets and chords are shown`;
    }
  }
  chip.onclick = () => {
    const r = chip.getBoundingClientRect();
    const how = () => prefs.capoCount || 'near';
    showMenu(r.left, r.bottom + 6, [
      { label: 'Count frets from the capo', heading: true },
      ...COUNTS.map(([id, label, sub]) => ({ label, sub, hint: () => (how() === id ? '✓' : ''), keep: true, onClick: () => (setPref('capoCount', id), recount(), look()) })),
      '-',
      { label: 'Chord boxes', sub: 'The shape for each chord, beside the road', hint: () => (prefs.capoShapes === false ? '' : '✓'), keep: true, onClick: () => setPref('capoShapes', prefs.capoShapes === false) },
      { label: 'Wait while I put it on', sub: 'The song starts when you’re ready', hint: () => (prefs.capoWait === false ? '' : '✓'), keep: true, onClick: () => setPref('capoWait', prefs.capoWait === false) },
      '-',
      { label: 'Show me where it goes', onClick: again },
    ]);
  };
  /** The card once more, for as long as you like. */
  function again() {
    const w = want();
    if (!w || !w.capo) return;
    if (stage.engine.playing) stage.engine.pause();
    on[w.kind] = 0;
    S.key = '';
    look();
    S.held = S.wait = true;
    tick();
  }

  // --------------------------------------------------------------- shapes --
  /** Every picture: run = shapeRun's list, t = the song's time. */
  function frame(tab, run, t) {
    const off = !run || !run.length || prefs.capoShapes === false || chip.hidden;
    let n = -1;
    if (!off) {
      let a = 0;
      let b = run.length;
      while (a < b) {
        const m = (a + b) >> 1;
        if (run[m].t <= t + 0.08) a = m + 1;
        else b = m;
      }
      n = a - 1;
    }
    const now = n >= 0 && run[n].near ? run[n] : null;
    const next = !off && run[n + 1] && run[n + 1].near && run[n + 1].t - t < 8 ? run[n + 1] : null;
    const stale = now && !next && t - now.t > 6;
    const key = off || stale || !(now || next) ? '' : `${now ? n : ''}>${next ? n + 1 : ''}`;
    if (key === S.shown) return;
    S.shown = key;
    shapes.hidden = !key;
    if (!key) return;
    const card = (x, cls, word) => {
      const c = tab.chords[x.i];
      const nm = c.capo || { shape: c.name || '', sounds: '' };
      const strings = tab.type === 'bass' ? 4 : 6;
      return h(`div.hw-shape.${cls}`, { html: `<small>${word}</small><b>${esc(nm.shape || '·')}</b>${chordPicture(c.frets, c.fingers, { capo: tab.capo, strings })}<span>${nm.sounds ? `sounds ${esc(nm.sounds)}` : ''}</span>` });
    };
    shapes.replaceChildren(...[now && card(now, 'now', 'Now'), next && card(next, 'next', 'Next')].filter(Boolean));
  }
  const reset = () => {
    S.shown = -2;
    shapes.hidden = true;
  };

  stage.engine.addEventListener('state', () => S.timer && tick());
  return { el, chip, shapes, look, holds, frame, reset, on };
}
