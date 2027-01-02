/**
 * The quick menu's pages (it lives in ghostmenu.js, which brings it up and puts it away): everything you'd
 * change while playing. Sound, Practice, You, Look, and at the bottom Timing check, Go to and All settings.
 * With the piano on there's a fifth, Piano: what you're playing hands over its choices (on.own()).
 * YOU looks like nothing else here: a bright plate with the word on it, on the fader and on its page.
 *
 * It keeps nothing itself: every control sets the same value as the rest of the app, through what highway.js hands it.
 */
import { h, icon } from './ui.js';
import { knobDrag } from './knobdrag.js';

const PAGES = [['sound', 'Sound', 'volume'], ['practice', 'Practice', 'target'], ['you', 'You', 'you'], ['look', 'Look', 'palette']];
const PART_ICON = { guitar: 'guitar', bass: 'bass', drums: 'drums', vocals: 'mic', piano: 'piano', other: 'music' };
const KEEP = 'stagehand.quickPage';
const SEEN = 'stagehand.quickOwn'; // the pages of their own that have been opened once
const clamp = (v) => Math.max(0, Math.min(1, v));

/**
 * One upright fader. o: { cls, name(), color, get, set, mute: { get, set, can() } | null, icon(), plate, text(v), reset }
 * plate: a word in place of the icon. busy(±1) is told when a drag starts and ends.
 */
export function makeFader(o, busy = () => {}) {
  const fill = h('i.hw-ghost-fill');
  const live = h('i.hw-ghost-live');
  const ic = h('button.hw-ghost-ic', { type: 'button', tabindex: '-1' });
  const el = h(`div.hw-ghost-fader.${o.cls || 'part'}`, { role: 'slider', tabindex: '-1', 'aria-valuemin': '0', 'aria-valuemax': '100', style: { '--gel': o.color } }, live, fill, ic);
  const f = { el, last: '', lv: 0, was: 0 };
  const mute = o.mute || null;
  const to = (v) => {
    o.set(clamp(v));
    f.paint();
  };
  f.paint = () => {
    const v = clamp(o.get());
    const off = !o.text && (v <= 0.01 || !!(mute && mute.get()));
    const label = o.name();
    const key = `${Math.round(v * 200)}|${off}|${label}`;
    if (key === f.last) return;
    f.last = key;
    fill.style.transform = `scaleY(${v})`;
    el.classList.toggle('silent', off);
    el.setAttribute('aria-label', label);
    el.setAttribute('aria-valuenow', String(Math.round(v * 100)));
    el.title = o.text ? `${label}: ${o.text()}` : off ? `${label}: silent` : `${label}: ${Math.round(v * 100)}%`;
    ic.title = o.text ? 'Back to normal' : off ? 'Turn it back on' : 'Silence it';
    ic.setAttribute('aria-label', ic.title);
    if (o.text) ic.textContent = o.text();
    else ic.innerHTML = off ? icon('volumeOff') : o.plate || icon(o.icon());
  };
  // up or right is more, as on every knob; the wheel too. A click on the strip itself goes there.
  let v0 = 0;
  let at = 0;
  knobDrag(el, {
    start: (e) => {
      if (e.target.closest('.hw-ghost-ic')) return false;
      v0 = o.get();
      at = e.clientY;
      busy(1);
    },
    move: (px) => {
      if (px > 0 && mute && mute.get()) mute.set(false);
      v0 = clamp(v0 + px / 150);
      to(v0);
    },
    end: (moved) => {
      const r = el.getBoundingClientRect();
      if (moved < 3) to((r.bottom - at) / r.height);
      busy(-1);
    },
  });
  el.addEventListener('wheel', (e) => { e.preventDefault(); to(o.get() - Math.sign(e.deltaY) * (e.shiftKey ? 0.01 : o.step || 0.03)); }, { passive: false });
  ic.onclick = () => {
    if (o.reset) o.reset();
    else if (el.classList.contains('silent')) {
      if (mute && mute.get()) mute.set(false);
      if (o.get() <= 0.01) to(f.was || 0.8);
    } else if (mute && mute.can()) mute.set(true);
    else {
      f.was = o.get();
      to(0);
    }
    f.last = '';
    f.paint();
  };
  /** The live level inside it: up at once, down slowly (only when it moved: no style work for a still one). */
  f.meter = (v) => {
    const x = clamp(v);
    const next = Math.round((x > f.lv ? x : f.lv + (x - f.lv) * 0.15) * 200) / 200;
    if (next !== f.lv) live.style.transform = `scaleY(${(f.lv = next)})`;
  };
  return f;
}

/** on: see highway.js, where it's all handed over. busy(±1): a fader is held. away(): put the menu away first. */
export function createQuickPages(on, { busy = () => {}, away = () => {} } = {}) {
  let wanted = 'sound'; // the page you were last on; the piano's is only there while the piano is on
  try {
    wanted = localStorage.getItem(KEEP) || wanted;
  } catch (_) {}
  const own = () => (on.own ? on.own() : null);
  const here = () => {
    const o = own();
    return (o && o.id === wanted) || PAGES.some((p) => p[0] === wanted) ? wanted : 'sound';
  };
  let seen = '';
  try {
    seen = localStorage.getItem(SEEN) || '';
  } catch (_) {}
  function saw(id) {
    if (seen.split(' ').includes(id)) return;
    seen = `${seen} ${id}`.trim();
    try {
      localStorage.setItem(SEEN, seen);
    } catch (_) {}
  }
  let open = ''; // the group of sounds being looked through
  let held = 0;
  const hold = (d) => {
    held = Math.max(0, held + d);
    busy(d);
  };
  const tabs = h('div.qm-tabs', { role: 'tablist', 'aria-label': 'Quick menu' });
  const body = h('div.qm-body', { role: 'tabpanel' });
  const go = (fn) => () => {
    away();
    fn();
  };
  const foot = h('div.qm-foot', null,
    plain('Timing check', 'clock', go(on.timing), 'Play a short warm-up to set the timing'),
    plain('Go to', 'key', go(on.goTo), 'Any page, any setting (Ctrl+K)'),
    plain('All settings', 'gear', go(on.allSettings), 'The settings you change once', 'gold'));
  const el = h('div.qm', null, tabs, body, foot);
  function tab(id, name, ic) {
    const b = h(`button.qm-tab.${id}`, { type: 'button', role: 'tab', tabindex: '-1', html: `${icon(ic)}<span>${name}</span>` });
    b.onclick = () => show(id);
    return b;
  }
  for (const p of PAGES) tabs.append(tab(...p));
  let extra = null; // the fifth tab, while there is one
  function paintTabs() {
    const o = own();
    if (extra && (!o || !extra.classList.contains(o.id))) (extra.remove(), (extra = null));
    if (o && !extra) tabs.append((extra = tab(o.id, o.name, o.icon)));
  }
  let faders = [];
  let key = '';
  let looked = 0;

  function plain(label, ic, fn, title = '', cls = '') {
    const b = h(`button.qm-btn${cls ? `.${cls}` : ''}`, { type: 'button', tabindex: '-1', title, html: `${ic ? icon(ic) : ''}<span></span>` });
    b.lastChild.textContent = label;
    b.onclick = fn;
    return b;
  }
  /** A button that's on or off: gold while it's on. */
  function flip(label, ic, isOn, fn, title = '') {
    const b = plain(label, ic, () => (fn(), paint(true)), title);
    b.setAttribute('aria-pressed', String(!!isOn));
    return b;
  }
  const head = (text) => h('div.qm-h', { text });
  const row = (cls, ...kids) => h(`div.qm-row${cls ? `.${cls}` : ''}`, null, ...kids.filter(Boolean));
  const col = (f, name, ...more) => h('div.qm-col', null, f.el, h('span', { text: name }), ...more);
  const fader = (o) => {
    const f = makeFader(o, hold);
    faders.push(Object.assign(f, { level: o.level }));
    return f;
  };

  /** One choice on a page of its own (keys.js hands them over). */
  function choice(c) {
    const press = c.away ? go(c.press) : () => (c.press(), paint(true));
    const b = c.on === undefined ? plain(c.label, null, press, c.title) : flip(c.label || '', null, c.on, c.press, c.title);
    if (c.away) b.onclick = press;
    if (c.swatch || c.rainbow) {
      b.classList.add('swatch');
      b.setAttribute('aria-label', c.title);
      b.replaceChildren(...(c.rainbow ? [h('i.rainbow')] : c.swatch.map((color) => h('i', { style: { background: color } }))));
    }
    return b;
  }
  const grid = (items, cols) => h('div.qm-grid', { style: { '--cols': cols || items.length } }, ...items.map(choice));
  /** One block of such a page: a heading, its choices, and for sounds a group to pick from first. */
  function block(k) {
    const out = [k.head ? head(k.head) : null, k.note ? h('p.qm-note', { text: k.note }) : null, k.items.length ? grid(k.items, k.cols) : null];
    if (k.groups) {
      const g = k.groups.find((x) => x.id === open) || k.groups.find((x) => x.current) || k.groups[0];
      out.push(h('div.qm-grid.groups', { style: { '--cols': 3 } }, ...k.groups.map((x) => {
        const b = plain(x.label, null, () => ((open = x.id), paint(true)));
        b.classList.toggle('open', x === g);
        b.classList.toggle('current', x.current);
        return b;
      })), grid(g.items, 2));
    }
    return out.filter(Boolean);
  }

  const make = {
    sound() {
      const you = fader({ cls: 'you', name: on.yours, color: '#fff3d6', get: on.yourLevel, set: on.setYours, mute: { get: on.muted, set: on.setMuted, can: on.canMute }, plate: '<b>YOU</b>', level: () => on.level('you') });
      const song = fader({ cls: 'master', name: () => 'Song volume', color: '#ffb547', get: on.songLevel, set: on.setSong, icon: () => 'music', level: () => on.level('song') });
      const parts = on.parts();
      const right = h('div.qm-parts');
      if (parts.list.length) {
        right.append(head('In the song'), row('cols', ...parts.list.map((p) => {
          const f = fader({ name: () => `${p.name} in the song`, color: p.color, get: () => p.get().volume ?? 0.8, set: (v) => p.set({ volume: v }), mute: { get: () => !!p.get().muted, set: (m) => p.set({ muted: m }), can: () => true }, icon: () => PART_ICON[p.id] || 'music', level: p.level });
          const solo = h('button.qm-solo', { type: 'button', tabindex: '-1', text: 'Solo', title: `Hear only the ${p.name.toLowerCase()}`, 'aria-pressed': String(!!p.get().solo) });
          solo.onclick = () => (p.set({ solo: !p.get().solo }), paint(true));
          return col(f, p.name, solo);
        })));
      } else if (parts.note) {
        right.append(head('In the song'), h('p.qm-note', { text: parts.note }), parts.pct === null ? '' : h('div.hw-st-bar', null, h('i', { style: { width: `${parts.pct}%` } })), parts.split ? plain('Split this song', 'split', () => (parts.split(), setTimeout(() => paint(true), 300)), 'Then the drums, bass, vocals and guitar each get a fader') : '');
      }
      return [row('sound', col(you, on.yours().replace('Your ', 'Your ')), col(song, 'Song'), right), plain('Speakers and balance', 'volume', go(on.speakers), 'Which speakers the song and you come out of, and late speakers')];
    },
    practice() {
      const speed = fader({ cls: 'speed', name: () => 'Speed', color: '#f1ce68', get: () => (on.speed() - on.speedMin) / (on.speedMax - on.speedMin), set: (v) => on.setSpeed(Math.round((on.speedMin + v * (on.speedMax - on.speedMin)) * 20) / 20), step: 0.05 / (on.speedMax - on.speedMin), text: () => `${Math.round(on.speed() * 100)}%`, reset: () => on.setSpeed(1) });
      const secs = on.sections();
      const lv = on.levels();
      const side = h('div.qm-side');
      if (secs.length) side.append(head('Repeat'), h('div.qm-secs', null, ...secs.map((s) => flip(s.label, null, s.on, s.flip, s.on ? 'Stop repeating' : 'Play this part round and round'))));
      if (lv) side.append(head('Difficulty'), row('', ...lv.list.map((l) => flip(l.name, null, l.id === lv.now, () => lv.set(l.id), l.title || ''))));
      side.append(head('While you play'), h('div.qm-two', null,
        flip('Metronome', 'metronome', on.click(), on.flipClick, 'A tick on every beat of the song'),
        flip('No score', 'eye', !on.scored(), on.flipScore, 'Just play: nothing is counted'),
        on.attack.can() ? flip('Score attack', 'star', on.attack.on(), on.attack.flip, 'A full-speed run from the start, for points') : null,
        flip(on.clip.on() ? 'Save clip' : 'Record', 'record', on.clip.on(), on.clip.flip, 'A video of the highway and what you hear'),
      ));
      return [row('practice', col(speed, 'Speed'), side)];
    },
    you() {
      const { parts, words, singing } = on.playing();
      return [
        head('Playing'),
        row('five', ...parts.map((p) => {
          const b = flip(p.name, p.icon, p.on, p.pick, p.ok ? '' : 'Not in this file');
          b.classList.add('tall');
          b.disabled = !p.ok;
          return b;
        })),
        flip(!words ? 'No words in this song' : singing ? 'Someone sings too: on' : 'Someone sings too: off', 'mic', singing, on.flipSing, 'Into a microphone, while you play'),
        head('Your sound'), ...on.youRows(),
      ];
    },
    look: () => on.lookRows(),
  };

  /** Draws the page again when what it shows changed (never under a fader you're holding). */
  function paint(force = false) {
    if (held) return;
    paintTabs();
    const page = here();
    const o = own();
    const mine = o && o.id === page ? o : null;
    const k = `${page}|${mine ? mine.key() : on.key(page)}|${o ? o.id : ''}`;
    if (!force && k === key) return;
    const same = key.split('|')[0] === page;
    key = k;
    const at = same ? body.scrollTop : 0;
    faders = [];
    for (const b of tabs.children) b.setAttribute('aria-selected', String(b.classList.contains(page)));
    body.dataset.page = page;
    body.replaceChildren(...(mine ? mine.blocks().flatMap(block) : make[page]().filter(Boolean)));
    for (const f of faders) f.paint();
    body.scrollTop = at;
  }
  function show(id) {
    wanted = id;
    if (own()) saw(own().id); // you chose a page yourself: no jumping to the new one after
    try {
      localStorage.setItem(KEEP, id);
    } catch (_) {}
    paint(true);
    on.shows(id);
  }
  /** The menu is coming up: the first time the piano is on, it opens on the Piano page. */
  function arrive() {
    const o = own();
    if (o && !seen.split(' ').includes(o.id)) show(o.id);
  }
  return {
    el,
    paint,
    show,
    arrive,
    get page() { return here(); },
    /** Every picture while it's up. */
    frame(now = performance.now()) {
      if (now - looked > 200) {
        looked = now;
        paint();
      }
      for (const f of faders) {
        f.paint();
        if (f.level) f.meter(f.level());
      }
    },
  };
}
