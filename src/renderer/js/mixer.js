/**
 * The mixer on the play screen: the song, and what you play, side by side. It answers three things at a glance: where
 * the song is playing, where your own sound comes from, and which of the two is louder. Levels, mutes, the real names
 * of the speakers, and a quick sound test each. What Stagehand can't do is said right there.
 *
 * Every level and choice here is the same one as in Settings and on the ghost strip.
 */
import { h, icon, showMenu, toast } from './ui.js';
import * as stage from './stage.js';
import { rig, noteName } from './rig.js';
import { pianoSound } from './pianosound.js';
import { headSound } from './headsound.js';
import { keyboard } from './midi.js';
import { songOut, songOuts, setSongOut, pianoOut, pianoOuts, setPianoOut, songTest, outputs, isPiano } from './outputs.js';
import { lateKind } from './lateout.js';

const dB = (x) => 20 * Math.log10(Math.max(1e-6, x));

/** Which is louder, in words. a, b: how loud each has been lately (0 to 1); '' until both were heard. */
export function balanceWords(piano, song, who = 'Your piano') {
  if (!(piano > 0.0005) || !(song > 0.0005)) return '';
  const d = dB(piano) - dB(song);
  if (Math.abs(d) < 3) return `${who} is about as loud as the song.`;
  return `${who} is ${Math.abs(d) < 9 ? 'a little' : 'much'} ${d > 0 ? 'louder' : 'quieter'} than the song.`;
}

/** who(): 'piano' | 'guitar' | 'bass' | null (only the words). */
export function createMixer(root, { who }) {
  const { engine } = stage;
  const chip = h('button.hw-chip.hw-mixer-chip', { type: 'button', 'aria-expanded': 'false', title: 'Mixer: the song and what you play, how loud and on which speakers', html: `${icon('volume')}<span>Mixer</span>` });

  function strip(cls) {
    const name = h('b');
    const mute = h('button.mx-mute', { type: 'button' });
    const level = h('input.glow-range.mx-level', { type: 'range', min: '0', max: '1', step: '0.01' });
    const num = h('span.mx-num');
    const live = h('i.mx-live', null, h('i'));
    const out = h('button.btn.small.mx-out', { type: 'button', 'aria-haspopup': 'menu' });
    const test = h('button.btn.small.mx-test', { type: 'button', text: 'Test' });
    const from = h('div.mx-from.gseg', { role: 'group', hidden: true });
    const note = h('p.mx-note', { hidden: true });
    const row = h('div.mx-row', null, mute, h('div.mx-fader', null, level, live), num);
    const plays = h('div.mx-row.mx-plays', null, h('span.mx-on', { text: 'Plays on' }), out, test);
    const el = h(`section.mx-strip.${cls}`, null, h('div.mx-head', null, name), from, row, plays, note);
    return { el, name, mute, level, num, live: live.firstChild, out, test, from, note, row, plays, head: el.firstChild };
  }
  const song = strip('mx-song');
  const you = strip('mx-you');
  const balance = h('p.mx-balance', { role: 'status' });
  const keysIn = h('span.mx-keys');
  you.head.append(keysIn);
  const shut = h('button.mx-x', { type: 'button', title: 'Close', 'aria-label': 'Close the mixer', html: icon('x') });
  const pop = h('div.hw-mixer', { role: 'dialog', 'aria-label': 'Mixer', hidden: true }, shut, song.el, you.el, balance);
  root.append(pop);

  const say = (s, text, warn = false) => {
    s.note.hidden = !text;
    s.note.textContent = text || '';
    s.note.classList.toggle('warn', warn);
  };
  const setLevel = (s, v, off, silent = off || v <= 0.005) => {
    if (document.activeElement !== s.level || Number(s.level.value) !== v) s.level.value = String(v);
    s.level.style.setProperty('--p', `${Math.round(v * 100)}%`);
    s.num.textContent = String(Math.round(v * 100));
    s.el.classList.toggle('silent', silent);
    s.mute.setAttribute('aria-pressed', String(silent));
    s.mute.innerHTML = icon(silent ? 'volumeOff' : 'volume');
    s.mute.title = silent ? 'Turn it back on' : 'Silence it';
    s.mute.setAttribute('aria-label', s.mute.title);
  };

  // ---- the song
  song.name.textContent = 'Song';
  let songWas = 0.85;
  song.level.setAttribute('aria-label', 'Song volume');
  song.level.oninput = () => (stage.setSongLevel(Number(song.level.value)), levels());
  song.mute.onclick = () => {
    const v = stage.songLevel();
    if (v > 0.005) (songWas = v), stage.setSongLevel(0);
    else stage.setSongLevel(songWas || 0.85);
    levels();
  };
  song.out.onclick = () => pick(song.out, songOuts, setSongOut);
  song.test.onclick = () => songTest(stage.songLevel()).catch(() => toast({ title: 'No sound came out', message: 'Pick another output beside Test.', kind: 'err' }));

  // ---- what you play
  const piano = () => who() === 'piano';
  you.level.setAttribute('aria-label', 'Your volume');
  you.level.oninput = () => {
    const v = Number(you.level.value);
    if (piano()) pianoSound.setVolume(v);
    else stage.setYou(v);
    levels();
  };
  you.mute.onclick = () => {
    if (piano()) pianoSound.setMuted(!(pianoSound.muted || pianoSound.volume <= 0.005)), pianoSound.volume <= 0.005 && pianoSound.setVolume(0.8);
    else if (rig.on) rig.setMuted(!rig.muted);
    levels();
  };
  you.out.onclick = () => (piano() ? pick(you.out, pianoOuts, setPianoOut) : pick(you.out, songOuts, setSongOut));
  you.test.onclick = () => pianoSound.demo();
  for (const [on, label] of [[false, 'The piano itself'], [true, 'Stagehand']]) {
    const b = h('button', { type: 'button', text: label });
    b.onclick = async () => {
      const ok = await pianoSound.setOn(on);
      if (on && !ok) toast({ title: 'No piano found', message: keyboard.error || 'Plug it in by USB and switch it on.', kind: 'info' });
      paint();
    };
    you.from.append(b);
  }

  async function pick(btn, get, set) {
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
          } catch (e) {
            toast({ title: 'Couldn’t use those speakers', message: 'Something else may have them to itself. The sound stays where it was.', kind: 'err' });
          }
          paint();
        },
      })),
    ]);
  }

  function levels() {
    setLevel(song, stage.songLevel(), false);
    const w = who();
    if (w === 'piano') setLevel(you, pianoSound.volume, pianoSound.muted);
    else if (w) setLevel(you, rig.knobs.volume ?? 0.7, !rig.on || !!rig.muted);
  }

  const late = (ms, name) => {
    const kind = lateKind(name);
    if (kind === 'bluetooth') return 'That’s Bluetooth, so what you play is heard late. A cable is quicker.';
    if (kind === 'tv') return 'That’s a TV or screen, so what you play may be heard late. Its Game Mode helps, or use speakers on the computer.';
    return ms > 45 ? `You hear it about ${ms} ms after you play, which is late enough to feel. Other speakers, or a cable, may be quicker.` : '';
  };

  // the guitar's cable is in too, and its sound engine has the speakers to itself: the piano has to go through it
  const share = h('button.pick-link', { type: 'button', text: 'Let them share' });
  share.onclick = async () => {
    share.disabled = true;
    await rig.setEngine({ exclusive: false });
    share.disabled = false;
    paint();
  };
  let asked = 0;
  /** Everything but the moving meters. */
  async function paint() {
    if (pop.hidden) return;
    const token = ++asked;
    levels();
    const w = who();
    const s = await songOut();
    const p = w === 'piano' ? await pianoOut() : null;
    const all = w === 'piano' ? await outputs() : [];
    if (token !== asked) return;
    song.out.replaceChildren(h('span', { text: s.name }), h('i', { html: icon('chevron') }));
    song.out.title = s.name;
    say(
      song,
      s.lost ? `${s.lost} isn’t there now, so the song plays here. It goes back by itself when it’s there again.` : s.how === 'engine' && w !== 'piano' ? 'Your guitar plays through the same speakers.' : '',
      !!s.lost,
    );
    you.el.hidden = !w;
    balance.hidden = !w;
    if (!w) return;
    you.name.textContent = w === 'piano' ? 'Your piano' : w === 'bass' ? 'Your bass' : 'Your guitar';
    you.from.hidden = keysIn.hidden = w !== 'piano';
    if (w !== 'piano') {
      you.row.hidden = you.plays.hidden = !rig.on;
      you.test.hidden = true;
      const name = (rig.info && rig.info.outName) || s.name;
      you.out.replaceChildren(h('span', { text: name }), h('i', { html: icon('chevron') }));
      return say(you, !rig.on ? 'It isn’t connected. Plug in its cable and it starts by itself.' : rig.outputWarning || (rig.latencyMs ? `You hear it about ${rig.latencyMs} ms after you play.` : ''), !!(rig.on && rig.outputWarning));
    }
    [...you.from.children].forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === pianoSound.on)));
    you.from.setAttribute('aria-label', 'What makes your piano’s sound');
    const own = p.how === 'own';
    // its own speakers: nothing here can turn those up or down, so the level isn't offered
    you.row.hidden = own;
    you.plays.hidden = own;
    you.test.hidden = false;
    you.out.replaceChildren(h('span', { text: p.how === 'song' || p.how === 'headset' ? `The same as the song (${p.name})` : p.name }), h('i', { html: icon('chevron') }));
    you.out.title = p.name;
    const usb = all.find((d) => isPiano(d.label));
    if (own) say(you, `Your piano makes the sound itself. Its own volume knob sets how loud it is: Stagehand can’t change that.${usb ? ' It takes sound by USB too: pick it under Song to hear both from the piano.' : ''}`);
    else if (p.lost) say(you, `${p.lost} isn’t there now, so your piano plays on ${p.name}. It goes back by itself.`, true);
    else if (p.how === 'song' && engine.native && engine.alone) {
      say(you, `Your guitar’s cable is plugged in too, and it has these speakers to itself. Your piano goes through it, so you hear it about ${pianoSound.delayMs || 100} ms late. Pick other speakers for the piano, or `, true);
      you.note.append(share, ' (the guitar gets a few ms slower). And turn the piano’s own volume down, or you hear every note twice.');
    } else {
      const slow = p.how === 'headset' ? 'Through the headset you hear yourself a little late. This computer’s speakers are quicker.' : late(pianoSound.delayMs || 0, p.name);
      say(you, `${slow ? `${slow} ` : ''}Turn the piano’s own volume all the way down, or you hear every note twice.`, !!slow);
    }
    keysSay();
  }
  /** The keys coming in by USB (that's separate from the sound). */
  let lastKey = '';
  function keysSay() {
    const on = !!keyboard.input;
    keysIn.classList.toggle('on', on);
    keysIn.textContent = on ? `${keyboard.name}${lastKey ? ` · ${lastKey}` : ' · press a key'}` : 'No piano plugged in';
    keysIn.title = on ? 'The keys you press reach Stagehand by USB. That works whichever speakers you use' : 'Plug it in by USB and switch it on';
  }
  keyboard.addEventListener('note', (e) => {
    if (pop.hidden || !e.on) return;
    lastKey = `${noteName(e.midi)}${Math.floor(e.midi / 12) - 1}`;
    keysSay();
    keysIn.classList.remove('hit');
    void keysIn.offsetWidth;
    keysIn.classList.add('hit');
  });

  // ---- the meters, and which is louder
  let raf = 0;
  const heard = { song: 0, you: 0 };
  const loud = (now, was) => (now > 0.003 ? (was ? was + (now - was) * 0.03 : now) : was); // about the last second of sound
  let at = 0;
  function tick(now) {
    raf = requestAnimationFrame(tick);
    if (now - at < 48) return;
    at = now;
    const w = who();
    const a = engine.playing && engine.masterLevel ? engine.masterLevel() : 0;
    const b = w === 'piano' ? (pianoSound.on ? pianoSound.level() : 0) : w && rig.on && !rig.muted ? (rig.levels() || {}).output || 0 : 0;
    song.live.style.transform = `scaleX(${Math.min(1, Math.sqrt(a) * 1.4).toFixed(3)})`;
    you.live.style.transform = `scaleX(${Math.min(1, Math.sqrt(b) * 1.4).toFixed(3)})`;
    heard.song = loud(a, heard.song);
    heard.you = loud(b, heard.you);
    const name = w === 'piano' ? 'Your piano' : w === 'bass' ? 'Your bass' : 'Your guitar';
    const text = w === 'piano' && !pianoSound.on ? 'Stagehand can’t hear the piano’s own speakers, so set the two by ear.' : balanceWords(heard.you, heard.song, name) || 'Play along for a moment to see which is louder.';
    if (balance.textContent !== text) balance.textContent = text;
  }

  function setOpen(on) {
    if (on === !pop.hidden) return;
    pop.hidden = !on;
    chip.setAttribute('aria-expanded', String(on));
    chip.setAttribute('aria-pressed', String(on));
    cancelAnimationFrame(raf);
    heard.song = heard.you = 0;
    if (!on) return;
    const r = chip.getBoundingClientRect();
    const R = root.getBoundingClientRect();
    pop.style.right = `${Math.max(12, Math.round(R.right - r.right))}px`;
    pop.style.top = `${Math.round(r.bottom - R.top + 8)}px`;
    paint();
    raf = requestAnimationFrame(tick);
  }
  chip.onclick = () => setOpen(pop.hidden);
  shut.onclick = () => (setOpen(false), chip.focus());
  pop.addEventListener('keydown', (e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false)));
  // told when anything here changes somewhere else
  const again = () => !pop.hidden && paint();
  for (const x of [pianoSound, headSound, keyboard, rig]) x.addEventListener('change', again);
  for (const t of ['sink', 'route']) engine.addEventListener(t, again);
  let plug = 0;
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => (clearTimeout(plug), (plug = setTimeout(again, 1600))));
  return { chip, el: pop, setOpen, paint: again, get open() { return !pop.hidden; } };
}
