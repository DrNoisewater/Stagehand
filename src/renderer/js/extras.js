/**
 * Add-ons: the optional downloads Stagehand can use (the stem engine now; the
 * chord transcriber and Rocksmith export tools as they arrive). Each one is
 * listed in Settings › Storage and add-ons with Get and Delete, and anything that needs
 * one asks for it with needExtra() instead of failing.
 *
 * To add one: an entry here with status(), get() and remove().
 */
import { api } from './api.js';
import { state, emit } from './store.js';
import { confirmDialog } from './ui.js';
import { MORE_PARTS } from './pianoparts.js';

export const EXTRAS = [
  {
    id: 'stems',
    title: 'Stem engine',
    what: 'Splits songs into instruments (Python, PyTorch and the Demucs model).',
    size: '1–3 GB',
    sizeKey: 'engine', // which cache:info figure is its size on disk
    async status() {
      const s = await api.engine.status().catch(() => null);
      state.engine = s || state.engine;
      return { installed: !!(s && s.installed) };
    },
    async get() {
      const { engineSetup } = await import('./dialogs.js');
      return engineSetup();
    },
    async remove() {
      await api.engine.remove();
      state.engine = { installed: false };
      emit('engine');
    },
    keeps: 'Stems you already separated are kept.',
    asks: true, // its setup window already asks before downloading
  },
  {
    // 4.50: a model trained on singers in real songs (RMVPE, MIT): reads the singer's notes off the
    // vocals stem for Sing along and the piano, far better than the built-in reader
    id: 'singer',
    title: 'Singer reader',
    what: 'Reads the singer’s notes from a split song much more accurately, for Sing along and the piano parts.',
    size: '345 MB',
    sizeKey: 'singer',
    async status() {
      return api.singer.status().catch(() => ({ installed: false }));
    },
    async get() {
      const { setJob } = await import('./activity.js');
      const job = (patch) => setJob('singer-get', { kind: 'update', label: 'Downloading the singer reader', song: '', ...patch });
      const off = api.on ? api.on('singer:progress', (p) => p && p.total && job({ state: 'running', progress: p.got / p.total, phase: `${Math.round(p.got / 1e6)} of ${Math.round(p.total / 1e6)} MB` })) : null;
      job({ state: 'running', progress: null, phase: 'Starting' });
      try {
        await api.singer.get();
        job({ state: 'done', progress: 1, phase: 'Ready: split songs’ singing is read with it from now on' });
      } catch (err) {
        job({ state: 'failed', progress: null, phase: (err && err.message) || 'The download failed' });
      } finally {
        if (typeof off === 'function') off();
      }
    },
    async remove() {
      await api.singer.remove();
    },
    keeps: 'Notes it already read are kept.',
  },
  {
    // 4.51, a test: Pop2Piano writes a two-hand piano cover of the song, to compare with Stagehand's own piano part
    id: 'pop2piano',
    hidden: !MORE_PARTS, // only listed while it's still installed, so it can be deleted
    title: 'Pop2Piano (test)',
    what: MORE_PARTS
      ? 'Writes a piano cover of a whole song, to compare with Stagehand’s own piano part (Piano part in the piano’s menu). Needs the stem engine.'
      : 'Not used at the moment: every song uses the Pianist part. Delete it to free the space.',
    size: 'about 300 MB',
    sizeKey: 'pianocover',
    async status() {
      return api.pianocover.status().catch(() => ({ installed: false }));
    },
    async get() {
      if (!(await api.pianocover.status().catch(() => ({}))).engine) {
        if (!(await needExtra('stems', 'Pop2Piano runs on the stem engine'))) return;
      }
      const { setJob } = await import('./activity.js');
      const job = (patch) => setJob('pianocover-get', { kind: 'update', label: 'Setting up Pop2Piano', song: '', ...patch });
      const off = api.on ? api.on('pianocover:progress', (p) => p && p.setup && job({ state: 'running', progress: p.value, phase: p.step })) : null;
      job({ state: 'running', progress: null, phase: 'Starting' });
      try {
        await api.pianocover.setup();
        job({ state: 'done', progress: 1, phase: 'Ready: choose Piano part › Pop2Piano in the piano’s menu' });
      } catch (err) {
        job({ state: 'failed', progress: null, phase: (err && err.message) || 'The setup failed' });
      } finally {
        if (typeof off === 'function') off();
      }
    },
    async remove() {
      await api.pianocover.remove();
    },
    keeps: 'Nothing else is touched.',
  },
];

export const extra = (id) => EXTRAS.find((x) => x.id === id);

/**
 * Something needs an add-on: true if it's there; otherwise asks to get it
 * (saying why) and starts the download. `why`: what it's needed for, plainly.
 */
export async function needExtra(id, why) {
  const x = extra(id);
  if (!x) return false;
  if ((await x.status()).installed) return true;
  if (x.asks) {
    await x.get();
    return (await x.status()).installed;
  }
  const yes = await confirmDialog({ title: `Get the ${x.title.toLowerCase()}?`, message: `${why} It needs the ${x.title.toLowerCase()} (${x.size}, a one-time download). You can delete it any time in Settings › Storage.`, confirm: 'Get it' });
  if (yes) await x.get();
  return false;
}

/** Deletes an add-on after asking. */
export async function removeExtra(id) {
  const x = extra(id);
  if (!x) return false;
  const ok = await confirmDialog({ title: `Delete the ${x.title.toLowerCase()}?`, message: `It can be downloaded again whenever something needs it.${x.keeps ? ` ${x.keeps}` : ''}`, confirm: 'Delete', danger: true });
  if (!ok) return false;
  await x.remove();
  return true;
}
