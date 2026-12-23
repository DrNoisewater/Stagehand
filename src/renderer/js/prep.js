/**
 * 4.65: what has to be made ready before a song can start: it's opened, split, and its piano part written. One list
 * with one bar, read by the piano's card on the PC and by the headset, so both always say the same thing. Pure.
 *
 * info: stage.loadInfo(). part: keys.prep() (null when this song isn't on the piano):
 *   { on: it's being written (or waits to be), saved: there's one, it's only being opened, pct, doing, failed }.
 * says: { doing, left, first } the split's own words (its step, the time left, which song is split before it).
 * Returns null when nothing is in the way, else { song, title, artist, steps: [{ id, name, state, pct }], doing, pct,
 * left, failed, play }. play: it can be played as it is, without waiting.
 */
const NAME = { open: 'Opening the song', stems: 'Splitting the song', part: 'Writing your piano part' };
// how much of the wait each one is, roughly (splitting is nearly always the long one)
const WEIGHS = { open: 0.04, stems: 0.7, part: 0.26 };

export function prepOf(info, part = null, says = {}) {
  const song = info && info.song;
  if (!song) return null;
  const st = info.waiting || null;
  const splits = !!st && (info.split || st.state !== 'ready'); // (split before: its stems only have to be read)
  // (open, but whether it's split first isn't known yet: still opening, or the headset would start counting you in)
  const opening = info.phase === 'loading' || !!info.deciding || (!!st && !splits);
  const broken = info.phase === 'error' ? info.error || 'Something went wrong.' : (part && part.failed) || '';
  if (info.cancelled && !(part && part.on)) return null;
  if (!opening && !st && !broken && !(part && part.on)) return null;

  const now = opening || info.phase === 'error' ? 'open' : splits ? 'stems' : 'part';
  const ids = ['open'];
  if (splits || info.split) ids.push('stems');
  if (part) ids.push('part');
  const pctOf = { open: null, stems: splits ? (st.state === 'ready' ? 1 : st.state === 'running' && st.progress > 0 ? Math.min(1, st.progress) : null) : null, part: part ? part.pct ?? null : null };
  const at = ids.indexOf(now);
  const steps = ids.map((id, i) => ({ id, name: id === 'part' && part.saved ? 'Opening your piano part' : NAME[id], state: i < at ? 'done' : i === at ? 'now' : 'next', pct: i < at ? 1 : i === at ? pctOf[id] : null }));
  let done = 0;
  let all = 0;
  for (const s of steps) {
    all += WEIGHS[s.id];
    done += WEIGHS[s.id] * (s.pct || 0);
  }
  const doing = broken
    ? ''
    : now === 'open'
      ? info.note || (st ? 'Loading the split song' : 'Getting its sound ready')
      : now === 'stems'
        ? st.state === 'queued' ? says.first || 'Another song is being split first' : st.state === 'ready' ? 'Loading the split song' : says.doing || 'Taking the instruments apart'
        : part.doing || 'Getting started';
  return {
    song: song.id,
    title: song.title || '',
    artist: song.artist || '',
    steps,
    doing,
    pct: done > 0 ? Math.round((done / all) * 1000) / 1000 : null,
    left: now === 'stems' ? says.left || '' : '',
    failed: broken,
    play: splits && !part && !broken,
  };
}

/** “Step 2 of 3 · ”, when there's more than one worth counting (opening it is over in a moment). */
export function stepSays(prep) {
  if (!prep) return '';
  const real = prep.steps.filter((s) => s.id !== 'open');
  const i = real.findIndex((s) => s.state === 'now');
  return real.length > 1 && i >= 0 ? `Step ${i + 1} of ${real.length} · ` : '';
}
