/**
 * The highway's metronome: a tick on every beat of the song, higher on the first beat of a bar. Each tick is set a
 * moment ahead on the player's own clock, so it's heard exactly with its beat at any speed (as the piano's is, keys.js).
 */
const AHEAD = 0.35; // seconds set ahead

/**
 * What to set now. s: what was set so far ({ to, sec, now, speed } or null); go: { sec, now, speed } where the song is.
 * Returns { state, from, spans }: from = null to carry on, true after a jump (what was set is stopped); spans: [from, to, shift]
 * in song time (shift: how much later a beat of the loop's next pass goes out).
 */
export function nextTicks(s, go, loop = null) {
  const near = (a, b) => Math.abs(a - b) < 0.08;
  const due = s ? s.sec + (go.now - s.now) * s.speed : 0;
  let to = s ? s.to : 0;
  let over = s ? s.over : 0;
  let jumped = false;
  if (s && s.speed === go.speed && near(go.sec, due)) {
    // carrying on
  } else if (s && s.speed === go.speed && loop && near(go.sec, loop.start + due - loop.end)) {
    to = loop.start + over; // round the loop: its first beats are set already
    over = 0;
  } else {
    jumped = true;
    to = go.sec - 0.02;
    over = 0;
  }
  const spans = [];
  const until = go.sec + AHEAD * go.speed;
  const inLoop = loop && go.sec < loop.end;
  const stop = inLoop ? Math.min(until, loop.end) : until;
  if (stop > to) spans.push([to, stop, 0]);
  to = Math.max(to, stop);
  if (inLoop && until > loop.end) {
    const more = Math.min(until - loop.end, loop.end - loop.start);
    if (more > over) spans.push([loop.start + over, loop.start + more, loop.end - loop.start]);
    over = Math.max(over, more);
  }
  return { jumped, spans, state: { sec: go.sec, now: go.now, speed: go.speed, to, over } };
}

/** tickAt(at, strong) → { stop } plays one; beats(): [{ t, m }], m ≥ 0 on the first beat of a bar. */
export function createClickTrack({ engine, beats, tickAt }) {
  let on = false;
  let st = null;
  let set = [];
  const stop = () => {
    const now = engine.ctx ? engine.ctx.currentTime : 0;
    for (const x of set) if (x.at > now) x.v.stop();
    set = [];
    st = null;
  };
  return {
    get on() { return on; },
    turn(v) {
      on = !!v;
      if (!on) stop();
    },
    stop,
    /** Every frame while a song is open. */
    frame() {
      if (!on) return;
      const g = engine.goingOut();
      const list = beats();
      if (!g || !engine.ctx || !list || !list.length) return st && stop();
      const now = engine.ctx.currentTime;
      let sec = g.sec + (now - g.time) * g.speed;
      const loop = engine.loop;
      if (loop && sec >= loop.end) sec = loop.start + ((sec - loop.end) % Math.max(0.05, loop.end - loop.start));
      const n = nextTicks(st, { sec, now, speed: g.speed }, loop);
      if (n.jumped) stop();
      st = n.state;
      set = set.filter((x) => x.at > now);
      for (const [a, b, shift] of n.spans)
        for (const x of list) {
          if (x.t < a) continue;
          if (x.t >= b) break;
          const at = now + (x.t + shift - sec) / g.speed;
          const v = tickAt(at, x.m >= 0);
          if (v) set.push({ at, v });
        }
    },
  };
}
