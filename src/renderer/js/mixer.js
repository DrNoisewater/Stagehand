/**
 * Sound: the one place for every level. The song, you (whatever you play, or your voice), the song's parts, the
 * speakers and whether the notes are in time. The same panel opens on the play screen and sits in Now playing.
 *
 * The song's level and yours are shared with the bottom bar, the guitar card and the ghost strip (soundlevels.js).
 */
import { h, icon, toast } from './ui.js';
import * as stage from './stage.js';
import { rig, noteName } from './rig.js';
import { pianoSound } from './pianosound.js';
import { headSound } from './headsound.js';
import { keyboard } from './midi.js';
import { songOut, songOuts, setSongOut, pianoOut, pianoOuts, setPianoOut, speakerMenu, songTest, outputs, isPiano } from './outputs.js';
import { lateKind } from './lateout.js';
import { songSync } from './songsync.js';
import { autotune } from './autotune.js';
import * as levels from './soundlevels.js';
import { state, on, splitFirst } from './store.js';

const dB = (x) => 20 * Math.log10(Math.max(1e-6, x));

/** Which is louder, in words. a, b: how loud each has been lately (0 to 1); '' until both were heard. */
export function balanceWords(piano, song, who = 'Your piano') {
  if (!(piano > 0.0005) || !(song > 0.0005)) return '';
  const d = dB(piano) - dB(song);
  if (Math.abs(d) < 3) return `${who} is about as loud as the song.`;
  return `${who} is ${Math.abs(d) < 9 ? 'a little' : 'much'} ${d > 0 ? 'louder' : 'quieter'} than the song.`;
}

/**
 * The panel. who(): what you play, when it isn't what soundlevels says. check(): open the Timing check.
 * Returns { el, paint, stop }. It keeps itself up to date while it's on the screen.
 */
export function soundPanel({ who = levels.who, check = null, shown = () => true } = {}) {
  const { engine } = stage;
  const el = h('div.snd');
  const live = () => el.isConnected && !el.closest('[hidden]') && shown();

  const muteBtn = () => h('button.mx-mute', { type: 'button' });
  function strip(cls) {
    const name = h('b');
    const mute = muteBtn();
    const level = h('input.glow-range.mx-level', { type: 'range', min: '0', max: '1', step: '0.01' });
    const num = h('span.mx-num');
    const meter = h('i.mx-live', null, h('i'));
    const note = h('p.mx-note', { hidden: true });
    const row = h('div.mx-row', null, mute, h('div.mx-fader', null, level, meter), num);
    const head = h('div.mx-head', null, name);
    const box = h(`section.mx-strip.${cls}`, null, head, row, note);
    return { el: box, head, name, mute, level, num, live: meter.firstChild, row, note };
  }
  const song = strip('mx-song');
  const you = strip('mx-you');
  const say = (node, text, warn = false) => {
    node.hidden = !text;
    node.textContent = text || '';
    node.classList.toggle('warn', warn);
  };
  const setLevel = (s, x) => {
    const v = String(x.level);
    if (s.level.value !== v) s.level.value = v;
    s.level.style.setProperty('--p', `${Math.round(x.level * 100)}%`);
    s.num.textContent = String(Math.round(x.level * 100));
    s.el.classList.toggle('silent', x.muted);
    s.mute.setAttribute('aria-pressed', String(x.muted));
    s.mute.innerHTML = icon(x.muted ? 'volumeOff' : 'volume');
    s.mute.title = x.muted ? 'Turn it back on' : 'Silence it';
    s.mute.setAttribute('aria-label', s.mute.title);
  };

  // ---- the song
  song.name.textContent = 'Song';
  song.level.setAttribute('aria-label', 'Song volume');
  song.level.oninput = () => levels.setSong(Number(song.level.value));
  song.mute.onclick = () => levels.muteSong(!levels.song().muted);

  // ---- you
  const keysIn = h('span.mx-keys');
  const from = h('div.mx-from.gseg', { role: 'group', 'aria-label': 'What makes your piano’s sound', hidden: true });
  const hearMe = h('button.btn.small', { type: 'button', text: 'Hear my voice', hidden: true });
  const balance = h('p.mx-balance', { role: 'status' });
  you.head.append(keysIn);
  you.head.after(from);
  you.el.append(hearMe, balance);
  you.level.oninput = () => levels.setYou(Number(you.level.value), who());
  you.mute.onclick = () => levels.muteYou(!levels.you(who()).muted, who());
  hearMe.onclick = () => autotune.setHear(true);
  for (const [stagehand, label] of [[false, 'The piano itself'], [true, 'Stagehand']]) {
    const b = h('button', { type: 'button', text: label });
    b.onclick = async () => {
      const ok = await pianoSound.setOn(stagehand);
      if (stagehand && !ok) toast({ title: 'No piano found', message: keyboard.error || 'Plug it in by USB and switch it on.', kind: 'info' });
      paint();
    };
    from.append(b);
  }
  // the guitar's cable is in too, and its sound engine has the speakers to itself: the piano has to go through it
  const share = h('button.pick-link', { type: 'button', text: 'Let them share' });
  share.onclick = async () => {
    share.disabled = true;
    await rig.setEngine({ exclusive: false });
    share.disabled = false;
    paint();
  };

  // ---- the song's parts
  const parts = h('section.mx-parts');
  const stemRows = new Map(); // name → { row, sw, fader, solo, bar }
  let partsKey = '';
  const stemOfYours = () => ({ guitar: 'guitar', bass: 'bass', piano: 'piano', voice: 'vocals' })[who()];
  const nothingToSplit = (s) => !s || s.piece || s.riff; // (sheet music and riffs)
  function paintParts() {
    const s = stage.current();
    const stems = stage.stems();
    const st = (s && state.stems.get(s.id)) || stage.stemStatus() || {};
    const busy = st.state === 'running' || st.state === 'queued';
    const mine = stems.includes(stemOfYours()) ? stemOfYours() : null;
    const key = nothingToSplit(s) ? '' : `${s.id}|${stems.join()}|${mine}|${stems.length ? '' : busy ? st.state : 'none'}`;
    parts.hidden = !key;
    if (!key) {
      partsKey = '';
      return;
    }
    if (key !== partsKey) {
      partsKey = key;
      buildParts(s, stems, mine, busy ? st.state : 'none');
    }
    if (!stems.length) {
      if (busy) {
        parts.querySelector('.snd-split b').textContent = st.state === 'queued' ? 'Waiting to split this song' : `Splitting instruments, ${Math.round((st.progress || 0) * 100)}%`;
        parts.querySelector('.snd-split .meter-bar > i').style.transform = `scaleX(${(st.progress || 0).toFixed(3)})`;
        parts.querySelector('.snd-split span').textContent = st.state === 'queued' ? `${splitFirst()}. This one is next.` : 'The whole song keeps playing meanwhile.';
      }
      return;
    }
    for (const [name, r] of stemRows) {
      const v = stage.stemVolume(name);
      const silent = v.muted || v.volume <= 0.005;
      const gel = v.muted ? '#4a5068' : stage.GEL[name][1];
      r.row.classList.toggle('off', v.muted);
      r.row.classList.toggle('zero', silent);
      r.row.style.setProperty('--gel', gel);
      if (r.fader.value !== String(v.volume)) r.fader.value = String(v.volume);
      r.fader.style.setProperty('--g', gel);
      r.fader.style.setProperty('--p', `${Math.round(v.volume * 100)}%`);
      r.sw.setAttribute('aria-pressed', String(!v.muted));
      r.solo.setAttribute('aria-pressed', String(v.solo));
    }
    if (mine) {
      const out = stage.stemVolume(mine).muted;
      const take = parts.querySelector('.snd-take');
      take.textContent = out ? 'Put my part back' : 'Take my part out';
      take.title = `Turn the ${stage.STEM_LABEL[mine].toLowerCase()} in the song ${out ? 'back on' : 'off'} so you can do it yourself`;
    }
    parts.querySelector('.snd-hint').hidden = engine.mode === 'stems';
    for (const b of parts.querySelectorAll('.snd-hear button')) b.setAttribute('aria-pressed', String(b.dataset.mode === engine.mode));
  }
  function buildParts(s, stems, mine, split) {
    parts.innerHTML = '';
    stemRows.clear();
    const head = h('div.sec-head', null, h('span', { text: 'Song parts' }), h('span.grow'));
    parts.append(head);
    if (!stems.length) {
      const box = h('div.np-callout.snd-split', { 'data-split': split });
      if (split === 'none') {
        const go = h('button.btn.glow-primary', { type: 'button', html: `${icon('split')}<span>Split stems</span>` });
        go.onclick = () => stage.requestStemsNow();
        box.append(h('span', { text: 'Split this song to turn any instrument up, down or off, and take your part out.' }), go);
      } else box.append(h('b'), h('div.meter-bar', null, h('i')), h('span'));
      parts.append(box);
      return;
    }
    if (mine) {
      const take = h('button.btn.small.soft.snd-take', { type: 'button' });
      take.onclick = () => stage.setStem(mine, { muted: !stage.stemVolume(mine).muted });
      head.append(take);
    }
    parts.append(h('div.np-hint.snd-hint', { text: 'You’re hearing the original mix. Switch to Stems to use these.' }));
    const list = h('div.stem-list');
    const names = stage.stemNames().filter((n) => stems.includes(n));
    if (mine) names.sort((a, b) => (b === mine) - (a === mine));
    for (const name of names) {
      const label = stage.STEM_LABEL[name];
      const bar = h('span.gelbar');
      const fader = h('input.glow-range', { type: 'range', min: '0', max: '1', step: '0.001', 'aria-label': `${label} level`, title: 'Double-click to reset' });
      fader.oninput = () => stage.setStem(name, { volume: Number(fader.value) });
      fader.ondblclick = () => stage.setStem(name, { volume: 0.8 });
      const solo = h('button.solo-btn', { type: 'button', text: 'S', title: `Solo ${label}` });
      solo.onclick = () => stage.setStem(name, { solo: !stage.stemVolume(name).solo });
      const sw = h('button.switch', { type: 'button', 'aria-label': `${label} on or off` });
      sw.onclick = () => stage.setStem(name, { muted: !stage.stemVolume(name).muted });
      const row = h('div.stem-row', null, bar, h('span.sn', null, h('b', { text: label }), name === mine ? h('span.tag', { text: 'your part', title: 'The recorded part you play. You, live, are the level above.' }) : null), h('i.snd-off', { html: icon('volumeOff') }), fader, solo, sw);
      stemRows.set(name, { row, sw, fader, solo, bar });
      list.append(row);
    }
    const hear = h('div.gseg.snd-hear', { role: 'group', 'aria-label': 'What you hear' });
    for (const [mode, text, title] of [['mix', 'Original mix', 'Hear the original song (M)'], ['stems', 'Stems', 'Hear the stems, with your mix (M)']]) {
      const b = h('button', { type: 'button', text, title, 'data-mode': mode });
      b.onclick = () => {
        stage.setMode(mode);
        paint();
      };
      hear.append(b);
    }
    const keep = h('input', { type: 'checkbox', checked: stage.remembersMix(s.id) ? true : null });
    keep.onchange = () => stage.setRemembersMix(s.id, keep.checked);
    parts.append(list, hear, h('label.check', null, keep, `Remember this mix for ${s.title}`));
  }

  // ---- speakers, folded away
  function fold(cls, label) {
    const now = h('span.mx-now');
    const body = h('div.mx-body', { hidden: true });
    const head = h('button.mx-fold', { type: 'button', 'aria-expanded': 'false' }, h('b', { text: label }), now, h('i', { html: icon('chevron') }));
    head.onclick = () => {
      body.hidden = !body.hidden;
      head.setAttribute('aria-expanded', String(!body.hidden));
    };
    return { el: h(`section.mx-sec.${cls}`, null, head, body), now, body };
  }
  const spk = fold('mx-speakers', 'Speakers');
  const picker = (cls, label) => {
    const out = h('button.btn.small.mx-out', { type: 'button', 'aria-haspopup': 'menu' });
    const test = h('button.btn.small.mx-test', { type: 'button', text: 'Test' });
    const text = h('span.mx-on', { text: label });
    return { el: h(`div.mx-row.${cls}`, null, text, out, test), text, out, test };
  };
  const songPick = picker('mx-song-out', 'Song on');
  const youPick = picker('mx-you-out', 'You on');
  const spkWarn = h('p.mx-note', { hidden: true }); // (seen with the section folded too)
  spk.body.append(songPick.el, youPick.el);
  spk.el.append(spkWarn);
  const named = (btn, name) => {
    btn.replaceChildren(h('span', { text: name }), h('i', { html: icon('chevron') }));
    btn.title = name;
  };
  songPick.out.onclick = () => speakerMenu(songPick.out, songOuts, setSongOut, paint);
  songPick.test.onclick = () => songTest(stage.songLevel()).catch(() => toast({ title: 'No sound came out', message: 'Pick another output beside Test.', kind: 'err' }));
  youPick.out.onclick = () => (who() === 'piano' ? speakerMenu(youPick.out, pianoOuts, setPianoOut, paint) : speakerMenu(youPick.out, songOuts, setSongOut, paint));
  youPick.test.onclick = () => pianoSound.demo();

  // ---- in time: the notes and the music together, for everything you play
  const time = fold('mx-time', 'In time');
  const step = (dir, ic, title) => {
    const b = h('button.btn.small.mx-step', { type: 'button', title, 'aria-label': title, html: icon(ic) });
    b.onclick = () => songSync.nudge(dir);
    return b;
  };
  const ms = h('span.mx-ms', { role: 'status' });
  const nudge = h('div.mx-nudge', null, h('span.mx-on', { text: 'These speakers are late' }), step(-1, 'minus', 'Notes sooner'), ms, step(1, 'plus', 'Notes later'));
  const dots = h('span.mx-beats', { 'aria-hidden': 'true' });
  const tap = h('div.mx-tap', null, h('b', { text: 'Press any key with each beat' }), dots);
  const result = h('p.mx-result', { role: 'status' });
  const match = h('button.btn.small.mx-match', { type: 'button' });
  match.onclick = () => songSync.start();
  const hint = h('p.mx-note', { hidden: true });
  time.body.append(h('div.mx-row.mx-sync', null, nudge, tap, result, match), hint);
  if (check) {
    const link = h('button.pick-link', { type: 'button', text: 'Timing check' });
    link.onclick = () => check();
    time.body.append(h('p.mx-note', null, 'Notes against the picture: ', link));
  }

  el.append(song.el, you.el, parts, spk.el, time.el);

  /** The timing row: the steps, or how the match is going. The same buttons stay, so a press is never lost. */
  function timing() {
    const m = songSync.match;
    const at = m ? m.step : '';
    nudge.hidden = !!m;
    tap.hidden = at !== 'tap';
    result.hidden = at !== 'done' && at !== 'fail';
    // (Match reads your presses on a piano keyboard)
    match.hidden = who() !== 'piano' && !keyboard.input && !m;
    const v = songSync.ms;
    const words = v ? `${v > 0 ? '+' : '−'}${Math.abs(v)} ms` : '✓';
    time.now.textContent = words;
    time.now.classList.toggle('on', !!v);
    ms.textContent = v ? words : 'in step';
    ms.classList.toggle('on', !!v);
    if (at === 'tap') {
      while (dots.children.length < m.of) dots.append(h('i'));
      [...dots.children].forEach((d, i) => d.classList.toggle('on', i < m.n));
    }
    if (!result.hidden) {
      result.classList.toggle('warn', at === 'fail');
      const how = `${Math.abs(m.ms)} ms ${m.ms > 0 ? 'late' : 'early'}`;
      result.innerHTML = icon(at === 'done' ? 'check' : 'alert');
      result.append(h('span', { text: at === 'done' ? (m.ms ? `Matched, ${how}` : who() === 'piano' && pianoSound.on ? 'On time. Keys still late? Pick “The piano itself” above.' : 'On time: these speakers aren’t late.') : 'Couldn’t tell. One key, right with each beat.' }));
    }
    const label = at === 'tap' ? 'Stop' : 'Match';
    if (match.textContent !== label) match.textContent = label;
    match.title = at === 'tap' ? 'Never mind' : 'Set this by pressing a key with each beat';
  }

  const late = (delay, name) => {
    const kind = lateKind(name);
    if (kind === 'bluetooth') return 'That’s Bluetooth, so what you play is heard late. A cable is quicker.';
    if (kind === 'tv') return 'That’s a TV or screen, so what you play may be heard late. Its Game Mode helps, or use speakers on the computer.';
    return delay > 45 ? `You hear it about ${delay} ms after you play, which is late enough to feel. Other speakers, or a cable, may be quicker.` : '';
  };

  /** The sliders and mutes (cheap: asked for at every change). */
  function paintLevels() {
    setLevel(song, levels.song());
    const x = levels.you(who());
    setLevel(you, x);
    you.name.textContent = x.name;
  }

  let asked = 0;
  /** Everything but the moving meters. */
  async function paint() {
    if (!live()) return;
    start();
    const token = ++asked;
    const w = who();
    paintLevels();
    paintParts();
    timing();
    const s = await songOut();
    const p = w === 'piano' ? await pianoOut() : null;
    const all = w === 'piano' ? await outputs() : [];
    if (token !== asked) return;
    const x = levels.you(w);
    const strings = w === 'guitar' || w === 'bass';
    spk.now.textContent = s.name;
    named(songPick.out, s.name);
    say(spkWarn, s.lost ? `${s.lost} isn’t there now, so the song plays here. It goes back by itself when it’s there again.` : strings && rig.on && rig.outputWarning ? rig.outputWarning : '', true);
    say(hint, !songSync.ms && (isPiano(s.name) || lateKind(s.name)) ? 'Out of step? Press Match once, or use − and +: these speakers can play late, and the notes then wait for them.' : '');
    from.hidden = keysIn.hidden = w !== 'piano';
    hearMe.hidden = !(w === 'voice' && !autotune.picked);
    balance.hidden = w === 'voice' || !x.usable;
    youPick.el.hidden = w === 'voice' || (strings && !rig.on) || (w === 'piano' && p.how === 'own');
    youPick.test.hidden = w !== 'piano';
    youPick.text.textContent = `${x.name.replace('Your ', '').replace(/^./, (c) => c.toUpperCase())} on`;
    if (w !== 'piano') {
      you.row.hidden = !x.usable;
      if (strings) named(youPick.out, (rig.info && rig.info.outName) || s.name);
      return say(you.note, x.why || (strings && rig.latencyMs ? `You hear it about ${rig.latencyMs} ms after you play.` : ''));
    }
    [...from.children].forEach((b, i) => b.setAttribute('aria-pressed', String(!!i === pianoSound.on)));
    const own = p.how === 'own';
    // its own speakers: nothing here can turn those up or down, so the level isn't offered
    you.row.hidden = own;
    if (!own) named(youPick.out, p.how === 'song' || p.how === 'headset' ? `The same as the song (${p.name})` : p.name);
    const usb = all.find((d) => isPiano(d.label));
    if (own) say(you.note, `Your piano makes the sound itself, so use its own volume knob, and Song above. ${usb && !isPiano(s.name) ? 'It takes sound by USB too: pick it under Speakers to hear both from the piano.' : ''}`);
    else if (p.lost) say(you.note, `${p.lost} isn’t there now, so your piano plays on ${p.name}. It goes back by itself.`, true);
    else if (p.how === 'song' && engine.native && engine.alone) {
      say(you.note, `Your guitar’s cable is plugged in too, and it has these speakers to itself. Your piano goes through it, so you hear it about ${pianoSound.delayMs || 100} ms late. Pick other speakers for the piano, or `, true);
      you.note.append(share, ' (the guitar gets a few ms slower). And turn the piano’s own volume down, or you hear every note twice.');
    } else {
      const slow = p.how === 'headset' ? 'Through the headset you hear yourself a little late. This computer’s speakers are quicker.' : late(pianoSound.delayMs || 0, p.name);
      say(you.note, `${slow ? `${slow} ` : ''}Turn the piano’s own volume all the way down, or you hear every note twice.`, !!slow);
    }
    keysSay();
  }
  /** The keys coming in by USB (that's separate from the sound). */
  let lastKey = '';
  function keysSay() {
    const plugged = !!keyboard.input;
    keysIn.classList.toggle('on', plugged);
    keysIn.textContent = plugged ? `${keyboard.name}${lastKey ? ` · ${lastKey}` : ' · press a key'}` : 'No piano plugged in';
    keysIn.title = plugged ? 'The keys you press reach Stagehand by USB. That works whichever speakers you use' : 'Plug it in by USB and switch it on';
  }
  keyboard.addEventListener('note', (e) => {
    if (!e.on || !live()) return;
    lastKey = `${noteName(e.midi)}${Math.floor(e.midi / 12) - 1}`;
    keysSay();
    keysIn.classList.remove('hit');
    void keysIn.offsetWidth;
    keysIn.classList.add('hit');
  });

  // ---- the meters, and which is louder (only while it's on the screen)
  let raf = 0;
  const heard = { song: 0, you: 0 };
  const loud = (now, was) => (now > 0.003 ? (was ? was + (now - was) * 0.03 : now) : was); // about the last second of sound
  let at = 0;
  function tick(now) {
    if (!live()) return stop();
    raf = requestAnimationFrame(tick);
    if (now - at < 48) return;
    at = now;
    const w = who();
    const a = engine.playing && engine.masterLevel ? engine.masterLevel() : 0;
    const b = w === 'piano' ? (pianoSound.on ? pianoSound.level() : 0) : w !== 'voice' && rig.on && !rig.muted ? (rig.levels() || {}).output || 0 : 0;
    song.live.style.transform = `scaleX(${Math.min(1, Math.sqrt(a) * 1.4).toFixed(3)})`;
    you.live.style.transform = `scaleX(${Math.min(1, Math.sqrt(b) * 1.4).toFixed(3)})`;
    for (const [name, r] of stemRows) r.bar.style.setProperty('--glow', Math.min(0.9, engine.level(stage.trackIndex(name)) * 3.2).toFixed(2));
    heard.song = loud(a, heard.song);
    heard.you = loud(b, heard.you);
    if (w === 'voice') return;
    const text = w === 'piano' && !pianoSound.on ? 'Stagehand can’t hear the piano’s own speakers, so set the two by ear.' : balanceWords(heard.you, heard.song, levels.you(w).name) || 'Play along for a moment to see which is louder.';
    if (balance.textContent !== text) balance.textContent = text;
  }
  function start() {
    if (!raf) raf = requestAnimationFrame(tick);
  }
  function stop() {
    cancelAnimationFrame(raf);
    raf = 0;
    heard.song = heard.you = 0;
    // gone with the beats going: that's a “never mind” too
    if (songSync.match && songSync.match.step === 'tap') songSync.stop();
  }

  // told when anything here changes somewhere else
  let due = false;
  const again = () => {
    if (due || !live()) return;
    due = true;
    queueMicrotask(() => {
      due = false;
      paint();
    });
  };
  levels.sound.addEventListener('change', () => live() && paintLevels());
  songSync.addEventListener('change', () => live() && timing());
  for (const x of [pianoSound, headSound, keyboard, rig, autotune]) x.addEventListener('change', again);
  for (const t of ['sink', 'route', 'mix']) engine.addEventListener(t, again);
  for (const t of ['stems', 'stems-progress', 'stems-tick', 'stage-phase', 'stage-song', 'stage-loaded']) on(t, () => setTimeout(again, 0));
  let plug = 0;
  if (navigator.mediaDevices && navigator.mediaDevices.addEventListener) navigator.mediaDevices.addEventListener('devicechange', () => (clearTimeout(plug), (plug = setTimeout(again, 1600))));
  return { el, paint, stop };
}

/** The play screen's Sound button and the panel it opens. check(): open the Timing check. */
export function createMixer(root, { check = null } = {}) {
  const chip = h('button.hw-chip.hw-mixer-chip', { type: 'button', 'aria-expanded': 'false', title: 'Sound: every level, the speakers and whether the notes are in time', html: `${icon('volume')}<span>Sound</span>` });
  const panel = soundPanel({ check: check && (() => (setOpen(false), check())) });
  const shut = h('button.mx-x', { type: 'button', title: 'Close', 'aria-label': 'Close Sound', html: icon('x') });
  const pop = h('div.hw-mixer', { role: 'dialog', 'aria-label': 'Sound', hidden: true }, shut, panel.el);
  root.append(pop);

  function setOpen(open) {
    if (open === !pop.hidden) return;
    pop.hidden = !open;
    chip.setAttribute('aria-expanded', String(open));
    chip.setAttribute('aria-pressed', String(open));
    if (!open) return panel.stop();
    const r = chip.getBoundingClientRect();
    const R = root.getBoundingClientRect();
    pop.style.right = `${Math.max(12, Math.round(R.right - r.right))}px`;
    pop.style.top = `${Math.round(r.bottom - R.top + 8)}px`;
    panel.paint();
  }
  chip.onclick = () => setOpen(pop.hidden);
  shut.onclick = () => (setOpen(false), chip.focus());
  pop.addEventListener('keydown', (e) => e.key === 'Escape' && (e.stopPropagation(), setOpen(false)));
  return { chip, el: pop, setOpen, paint: () => panel.paint(), get open() { return !pop.hidden; } };
}
