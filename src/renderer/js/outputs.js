/**
 * Where sound comes out, in words: the song's output, and your piano's when Stagehand makes its sound. Real names from
 * Windows, what it falls back to when a picked one is unplugged, and changing it from the play screen (mixer.js).
 *
 * Three ways the song can go: a Windows output (the usual), the guitar's sound engine (while a real guitar is plugged
 * in it has the speakers, and the song goes with it), or the Quest headset.
 */
import { engine, setSink } from './stage.js';
import { rig } from './rig.js';
import { headSound } from './headsound.js';
import { pianoSound } from './pianosound.js';
import { keyboard } from './midi.js';
import { api } from './api.js';
import { state } from './store.js';
import { h, showMenu, toast } from './ui.js';

const KEY = 'stagehand.outNames'; // names of outputs you picked, for when one isn't there to ask
const names = () => {
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}') || {};
  } catch (_) {
    return {};
  }
};
function keepName(id, label) {
  if (!id || !label) return;
  try {
    localStorage.setItem(KEY, JSON.stringify({ ...names(), [id]: label }));
  } catch (_) {}
}

/** The outputs Windows has now: [{ id, label }], with `.def` the name of the one Windows uses. */
export async function outputs() {
  let all = [];
  try {
    all = (await navigator.mediaDevices.enumerateDevices()).filter((d) => d.kind === 'audiooutput');
  } catch (_) {}
  const list = all.filter((d) => !['default', 'communications'].includes(d.deviceId)).map((d) => ({ id: d.deviceId, label: d.label || 'Speakers' }));
  const def = all.find((d) => d.deviceId === 'default');
  list.def = def && def.label ? def.label.replace(/^Default\s*[-–]\s*/i, '') : 'the speakers Windows uses';
  return list;
}

/** Is this output your piano? Pianos that take sound over USB show up under the same name as their keys. */
export function isPiano(label) {
  const plain = (s) => String(s || '').toLowerCase().replace(/speakers?|headphones?|usb|midi|audio|port|\d+-|[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => w.length > 2);
  const mine = plain(keyboard.name);
  const its = plain(label);
  return mine.length > 0 && mine.every((w) => its.includes(w));
}
const say = (label) => (isPiano(label) ? `Your piano’s speakers (${label})` : label);

/** Where the song plays: { id, name, key (always the same for the same speakers), how: 'windows' | 'engine' | 'headset', lost: the picked one that isn't there }. */
export async function songOut() {
  if (engine.headset) return { id: 'headset', name: 'Quest headset', key: 'headset', how: 'headset', lost: '' };
  if (engine.native) return { id: rig.outputId || '', name: say((rig.info && rig.info.outName) || 'your speakers'), key: (rig.info && rig.info.outName) || 'engine', how: 'engine', lost: headSound.want ? 'Quest headset' : '' };
  const list = await outputs();
  const id = engine.sinkId || '';
  const d = list.find((x) => x.id === id);
  if (d) keepName(d.id, d.label);
  const lost = headSound.want ? 'Quest headset' : id && !d ? names()[id] || 'The output you picked' : '';
  return { id: d ? id : '', name: say(d ? d.label : list.def), key: d ? d.label : list.def, how: 'windows', lost };
}
/** What the song can play on: [{ id, label, on, off (why it can't now) }]. */
export async function songOuts() {
  const now = await songOut();
  const headset = { id: 'headset', label: 'Quest headset', on: now.how === 'headset', off: headSound.ready ? '' : 'not connected' };
  if (engine.native) {
    const list = (await rig.devices()).outputs || [];
    return [...list.map((d) => ({ id: `rig:${d.id}`, label: say(d.label), on: now.how === 'engine' && (rig.outputId ? d.id === rig.outputId : d.isDefault) })), headset];
  }
  const list = await outputs();
  return [{ id: '', label: `The one Windows uses (${list.def})`, on: now.how === 'windows' && !engine.sinkId }, ...list.map((d) => ({ id: d.id, label: say(d.label), on: now.how === 'windows' && d.id === now.id })), headset];
}
/** Sends the song somewhere else. It's remembered (also as Settings › Output device). */
export async function setSongOut(id) {
  if (id === 'headset') return headSound.set('headset');
  if (headSound.want) headSound.set('pc');
  if (id.startsWith('rig:')) return rig.setOutput(id.slice(4)); // (the guitar goes with it: they share the sound engine)
  if (id) keepName(id, ((await outputs()).find((d) => d.id === id) || {}).label);
  state.settings = await api.settings.set({ ui: { sinkId: id } });
  await setSink(id);
}

/** Where your piano's sound comes from: { how: 'own' | 'song' | 'headset' | 'apart', name, lost }. */
export async function pianoOut() {
  if (!pianoSound.on) return { how: 'own', name: 'The piano’s own speakers', lost: '' };
  const sink = pianoSound.sink;
  if (!sink) {
    const s = await songOut();
    return { how: pianoSound.remote ? 'headset' : 'song', name: s.name, lost: '' };
  }
  const list = await outputs();
  const d = list.find((x) => x.id === sink);
  if (sink === 'default') return { how: 'apart', name: say(list.def), lost: '' };
  if (d) return keepName(d.id, d.label), { how: 'apart', name: say(d.label), lost: '' };
  return { how: 'apart', name: say(list.def), lost: names()[sink] || 'The output you picked' };
}
/** What your piano can play on: the same as the song, or one of its own. */
export async function pianoOuts() {
  const [list, song] = [await outputs(), await songOut()];
  // (while the guitar's sound engine has speakers to itself nothing else can use them: they're only there as "the same as the song")
  const taken = engine.native ? (rig.info && rig.info.outName) || '' : '';
  const at = pianoSound.sink;
  return [
    { id: '', label: `The same as the song (${song.name})`, on: !at },
    ...(song.how === 'headset' ? [{ id: 'default', label: `This computer (${list.def})`, on: at === 'default' }] : []),
    ...list.filter((d) => d.label !== taken).map((d) => ({ id: d.id, label: say(d.label), on: d.id === at })),
  ];
}
export async function setPianoOut(id) {
  if (id && id !== 'default') keepName(id, ((await outputs()).find((d) => d.id === id) || {}).label);
  pianoSound.setSink(id);
}

/** The one speaker picker: a menu under btn. get: songOuts or pianoOuts, set: setSongOut or setPianoOut. */
export async function speakerMenu(btn, get, set, done = () => {}) {
  const list = await get();
  const r = btn.getBoundingClientRect();
  showMenu(r.left, r.bottom + 4, [
    { heading: true, label: 'Play it on' },
    ...list.map((o) => ({
      label: o.off ? `${o.label} (${o.off})` : o.label,
      hint: o.on ? '✓' : '',
      disabled: !!o.off,
      onClick: async () => {
        try {
          await set(o.id);
        } catch (_) {
          toast({ title: 'Couldn’t use those speakers', message: 'Something else may have them to itself. The sound stays where it was.', kind: 'err' });
        }
        done();
      },
    })),
  ]);
}

/** A Settings row's control: the speakers in use now, and Change (the same picker as the Sound panel). */
export function speakerLink(done = () => {}) {
  const name = h('span', { text: 'Speakers: …' });
  const btn = h('button.btn.small.soft', { type: 'button', text: 'Change', 'aria-haspopup': 'menu' });
  const paint = async () => (name.textContent = `Speakers: ${(await songOut()).name}`);
  btn.onclick = () => speakerMenu(btn, songOuts, setSongOut, () => (paint(), done()));
  paint();
  return h('span.spk-link', null, name, btn);
}

/** A soft three-note chime on the song's own way out, at the song's volume. */
export async function songTest(level) {
  const { ctx, node } = await engine.extraOut();
  const t = ctx.currentTime + 0.05;
  [523.25, 659.25, 783.99].forEach((hz, i) => {
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = 'triangle';
    o.frequency.value = hz;
    g.gain.setValueAtTime(0, t + i * 0.16);
    g.gain.linearRampToValueAtTime(0.32 * level, t + i * 0.16 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0005, t + i * 0.16 + 0.7);
    o.connect(g).connect(node);
    o.start(t + i * 0.16);
    o.stop(t + i * 0.16 + 0.75);
  });
}
