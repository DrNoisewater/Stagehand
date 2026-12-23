// 4.62: once it's locked, the board stays on the real keys, whatever you do. A pretend room, a pretend head and hands
// seen the way a headset sees them (a few millimetres off, and differently off from every angle), the headset losing
// and finding its idea of the room. Every figure printed is simulated: no headset was used.
import test from 'node:test';
import assert from 'node:assert/strict';
import { PianoRoom, compose, relative, forKeys, endsApart, TIPS } from '../src/companion/pianoroom.js';
import { HeadSpace, mover, turned } from '../src/companion/headspace.js';
import { toRoom, toKeys } from '../src/companion/pianofind.js';
import { keyX, isBlack, fromEnds, FULL } from '../src/companion/pianolay.js';
import { PianoMark, endsOf, sizeOf } from '../src/companion/pianomark.js';

const HZ = 90;
const say = (what, mm) => console.log(`  simulated · ${what}: ${mm.toFixed(2)} mm`);
function rng(seed) {
  let x = seed >>> 0;
  const R = () => {
    x = (x + 0x6d2b79f5) | 0;
    let t = Math.imul(x ^ (x >>> 15), 1 | x);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return { R, G: () => Math.sqrt(-2 * Math.log(R() + 1e-12)) * Math.cos(6.283 * R()) };
}
const quat = (yaw, pitch) => {
  // turned about up, then looking down
  const [sy, cy, sp, cp] = [Math.sin(yaw / 2), Math.cos(yaw / 2), Math.sin(pitch / 2), Math.cos(pitch / 2)];
  return [cy * sp, sy * cp, -sy * sp, cy * cp];
};

/**
 * A room with a real piano in it (world), and a headset with its own idea of where the middle is (origin). It sees
 * fingertips `noise` off, plus a steady few millimetres that turn with where the head is (as the user leans, what the
 * headset sees shifts: the thing that used to drag the board along). anchors: it can hold on to a spot in the room.
 */
class Room {
  constructor({ seed = 1, anchors = true, transform = false, scale = 1, keys = FULL, noise = 0.003, lean = 0.02, saved = null } = {}) {
    Object.assign(this, rng(seed));
    this.t = 10;
    this.piano = { x: 1.2, y: 0.74, z: -0.8, yaw: 0.4, scale }; // the real one (a full piano's middle)
    this.keys = keys;
    this.origin = { x: 1.1, y: 1.2, z: -0.2, yaw: 0.45 };
    this.head = { x: 0, z: 0.55, y: 0.45, yaw: 0, pitch: -0.7 }; // from the piano
    this.hook = null;
    this.anchors = anchors;
    this.transform = transform;
    this.noise = noise;
    this.leaning = lean;
    this.bias = [0, 1, 2].map(() => this.G() * 0.003); // and the same few millimetres all the time
    this.saved = saved;
    this.room = new PianoRoom({ saved, save: (o) => (this.saved = JSON.parse(JSON.stringify(o))) });
    this.space = new HeadSpace({ onShift: (m) => this.room.recentred(m), onLost: () => this.room.roomLost() });
    this.worst = 0;
    this.playing = false;
    this.hands = null;
    this.restored = false;
  }
  /** Something of the world as the headset has it now. */
  seen(w) {
    return relative(this.origin, w);
  }
  headNow() {
    const h = compose(this.piano, { x: this.head.x, y: this.head.y, z: this.head.z, yaw: this.head.yaw });
    const s = this.seen(h);
    // (a head is never quite still, nor quite where the headset has it: a third of a millimetre, a fiftieth of a degree)
    const w = () => this.G() * 0.0003;
    return { t: this.t, p: [s.x + w(), s.y + w(), s.z + w()], q: quat(s.yaw + w(), this.head.pitch + w()) };
  }
  /** The spot as the headset has it: a third of a millimetre and a fiftieth of a degree off, never the same twice. */
  spot() {
    const s = this.seen(this.hook);
    const w = () => this.G() * 0.0003;
    return { x: s.x + w(), y: s.y + w(), z: s.z + w(), yaw: s.yaw + w() };
  }
  /** How far a key's lane is drawn from the real key: the worst of low, middle and high keys, in mm (across: only along the keys, what decides which key it lands on). */
  error(list = [this.keys[0], 40, 60, 61, 80, this.keys[1]], across = false) {
    const [lo, hi] = this.show || this.keys;
    const v = this.room.view(lo, hi);
    if (!v) return Infinity;
    const mid = (keyX(lo) + keyX(hi)) / 2;
    return Math.max(...list.map((m) => {
      const a = toRoom(v, keyX(m) - mid, 0, 0.03);
      const r = toRoom(this.seen(this.piano), keyX(m), 0, 0.03);
      return (across ? Math.abs(toKeys(this.seen(this.piano), a).x - keyX(m)) : Math.hypot(a[0] - r[0], a[1] - r[1], a[2] - r[2])) * 1000;
    }));
  }
  /** How far the board has moved over the real piano since it was locked: the worse of its two ends, in mm. */
  moved() {
    const w = compose(this.origin, this.room.shown);
    return this.set ? endsApart(this.set, w) * 1000 : 0;
  }
  /** From here on, moved() counts. */
  mark0() {
    this.set = compose(this.origin, this.room.shown);
    this.worst = 0;
    this.start = this.error();
  }
  frame(tips = null, blind = false) {
    this.t += 1 / HZ;
    const h = this.headNow();
    this.space.frame(blind ? null : h);
    const hands = [0, 1].map((i) => {
      const mine = tips && tips.slice(i * 5, i * 5 + 5);
      if (!mine || !mine.some(Boolean)) return { on: false, pts: null };
      const pts = new Float32Array(75);
      // what the headset sees is off by a few millimetres along the way it looks: other places from other sides
      const b = [this.head.x * this.leaning, 0.002, (this.head.z - 0.55) * this.leaning];
      mine.forEach((q, k) => {
        const w = toRoom(this.piano, ...q.map((v, n) => v + b[n] + this.bias[n]));
        const s = this.seen({ x: w[0], y: w[1], z: w[2], yaw: 0 });
        pts.set([s.x + this.G() * this.noise, s.y + this.G() * this.noise * 0.6, s.z + this.G() * this.noise], TIPS[k] * 3);
      });
      return { on: true, pts };
    });
    const at = this.anchors && this.hook && !blind ? this.spot() : null;
    const got = this.room.frame(this.t, 1 / HZ, hands, h.p, at, this.playing);
    if (this.anchors && this.room.wantsAnchor && (!this.hook || this.room.moveAnchor)) {
      const p = this.room.pose;
      this.hook = compose(this.origin, { x: p.x, y: p.y, z: p.z, yaw: p.yaw });
      this.room.anchored('spot');
    }
    if (this.room.locked && got) this.worst = Math.max(this.worst, this.moved());
    return got;
  }
  rest(sec) {
    for (let i = 0; i < sec * HZ; i++) this.frame();
  }
  /** Moves the head there over sec seconds. */
  go(to, sec = 0.8) {
    const from = { ...this.head };
    const n = Math.round(sec * HZ);
    for (let i = 1; i <= n; i++) {
      const u = (1 - Math.cos((Math.PI * i) / n)) / 2;
      for (const k in to) this.head[k] = from[k] + (to[k] - from[k]) * u;
      this.frame();
    }
  }
  /** Presses keys (one, or a chord), fingers coming down on them. */
  play(midis, { near = false, hold = 0.25 } = {}) {
    midis = [].concat(midis);
    const down = this.t + 0.12;
    let told = false;
    const fingers = new Array(10).fill(null);
    const hov = fingers.map(() => 0.01 + this.R() * 0.008);
    const low = midis[0] < 60 ? 0 : 5;
    const at = near ? 0.05 : null;
    for (const [k, m] of midis.entries()) fingers[low + 1 + (k % 4)] = { m, z: at ?? (isBlack(m) ? -0.012 : 0.03) + this.G() * 0.008, x: this.G() * 0.003 };
    // the others hover beside them
    const x0 = keyX(midis[0]);
    for (; this.t < down + hold; ) {
      const u = Math.max(0, Math.min(1, (this.t - (down - 0.09)) / 0.09));
      const pts = fingers.map((f, i) => {
        if (f) return [keyX(f.m) + f.x, 0.012 * (1 - u * u) - 0.004 * u + 0.005, f.z];
        return i >= low && i < low + 5 ? [x0 + (i - low - 1) * 0.022 + 0.004, (near ? 0.03 : 0) + hov[i] + 0.005, 0.03] : null;
      });
      const now = !told && this.t >= down;
      if (now) {
        told = true;
        for (const m of midis) this.room.key(true, m, this.t);
      }
      this.frame(pts);
    }
  }
  /** Marks the two ends and locks it. */
  setUp() {
    this.room.mark();
    for (const m of this.keys) this.play(m, { near: true, hold: 0.6 });
    assert.equal(this.room.status().state, 'fit', this.room.marker && this.room.marker.miss);
    this.room.lock();
    this.rest(0.5);
    this.mark0();
    return this;
  }
  /** The headset recentres itself: its middle is somewhere else, and it says so (with or without saying by how much). */
  recentre(o, { say = true } = {}) {
    const was = this.origin;
    this.origin = o;
    if (say) this.space.reset(this.transform ? (p) => ({ ...p, ...relative(o, compose(was, p)), scale: p.scale }) : null);
  }
}
const elsewhere = { x: 0.7, y: 1.05, z: 0.3, yaw: -0.9 };

test('marking the two ends puts every key where the real one is, for 88, 76, 61 and 49 keys', () => {
  let worst = 0;
  for (const size of [88, 76, 61, 49])
    for (let seed = 1; seed <= 8; seed++) {
      const r = new Room({ seed, keys: endsOf(size), scale: 1 + ((seed % 3) - 1) * 0.01 }).setUp();
      worst = Math.max(worst, r.start);
      assert.deepEqual(r.room.keys, endsOf(size));
      assert.equal(sizeOf(...r.room.keys), size);
    }
  say('set by the two ends, worst of 32 set-ups, any key', worst);
  assert.ok(worst < 9, `${worst}`);
});

test('locked: leaning, turning, sitting at an angle and playing anything never move it', () => {
  for (const anchors of [true, false]) {
    let moved = 0;
    for (let seed = 1; seed <= 6; seed++) {
      const r = new Room({ seed, anchors }).setUp();
      const before = { ...r.room.view(21, 108) };
      r.playing = true;
      for (const [x, z, yaw, pitch] of [[0, 0.55, 0, -0.7], [-0.3, 0.55, 0.2, -0.8], [0.3, 0.55, -0.3, -0.6], [0, 0.3, 0, -1.1], [0, 0.55, 1.4, 0.1], [0.5, 0.7, 0.9, -0.5], [0, 0.55, -1.5, 0], [0, 0.55, 0, -0.7]]) {
        r.go({ x, z, yaw, pitch });
        // low, middle, high, black keys, a chord
        for (const m of [21, 24, 25, 60, 61, 64, 96, 106, 108]) r.play(m);
        r.play([48, 52, 55]);
        r.play([60, 64, 67, 72]);
      }
      const after = r.room.view(21, 108);
      if (!anchors) for (const k of ['x', 'y', 'z', 'yaw', 'scale']) assert.equal(after[k], before[k], k);
      assert.equal(r.room.unsure, null, 'and it doesn’t ask for nothing');
      moved = Math.max(moved, r.worst);
    }
    say(`leaning ±30 cm, turning, at an angle, 80 presses and chords (${anchors ? 'with' : 'without'} a spot to hold on to), the board moved by`, moved);
    assert.ok(moved < (anchors ? 2.5 : 0.01));
  }
});

test('a recentre: the board stays on the keys, with a spot in the room, with the headset’s own word, or with neither', () => {
  const out = {};
  for (const [name, o] of [['with a spot', { anchors: true }], ['the browser says by how much', { anchors: false, transform: true }], ['neither: read off the head', { anchors: false }]]) {
    let worst = 0;
    for (let seed = 1; seed <= 8; seed++) {
      const r = new Room({ seed, ...o }).setUp();
      r.go({ x: 0.1, yaw: 0.2 }, 0.5);
      // in the middle of turning the head, the hard case
      const h0 = { ...r.head };
      for (let i = 0; i < 20; i++) (r.head.yaw = h0.yaw + i * 0.01), (r.head.x = h0.x + i * 0.003), r.frame();
      r.recentre(elsewhere);
      for (let i = 20; i < 40; i++) (r.head.yaw = h0.yaw + 0.2 + (i - 20) * 0.008), (r.head.x = h0.x + 0.06 + (i - 20) * 0.0025), r.frame(); // (and slowing down as it does)
      worst = Math.max(worst, r.worst);
      assert.equal(r.room.unsure, null);
    }
    out[name] = worst;
    say(`a recentre while turning the head (${name}), worst shift`, worst);
  }
  assert.ok(out['with a spot'] < 5);
  assert.ok(out['the browser says by how much'] < 0.01);
  assert.ok(out['neither: read off the head'] < 8);
});

test('a jump nobody announced: the spot in the room decides, never your head', () => {
  // the room's middle really moved: with a spot the board is back on the keys on the very next picture
  const r = new Room({ seed: 3 }).setUp();
  r.recentre(elsewhere, { say: false });
  r.rest(0.5);
  say('the room’s middle jumping without a word (with a spot)', r.worst);
  assert.ok(r.worst < 3);
  for (const anchors of [true, false]) {
    // only the head jumped: the headset lost its place and found it again, or many pictures were dropped in a quick turn
    const q = new Room({ seed: 4, anchors }).setUp();
    const v = { ...q.room.view(21, 108) };
    Object.assign(q.head, { x: 0.36, y: q.head.y + 0.3, yaw: 0.62 });
    q.rest(0.3);
    q.go({ yaw: 0, x: 0 }, 0.35);
    for (let k = 0; k < 12; k++) (q.t += 0.1), (q.head.yaw = (k % 2) * 0.7), (q.head.x = (k % 3) * 0.12), q.frame();
    q.go({ yaw: 1.6, x: 0.2 }, 0.35); // (a quick look over the shoulder, 400° a second)
    if (anchors) assert.ok(q.worst < 2.5, `${q.worst}`);
    else assert.deepEqual(q.room.view(21, 108), v);
    assert.equal(q.room.unsure, null);
  }
});

test('the headset comes off and goes back on: with a spot nothing is lost; without one it asks', () => {
  const away = (r, o) => {
    r.space.away();
    r.t += 60;
    if (o) r.recentre(o);
    r.go({ x: 0.15, z: 0.6, yaw: -0.2 }, 0.05);
    r.rest(3);
  };
  const r = new Room({ seed: 5 }).setUp();
  away(r, elsewhere);
  say('headset off and on again, the middle somewhere else (with a spot)', r.worst);
  assert.ok(r.worst < 2.5);
  assert.equal(r.room.status().state, 'ok');
  // no spot, but nothing changed either: still there
  const s = new Room({ seed: 6, anchors: false }).setUp();
  away(s, null);
  assert.ok(s.worst < 0.01);
  assert.equal(s.room.unsure, null);
  // no spot and a new middle: it can't know, so it says so rather than carry on in the wrong place
  const u = new Room({ seed: 7, anchors: false }).setUp();
  away(u, elsewhere);
  assert.equal(u.room.status().state, 'check');
  assert.equal(u.room.outline, true, 'the outline shows, to compare');
  for (const m of [30, 88, 45, 72, 36, 96, 50, 81]) u.play(m);
  assert.equal(u.room.refind(), true, 'a few notes find it again');
  for (const m of [33, 86, 47, 74, 38, 93, 52, 79]) u.play(m);
  say('found again from eight notes and put right by the next eight, along the keys', u.error(undefined, true));
  assert.ok(u.error(undefined, true) < 14);
  assert.equal(u.room.status().state, 'fit', 'yours to look at');
  u.room.lock();
  assert.equal(u.room.locked, true);
});

test('the headset’s own idea of the room creeping away: the board goes along, or your fingers give it away', () => {
  const creep = (r, sec, speed) => {
    for (let i = 0; i < sec * HZ; i++) {
      r.origin = { ...r.origin, x: r.origin.x + speed / HZ, yaw: r.origin.yaw + speed / 3 / HZ };
      r.frame();
    }
  };
  const r = new Room({ seed: 13 }).setUp();
  creep(r, 60, 0.0005);
  say('the headset’s room creeping 3 cm in a minute (with a spot), worst shift', r.worst);
  assert.ok(r.worst < 3);
  const s = new Room({ seed: 14, anchors: false }).setUp();
  for (let i = 0; i < 12; i++) s.play([40, 64, 52, 76][i % 4]);
  let at = null;
  for (let i = 0; i < 80 && at == null; i++) {
    creep(s, 0.5, 0.0015);
    s.play([40, 64, 52, 76, 45, 69, 57, 81][i % 8]);
    if (s.room.unsure) at = s.error(undefined, true);
  }
  say('the same without a spot: your fingers give it away once it’s off by', at);
  assert.ok(at < 32);
});

test('another session: back where it was before a note is played', () => {
  const r = new Room({ seed: 8 }).setUp();
  assert.equal(r.saved.locked, true);
  const s = new Room({ seed: 9, saved: r.saved });
  s.origin = elsewhere;
  assert.equal(s.room.status().state, 'wait');
  s.rest(0.3);
  assert.equal(s.room.view(21, 108), null, 'not before the headset sees its spot');
  s.hook = r.hook;
  s.rest(0.2);
  assert.equal(s.room.status().state, 'back');
  assert.ok(Math.abs(s.error() - r.error()) < 2.5);
  // a spot the headset has forgotten: it says so, and waits to be shown
  const f = new Room({ seed: 9, saved: r.saved });
  f.room.anchorLost();
  f.rest(0.1);
  assert.equal(f.room.status().state, 'hands');
});

test('a song with fewer keys, or more, moves nothing', () => {
  const r = new Room({ seed: 10 }).setUp();
  const e = r.error([48, 60, 72]);
  for (const keys of [[36, 96], [36, 84], [28, 103], [24, 95], [21, 108]]) {
    r.show = keys;
    assert.ok(Math.abs(r.error([48, 60, 72]) - e) < 1e-6, keys.join('–'));
  }
});

test('found by playing: put right by the first notes only, then it locks by itself', () => {
  let first = 0;
  let deep = 0;
  let after = 0;
  for (let seed = 1; seed <= 10; seed++) {
    const r = new Room({ seed });
    const { R } = rng(seed + 50);
    let n = 0;
    while (!r.room.locked && n < 40) r.play(R() < 0.5 ? 30 + Math.floor(R() * 25) : 62 + Math.floor(R() * 34)), n++;
    assert.ok(r.room.locked, 'locked');
    r.rest(1);
    r.mark0();
    first = Math.max(first, r.error(undefined, true));
    deep = Math.max(deep, r.start);
    r.head.x = -0.3;
    for (let i = 0; i < 40; i++) r.play(21 + Math.floor(R() * 88));
    after = Math.max(after, r.worst);
  }
  say('found by playing a few notes, worst key, along the keys', first);
  say('…and in any direction (nearer, farther, height)', deep);
  say('…and moved by the 40 notes after that', after);
  assert.ok(first < 14);
  assert.ok(after < 2.5);
});

test('Move piano: put right by hand, cancelled, locked', () => {
  const r = new Room({ seed: 11, anchors: false }).setUp();
  const v = { ...r.room.view(21, 108) };
  r.room.nudge('x', 1);
  assert.deepEqual(r.room.view(21, 108), v, 'locked: the buttons do nothing');
  r.room.move();
  r.room.nudge('x', 1);
  r.room.nudge('y', -1);
  r.room.nudge('yaw', 1);
  r.room.nudge('scale', 1);
  const w = r.room.view(21, 108);
  const d = toKeys({ ...v, scale: 1 }, [w.x, w.y, w.z]);
  assert.ok(Math.abs(d.x - 0.002) < 1e-6 && Math.abs(d.y + 0.002) < 1e-6 && Math.abs(d.z) < 1e-6);
  assert.ok(w.yaw > v.yaw && w.scale > v.scale);
  for (const m of [30, 88, 45, 72]) r.play(m);
  assert.deepEqual(r.room.view(21, 108), w, 'notes don’t pull at it while you put it right');
  r.room.cancel();
  assert.ok(Math.abs(r.room.view(21, 108).x - v.x) < 1e-9);
  assert.equal(r.room.locked, true);
});

test('pulled onto your keys by its handles: each end where its key is, the middle moves it all; then the notes lock it', () => {
  let worst = 0;
  for (const keys of [FULL, [36, 96]]) {
    const r = new Room({ seed: 21, anchors: false, keys });
    r.frame();
    r.room.range = keys;
    // drawn 20 cm away from the real one and turned: nothing found yet
    r.room.guess(compose(forKeys({ ...r.seen(r.piano), scale: 1 }, ...keys), { x: 0.15, y: 0.06, z: -0.12, yaw: 0.2 }));
    assert.equal(r.room.status().state, 'fit');
    const real = () => ({ ...r.seen(r.piano), scale: 1 });
    const goal = (m) => toRoom(real(), keyX(m), 0.07, 0.075);
    const pull = (who, which, to) => {
      // a hand that takes hold a little beside the ball, and goes on until the ball is where it should be
      let p = r.room.handles()[which].map((v, i) => v + [0.02, -0.01, 0.015][i]);
      r.room.grab(who, which, p);
      for (let i = 0; i < 400; i++) {
        const h = r.room.handles()[which];
        p = p.map((v, k) => v + Math.max(-0.006, Math.min(0.006, (to[k] - h[k]) * 0.5)));
        r.room.drag(who, p, 1 / HZ);
        r.frame();
      }
      r.room.drop(who);
    };
    const other = r.room.handles().high;
    pull(0, 'low', goal(keys[0]));
    const still = r.room.handles().high;
    assert.ok(Math.hypot(still[0] - other[0], still[2] - other[2]) < 1e-3, 'the other end stays where it is');
    pull(1, 'high', goal(keys[1]));
    worst = Math.max(worst, r.error([keys[0], 60, keys[1]]));
    // the middle one: everything goes along, nothing turns
    const a = { ...r.room.pose };
    pull(0, 'all', r.room.handles().all.map((v, i) => v + [0.03, 0, 0.02][i]));
    assert.ok(Math.abs(r.room.pose.yaw - a.yaw) < 1e-9 && Math.abs(Math.hypot(r.room.pose.x - a.x, r.room.pose.z - a.z) - 0.036) < 0.002);
    // beside the keys: playing doesn't lock it there
    for (const m of [48, 60, 72, 52, 64, 76, 50, 62]) r.play(m);
    assert.equal(r.room.locked, false);
    pull(0, 'all', r.room.handles().all.map((v, i) => v - [0.03, 0, 0.02][i]));
    for (const m of [48, 60, 72, 52, 64, 76]) r.play(m);
    assert.equal(r.room.locked, true, 'on the keys: six notes lock it');
  }
  say('lined up by its handles, worst key', worst);
  assert.ok(worst < 6);
});

test('cancelled by-hand line-ups leave nothing half done', () => {
  const r = new Room({ seed: 22, anchors: false });
  r.frame();
  r.room.guess(r.seen(r.piano));
  r.room.mark();
  for (const m of FULL) r.play(m, { near: true, hold: 0.6 });
  r.room.cancel();
  assert.equal(r.room.status().state, 'look');
  assert.equal(r.room.pose, null);
});

test('off your keys, and you say so: one press puts it back, and playing on pins it down', () => {
  let worst = 0;
  for (let seed = 30; seed < 36; seed++) {
    const r = new Room({ seed }).setUp();
    for (const m of [40, 64, 52, 76, 45, 69, 57, 81, 38, 72]) r.play(m);
    r.piano = compose(r.piano, { x: 0.05, y: 0, z: 0.02, yaw: 0, scale: 1 });
    for (let n = 0; !r.room.unsure && n < 30; n++) r.play([40, 64, 52, 76, 45, 69, 57, 81, 38, 72][n % 10]);
    assert.equal(r.room.unsure, 'fingers');
    assert.equal(r.room.putBack(), true);
    r.rest(1);
    assert.ok(r.error(undefined, true) < 14, `straight away: ${r.error(undefined, true)}`);
    for (let n = 0; !r.room.locked && n < 80; n++) r.play([33, 64, 45, 86, 40, 69, 57, 91, 38, 72][n % 10]);
    assert.ok(r.room.locked);
    r.rest(1);
    worst = Math.max(worst, r.error(undefined, true));
  }
  say('put back after the piano was pushed 5 cm, along the keys', worst);
  assert.ok(worst < 12);
});

test('the real piano pushed along: your fingers say so within a few notes, and nothing moves until you agree', () => {
  const r = new Room({ seed: 12, anchors: false }).setUp();
  for (const m of [40, 64, 52, 76, 45, 69, 57, 81, 38, 72]) r.play(m);
  assert.equal(r.room.unsure, null);
  r.piano = compose(r.piano, { x: 0.05, y: 0, z: 0, yaw: 0, scale: 1 });
  const v = { ...r.room.view(21, 108) };
  let n = 0;
  while (!r.room.unsure && n < 30) r.play([40, 64, 52, 76, 45, 69, 57, 81, 38, 72][n % 10]), n++;
  console.log(`  simulated · the piano pushed 5 cm: noticed after ${n} notes`);
  assert.ok(n <= 14);
  assert.equal(r.room.unsure, 'fingers');
  assert.deepEqual(r.room.view(21, 108), v);
  // "it's fine": it doesn't ask again about the same thing
  r.room.fine();
  for (let i = 0; i < 20; i++) r.play([40, 64, 52, 76, 45, 69, 57, 81, 38, 72][i % 10]);
  assert.equal(r.room.unsure, null);
});

test('marking: a missing finger, a black key, keys too close, a wrong size', () => {
  const m = new PianoMark(61);
  m.press(37, 0, [{ i: 0, p: [0, 0, 0], w: 1 }]);
  assert.equal(m.miss, 'white');
  m.press(36, 0, []);
  assert.equal(m.miss, 'finger');
  // with a controller: the ball on the end keys of the size picked
  m.point([0, 0, 0]);
  assert.equal(m.step, 'high');
  m.point([0.3, 0, 0]);
  assert.equal(m.miss, 'size');
  assert.equal(m.step, 'high');
  m.point([keyX(96) - keyX(36), 0, 0]);
  assert.equal(m.step, 'done');
  assert.ok(Math.abs(m.pose.scale - 1) < 1e-3);
  // both index fingers at once
  m.start();
  m.both([0, 0, 0], null);
  assert.equal(m.miss, 'hands');
  m.both([0, 0, 0], [0.2, 0, 0]);
  assert.equal(m.step, 'low', 'both again');
  m.both([0, 0, 0], [keyX(96) - keyX(36), 0, 0]);
  assert.equal(m.step, 'done');
  assert.deepEqual(fromEnds({ midi: 60, p: [0, 0, 0] }, { midi: 64, p: [0.05, 0, 0] }), { miss: 'close' });
  assert.deepEqual(fromEnds({ midi: 21, p: [0, 0, 0] }, { midi: 108, p: [1.2, 0.2, 0] }), { miss: 'height' });
  // the lane of a key is where forKeys says, whichever keys are shown
  const v = forKeys(m.pose, 36, 96);
  const a = toRoom(v, keyX(36) - (keyX(36) + keyX(96)) / 2, 0, 0.05);
  assert.ok(Math.hypot(a[0], a[2]) < 0.002, JSON.stringify(a));
});

test('turning is read off the head whichever way it looks', () => {
  for (const pitch of [-1.4, -0.7, 0, 0.6]) assert.ok(Math.abs(turned(quat(0.3, pitch), quat(0.9, pitch)) - 0.6) < 1e-9);
  const m = mover([1, 2, 3], [0, 0, 0], 0.5);
  assert.deepEqual(m({ x: 1, y: 2, z: 3, yaw: 0, scale: 1 }), { x: 0, y: 0, z: 0, yaw: 0.5, scale: 1 });
});

test('the tool bar’s steps: straight away, still locked, kept for next time, and nothing to answer', () => {
  for (const anchors of [true, false]) {
    const r = new Room({ seed: 21, anchors }).setUp();
    const v = { ...r.room.view(21, 108) };
    for (let i = 0; i < 4; i++) assert.equal(r.room.tweak('x', 1), true);
    r.room.tweak('y', -1);
    r.room.tweak('yaw', 1);
    r.rest(0.5);
    const w = r.room.view(21, 108);
    const d = toKeys({ ...v, scale: 1 }, [w.x, w.y, w.z]);
    assert.ok(Math.abs(d.x - 0.012) < 1.5e-3 && Math.abs(d.y + 0.003) < 1.5e-3 && Math.abs(d.z) < 1.5e-3, JSON.stringify(d));
    assert.ok(w.yaw > v.yaw);
    assert.equal(r.room.locked, true);
    assert.equal(r.room.unsure, null);
    assert.equal(r.saved.locked, true);
    for (const m of [30, 88, 45, 72]) r.play(m);
    const u = r.room.view(21, 108);
    assert.ok(Math.hypot(u.x - w.x, u.y - w.y, u.z - w.z) < 2.5e-3, 'nothing you play moves it back');
  }
  const none = new Room({ seed: 22 });
  assert.equal(none.room.tweak('x', 1), false, 'not found yet: there’s nothing to move');
});
