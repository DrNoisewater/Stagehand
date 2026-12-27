// What a piano part starts from: the song's guitar and bass charts, a beat
// grid that covers every note, and the bass line.
import { makeGrid } from './piano-arrange.js';

// A muted-only arrangement cannot carry a piano line. Keep trying the
// other charts (including bonus parts) before falling back to audio.
export async function loadPianoParts(list, read) {
  async function load(...types) {
    const candidates = list.filter(p => types.includes(p.type)).sort((a, b) =>
      Number(!!a.bonus) - Number(!!b.bonus) || Number(!!b.represent) - Number(!!a.represent)
      || types.indexOf(a.type) - types.indexOf(b.type));
    for (const p of candidates) {
      const tab = await read(p.id).catch(() => null);
      const playable = x => !x.mute && Number.isInteger(x.s) && x.s >= 0 && x.s < (p.type === 'bass' ? 4 : 6)
        && Number.isInteger(x.f) && x.f >= 0;
      if (tab?.notes?.some(playable) || tab?.chordEvents?.some(e => e.strings?.some(playable))) return tab;
    }
    return null;
  }
  const [lead, rhythm, bass] = await Promise.all([load('lead', 'combo'), load('rhythm'), load('bass')]);
  const tabs = [lead, rhythm, bass].filter(Boolean);
  if (!tabs.length) throw new Error('this song has no playable guitar or bass notes');
  return { lead, rhythm, bass, lyrics: tabs.find(t => t.lyrics?.length)?.lyrics || [],
    beats: tabs.find(t => t.beats?.length > 1)?.beats, length: Math.max(...tabs.map(t => t.length || 0)) };
}

// A partial beat map must not hide the pickup or the ending on the sheet.
// Extend at the local tempo only where there are notes beyond the map.
export function soloGrid(beats, length, events, lyrics, line) {
  const markers = [];
  for (const b of beats || []) {
    if (Number.isFinite(b?.t) && (!markers.length || b.t - markers.at(-1).t >= 0.05)) markers.push(b);
  }
  let first = Infinity, last = 0;
  for (const group of [events, lyrics, line || []]) {
    for (const n of group) {
      if (!Number.isFinite(n.t)) continue;
      first = Math.min(first, n.t);
      const release = n.end ?? n.t + (n.d || 0);
      last = Math.max(last, Number.isFinite(release) ? release : n.t);
    }
  }
  if (markers.length < 2) return makeGrid([], Math.max(length || 0, last));
  const start = markers[0].t, stop = markers.at(-1).t;
  const head = markers[1].t - start, tail = stop - markers.at(-2).t;
  if (first >= start && last < stop - tail / 8) return makeGrid(markers);
  const starts = [];
  markers.forEach((b, i) => { if (b.m >= 0) starts.push(i); });
  const meter = starts.length >= 2 ? starts.at(-1) - starts.at(-2) : 4;
  const before = Math.max(0, Math.ceil((start - first) / head));
  const extra = Math.max(0, Math.ceil((last - stop) / tail) + 1);
  const anchor = starts.at(-1) ?? 0;
  const at = i => ({ t: i < 0 ? start + i * head : stop + (i - markers.length + 1) * tail,
    m: (i - (i < 0 ? starts[0] || 0 : anchor)) % meter === 0 ? 0 : -1 });
  const padded = Array.from({ length: before }, (_, i) => at(i - before));
  if (starts.length === 0) markers.forEach((b, i) => { if (i % meter === 0) markers[i] = { ...b, m: i / meter }; });
  return makeGrid(padded.concat(markers, Array.from({ length: extra }, (_, i) => at(markers.length + i))));
}

// Respect an intentional rest in the bass chart. Only fill a substantial
// hole if the isolated track supports a phrase of distinct stable pitches.
export function bassLine(chart, audio) {
  if (!audio.length) return chart;
  const stem = audio.map(n => ({ ...n, stem: true }));
  if (!chart.length) return stem;
  const out = [...chart];
  let start = 0, cursor = 0;
  for (let i = 0; i <= chart.length; i++) {
    const stop = chart[i]?.t ?? Infinity;
    const fill = [];
    while (cursor < stem.length && stem[cursor].t < stop) {
      const n = stem[cursor++];
      if (n.t >= start + 0.12 && n.end <= stop - 0.08 && n.end - n.t >= 0.11) fill.push(n);
    }
    if (stop - start >= 1.5 && fill.length >= 3 && fill.some(n => n.low !== fill[0].low)) out.push(...fill);
    if (chart[i]) start = Math.max(start, chart[i].end, chart[i].t + 0.2);
  }
  return out.sort((a,b) => a.t - b.t);
}
