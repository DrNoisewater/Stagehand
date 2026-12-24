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
import { songSync } from './songsync.js';

const dB = (x) => 20 * Math.log10(Math.max(1e-6, x));

/** Which is louder, in words. a, b: how loud each has been lately (0 to 1); '' until both were heard. */
export function balanceWords(piano, song, who = 'Your piano') {
  const is = who.endsWith('drums') ? 'are' : 'is';
  if (!(piano > 0.0005) || !(song > 0.0005)) return '';
  const d = dB(piano) - dB(song);
  if (Math.abs(d) < 3) return `${who} ${is} about as loud as the song.`;
  return `${who} ${is} ${Math.abs(d) < 9 ? 'a little' : 'much'} ${d > 0 ? 'louder' : 'quieter'} than the song.`;
}

/** who(): 'piano' | 'drums' | 'guitar' | 'bass' | null (only the words). */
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
  // with a piano: one press towards whichever should be louder
  const louder = h('div.mx-louder', { role: 'group', 'aria-label': 'Which is louder', hidden: true });
  for (const [dir, ic, label] of [[1, 'piano', 'Piano louder'], [-1, 'music', 'Song louder']]) {
    const b = h('button.btn.small', { type: 'button', html: `${icon(ic)}<span>${label}</span>` });
    b.onclick = () => songSync.balance(dir);
    louder.append(b);
  }
  // and the notes in step with the song, on speakers that play it late
  const step = (dir, ic, title) => {
    const b = h('button.btn.small.mx-step', { type: 'button', title, 'aria-label': title, html: icon(ic) });
    b.onclick = () => songSync.nudge(dir);
    return b;
  };
  const ms = h('span.mx-ms', { role: 'status' });
  const nudge = h('div.mx-nudge', null, h('span.mx-on', { text: 'In time' }), step(-1, 'minus', 'Notes sooner'), ms, step(1, 'plus', 'Notes later'));
  const dots = h('span.mx-beats', { 'aria-hidden': 'true' });
  const tap = h('div.mx-tap', null, h('b', { text: 'Press any key with each beat' }), dots);
  const result = h('p.mx-result', { role: 'status' });
  const match = h('button.btn.small.mx-match', { type: 'button' });
  match.onclick = () => songSync.start();
  const sync = h('div.mx-row.mx-sync', { hidden: true }, nudge, tap, result, match);
  song.el.append(sync);
  const pop = h('div.hw-mixer', { role: 'dialog', 'aria-label': 'Mixer', hidden: true }, shut, song.el, you.el, louder, balance);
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
  const drums = () => who() === 'drums';
  const nameOfYours = (w) => (w === 'piano' ? 'Your piano' : w === 'drums' ? 'Your drums' : w === 'bass' ? 'Your bass' : 'Your guitar');
  // the drums' sound (drumsound.js): fetched the first time you're on them
  let drumSound = null;
  let drumsAsked = false;
  const loadDrums = () => {
    if (drumsAsked) return;
    drumsAsked = true;
    import('./drumsound.js')
      .then((m) => {
        drumSound = m.drumSound || null;
        if (drumSound && drumSound.addEventListener) drumSound.addEventListener('change', again);
        again();
      })
      .catch(() => {});
  };
  let drumsWere = 0.8;
  you.level.setAttribute('aria-label', 'Your volume');
  you.level.oninput = () => {
    const v = Number(you.level.value);
    if (piano()) pianoSound.setVolume(v);
    else if (drums()) drumSound && drumSound.setVolume(v);
    else stage.setYou(v);
    levels();
  };
  you.mute.onclick = () => {
    if (piano()) pianoSound.setMuted(!(pianoSound.muted || pianoSound.volume <= 0.005)), pianoSound.volume <= 0.005 && pianoSound.setVolume(0.8);
    else if (drums()) muteDrums();
    else if (rig.on) rig.setMuted(!rig.muted);
    levels();
  };
  function muteDrums() {
    if (!drumSound) return;
    const silent = drumSound.muted || drumSound.volume <= 0.005;
    if (drumSound.setMuted) drumSound.setMuted(!silent);
    else if (!silent) (drumsWere = drumSound.volume), drumSound.setVolume(0);
    if (silent && drumSound.volume <= 0.005) drumSound.setVolume(drumsWere || 0.8);
  }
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
    else if (w === 'drums') drumSound ? setLevel(you, drumSound.volume, !!drumSound.muted) : loadDrums();
    else if (w) setLevel(you, rig.knobs.volume ?? 0.7, !rig.on || !!rig.muted);
  }

  /** The timing row: the steps, or how the match is going. The same buttons stay, so a press is never lost. */
  function timing() {
    const on = who() === 'piano';
    louder.hidden = sync.hidden = !on;
    if (!on) return;
    const m = songSync.match;
    const at = m ? m.step : '';
    nudge.hidden = !!m;
    tap.hidden = at !== 'tap';
    result.hidden = at !== 'done' && at !== 'fail';
    const v = songSync.ms;
    ms.textContent = v ? `${v > 0 ? '+' : '−'}${Math.abs(v)} ms` : 'in step';
    ms.classList.toggle('on', !!v);
    if (at === 'tap') {
      while (dots.children.length < m.of) dots.append(h('i'));
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i < m.n));
    }
    if (!result.hidden) {
      result.classList.toggle('warn', at === 'fail');
      const how = `${Math.abs(m.ms)} ms ${m.ms > 0 ? 'late' : 'early'}`;
      result.innerHTML = icon(at === 'done' ? 'check' : 'alert');
      result.append(h('span', { text: at === 'done' ? (m.ms ? `Matched, ${how}` : pianoSound.on ? 'On time. Keys still late? Pick “The piano itself” below.' : 'On time: these speakers aren’t late.') : 'Couldn’t tell. One key, right with each beat.' }));
    }
    const label = at === 'tap' ? 'Stop' : 'Match';
    if (match.textContent !== label) match.textContent = label;
    match.title = at === 'tap' ? 'Never mind' : 'Set this by pressing a key with each beat';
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
    timing();
    const w = who();
    const s = await songOut();
    const p = w === 'piano' ? await pianoOut() : null;
    const all = w === 'piano' ? await outputs() : [];
    if (token !== asked) return;
    song.out.replaceChildren(h('span', { text: s.name }), h('i', { html: icon('chevron') }));
    song.out.title = s.name;
    say(
      song,
      s.lost ? `${s.lost} isn’t there now, so the song plays here. It goes back by itself when it’s there again.` : s.how === 'engine' && w !== 'piano' && w !== 'drums' ? 'Your guitar plays through the same speakers.' : w === 'piano' && !songSync.ms && (isPiano(s.name) || lateKind(s.name)) ? 'Out of step with you here? Press Match once: these speakers can play late, and the notes then wait for them.' : '',
      !!s.lost,
    );
    you.el.hidden = !w;
    balance.hidden = !w;
    if (!w) return;
    you.name.textContent = nameOfYours(w);
    you.from.hidden = keysIn.hidden = w !== 'piano';
    if (w === 'drums') {
      // no speaker choice of their own
      you.plays.hidden = true;
      you.row.hidden = !drumSound;
      return say(you, drumSound ? 'A kit that makes its own sound? Turn this down, or you hear every hit twice.' : '');
    }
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
    if (own) say(you, `Your piano makes the sound itself, so “Piano louder” turns the song down. ${isPiano(s.name) ? 'For both together, use the piano’s own volume knob.' : 'The piano’s own volume knob turns it up too.'}${usb && !isPiano(s.name) ? ' It takes sound by USB too: pick it under Song to hear both from the piano.' : ''}`);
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
    const b = w === 'piano' ? (pianoSound.on ? pianoSound.level() : 0) : w === 'drums' ? (drumSound && drumSound.level ? drumSound.level() || 0 : 0) : w && rig.on && !rig.muted ? (rig.levels() || {}).output || 0 : 0;
    song.live.style.transform = `scaleX(${Math.min(1, Math.sqrt(a) * 1.4).toFixed(3)})`;
    you.live.style.transform = `scaleX(${Math.min(1, Math.sqrt(b) * 1.4).toFixed(3)})`;
    heard.song = loud(a, heard.song);
    heard.you = loud(b, heard.you);
    const name = nameOfYours(w);
    const text = w === 'piano' && !pianoSound.on ? 'Stagehand can’t hear the piano’s own speakers, so set the two by ear.' : w === 'drums' && !(drumSound && drumSound.level) ? '' : balanceWords(heard.you, heard.song, name) || 'Play along for a moment to see which is louder.';
    if (balance.textContent !== text) balance.textContent = text;
  }

  function setOpen(on) {
    if (on === !pop.hidden) return;
    pop.hidden = !on;
    chip.setAttribute('aria-expanded', String(on));
    chip.setAttribute('aria-pressed', String(on));
    cancelAnimationFrame(raf);
    heard.song = heard.you = 0;
    // closed with the beats going: that's a “never mind” too
    if (!on && songSync.match && songSync.match.step === 'tap') songSync.stop();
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
  songSync.addEventListener('change', () => {
    if (pop.hidden) return;
    levels();
    timing();
  });
  // told when anything here changes somewhere else
  const again = () => !pop.hidden && paint();
  for (const x of [pianoSound, headSound, keyboard, rig]) x.addEventListener('change', again);
  for (const t of ['sink', 'route']) engine.addEventListener(t, again);
  let plug = 0;
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => (clearTimeout(plug), (plug = setTimeout(again, 1600))));
  return { chip, el: pop, setOpen, paint: again, get open() { return !pop.hidden; } };
}
