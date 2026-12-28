/**
 * The edit screen's sound: your take (through your tone), the chart played
 * back on real recorded strings through the same tone, what you jammed over,
 * and a click. Mixed into one track, so they can't drift apart and slower
 * speeds keep the pitch. A new mix is made ready on a second player and faded
 * over to, so correcting a note while it plays never stops the music.
 */
import { api } from './api.js';
import { rig } from './rig.js';
import { renderTone } from './render.js';
import { steadyMarks } from './transcribe.js';
import { parseWav } from './audio-engine.js';
import { wav16 } from './groove.js';
import { soundsOf, synth } from './editmodel.js';
import { loadStrings, playStrings } from './realstring.js';
import * as stage from './stage.js';

const LEAD = 0.4; // seconds redone before a change…
const TAIL = 2.5; // …and after it, for what still rings

/** From where to where two lists of notes differ: [from, to] or null. Pure. */
export function changed(was, now) {
  const key = (n) => `${n.t}|${n.dur}|${n.midi}|${n.mute ? 1 : 0}|${n.bend || 0}|${n.slideTo || 0}|${n.legato ? 1 : 0}`;
  const a = new Set(was.map(key));
  const b = new Set(now.map(key));
  const odd = [...was.filter((n) => !b.has(key(n))), ...now.filter((n) => !a.has(key(n)))];
  if (!odd.length) return null;
  return [Math.min(...odd.map((n) => n.t)), Math.max(...odd.map((n) => n.t + n.dur))];
}

/** hear: { take, chart, back, click, vt, vc, vb, vk, speed }: read each time a mix is made. */
export function editSound({ part, songId, partId, riff, from, span, hear, beats, onState, onTake, onProblem }) {
  let rate = 48000;
  let take = null;
  let back = null;
  let chart = null; // { L, R, notes }
  let loud = 1; // the chart, brought to how loud you play
  let alive = true;
  let wanted = [];
  const stem = String(part.source || '').startsWith('stem');
  const len = () => Math.ceil(span * rate);
  // (the notes are the ones your strings made: the Drop lowers them again, as when you played)
  const knobs = () => ({ ...rig.knobs, drop: stem ? 0 : (part.take && part.take.drop) || 0, volume: Math.max(0.35, rig.knobs.volume ?? 0.7) });

  // ---- two players, one heard at a time, through the song's own output (never Windows' default)
  const decks = [0, 1].map(() => {
    const el = new Audio();
    el.preservesPitch = true;
    el.crossOrigin = 'anonymous';
    return { el, gain: null, url: null };
  });
  let on = 0;
  let playing = false;
  let out = null;
  const ready = stage.engine
    .extraOut()
    .then(({ ctx, node }) => {
      out = { ctx, node };
      for (const d of decks) {
        d.gain = ctx.createGain();
        ctx.createMediaElementSource(d.el).connect(d.gain);
        d.gain.connect(node);
      }
    })
    .catch((e) => console.warn('edit screen: playing through the default output', e));
  const level = (d, v, over = 0.03) => {
    if (!d.gain) return void (d.el.volume = v);
    const t = out.ctx.currentTime;
    d.gain.gain.cancelScheduledValues(t);
    d.gain.gain.setValueAtTime(d.gain.gain.value, t);
    d.gain.gain.linearRampToValueAtTime(v, t + over);
  };
  for (const d of decks)
    d.el.addEventListener('ended', () => {
      if (d !== decks[on]) return;
      playing = false;
      onState(false);
    });

  /** Where the recording sits on the screen: the timing marks the notes use. */
  function lay(L, R) {
    const n = len();
    const oL = new Float32Array(n);
    const oR = new Float32Array(n);
    const marks0 = part.take.marks || [];
    const delay = part.take.delay || 0;
    const marks = marks0.length ? steadyMarks(marks0, rate) : [[0, from, 1, true]];
    // looped: only the pass that's the chart (the others would sit on top of it)
    const pass = part.passes && part.passes.length > 1 ? part.passes[part.pass ?? part.passes.length - 1] : null;
    const p0 = pass ? Math.round(pass.from * rate) : 0;
    const p1 = pass ? Math.round(pass.to * rate) : Infinity;
    for (let k = 0; k < marks.length; k++) {
      const [si, st, speed, run0] = marks[k];
      const run = run0 ? speed : 0;
      if (!run) continue; // paused: the song stood still, nothing to line up
      const a = Math.max(k === 0 ? 0 : si, p0);
      const b = Math.min(k + 1 < marks.length ? marks[k + 1][0] : L.length, L.length, p1);
      if (b <= a) continue;
      // song time along this stretch: towards the next mark when it carries straight on
      const nx = marks[k + 1];
      const along = nx && nx[2] === speed && nx[3] && Math.abs(nx[1] - (st + ((nx[0] - si) / rate) * run)) < 0.25;
      const per = along && nx[0] > si ? (nx[1] - st) / (nx[0] - si) : run / rate;
      const tOf = (i) => st + (i - si) * per - delay * run;
      // every screen sample in the stretch takes the recording's nearest sample: no gaps
      const j0 = Math.max(0, Math.ceil((tOf(a) - from) * rate));
      const j1 = Math.min(n, Math.ceil((tOf(b) - from) * rate));
      for (let j = j0; j < j1; j++) {
        const i = Math.min(b - 1, Math.max(a, Math.round(si + (j / rate + from + delay * run - st) / per)));
        oL[j] = L[i];
        oR[j] = R[i];
      }
    }
    return { L: oL, R: oR };
  }

  async function load() {
    let dryPeak = 0.35;
    try {
      const a = await api.parts.audio(songId, partId);
      const dry = new Float32Array(a.pcm.buffer, a.pcm.byteOffset, a.pcm.byteLength / 4);
      rate = a.rate;
      // how hard you pick, so the chart answers at the same level
      const tops = [];
      for (let i = 0; i < dry.length; i += 4800) {
        let m = 0;
        for (let j = i, e = Math.min(dry.length, i + 4800); j < e; j += 3) m = Math.max(m, Math.abs(dry[j]));
        tops.push(m);
      }
      tops.sort((x, y) => x - y);
      dryPeak = tops[Math.floor(tops.length * 0.9)] || dryPeak;
      onTake(lay(dry, dry).L, rate); // the picture is your strings, before the amp: every pick shows
      let L = dry;
      let R = dry;
      // a take you played sounds through your tone; a stem is already the record's sound
      if (!stem)
        try {
          ({ L, R } = await renderTone(rig.tone, dry, rate, knobs()));
        } catch (_) {}
      if (!alive) return;
      take = lay(L, R);
    } catch (err) {
      onProblem(`Your take couldn’t be loaded (${err.message}). The chart still plays.`);
    }
    loud = stem ? 1 : Math.max(0.4, Math.min(2.2, dryPeak / 0.35));
    try {
      const info = await api.audio.prepare(riff ? `riff:${partId}` : songId);
      const buf = await (await fetch(info.url)).arrayBuffer();
      const w = parseWav(buf);
      const pcm = new Int16Array(buf, w.dataOffset, w.frames * w.channels);
      const n = len();
      const L = new Float32Array(n);
      const R = new Float32Array(n);
      for (let i = 0; i < n; i++) {
        const j = Math.floor((from + i / rate) * w.sampleRate);
        if (j < 0 || j >= w.frames) continue;
        L[i] = pcm[j * w.channels] / 32768;
        R[i] = pcm[j * w.channels + (w.channels > 1 ? 1 : 0)] / 32768;
      }
      back = { L, R };
    } catch (_) {
      back = null;
    }
    if (!alive) return;
    await playChart();
    mix();
  }

  // ---- the chart, on real strings through your tone; after an edit, only the stretch that changed
  let busy = null;
  async function playChart() {
    if (busy) return busy;
    busy = (async () => {
      while (alive && chart?.notes !== wanted) {
        const notes = wanted;
        const n = len();
        const diff = chart ? changed(chart.notes, notes) : null;
        if (chart && !diff) {
          chart.notes = notes;
          break;
        }
        const a = diff ? Math.max(0, diff[0] - LEAD - from) : 0;
        const b = diff ? Math.min(span, diff[1] + TAIL - from) : span;
        let bit;
        try {
          const set = await loadStrings(part.kind, rate);
          const di = playStrings(set, notes, from + a, b - a, rate, loud);
          bit = await renderTone(rig.tone, di, rate, knobs());
        } catch (err) {
          console.warn('edit screen: the chart plays on a plucked string', err);
          const x = synth(notes, from + a, b - a, rate);
          bit = { L: x, R: x };
        }
        if (!chart) chart = { L: new Float32Array(n), R: new Float32Array(n) };
        const i0 = Math.round(a * rate);
        const m = Math.min(bit.L.length, n - i0);
        const fade = Math.round(0.03 * rate);
        for (let i = 0; i < m; i++) {
          const g = Math.min(1, a > 0 ? i / fade : 1, b < span ? (m - i) / fade : 1);
          chart.L[i0 + i] += (bit.L[i] - chart.L[i0 + i]) * g;
          chart.R[i0 + i] += (bit.R[i] - chart.R[i0 + i]) * g;
        }
        chart.notes = notes;
      }
      busy = null;
    })();
    return busy;
  }

  // ---- the mix
  let mixes = 0;
  function mix() {
    if (!alive) return;
    const n = len();
    const L = new Float32Array(n);
    const R = new Float32Array(n);
    const add = (src, g) => {
      if (!src || !g) return;
      for (let i = 0; i < n; i++) {
        L[i] += src.L[i] * g;
        R[i] += src.R[i] * g;
      }
    };
    if (hear.take) add(take, hear.vt);
    if (hear.chart) add(chart, hear.vc);
    if (hear.back) add(back, hear.vb);
    if (hear.click)
      for (const b of beats()) {
        const i0 = Math.round((b.t - from) * rate);
        const hz = b.m > 0 ? 1760 : 1175;
        for (let i = 0, m = Math.round(0.035 * rate); i < m; i++) {
          const v = Math.sin((2 * Math.PI * hz * i) / rate) * Math.exp(-i / (0.007 * rate)) * hear.vk * (b.m > 0 ? 0.6 : 0.4);
          if (i0 + i >= 0 && i0 + i < n) (L[i0 + i] += v), (R[i0 + i] += v);
        }
      }
    for (let i = 0; i < n; i++) {
      L[i] = Math.tanh(L[i]);
      R[i] = Math.tanh(R[i]);
    }
    const me = ++mixes;
    const old = decks[on];
    const next = decks[1 - on];
    if (next.url) URL.revokeObjectURL(next.url);
    next.url = URL.createObjectURL(new Blob([wav16(L, R, rate)], { type: 'audio/wav' }));
    next.el.src = next.url;
    next.el.playbackRate = hear.speed;
    const swap = () => {
      next.el.removeEventListener('canplay', swap);
      if (me !== mixes || !alive) return;
      const go = () => {
        on = 1 - on;
        level(old, 0);
        level(next, 1);
        setTimeout(() => old !== decks[on] && old.el.pause(), 80);
      };
      if (!playing) {
        next.el.currentTime = old.el.currentTime || 0;
        go();
        return;
      }
      level(next, 0, 0.001);
      next.el.currentTime = old.el.currentTime + 0.05 * hear.speed;
      next.el.play().then(go, () => {});
    };
    next.el.addEventListener('canplay', swap);
  }
  let soon = 0;
  const mixSoon = (ms = 90) => {
    clearTimeout(soon);
    soon = setTimeout(mix, ms);
  };

  // ---- one note, when you pick it
  const tapped = new Map();
  let ringing = null;
  async function tap(notes) {
    if (playing || !notes.length) return;
    await ready;
    if (!out) return;
    const key = JSON.stringify(notes);
    try {
      if (!tapped.has(key)) {
        const set = await loadStrings(part.kind, rate);
        const di = playStrings(set, notes.map((n) => ({ ...n, t: 0.01, dur: Math.min(0.7, Math.max(0.35, n.dur || 0.5)) })), 0, 1.1, rate, loud);
        tapped.set(key, await renderTone(rig.tone, di, rate, knobs()));
        if (tapped.size > 60) tapped.delete(tapped.keys().next().value);
      }
      const { L, R } = tapped.get(key);
      const buf = out.ctx.createBuffer(2, L.length, rate);
      buf.copyToChannel(L, 0);
      buf.copyToChannel(R, 1);
      if (ringing) ringing.stop();
      if (playing || !alive) return;
      const s = out.ctx.createBufferSource();
      const g = out.ctx.createGain();
      g.gain.value = 0.8 * hear.vc;
      s.buffer = buf;
      s.connect(g).connect(out.node);
      s.start();
      ringing = s;
      s.onended = () => ringing === s && (ringing = null);
    } catch (_) {}
  }

  return {
    load,
    /** The chart as it is now (events): heard a moment later. */
    async chart(events) {
      wanted = soundsOf(events);
      if (!chart) return;
      await playChart();
      mixSoon(30);
    },
    prime: (events) => (wanted = soundsOf(events)),
    mix: mixSoon,
    tap,
    get hasTake() {
      return !!take;
    },
    get hasBack() {
      return !!back;
    },
    get playing() {
      return playing;
    },
    /** Song time. */
    get time() {
      return (decks[on].el.currentTime || 0) + from;
    },
    set time(t) {
      decks[on].el.currentTime = Math.max(0, Math.min(span - 0.02, t - from));
    },
    set speed(v) {
      for (const d of decks) d.el.playbackRate = v;
    },
    play() {
      const el = decks[on].el;
      if (!el.src) return;
      if (el.currentTime >= span - 0.05) el.currentTime = 0;
      level(decks[on], 1, 0.005);
      playing = true;
      onState(true);
      el.play().catch(() => {
        playing = false;
        onState(false);
      });
    },
    pause() {
      playing = false;
      onState(false);
      for (const d of decks) d.el.pause();
    },
    close() {
      alive = false;
      clearTimeout(soon);
      if (ringing) ringing.stop();
      for (const d of decks) {
        d.el.pause();
        if (d.gain) d.gain.disconnect();
        if (d.url) URL.revokeObjectURL(d.url);
      }
    },
  };
}
