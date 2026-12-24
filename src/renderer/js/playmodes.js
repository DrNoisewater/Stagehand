/**
 * The one instrument selector, used in Songs, in a song's details and on the play screen: an instrument button that
 * opens a list, and Vocals on or off beside it. And the small buttons on every song row (one click plays it that way).
 * The choice itself is in pick.js.
 */
import { state, setSelection, songModes, missingParts } from './store.js';
import { h, icon, esc, toast, showMenu } from './ui.js';
import * as actions from './actions.js';
import { INSTRUMENTS, instrumentOf, picked, setPick, canPlay, pickFor } from './pick.js';

const findBetter = (s) => import('./discover.js').then((d) => d.findBetter(s, missingParts(s)));

/**
 * Each song's instruments in the middle of its row: Lead, Rhythm, Bass, Piano, Drums, and only the words. Each is a button
 * that starts it, and makes it your choice. What the file doesn't have is crossed out (it says why, and offers to
 * find a better version). On a narrow window they fold into one button (CSS).
 */
const MARK = { lead: 'L', rhythm: 'R', bass: 'B', piano: icon('piano'), drums: icon('drums'), voice: icon('mic') };
export function modesHtml(s) {
  const m = songModes(s);
  const btns = INSTRUMENTS.map(([k, label]) => {
    const ok = canPlay(s, k);
    const why = m.noAudio ? 'Its audio wasn’t found' : 'not in this file';
    const mark = MARK[k].length === 1 ? `<span class="pm-l">${MARK[k]}</span>` : MARK[k];
    return `<button type="button" class="pm pm-${k}${ok ? '' : ' none'}" data-mode="${k}" ${ok ? '' : 'aria-disabled="true" '}title="${esc(ok ? `${label}: play ${s.title}` : `${label}: ${why}. Click to find a better version`)}" aria-label="${esc(`${label}: ${s.title}${ok ? '' : ` (${why})`}`)}">${mark}</button>`;
  }).join('');
  return `<div class="pm-row">${btns}<button type="button" class="pm-more" data-modes title="Play it on" aria-label="Play ${esc(s.title)} on">${icon('play')}<span>Play</span></button></div>`;
}

/** Plays a song on an instrument, which becomes your choice; or says why it can't and offers a better version. */
export function runMode(id, k) {
  const s = state.songs.get(id);
  if (!s) return;
  if (k === 'sing') (setPick({ v: true }), (k = picked().i)); // (older callers)
  if (k === 'karaoke') k = 'voice';
  const r = pickFor(s, { ...picked(), i: k });
  if (!r.ok) {
    return toast({
      title: `${instrumentOf(k)[1]} isn’t in this file`,
      message: r.why,
      kind: 'info',
      actions: [{ label: 'Find a better version', onClick: () => findBetter(s) }],
    });
  }
  setPick({ i: k });
  setSelection([id], { anchor: id, focus: id });
  return actions.playAlong(id);
}
/** Plays a song on what you last picked. */
export const runPicked = (id) => runMode(id, picked().i);

/** The list the instrument button opens. s: the song it's for (null: any). at: what's lit. go(i): one was picked. */
export function instrumentMenu(x, y, { s = null, at = picked().i, go = (i) => setPick({ i }) } = {}) {
  const items = INSTRUMENTS.map(([k, label, , ic]) => {
    const ok = !s || canPlay(s, k);
    return { label: ok ? label : `${label} (not in this file)`, icon: ic, hint: k === at ? '✓' : '', disabled: !ok, onClick: () => go(k) };
  });
  if (s && missingParts(s).length) items.push('-', { label: 'Find a better version', icon: 'search', onClick: () => findBetter(s) });
  return showMenu(x, y, [{ heading: true, label: 'Play on' }, ...items]);
}
export function modesMenu(id, x, y) {
  const s = state.songs.get(id);
  if (s) instrumentMenu(x, y, { s, at: pickFor(s).i, go: (k) => runMode(id, k) });
}

const under = (el) => {
  const r = el.getBoundingClientRect();
  return [r.left, r.bottom + 4];
};
/** The selector: [Piano ▾] [Vocals off]. s: the song it's for (null: any song). It repaints itself while it's on the page. */
export function pickButtons(s = null) {
  const inst = h('button.btn.pick-inst', { type: 'button', 'aria-haspopup': 'menu', title: 'What you play. It stays on this until you pick another' });
  const voice = h('button.btn.pick-voice', { type: 'button' });
  inst.onclick = (e) => {
    e.stopPropagation();
    instrumentMenu(...under(inst), { s, at: s ? pickFor(s).i : picked().i });
  };
  voice.onclick = () => setPick({ v: !picked().v });
  const el = h('div.pick', { role: 'group', 'aria-label': 'What you play' }, inst, voice);
  const paint = () => {
    const p = s ? pickFor(s) : { ...picked(), words: true };
    const [, name, , ic] = instrumentOf(p.i);
    inst.innerHTML = `${icon(ic)}<span>${name}</span>${icon('chevron')}`;
    inst.setAttribute('aria-label', `Play on: ${name}`);
    const only = p.i === 'voice'; // (only the words: they're on already)
    voice.disabled = only || !p.words;
    voice.setAttribute('aria-pressed', String(!!p.v || only));
    voice.innerHTML = `${icon('mic')}<span>${only ? 'Vocals on' : !p.words ? 'No words' : p.v ? 'Vocals on' : 'Vocals off'}</span>`;
    voice.title = only ? 'You’re singing: that’s all there is to play' : !p.words ? 'This file has no words to sing' : p.v ? 'You sing too, into a microphone. Click to only play' : 'Click to sing too, into a microphone, while you play';
  };
  paint();
  const heard = () => (el.isConnected || !el.__shown ? paint() : window.removeEventListener('play-pick', heard));
  window.addEventListener('play-pick', heard);
  requestAnimationFrame(() => (el.__shown = true));
  el.paint = paint;
  return el;
}

/** What to do next when something you need isn't plugged in, or null. Asks only for what you picked. */
async function missingGear(p) {
  if (p.i === 'piano') {
    const { keyboard } = await import('./midi.js');
    if (!keyboard.input && !(await keyboard.devices().catch(() => [])).length) return 'No piano found. Plug it in by USB and switch it on. You can open the part and look at it without one.';
  } else if (p.i !== 'voice' && p.i !== 'drums') {
    const { rig } = await import('./rig.js');
    if (!rig.on) return `Your ${p.i === 'bass' ? 'bass' : 'guitar'} isn’t connected. Plug in its cable, then switch it on at the bottom of the window. The song plays without it.`;
  }
  if (p.v || p.i === 'voice') {
    const { mic } = await import('./mic.js');
    if (!mic.on && !(await mic.devices().catch(() => [])).length) return 'No microphone found. Plug one in to sing.';
  }
  return null;
}

/** How a song's drum part is doing: '' (not yet), 'making' or 'ready'. null: nothing can say. */
export async function drumState(id) {
  try {
    const d = await import('./drumplay.js');
    return d.drumPartState ? (await d.drumPartState(id)) || '' : null;
  } catch (_) {
    return null;
  }
}

/**
 * A song's details: the selector, how its piano or drum part is doing, the Play button that says what it plays, and what to do
 * when something is missing. extra: more buttons beside Play.
 */
export function songPick(s, ...extra) {
  const line = h('div.pick-state', { role: 'status', hidden: true });
  const note = h('div.pick-note', { hidden: true });
  const play = h('button.btn.glow-primary', { type: 'button' });
  play.onclick = () => runPicked(s.id);
  const el = h('div.insp-pick', null, pickButtons(s), line, h('div.insp-play', null, play, ...extra), note);
  let asked = 0;
  async function paint() {
    const token = ++asked;
    const p = pickFor(s);
    play.innerHTML = `${icon(p.i === 'voice' ? 'mic' : 'play')}<span>${instrumentOf(p.i)[2]}</span>`;
    play.disabled = !p.ok;
    play.title = p.ok ? `${instrumentOf(p.i)[1]}${p.v ? ', and sing' : ''}` : p.why;
    if (!p.ok) {
      line.hidden = true;
      note.hidden = false;
      const better = h('button.pick-link', { type: 'button', text: 'Find a better version', onclick: () => findBetter(s) });
      return note.replaceChildren(h('span', { text: `${p.why} Pick another instrument, or ` }), better);
    }
    let part = null;
    if (p.i === 'piano') {
      const [saved, keys] = await Promise.all([import('./piano-saved.js'), import('./keys.js')]);
      part = saved.partState(s.id, keys.keysPrefs().arranger);
      if (token !== asked) return;
    }
    const drums = p.i === 'drums' ? await drumState(s.id) : null;
    if (token !== asked) return;
    line.hidden = !part && drums === null;
    if (drums !== null) {
      line.dataset.state = drums === 'ready' ? 'ready' : drums === 'making' ? 'creating' : 'none';
      line.replaceChildren(h('i'), h('span', { text: drums === 'ready' ? 'Drum part ready' : drums === 'making' ? 'Reading the drums' : 'No drum part yet' }));
      if (!drums) line.append(h('small', { text: 'It’s read from the song the first time you open it.' }));
    }
    if (part) {
      const NAME = { ready: 'Arrangement ready', creating: 'Creating the arrangement', attention: 'Needs attention', none: 'No arrangement yet' };
      line.dataset.state = part.state;
      line.replaceChildren(h('i'), h('span', { text: NAME[part.state] || NAME.none }));
      if (part.state === 'ready' || part.state === 'attention') {
        const again = h('button.pick-link', { type: 'button', text: part.state === 'ready' ? 'Regenerate' : 'Try again', title: 'Listens to the song and writes the piano part from the start. The saved one is kept until the new one is ready' });
        again.onclick = async () => {
          (await import('./piano-saved.js')).askAgain(s.id);
          runMode(s.id, 'piano');
        };
        line.append(again);
      }
      const why = part.why || (part.old ? 'Stagehand writes better parts now, so it will be written again when you open it.' : part.state === 'none' ? 'It’s written the first time you open it, then kept.' : '');
      if (why) line.append(h('small', { text: why }));
    }
    const gear = await missingGear(p).catch(() => null);
    if (token !== asked) return;
    note.hidden = !gear;
    note.textContent = gear || '';
  }
  paint();
  const heard = (e) => {
    if (!el.isConnected && el.__shown) return window.removeEventListener('play-pick', heard), window.removeEventListener('piano-part', heard), window.removeEventListener('drum-part', heard);
    if (e.type !== 'play-pick' && e.detail && e.detail.songId && e.detail.songId !== s.id) return;
    paint();
  };
  window.addEventListener('play-pick', heard);
  window.addEventListener('piano-part', heard);
  window.addEventListener('drum-part', heard);
  requestAnimationFrame(() => (el.__shown = true));
  return el;
}
