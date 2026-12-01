/**
 * A part for a song that doesn't have one (no bass chart, no guitar chart):
 * charted from the song's separated stem with the same listener your own
 * takes use, and kept as your own part of the song. Honest about it: a stem
 * is a recording pulled out of a mix, so quiet passages can be missed, and
 * lead and rhythm guitar share one stem (the card says so, the unsure spots
 * are marked, and the edit screen fixes the rest).
 */
import { api } from './api.js';
import { toast } from './ui.js';
import { loadTrackData } from './audio-engine.js';
import { finishTake } from './takepart.js';

const RATE = 48000;

/** Charts `kind` ('guitar' | 'bass') for a library song from its stems. */
export async function chartFromStems(song, kind) {
  const st = await api.stems.status(song.id).catch(() => null);
  if (!st || st.state !== 'ready' || !st.stems) {
    const { requestStems } = await import('./actions.js');
    toast({ title: 'This needs the song’s stems', message: 'Splitting it now. Choose this again once the stems are ready.', kind: 'info' });
    return requestStems([song.id]);
  }
  // the instrument's own stem; with a four-stem split, guitar is only in “other” (with keys and the rest)
  const want = kind === 'bass' ? ['bass'] : ['guitar', 'other'];
  const stem = want.map((n) => st.stems.find((x) => x.name === n)).find(Boolean);
  if (!stem) return toast({ title: `No ${kind} stem`, message: 'Split the stems again with a model that separates it.', kind: 'info' });
  const from = stem.name === 'other' ? 'the mixed “other” stem (guitar shares it with keys and the rest)' : `the separated ${stem.name} stem`;
  let data;
  try {
    data = await loadTrackData(stem.url, undefined, { rate: RATE });
  } catch (err) {
    return toast({ title: 'Couldn’t open the stem', message: err.message, kind: 'err' });
  }
  const w = data.wav;
  const pcm = new Int16Array(data.buffer, w.dataOffset, w.frames * w.channels);
  const mono = new Float32Array(w.frames);
  for (let i = 0; i < w.frames; i++) {
    let v = 0;
    for (let c = 0; c < w.channels; c++) v += pcm[i * w.channels + c];
    mono[i] = v / (32768 * w.channels);
  }
  // the song's tuning and bars, from a part it does have
  let tun = [];
  let cents = 0;
  let beats = [];
  let sections = [];
  try {
    const parts = await api.tab.list(song.id);
    const same = parts.find((p) => (kind === 'bass' ? p.type === 'bass' : p.type !== 'bass') && !p.mine) || parts.find((p) => !p.mine);
    if (same) {
      const tab = await api.tab.load(song.id, same.id);
      tun = tab.tuning || [];
      cents = tab.cents || 0;
      beats = tab.beats || [];
      sections = tab.sections || [];
    }
  } catch (_) {}
  const seconds = w.frames / w.sampleRate;
  const label = kind === 'bass' ? 'Bass' : 'Guitar';
  const ctx = {
    kind,
    drop: 0, // a stem sounds as the record does: written in the song's own tuning
    physical: Array.from({ length: 6 }, (_, i) => Number(tun[i]) || 0),
    capo: 0,
    cents,
    songId: song.id,
    title: `${song.title} · from ${stem.name === 'other' ? 'the “other” stem' : `the ${stem.name} stem`}`,
    songLength: song.length || seconds,
    beats,
    sections,
    delay: 0, // the stem is already on the song's clock
    source: `stem:${stem.name}`,
    cardTitle: `${label} from the stems`,
    name: (existing) => `${label} from the stems${existing.some((p) => /from the stems/.test(p.name)) ? ` ${existing.length + 1}` : ''}`,
  };
  toast({ title: `Charting the ${kind} from ${from}`, message: 'Quiet or buried passages can be missed: they’re marked for you to check.', kind: 'info', timeout: 6000 });
  const card = finishTake(
    { di: mono, rate: w.sampleRate, marks: [[0, 0, 1, true]], ctx },
    {
      onPlay: async (part) => {
        const { playAlong } = await import('./actions.js');
        await playAlong(song.id);
        const stage = await import('./stage.js');
        const first = part.tab.notes[0] || part.tab.chordEvents[0];
        stage.openPart(`mine:${part.id}`, first ? first.t - 2 : null);
      },
    }
  );
  card.setAudio(mono, mono); // Listen plays the stem itself
}
