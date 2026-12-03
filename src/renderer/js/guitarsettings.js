/** Settings › Guitar & audio: input, output, sound engine, buffer, calibration. */
import { h, toast } from './ui.js';
import { rig } from './rig.js';
import { guitarStatus } from './shell.js';
import { mic } from './mic.js';
import { autotune, TUNE_STYLES, TUNE_NOTES, TUNE_LEVELS, TUNE_VOICES } from './autotune.js';
import { keyboard } from './midi.js';
import { pianoSound, SOUNDS, FUNNY } from './pianosound.js';

export async function pane(el, setting) {
  const draw = async () => {
    el.innerHTML = '';
    const s = guitarStatus();
    const pill = h(`span.status-pill.${rig.on ? (s.cls === 'warn' ? 'warn' : 'ok') : s.cls === 'err' ? 'bad' : 'warn'}`, { text: rig.on ? (rig.muted ? 'Muted' : 'Ready') : s.cls === 'err' ? 'Not working' : 'Waiting for the cable' });
    const restart = h('button.btn.small.soft', { type: 'button', text: rig.on ? 'Restart' : 'Try now' });
    restart.onclick = async () => {
      restart.disabled = true;
      if (rig.on) await rig.restart();
      else await rig._tryStart();
      draw();
    };
    el.append(setting('Your guitar', `${s.title}. ${s.line.replace(/<[^>]+>/g, '')}${s.sub ? ` · ${s.sub}` : ''}`, pill, restart));
    if (rig.notice) el.append(h('div.play-note', { text: rig.notice, style: { margin: '6px 0' } }));
    if (rig.outputWarning) el.append(h('div.play-note', { text: rig.outputWarning, style: { margin: '6px 0' } }));

    const inSel = h('select.input', { 'aria-label': 'Input' });
    const outSel = h('select.input', { 'aria-label': 'Output' });
    inSel.append(h('option', { value: '', text: 'Finding inputs…' }));
    const inRow = setting('Input', 'Your Rocksmith Real Tone Cable is picked automatically. Choose another input here if you use an audio interface.', inSel);
    const outRow = setting('Output', 'Where your guitar and the song come out (speakers or headphones).', outSel);
    outRow.hidden = true;
    el.append(inRow, outRow);
    rig
      .devices()
      .then((list) => {
        inSel.innerHTML = '';
        inSel.append(h('option', { value: '', text: 'The Rocksmith cable (automatic)' }));
        for (const d of list) inSel.append(h('option', { value: d.id, text: d.rocksmith ? `${d.label} (Rocksmith cable)` : d.label, selected: d.id === rig.deviceId ? true : null }));
        const outs = list.outputs || [];
        if (outs.length) {
          outSel.innerHTML = '';
          const def = outs.find((o) => o.isDefault);
          outSel.append(h('option', { value: '', text: def ? `Windows default (${def.label})` : 'Windows default' }));
          for (const d of outs) outSel.append(h('option', { value: d.id, text: d.label, selected: d.id === rig.outputId ? true : null }));
          outRow.hidden = false;
        }
      })
      .catch(() => {
        inSel.innerHTML = '';
        inSel.append(h('option', { value: '', text: 'The Rocksmith cable (automatic)' }));
      });
    inSel.onchange = async () => {
      await rig.setDevice(inSel.value);
      draw();
    };
    outSel.onchange = async () => {
      await rig.setOutput(outSel.value);
      draw();
    };

    const native = await rig.nativeAvailable();
    if (native) {
      const eng = h('select.input', { 'aria-label': 'Sound engine' });
      const cur = rig.engineChoice === 'web' ? 'web' : rig.exclusive ? 'fast' : 'shared';
      for (const [v, label] of [
        ['fast', 'Fastest (takes over your output, like Rocksmith)'],
        ['shared', 'Shared (other apps keep playing, a little more delay)'],
        ['web', 'In-app (if the others don’t work)'],
      ])
        eng.append(h('option', { value: v, text: label, selected: v === cur ? true : null }));
      eng.onchange = async () => {
        const v = eng.value;
        await rig.setEngine(v === 'web' ? { engine: 'web' } : { engine: rig.engineChoice === 'native' ? 'native' : 'auto', exclusive: v === 'fast' });
        draw();
      };
      el.append(setting('Sound engine', 'Fastest gives the lowest delay. While Stagehand runs, other sounds on this PC are silent.', eng));
      const buf = h('select.input', { 'aria-label': 'Buffer' });
      for (const [v, label] of [
        [0, 'Smallest delay'],
        [1, 'Small delay'],
        [2, 'Safe (if it crackles)'],
      ])
        buf.append(h('option', { value: String(v), text: label, selected: v === rig.buffer ? true : null }));
      buf.onchange = async () => {
        await rig.setEngine({ buffer: Number(buf.value) });
        draw();
      };
      el.append(setting('Buffer', rig.latencyMs ? `Your guitar is about ${rig.latencyMs} ms behind your strings right now.` : 'Pick Safe if you hear crackles.', buf));
      const fb = h('input', { type: 'checkbox', checked: rig.engineChoice !== 'native' ? true : null, 'aria-label': 'Fall back to the in-app engine' });
      fb.onchange = async () => {
        if (rig.engineChoice === 'web') return;
        await rig.setEngine({ engine: fb.checked ? 'auto' : 'native' });
        draw();
      };
      const rse = h('button.btn.small.soft', { type: 'button', text: 'Restart sound engine' });
      rse.onclick = async () => {
        rse.disabled = true;
        const was = rig.on;
        try {
          if (was) rig.stop();
          await window.stagehand.rig.restartEngine();
          if (was) await rig.start();
          toast('Sound engine restarted.');
        } catch (_) {
          toast('The sound engine could not restart. Try again.');
        }
        draw();
      };
      el.append(setting('Restart sound engine', 'Use this if the sound stops or crackles. It ends the engine and starts it fresh with your tone and devices.', rse));
      el.append(setting('If the fast engine can’t start', 'Use the in-app engine instead (more delay, but you can still play). Turn off to see the error instead.', h('label.switch-row', null, fb)));
    }

    const calib = h('button.btn.small.soft', { type: 'button', text: rig.calibrating ? 'Strum hard…' : 'Set input level', disabled: !rig.on || rig.calibrating });
    calib.onclick = async () => {
      calib.disabled = true;
      const r = await rig.calibrate(4, (p) => (calib.textContent = `Strum hard… ${Math.max(1, Math.ceil(4 - p * 4))}`));
      if (!r) toast({ title: 'Didn’t hear anything', message: 'Check the cable is plugged in, then strum hard while it counts down.', kind: 'info' });
      else toast({ title: 'Input level set', message: `Your hardest strum peaked at ${Math.round(r.peakDb)} dB.`, kind: 'ok' });
      draw();
    };
    el.append(setting('Calibration', 'Strum as hard as you play for 4 seconds; Stagehand sets the input level, like Rocksmith does.', calib));
    const room = h('input.glow-range', { type: 'range', min: '0', max: '1', step: '0.05', value: String(rig.room), 'aria-label': 'Room', style: { '--g': '#ffb547', '--p': `${Math.round(rig.room * 100)}%` } });
    room.oninput = () => {
      rig.setRoom(Number(room.value));
      room.style.setProperty('--p', `${Math.round(Number(room.value) * 100)}%`);
    };
    el.append(setting('Room', 'A little space around your amp, like a mic’d cab in a studio. Slide left for a dry close mic.', room));
    const inst = h('select.input', { 'aria-label': 'Instrument' });
    for (const [v, label] of [['guitar', 'Guitar'], ['bass', 'Bass']]) inst.append(h('option', { value: v, text: label, selected: v === rig.instrumentPref ? true : null }));
    inst.onchange = () => rig.setInstrumentPref(inst.value);
    el.append(setting('Guitar or bass', 'What you’re playing. Stagehand scores a bass part played on guitar an octave up, and the tuner shows its strings. Your tone never changes by itself.', inst));
    el.append(h('p.np-fine', { text: 'If you hear yourself twice, turn off “Listen to this device” for the cable in Windows sound settings.', style: { marginTop: '10px' } }));
    el.append(micSetting(setting));
    el.append(tuneSetting(setting));
    el.append(keyboardSetting(setting));
    el.append(pianoSoundSetting(setting));
  };
  await draw();
}

/** 4.12: the singer's microphone (Sing along). Only listened to while singing or while you try it here. */
function micSetting(setting) {
  const sel = h('select.input', { 'aria-label': 'Microphone' });
  const level = h('span.mic-level', { title: 'How loud the microphone hears you' }, h('i'));
  const tryBtn = h('button.btn.small.soft', { type: 'button', text: 'Try it' });
  const fill = async () => {
    const list = await mic.devices().catch(() => []);
    sel.innerHTML = '';
    if (!list.some((d) => !d.id)) sel.append(h('option', { value: '', text: 'The one Windows uses' }));
    for (const d of list) sel.append(h('option', { value: d.id, text: d.label, selected: d.id === mic.deviceId ? true : null }));
  };
  fill();
  sel.onchange = () => mic.setDevice(sel.value, sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : '');
  let timer = 0;
  const stop = () => {
    clearInterval(timer);
    timer = 0;
    mic.stop('settings');
    tryBtn.textContent = 'Try it';
    level.style.setProperty('--lv', '0');
  };
  tryBtn.onclick = async () => {
    if (timer) return stop();
    const ok = await mic.start('settings');
    if (!ok) return toast({ title: 'No microphone', message: mic.error || 'Plug in a microphone.', kind: 'err' });
    fill(); // names show once a microphone has been opened
    tryBtn.textContent = 'Stop';
    const t0 = performance.now();
    timer = setInterval(() => {
      // stops by itself after 20 seconds, or when this page is gone
      if (!level.isConnected || performance.now() - t0 > 20000) return stop();
      const v = mic.read();
      level.style.setProperty('--lv', String(Math.min(1, v.level * 6)));
      level.classList.toggle('voiced', !!v.voiced);
    }, 40);
  };
  return setting('Microphone for singing', 'For Sing along (the Sing chip on the highway). Any microphone works: USB, a headset, a webcam. Your voice is only listened to for scoring; it isn’t played through Stagehand unless Auto-tune is on. The guitar cable stays for the guitar.', sel, level, tryBtn);
}

/** 4.17: auto-tune for the singer: the style, which notes, how loud. Try it (above) lets you hear it here. */
function tuneSetting(setting) {
  const pick = (label, list, cur, set) => {
    const sel = h('select.input', { 'aria-label': label });
    for (const [id, name, about] of list) sel.append(h('option', { value: String(id), text: about ? `${name}: ${about}` : name, selected: String(id) === String(cur) ? true : null }));
    sel.onchange = () => set(sel.value);
    return sel;
  };
  const style = pick('Auto-tune', TUNE_STYLES, autotune.style, (v) => autotune.setStyle(v));
  const notes = pick('Tune to', TUNE_NOTES, autotune.notes, (v) => autotune.setNotes(v));
  const voice = pick('Voice changer', TUNE_VOICES, autotune.voice, (v) => autotune.setVoice(v));
  const vol = pick('Voice volume', TUNE_LEVELS.map(([v, n]) => [v, `Voice ${n.toLowerCase()}`]), (TUNE_LEVELS.find(([v]) => Math.abs(v - autotune.vol) < 0.01) || [0.8])[0], (v) => autotune.setVol(Number(v)));
  return setting(
    'Auto-tune and voice changer',
    'Your singing voice, moved onto the right notes and played with the song, in Sing along and Karaoke. Natural is gentle, Pop is tight, Hard tune is the T-Pain sound. The voice changer is for fun: a villain, a monster, a chipmunk, a robot, an alien, an old radio or a stadium, with auto-tune or on its own. To hear your plain voice with the song, pick Hear my voice in the Sing menu. Press Try it above to hear yourself (away from a song it tunes to the nearest note). Headphones are best: with speakers, keep the microphone away from them. Scoring still listens to your real voice.',
    style,
    notes,
    voice,
    vol
  );
}

/** 4.43: your piano played through Stagehand, in the sound you pick. */
function pianoSoundSetting(setting) {
  const from = h('select.input', { 'aria-label': 'Piano sound from' });
  for (const [v, label] of [['piano', 'The piano itself'], ['stagehand', 'Stagehand']]) from.append(h('option', { value: v, text: label, selected: (v === 'stagehand') === pianoSound.on ? true : null }));
  const pick = h('select.input', { 'aria-label': 'Piano sound' });
  const group = (label, list) => h('optgroup', { label }, list.map(([id, name]) => h('option', { value: id, text: name, selected: id === pianoSound.voice ? true : null })));
  pick.append(group('Instruments', SOUNDS.filter(([id]) => !FUNNY.has(id))), group('Just for fun', SOUNDS.filter(([id]) => FUNNY.has(id))));
  const vol = h('input.glow-range', { type: 'range', min: '0', max: '1', step: '0.05', value: String(pianoSound.volume), 'aria-label': 'Piano volume', style: { '--g': '#33d6f0', '--p': `${Math.round(pianoSound.volume * 100)}%` } });
  const hear = h('button.btn.small.soft', { type: 'button', text: 'Hear it' });
  const paint = () => {
    pick.disabled = vol.disabled = !pianoSound.on;
  };
  from.onchange = async () => {
    const ok = await pianoSound.setOn(from.value === 'stagehand');
    paint();
    if (from.value === 'stagehand') toast(ok ? { title: 'Stagehand plays your piano', message: 'Turn the piano’s own volume down so you hear only this.' } : { title: 'No keyboard yet', message: keyboard.error || 'Plug the piano in by USB and turn it on. The sound starts when it’s found.', kind: 'err' });
  };
  pick.onchange = () => pianoSound.setVoice(pick.value);
  vol.oninput = () => {
    pianoSound.setVolume(Number(vol.value));
    vol.style.setProperty('--p', `${Math.round(Number(vol.value) * 100)}%`);
  };
  hear.onclick = () => pianoSound.demo();
  paint();
  return setting('Piano sound', 'Who makes the sound when you play your piano. Pick Stagehand to play it as a grand piano, an organ, a trumpet and more (or a fart). Turn the piano’s own volume down, or plug headphones into the PC.', from, pick, vol, hear);
}

/** Piano: the keyboard plugged in by USB. Pressing keys here lights them up, to check it's connected. */
function keyboardSetting(setting) {
  const sel = h('select.input', { 'aria-label': 'Piano keyboard' });
  const keys = h('span.kb-check', { title: 'Press a key: it lights up here' });
  const tryBtn = h('button.btn.small.soft', { type: 'button', text: 'Try it' });
  const fill = async () => {
    const list = await keyboard.devices().catch(() => []);
    sel.innerHTML = '';
    if (!list.length) sel.append(h('option', { value: '', text: 'No keyboard plugged in' }));
    for (const d of list) sel.append(h('option', { value: d.id, text: d.label, selected: d.id === keyboard.deviceId ? true : null }));
  };
  fill();
  sel.onchange = () => keyboard.setDevice(sel.value, sel.selectedOptions[0] ? sel.selectedOptions[0].textContent : '');
  const show = () => {
    const held = [...keyboard.held.keys()].sort((a, b) => a - b);
    const NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
    keys.textContent = held.length ? held.map((m) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`).join(' ') : keyboard.on ? 'Press a key' : '';
    keys.classList.toggle('lit', held.length > 0);
  };
  let timer = 0;
  const stop = () => {
    clearTimeout(timer);
    timer = 0;
    keyboard.removeEventListener('note', show);
    keyboard.stop('settings');
    tryBtn.textContent = 'Try it';
    keys.textContent = '';
  };
  tryBtn.onclick = async () => {
    if (timer) return stop();
    const ok = await keyboard.start('settings');
    fill();
    if (!ok) {
      keyboard.stop('settings');
      return toast({ title: 'No keyboard', message: keyboard.error || 'Plug the piano in by USB and turn it on.', kind: 'err' });
    }
    tryBtn.textContent = 'Stop';
    keyboard.addEventListener('note', show);
    show();
    const check = () => {
      if (!keys.isConnected) return stop();
      timer = setTimeout(check, 1000);
    };
    timer = setTimeout(check, 1000);
  };
  keyboard.addEventListener('change', () => keys.isConnected && fill());
  return setting('Piano keyboard', 'For the Piano part (the Piano button on the highway). Plug your digital piano or keyboard in by USB. Stagehand listens to which keys you press; the sound comes from the piano unless you pick Stagehand under Piano sound.', sel, keys, tryBtn);
}
