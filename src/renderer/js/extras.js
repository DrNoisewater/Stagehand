/**
 * Add-ons: the optional downloads Stagehand can use (the stem engine now; the
 * chord transcriber and Rocksmith export tools as they arrive). Each one is
 * listed in Settings › Storage with Get and Delete, and anything that needs
 * one asks for it with needExtra() instead of failing.
 *
 * To add one: an entry here with status(), get() and remove().
 */
import { api } from './api.js';
import { state, emit } from './store.js';
import { confirmDialog } from './ui.js';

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
