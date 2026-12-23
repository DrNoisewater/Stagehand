// 4.19: the headset's own pieces, without a headset: where the highway and guitar outline sit (and the
// old spot moved down once), the menu's pages and buttons, your hands (which way the palm faces, a pinch).
import test from 'node:test';
import assert from 'node:assert/strict';
import { inSight, reel, loadPlace, DEFAULTS, OLD, LIMITS, nudge, nudgeGuitar, resetHighway, resetGuitar, highwayPoint, lookDown, fretDist, neckLayout, stringAcross } from '../src/companion/place.js';
import { PANEL_W, PANEL_H, REACH, panelAt, menuModel, layout, hit, sortSongs, letterOf, jumpTo, clampTop, orderParts, partLabel, goTo, goBack, goHome, panelHeight, listArea, CARDS, W, H, ROWS, TABS } from '../src/companion/menu.js';
import { pretendHand, palmNormal, palmToward, pinching, joint, dist, JOINTS, BONES, INDEX_TIP, THUMB_TIP } from '../src/companion/handpose.js';

test('the highway sits low: a glance down, not eye level', () => {
  const p = loadPlace('');
  assert.equal(p.v, 2);
  // the strings well below your eyes, and the whole highway (to 3 m off) still below eye level
  const near = lookDown(p, 0);
  const far = lookDown(p, 3);
  assert.ok(near >= 30 && near <= 50, `strings ${near.toFixed(1)}° down`);
  assert.ok(far >= 15, `far end ${far.toFixed(1)}° down (a flat highway would be near 0°)`);
  // 4.16's spot was much higher
  const old = { ...p, height: OLD.height, dist: OLD.dist, tilt: 0 };
  assert.ok(near - lookDown(old, 0) > 10, 'at least 10° lower than before');
  assert.ok(far - lookDown(old, 3) > 10);
});

test('the old saved spot moves down once; a lower one someone chose stays', () => {
  // 4.16 saved { height, dist, offset } with no version
  const a = loadPlace(JSON.stringify({ height: -0.42, dist: 0.75, offset: 40 }));
  assert.equal(a.height, DEFAULTS.height);
  assert.equal(a.dist, DEFAULTS.dist);
  assert.equal(a.offset, 40, 'note timing kept');
  const higher = loadPlace(JSON.stringify({ height: -0.1, dist: 1 }));
  assert.equal(higher.height, DEFAULTS.height, 'eye level moves down too');
  const lower = loadPlace(JSON.stringify({ height: -0.7, dist: 0.5 }));
  assert.equal(lower.height, -0.7, 'already lower: left where it was put');
  assert.equal(lower.dist, 0.5);
  // once saved as version 2 it is never moved again, even if it is high
  const v2 = loadPlace(JSON.stringify({ v: 2, height: -0.3, dist: 0.8, tilt: 5, size: 1.2, hands: 'faint', passthrough: true, guitar: { on: false, x: -0.2, angle: 70 } }));
  assert.equal(v2.height, -0.3);
  assert.equal(v2.tilt, 5);
  assert.equal(v2.hands, 'faint');
  assert.equal(v2.passthrough, true);
  assert.equal(v2.guitar.on, false);
  assert.equal(v2.guitar.angle, 70);
  assert.equal(v2.guitar.y, DEFAULTS.guitar.y, 'a missing guitar value gets the default');
  // rubbish
  for (const t of ['nope', '[]', 'null', JSON.stringify({ v: 2, height: 'x', hands: 'glow', guitar: 3 })]) {
    const r = loadPlace(t);
    assert.equal(r.height, DEFAULTS.height, t);
    assert.equal(r.hands, 'dim', t);
  }
  assert.equal(loadPlace(JSON.stringify({ v: 2, height: -9, dist: 99 })).height, LIMITS.height[0], 'kept in range');
});

test('placement buttons: one step at a time, never out of range, and back to the first spot', () => {
  const p = loadPlace('');
  nudge(p, 'height', -1);
  assert.equal(p.height, Math.round((DEFAULTS.height - 0.04) * 1000) / 1000);
  for (let i = 0; i < 100; i++) nudge(p, 'height', -1);
  assert.equal(p.height, LIMITS.height[0]);
  for (let i = 0; i < 100; i++) nudge(p, 'tilt', 1);
  assert.equal(p.tilt, LIMITS.tilt[1]);
  nudge(p, 'nonsense', 1);
  assert.equal(p.nonsense, undefined);
  nudgeGuitar(p, 'angle', 1);
  assert.equal(p.guitar.angle, DEFAULTS.guitar.angle + 5);
  p.guitar.on = false;
  resetGuitar(p);
  assert.equal(p.guitar.angle, DEFAULTS.guitar.angle);
  assert.equal(p.guitar.on, false, 'start over keeps it switched off');
  resetHighway(p);
  assert.equal(p.height, DEFAULTS.height);
  assert.equal(p.tilt, DEFAULTS.tilt);
  const y0 = highwayPoint(p, 0).y;
  p.tilt = 0;
  assert.equal(highwayPoint(p, 2).y, y0, 'flat: the far end at the same height');
});

test('the guitar outline: real fret spacing, guitar or bass, low string nearest you', () => {
  assert.ok(Math.abs(fretDist(0.648, 12) - 0.324) < 1e-9, 'fret 12 is half the string');
  const g = neckLayout(6);
  const b = neckLayout(4);
  assert.equal(g.bass, false);
  assert.equal(b.bass, true);
  assert.equal(g.frets, 22);
  assert.equal(b.frets, 20);
  assert.ok(b.scale > g.scale);
  assert.equal(neckLayout(5).bass, true);
  // the middle of fret 5's space is at 0
  assert.ok(Math.abs(g.mids[4]) < 1e-9);
  // frets get closer towards the body
  for (let n = 2; n <= g.frets; n++) assert.ok(g.wires[n] - g.wires[n - 1] < g.wires[n - 1] - g.wires[n - 2] + 1e-12);
  assert.ok(g.width(g.at(g.frets)) > g.width(g.at(0)), 'wider towards the body');
  assert.deepEqual(g.dots.slice(0, 5), [3, 5, 7, 9, 12]);
  // strings: the low one on the near (+) side, evenly spread, inside the board
  const x = g.at(5);
  const ys = [0, 1, 2, 3, 4, 5].map((s) => stringAcross(g, s, x));
  assert.ok(ys[0] > 0 && ys[5] < 0);
  for (let i = 1; i < 6; i++) assert.ok(ys[i] < ys[i - 1]);
  assert.ok(Math.abs(ys[0]) < g.width(x) / 2);
});

const SONGS = [
  { id: 'a', title: 'Sugar', artist: 'System Of A Down', parts: ['lead', 'bass'], played: 0, added: 5 },
  { id: 'b', title: 'Back in Black', artist: 'AC/DC', parts: ['lead', 'rhythm', 'bass'], played: 300, added: 1 },
  { id: 'c', title: 'The Pretender', artist: 'Foo Fighters', parts: ['lead'], played: 0, added: 9 },
  { id: 'd', title: '1979', artist: 'The Smashing Pumpkins', parts: ['bass'], played: 100, added: 2 },
];

test('songs in the menu: by artist, by title (ignoring "The"), most recent first', () => {
  assert.deepEqual(sortSongs(SONGS, 'artist').map((s) => s.id), ['b', 'c', 'd', 'a']);
  assert.deepEqual(sortSongs(SONGS, 'title').map((s) => s.id), ['d', 'b', 'c', 'a']);
  assert.deepEqual(sortSongs(SONGS, 'recent').map((s) => s.id), ['b', 'd', 'c', 'a'], 'played on the PC, then newest added');
  assert.deepEqual(sortSongs(SONGS, 'recent', { a: 1000 }).map((s) => s.id)[0], 'a', 'picked in the headset counts');
  assert.equal(letterOf(SONGS[3], 'title'), '#');
  assert.equal(letterOf(SONGS[3], 'artist'), 'S', '"The Smashing Pumpkins" under S');
  const list = sortSongs(SONGS, 'artist');
  assert.equal(jumpTo(list, 'artist', 'F'), 1);
  assert.equal(jumpTo(list, 'artist', 'Q'), -1);
  assert.equal(clampTop(99, 40), 40 - ROWS);
  assert.equal(clampTop(-3, 40), 0);
  assert.equal(clampTop(2, 3), 0);
});

test('parts: every one listed, in order, named plainly', () => {
  const parts = [
    { id: '4', type: 'bass', name: 'Bass', bonus: true },
    { id: '3', type: 'bass', name: 'Bass' },
    { id: '2', type: 'rhythm', name: 'Rhythm' },
    { id: '1', type: 'lead', name: 'Lead' },
    { id: '5', type: 'lead', name: 'Alt. Lead', bonus: true },
  ];
  assert.deepEqual(orderParts(parts).map((p) => p.id), ['1', '2', '3', '5', '4'], 'bonus ones last, also lead, rhythm, bass');
  assert.equal(partLabel(parts[0]), 'Bass (bonus)');
  assert.equal(partLabel(parts[4]), 'Alt. Lead (bonus)');
  const btns = layout({ ...menuModel(), tab: 'play' }, { list: [], songId: 's', title: 'X', parts, partId: '3', speed: 1, prefs: loadPlace(''), pos: 3, len: 100 });
  const chips = btns.filter((b) => b.id.startsWith('part:'));
  assert.equal(chips.length, 5, 'all five parts on the page');
  assert.deepEqual(chips.filter((b) => b.on).map((b) => b.id), ['part:3'], 'the one playing is lit');
});

const ctx = (more = {}) => ({ list: sortSongs(Array.from({ length: 23 }, (_, i) => ({ id: `s${i}`, title: `Song ${i}`, artist: `Band ${String.fromCharCode(65 + (i % 20))}`, parts: ['lead'] })), 'artist'), songId: 's1', title: 'Song 1', artist: 'Band B', playing: false, pos: 10, len: 200, parts: [{ id: 'p1', type: 'lead' }, { id: 'p2', type: 'bass' }], partId: 'p1', speed: 1, prefs: loadPlace(''), canPassthrough: true, handsSeen: true, ...more });

test('a menu you put somewhere: kept, and used again only where you’d find it', () => {
  const put = { menu: { piano: { x: 0.1, y: 0.3, z: 0.2 }, room: { x: 'a', y: 0, z: 0 } }, dock: { room: { x: -0.4, y: -0.1, z: 99 } } };
  assert.deepEqual(loadPlace(JSON.stringify({ v: 2, put })).put, { menu: { piano: { x: 0.1, y: 0.3, z: 0.2 } }, dock: {} });
  assert.deepEqual(loadPlace('').put, { menu: {}, dock: {} });
  const eye = [0, 1.2, 0];
  assert.equal(inSight({ x: 0.3, y: 1, z: -0.4 }, eye, [0, 0, -1]), true);
  assert.equal(inSight({ x: 0.3, y: 1, z: 0.4 }, eye, [0, 0, -1]), false, 'behind you');
  assert.equal(inSight({ x: 0, y: 1, z: -5 }, eye, [0, 0, -1]), false, 'across the room');
  assert.equal(reel(1, 0.4, 0.4), 1);
  assert.ok(reel(1, 0.4, 0.2) < 0.3 && reel(1, 0.4, 0.5) > 1.5, 'your hand drawn in brings it, reached out sends it');
});

test('at the piano every panel is a bent arm away, with your keys in sight under it', () => {
  for (const tall of [H, ...Object.values(CARDS)])
    for (const z of [0.4, 0.5, 0.6, 0.7])
      for (const y of [0.38, 0.45, 0.55])
        for (const x of [-0.4, 0, 0.4]) {
          const at = panelAt({ x, y, z }, tall);
          const half = ((tall / H) * PANEL_H) / 2;
          // from your shoulders (a hand under your eyes) to its nearest and its farthest button
          const far = Math.max(...[-1, 1].map((k) => Math.hypot(PANEL_W / 4, at.y + k * half - (y - 0.2), z - at.z)));
          assert.ok(z - at.z <= REACH + 1e-9 && z - at.z > 0.3, `${z - at.z} m in front`);
          assert.ok(far < 0.68, `its farthest button ${far} m from your shoulders`);
          const foot = at.y - half;
          assert.ok(foot >= 0.15, 'clear of playing hands');
          // the line from your eyes under its foot reaches the keys' far end
          assert.ok(foot >= Math.min(0.22, (y * (at.z + 0.08)) / (z + 0.08)) - 1e-9, 'the keys show under it');
        }
});

test('every menu page: buttons big enough for a finger, on the panel, not on top of each other', () => {
  const pages = [];
  for (const t of TABS) pages.push([t.id, { ...menuModel(), tab: t.id }]);
  pages.push(['letters', { ...menuModel(), letters: true }]);
  pages.push(['search', { ...menuModel(), search: true, q: 'one' }, { found: ctx().list }], ['search digits', { ...menuModel(), search: true, digits: true }, { found: [] }], ['with sheet music', menuModel(), { sheets: true }]);
  pages.push(['guitar', { ...menuModel(), tab: 'place', placeWhat: 'guitar' }]);
  // 4.58: with the piano on: its own page, and putting it on yours
  const piano = { piano: true, opts: { level: 'hard', hands: 'both', arranger: 'pianist', wait: false, names: true }, room: { state: 'ok', share: 1 }, trim: { x: 0.002, y: 0, z: -0.004, yaw: 0.01 }, sound: 'headset' };
  pages.push(['every piano part', { ...menuModel(), tab: 'piano' }, { ...piano, opts: { ...piano.opts, more: true } }]);
  pages.push(['piano', { ...menuModel(), tab: 'piano' }, piano], ['piano place', { ...menuModel(), tab: 'place', placeWhat: 'piano' }, piano], ['piano locked', { ...menuModel(), tab: 'place', placeWhat: 'piano' }, { ...piano, locked: true, report: { drift: 1.2, fixed: 3.4, notes: 20 }, delay: { way: 9, all: 31 } }], ['piano not found', { ...menuModel(), tab: 'place', placeWhat: 'piano' }, { ...piano, room: { state: 'look', share: 0.3 } }], ['piano view', { ...menuModel(), tab: 'view' }, piano]);
  // the panel is 50 cm wide: 1024 px is 0.49 mm a pixel; a fingertip needs about 2.5 cm
  const MIN = 0.025 / (PANEL_W / W);
  // 4.62: the cards that come up over everything else: setting the piano up, coming back to the song
  const mark = (o) => ({ ...piano, room: { state: 'mark', step: 'low', miss: null, busy: false, size: 88, share: 0, ...o } });
  const cards = [['mark', mark()], ['mark', mark({ step: 'high', miss: 'order' })], ['fit', { ...piano, room: { state: 'fit', share: 1 } }], ['steps', { ...piano, room: { state: 'fit', share: 1 } }], ['back', piano], ['back', { ...piano, linkLost: true }], ['check', { ...piano, room: { state: 'check', why: 'fingers', share: 0 } }]];
  // a song on its way: how far it is, or that it can't tell yet, that it failed, or that it can be played now
  const prep = { title: 'Made-up', artist: 'Testers', steps: [{ id: 'open', name: 'Opening the song', state: 'done', pct: 1 }, { id: 'stems', name: 'Splitting the song', state: 'now', pct: 0.4 }, { id: 'part', name: 'Your part', state: 'next', pct: null }], doing: 'Listening to the singer', pct: 0.4, left: 'about 2 min', failed: '', play: false, auto: true };
  cards.push(['prep', { prep }], ['prep', { prep: { ...prep, steps: [], pct: null, left: '' } }], ['prep', { prep: { ...prep, failed: 'The computer ran out of room.' } }], ['prep', { prep: { ...prep, play: true } }], ['prep', { prep: { ...prep, play: true, failed: 'It stopped.' } }]);
  for (const [kind, more] of cards) pages.push([`card ${kind}`, { ...menuModel(), card: kind }, more]);
  for (const [name, m, more] of pages) {
    const btns = layout(m, ctx(more));
    const press = btns.filter((b) => !['label', 'value'].includes(b.kind));
    assert.ok(press.length > (m.card === 'prep' ? 0 : m.card ? 1 : 3), name); // (waiting needs only Cancel)
    for (const b of btns) {
      assert.ok(b.x >= 0 && b.y >= 0 && b.x + b.w <= W && b.y + b.h <= H, `${name} ${b.id} on the panel`);
      if (b.kind !== 'label' && b.kind !== 'value' && b.kind !== 'bar') assert.ok(Math.min(b.w, b.h) >= MIN, `${name} ${b.id} ${b.w}×${b.h} big enough`);
    }
    for (let i = 0; i < press.length; i++) {
      for (let k = i + 1; k < press.length; k++) {
        const a = press[i];
        const c = press[k];
        const over = a.x < c.x + c.w && c.x < a.x + a.w && a.y < c.y + c.h && c.y < a.y + a.h;
        assert.ok(!over, `${name}: ${a.id} and ${c.id} overlap`);
      }
    }
    // the middle of each button hits that button
    for (const b of press.filter((x) => !x.off)) assert.equal(hit(btns, b.x + b.w / 2, b.y + b.h / 2)?.id, b.id, `${name} ${b.id}`);
    if (m.card) {
      for (const b of btns) assert.ok(b.y + b.h <= CARDS[m.card], `${name} ${b.id} on its card`);
      assert.equal(btns.filter((b) => b.id.startsWith('tab:')).length, 0, 'a card is alone');
      continue;
    }
    // 4.62: so are Back, Home and the way back into the song, always in the same place
    const bar = ['nav:back', 'nav:home', 'nav:find', 'nav:resume'].map((id) => btns.find((b) => b.id === id));
    assert.ok(bar.every(Boolean), `${name} has Back, Home, Search and Keep playing`);
    assert.deepEqual(bar.map((b) => [b.x, b.y]), ['nav:back', 'nav:home', 'nav:find', 'nav:resume'].map((id) => layout(menuModel(), ctx()).find((b) => b.id === id)).map((b) => [b.x, b.y]));
    // tabs and close are on every page
    for (const t of TABS) assert.ok(btns.some((b) => b.id === `tab:${t.id}`), `${name} has ${t.id}`);
    assert.ok(btns.some((b) => b.id === 'close'));
  }
});

test('the waiting card: the steps, the bar, and only the buttons that make sense', () => {
  const prep = { title: 'Made-up', artist: 'Testers', steps: [{ id: 'open', name: 'Opening the song', state: 'done', pct: 1 }, { id: 'stems', name: 'Splitting the song', state: 'now', pct: 0.4 }], doing: 'Listening to the singer', pct: 0.404, left: 'about 2 min', failed: '', play: false, auto: true };
  const of = (more) => layout({ ...menuModel(), card: 'prep' }, { prep: { ...prep, ...more } });
  const ids = (btns) => btns.filter((b) => b.kind === 'btn' || b.kind === 'primary').map((b) => b.id);
  const normal = of();
  assert.deepEqual(ids(normal), ['prep:cancel']);
  assert.deepEqual(normal.filter((b) => b.step).map((b) => [b.id, b.step]), [['step:open', 'done'], ['step:stems', 'now']]);
  assert.equal(normal.find((b) => b.meter).label, '40%');
  assert.ok(normal.some((b) => b.label === 'It starts by itself when it’s ready'));
  assert.equal(of({ auto: false }).some((b) => b.id === 'prepWait'), false, 'not promised for one the computer started');
  const unknown = of({ pct: null, steps: [] }).find((b) => b.meter);
  assert.deepEqual([unknown.value, unknown.label], [null, '']);
  assert.deepEqual(ids(of({ play: true })), ['prep:cancel', 'prep:now']);
  const failed = of({ failed: 'The computer ran out of room.' });
  assert.deepEqual(ids(failed), ['prep:retry', 'prep:cancel']);
  assert.equal(failed.find((b) => b.id === 'prep:cancel').label, 'Back to songs');
  assert.equal(failed.some((b) => b.meter || b.step), false);
  assert.equal(panelHeight({ card: 'prep' }), CARDS.prep);
  assert.equal(listArea({ ...menuModel(), card: 'prep' }), null);
});

test('the song list: whole rows play, and it can rest between two songs', () => {
  const c = ctx();
  const m = menuModel();
  assert.equal(layout(m, c).some((b) => b.id === 'up' || b.id === 'down'), false, 'no arrow buttons');
  m.top = 2.5;
  const rows = layout(m, c).filter((b) => b.kind === 'row');
  const a = listArea(m);
  assert.equal(rows.length, ROWS + 1);
  assert.equal(rows[0].id, `go:${c.list[2].id}`);
  assert.ok(rows[0].y === a.y && rows[0].h < a.h, 'the first one cut at the top of the list');
  for (const r of rows) assert.ok(r.y >= a.y && r.y + r.h <= a.y + a.rows * a.pitch && r.w > 900);
  assert.equal(listArea({ ...m, letters: true }), null);
  assert.equal(listArea({ ...m, tab: 'play' }), null);
});

test('the menu: songs page scrolls, things that can’t work are dimmed, Leave VR asks twice', () => {
  const c = ctx();
  const m = menuModel();
  let rows = layout(m, c).filter((b) => b.kind === 'row');
  assert.equal(rows.length, ROWS);
  m.top = 20;
  rows = layout(m, c).filter((b) => b.kind === 'row');
  assert.equal(rows.length, ROWS, 'the last page stays full');
  assert.equal(rows[0].id, `go:${c.list[23 - ROWS].id}`);
  assert.equal(rows[ROWS - 1].id, `go:${c.list[22].id}`);
  // no room view in this browser: dimmed, and a press does nothing
  const v = layout({ ...menuModel(), tab: 'view' }, ctx({ canPassthrough: false }));
  const on = v.find((b) => b.id === 'pass:on');
  assert.ok(on.off);
  assert.equal(hit(v, on.x + 5, on.y + 5), null);
  // "line it up with my hand" needs your hands seen
  const g = layout({ ...menuModel(), tab: 'place', placeWhat: 'guitar' }, ctx({ handsSeen: false }));
  assert.ok(g.find((b) => b.id === 'match').off);
  // Leave VR: the second press is the one that leaves
  assert.equal(v.find((b) => b.id === 'exit').label, 'Leave VR');
  assert.match(layout({ ...menuModel(), tab: 'view' }, ctx({ leaving: true })).find((b) => b.id === 'exit').label, /again/);
  // nothing outside the panel
  assert.equal(hit(v, -5, 10), null);
});

test('hands: 25 joints, the bones join them, the palm and a pinch', () => {
  assert.equal(JOINTS.length, 25);
  for (const [a, b] of BONES) assert.ok(a >= 0 && a < 25 && b >= 0 && b < 25);
  const eye = [0, 0, 0];
  // a hand held up in front of the face, palm towards you
  for (const side of ['left', 'right']) {
    const h = pretendHand(side, { wrist: [0, -0.15, -0.35], point: [0, 1, 0], palm: [0, 0, 1] });
    assert.equal(h.length, 75);
    assert.ok(palmToward(h, side, eye) > 0.8, `${side} palm towards you`);
    const away = pretendHand(side, { wrist: [0, -0.15, -0.35], point: [0, 1, 0], palm: [0, 0, -1] });
    assert.ok(palmToward(away, side, eye) < -0.8, `${side} palm away`);
    const n = palmNormal(h, side);
    assert.ok(Math.abs(Math.hypot(...n) - 1) < 1e-9);
    // fingers are where a hand's are: tips 12–22 cm from the wrist
    const d = dist(h, 0, INDEX_TIP);
    assert.ok(d > 0.12 && d < 0.22, `index tip ${d.toFixed(3)} m from the wrist`);
  }
  // a pinch: thumb and index together, let go needs a wider gap (no flicker)
  const h = pretendHand('right');
  assert.equal(pinching(h), false);
  const t = joint(h, INDEX_TIP);
  for (let k = 0; k < 3; k++) h[THUMB_TIP * 3 + k] = t[k] + (k === 0 ? 0.01 : 0);
  assert.equal(pinching(h), true);
  h[THUMB_TIP * 3] = t[0] + 0.024;
  assert.equal(pinching(h, false), false, 'not yet a pinch');
  assert.equal(pinching(h, true), true, 'still held');
});

test('Back is the screen before, the list where it was; Home is the songs', () => {
  const m = menuModel();
  goTo(m, { sort: 'title' });
  m.top = 15; // scrolled down
  goTo(m, { tab: 'play' }); // a song was picked
  goTo(m, { tab: 'place', placeWhat: 'piano' });
  goTo(m, { tab: 'place' }); // (the same page again is no step)
  assert.equal(goBack(m), true);
  assert.equal(m.tab, 'play');
  goBack(m);
  assert.deepEqual([m.tab, m.sort, m.top], ['songs', 'title', 15]);
  goTo(m, { tab: 'view' });
  goHome(m);
  assert.deepEqual([m.tab, m.sort, m.top], ['songs', 'title', 15], 'Home keeps your place in the list too');
  goBack(m);
  assert.equal(m.tab, 'view');
  while (goBack(m));
  assert.equal(goBack(m), false, 'nothing before it: then Back is the song');
  assert.equal(panelHeight(m), H);
  assert.equal(panelHeight({ ...m, card: 'back' }), CARDS.back);
});
