import { decorativeImage } from './menu-art.js';
/** Settings, stem engine setup, file renaming, backups and the activity pill. */
import { api } from './api.js';
import { PAGES, resolve, find, mark } from './settingsmap.js';
import { state, on, emit, loadLibrary, upsertSongs, setPage } from './store.js';
import { h, icon, esc, modal, toast, fmtBytes, fmtDateTime, confirmDialog, debounce, stemsLeft } from './ui.js';
import * as actions from './actions.js';

// ---------------------------------------------------------- engine setup --
const VARIANT_LABEL = { cpu: 'CPU only', cu126: 'NVIDIA GPU (CUDA 12.6)', cu128: 'NVIDIA GPU (CUDA 12.8)' };

/**
 * Installs the stem engine, or with mode 'switch' swaps PyTorch for the build
 * that matches the graphics card.
 */
export async function engineSetup({ thenStems = null, mode = 'install', variant: preset = null } = {}) {
  let gpuInfo = null;
  try {
    gpuInfo = await api.engine.gpu();
  } catch (_) {}
  const card = gpuInfo && gpuInfo.gpu;
  const autoVariant = (gpuInfo && gpuInfo.variant) || 'cpu';
  const switching = mode === 'switch';
  const body = h('div');
  const intro = h('div');
  const others = ((gpuInfo && gpuInfo.gpus) || []).filter((g) => g.vendor !== 'nvidia');
  let gpuLine;
  if (switching) {
    gpuLine = `Stagehand will replace the CPU-only version of PyTorch with the GPU version for your ${card ? card.name : 'NVIDIA card'}. It's about a 2.5 GB download. Python, Demucs, the model and all your stems stay as they are.`;
  } else if (card && autoVariant !== 'cpu') {
    gpuLine = `Found ${card.name}. Stagehand will install the NVIDIA GPU version, which splits a song in under a minute on most cards. The download is about 3 GB.`;
  } else if (card) {
    gpuLine = `Found ${card.name}, but it's too old for current GPU builds of PyTorch, so Stagehand will install the CPU version (about 1 GB).`;
  } else if (others.length) {
    gpuLine = `Found ${others[0].name}. Demucs can only use NVIDIA graphics cards, so Stagehand will install the CPU version (about 1 GB). Splitting a song takes a few minutes.`;
  } else {
    gpuLine = 'No NVIDIA graphics card was found, so Stagehand will install the CPU version (about 1 GB). Splitting a song takes a few minutes on most PCs.';
  }
  intro.innerHTML = switching
    ? `<p>${esc(gpuLine)}</p>`
    : `<p>Stem separation uses <b>Demucs</b>, an open-source model from Meta that splits a song into guitar, bass, drums, vocals, keys and everything else. It runs entirely on your PC.</p><p>${esc(gpuLine)}</p><p>Everything installs into Stagehand’s own folder and can be removed from Settings.</p>`;
  body.append(intro);

  const variant = h('select.input', { 'aria-label': 'Install type', style: { width: 'auto' } });
  const opts = [
    ['auto', `Automatic (${VARIANT_LABEL[autoVariant] || autoVariant})`],
    ['cpu', VARIANT_LABEL.cpu],
    ['cu126', `${VARIANT_LABEL.cu126}, GTX 10 series to RTX 40 series`],
    ['cu128', `${VARIANT_LABEL.cu128}, also RTX 50 series`],
  ];
  for (const [v, l] of opts) variant.append(h('option', { value: v, text: l, selected: (preset || 'auto') === v ? true : null }));
  const advanced = h('details', { style: { margin: '4px 0 10px' } });
  advanced.append(h('summary', { text: 'Install options', style: { cursor: 'pointer', color: 'var(--ink-2)' } }));
  advanced.append(h('div', { style: { marginTop: '8px' } }, variant));
  body.append(advanced);

  const steps = h('div.steps', { hidden: true });
  const log = h('div.logbox', { hidden: true });
  body.append(steps, log);

  const start = h('button.btn.primary', { type: 'button', text: switching ? 'Switch to GPU' : 'Install' });
  const cancel = h('button.btn.ghost', { type: 'button', text: 'Not now' });
  const m = modal({ title: switching ? 'Use your graphics card for stems' : 'Set up stem separation', body, footer: [cancel, start], dismissable: true });
  let running = false;
  cancel.onclick = () => {
    if (running) api.engine.cancel();
    else m.close();
  };
  start.onclick = async () => {
    running = true;
    start.disabled = true;
    start.innerHTML = `<span class="spin"></span><span>${switching ? 'Switching' : 'Installing'}</span>`;
    cancel.textContent = 'Cancel';
    intro.hidden = true;
    advanced.hidden = true;
    steps.hidden = false;
    log.hidden = false;
    steps.innerHTML = '';
    const stepEls = [];
    for (const n of ['Download uv', 'Install Python', 'Install PyTorch', 'Install Demucs', 'Download separation model', 'Test the engine']) {
      const el = h('div.step', null, h('span.dot'), h('span.n', { text: n }), h('span.v'));
      stepEls.push(el);
      steps.append(el);
    }
    const off = api.on('engine:progress', (p) => {
      if (p.log) {
        log.textContent += p.log + '\n';
        if (log.textContent.length > 60000) log.textContent = log.textContent.slice(-40000);
        log.scrollTop = log.scrollHeight;
      }
      if (p.step) {
        stepEls.forEach((el, i) => {
          el.classList.toggle('done', i < p.index);
          el.classList.toggle('active', i === p.index);
          if (i === p.index) el.querySelector('.v').textContent = p.value ? `${Math.round(p.value * 100)}%` : p.detail || '';
        });
      }
    });
    try {
      const status = await api.engine.setup({ variant: variant.value });
      off();
      state.engine = status;
      running = false;
      emit('engine');
      const wantedGpu = (variant.value === 'auto' ? autoVariant : variant.value) !== 'cpu';
      if (wantedGpu && status.device !== 'cuda') {
        // Installed, but the card still isn't usable: keep the dialog open with the reason.
        stepEls.forEach((el) => el.classList.remove('active'));
        start.disabled = false;
        start.textContent = 'Try again';
        cancel.textContent = 'Close';
        const why = status.advice ? status.advice.detail : status.cudaError || 'PyTorch could not use the graphics card.';
        log.textContent += `\nThe engine works, but it is still running on the CPU.\n${why}\n`;
        log.scrollTop = log.scrollHeight;
        toast({ title: 'Your GPU still isn’t being used', message: why, kind: 'err' });
        return;
      }
      stepEls.forEach((el) => {
        el.classList.add('done');
        el.classList.remove('active');
      });
      m.close();
      toast({ title: switching ? 'Stems now use your GPU' : 'Stem separation is ready', message: `Running on ${status.deviceName || status.device}.` });
      if (thenStems && thenStems.length) actions.requestStems(thenStems);
    } catch (err) {
      off();
      running = false;
      start.disabled = false;
      start.textContent = 'Try again';
      cancel.textContent = 'Close';
      if (!err.message.includes('Cancelled')) log.textContent += `\n${err.message}\n`;
      log.scrollTop = log.scrollHeight;
      toast({ title: err.message.includes('Cancelled') ? 'Setup cancelled' : 'Setup did not finish', message: err.message.includes('Cancelled') ? '' : err.message, kind: err.message.includes('Cancelled') ? 'info' : 'err' });
    }
  };
}

/** Opens the right fix for the engine's current advice. */
export function fixDevice(advice) {
  if (!advice) return;
  if (advice.action === 'driver') {
    api.shell.openExternal('https://www.nvidia.com/en-us/drivers/');
    return;
  }
  engineSetup({ mode: 'switch', variant: advice.variant && advice.variant.startsWith('cu') ? advice.variant : null });
}

// --------------------------------------------------------------- settings --
function setting(title, desc, ...controls) {
  return h('div.setting', null, h('div.t', { text: title }), h('div.d', { html: desc }), h('div.ctl', null, ...controls));
}

function toggleCtl(checked, onChange, label) {
  const t = h('input.toggle', { type: 'checkbox', 'aria-label': label });
  t.checked = !!checked;
  t.onchange = () => onChange(t.checked);
  return t;
}

async function saveSettings(patch) {
  state.settings = await api.settings.set(patch);
  emit('settings');
}

// ------------------------------------------------------------- the pages --
/** A small heading inside a page that holds several things (also where an old address lands). */
const sub = (id, text) => mark(h('h3.set-h', { text }), id);
/** A setting row with its name in the map (settingsmap.js). */
const row = (id, title, desc, ...controls) => mark(setting(title, desc, ...controls), id);
/** A box of its own, for a part that draws itself again. */
const part = (el) => el.appendChild(h('div.set-part'));
const btn = (text, run, cls = '') => {
  const b = h(`button.btn.small${cls}`, { type: 'button', text });
  b.onclick = run;
  return b;
};
function select(label, options, value, onChange) {
  const sel = h('select.input', { 'aria-label': label });
  for (const [v, text] of options) sel.append(h('option', { value: String(v), text, selected: String(v) === String(value) ? true : null }));
  sel.onchange = () => onChange(sel.value);
  return sel;
}
function segment(label, options, cur, onPick) {
  const seg = h('div.disp-seg', { role: 'group', 'aria-label': label });
  for (const [v, text] of options) {
    const b = h('button', { type: 'button', text, 'aria-pressed': String(cur === v) });
    b.onclick = () => {
      onPick(v);
      for (const x of seg.children) x.setAttribute('aria-pressed', String(x === b));
    };
    seg.append(b);
  }
  return seg;
}

/** The highway's own choices (the same ones as on the play screen). */
function highwayPrefs() {
  try {
    return JSON.parse(localStorage.getItem('stagehand.highway') || '{}') || {};
  } catch (_) {
    return {};
  }
}
function setHighway(key, value) {
  try {
    localStorage.setItem('stagehand.highway', JSON.stringify({ ...highwayPrefs(), [key]: value }));
  } catch (_) {}
  window.dispatchEvent(new CustomEvent('stagehand:highway-pref', { detail: { key, value } }));
}

async function highwayRows() {
  const { HIT_ROWS, hitFeel } = await import('./hitfx.js');
  const { lyricsLate, setLyricsLate } = await import('./lyricstage.js');
  const { lyricsSettingCtl } = await import('./lyriclook.js');
  const hw = highwayPrefs();
  const flip = (id, key, label, desc) => row(id, label, desc, toggleCtl(hw[key] !== false, (v) => setHighway(key, v), label));
  const say = h('span.set-ms', { role: 'status' });
  const paint = () => {
    const ms = lyricsLate();
    say.textContent = ms ? `${Math.abs(ms)} ms ${ms > 0 ? 'later' : 'sooner'}` : 'In time';
  };
  const nudge = (by) => () => (setLyricsLate(lyricsLate() + by), paint());
  paint();
  return [
    row('strings', 'Which string is on top', 'Which string sits at the top of the highway.', select('Strings on the highway', [['low', 'Low E on top (like Rocksmith)'], ['high', 'High e on top (like tab)']], hw.lowTop === false ? 'high' : 'low', (v) => setHighway('lowTop', v === 'low'))),
    flip('lyrics', 'lyrics', 'Lyrics', 'The words of the song, while you play.'),
    row('lyrics-look', 'How lyrics look', 'Colours, lettering, size and place, with a live preview.', ...lyricsSettingCtl()),
    flip('chord-names', 'chordNames', 'Chord names', 'The name of each chord as it comes.'),
    row('hits', 'Hits', 'How much light a note you hit makes.', segment('Hit feedback', HIT_ROWS, hitFeel(hw), (v) => setHighway('hitFeel', v))),
    flip('fire', 'fx', 'Fire on a streak', 'Flames when you hit many notes in a row.'),
    row('words-timing', 'Words timing', 'If the words are always early or late on your speakers or TV, move them here.', btn('Sooner', nudge(-50)), say, btn('Later', nudge(50))),
  ];
}

/** The folders Stagehand reads songs from. */
function folderBlock(el) {
    const box = mark(h('div'), 'folders');
    el.append(box);
    box.append(h('div.d', { text: 'Stagehand reads .psarc files in these folders and their subfolders. Changes on disk are picked up automatically.', style: { color: 'var(--ink-3)', fontSize: '12.5px' } }));
    const list = h('div.folder-list');
    const draw = () => {
      list.innerHTML = '';
      if (!state.folders.length) list.append(h('div', { text: 'No folders yet.', style: { color: 'var(--ink-3)' } }));
      for (const f of state.folders) {
        const row = h('div.folder-row', null, h('span', { html: icon('folder') }), h('span.p', { text: f.path, title: f.path }));
        if (!f.exists) row.append(h('span.status-pill.bad', { text: 'Missing' }));
        const rm = h('button.btn.small.ghost', { type: 'button', text: 'Remove' });
        rm.onclick = async () => {
          await api.library.removeFolder(f.path);
          await loadLibrary();
          draw();
        };
        row.append(rm);
        list.append(row);
      }
    };
    draw();
    box.append(list);
    const add = h('button.btn', { type: 'button', html: `${icon('folderPlus')}<span>Add folder</span>` });
    add.onclick = async () => {
      if (await api.library.addFolder()) {
        await loadLibrary();
        draw();
      }
    };
    const rescan = h('button.btn.ghost', { type: 'button', html: `${icon('refresh')}<span>Re-read every file</span>` });
    rescan.onclick = () => {
      api.library.rescan({ full: true });
      toast({ title: 'Re-reading your library', kind: 'info' });
    };
    box.append(mark(h('div', { style: { display: 'flex', gap: '8px', margin: '6px 0 16px' } }, add, rescan), 'reread'));
    if (state.unreadable.length) {
      box.append(h('h3', { text: `Files Stagehand could not read (${state.unreadable.length})`, style: { margin: '10px 0 6px', fontSize: '14px', color: 'var(--ink)' } }));
      const bad = h('div.logbox', { style: { height: 'auto', maxHeight: '160px' } });
      bad.textContent = state.unreadable.map((u) => `${u.path}\n  ${u.error}`).join('\n');
      box.append(bad);
    }
}

/** What the songs' stems do, day to day. */
function stemRows(el) {
  const s = state.settings;
  el.append(row('split-auto', 'Split songs automatically', 'When you open a song without stems, start separating it straight away. Clicking a song once only plays a preview.', toggleCtl(s.stems.auto, (v) => saveSettings({ stems: { auto: v } }), 'Split automatically')));
  el.append(row('wait-stems', 'Wait for the stems', 'When you open a song to play, it starts once its stems are split and loaded (they’re split for you), so the mix never changes under you. You can always press Play now.', toggleCtl(s.stems.waitFirst !== false, (v) => saveSettings({ stems: { waitFirst: v } }), 'Wait for the stems')));
  el.append(row('switch-stems', 'Switch to stems when ready', 'Play through the stem mixer as soon as a song’s stems load, instead of the full mix.', toggleCtl(s.stems.preferStems, (v) => saveSettings({ stems: { preferStems: v } }), 'Prefer stems')));
  // 4.19: a cleaner singer for the songs you sing (asked when Sing or Karaoke opens on a split song)
  el.append(row('cleaner-singer', 'Cleaner singer', 'When you open Sing along or Karaoke on a split song, Stagehand can split it once more with a model made just for voices: the notes to sing get more exact and Karaoke takes the singer out more cleanly. It works in the background (minutes with a graphics card, much longer without) and the song plays meanwhile. The first time it downloads the model (about 640 MB).', select('Cleaner singer', [['ask', 'Ask me each time'], ['always', 'Always, without asking'], ['never', 'Never']], s.stems.singer || 'ask', (v) => saveSettings({ stems: { singer: v } }))));
}

/** How songs are split: the engine and the technical choices. */
async function splitRows(el) {
  const s = state.settings;
  const status = h('span.status-pill', { text: 'Checking…' });
  const actionsBox = h('div', { style: { display: 'flex', gap: '8px', flexWrap: 'wrap', justifyContent: 'flex-end' } });
  const engineRow = row('separation-engine', 'Separation engine', 'Checking which processor Demucs runs on…', status, actionsBox);
  const desc = engineRow.querySelector('.d');
  el.append(engineRow);
  const draw = (st) => {
    state.engine = st;
    actionsBox.innerHTML = '';
    const a = st.advice || {};
    if (st.installed) {
      status.className = `status-pill ${a.onGpu ? 'ok' : a.action ? 'warn' : 'ok'}`;
      status.textContent = a.onGpu ? `GPU: ${st.deviceName}` : 'CPU';
      status.title = '';
      const parts = [esc(a.detail || '')];
      if (a.error) parts.push(`<span style="color:var(--ink-3)">PyTorch said: ${esc(a.error)}</span>`);
      if (st.torch) parts.push(`<span style="color:var(--ink-3)">PyTorch ${esc(st.torch)}${st.threads ? `, ${st.threads} CPU threads` : ''}</span>`);
      desc.innerHTML = parts.filter(Boolean).join('<br>');
      if (a.action === 'switch') {
        const b = h('button.btn.small.primary', { type: 'button', text: a.kind === 'switch' && /CPU-only/.test(a.detail) ? 'Switch to GPU' : 'Reinstall GPU version' });
        b.onclick = () => fixDevice(a);
        actionsBox.append(b);
      } else if (a.action === 'driver') {
        const b = h('button.btn.small.primary', { type: 'button', text: 'Get NVIDIA driver' });
        b.onclick = () => fixDevice(a);
        actionsBox.append(b);
      }
      const recheck = h('button.btn.small.ghost', { type: 'button', text: 'Check again' });
      recheck.onclick = async () => {
        status.className = 'status-pill';
        status.textContent = 'Checking…';
        draw(await api.engine.status(true));
      };
      const rm = h('button.btn.small.ghost', { type: 'button', text: 'Remove' });
      rm.onclick = async () => {
        if (await confirmDialog({ title: 'Remove the stem engine?', message: 'This deletes Stagehand’s Python, PyTorch and Demucs install. Stems you already separated are kept.', confirm: 'Remove', danger: true })) {
          await api.engine.remove();
          state.engine = { installed: false };
          emit('engine');
          el.innerHTML = '';
          splitRows(el);
        }
      };
      actionsBox.append(recheck, rm);
    } else {
      status.className = `status-pill ${st.error ? 'bad' : 'warn'}`;
      status.textContent = st.error ? 'Not working' : 'Not installed';
      desc.textContent = st.error ? `The engine did not start: ${st.error}` : a.gpu ? `Not installed yet. Found ${a.gpu}.` : 'Not installed yet.';
      const go = h('button.btn.small.primary', { type: 'button', text: st.error ? 'Reinstall' : 'Set up' });
      go.onclick = () => engineSetup();
      actionsBox.append(go);
    }
    emit('engine');
  };
  api.engine.status(true).then(draw);

  const model = h('select.input', { 'aria-label': 'Separation model' });
  const models = state.info.models;
  for (const [k, v] of Object.entries(models)) model.append(h('option', { value: k, text: v.label, selected: s.stems.model === k ? true : null }));
  model.onchange = () => saveSettings({ stems: { model: model.value } });
  el.append(row('model', 'Splitting model', 'The 6-stem model is the only one that separates guitar and keys. Songs you already split keep their stems.', model));
  for (const r of await (await import('./stemformat.js')).settingsRows(setting)) el.append(mark(r, 'stem-format'));

  const quality = h('select.input', { 'aria-label': 'Quality' });
  for (const [v, l] of [
    [1, 'Standard'],
    [2, 'Better (2× slower)'],
    [4, 'Best (4× slower)'],
  ])
    quality.append(h('option', { value: String(v), text: l, selected: Number(s.stems.shifts) === v ? true : null }));
  quality.onchange = () => saveSettings({ stems: { shifts: Number(quality.value) } });
  el.append(row('quality', 'Splitting quality', 'Higher quality averages several passes over the song, which reduces bleed between instruments.', quality));

  const device = h('select.input', { 'aria-label': 'Device' });
  for (const [v, l] of [
    ['auto', 'Use the GPU when available'],
    ['cpu', 'Always use the CPU'],
  ])
    device.append(h('option', { value: v, text: l, selected: s.stems.device === v ? true : null }));
  device.onchange = async () => {
    await saveSettings({ stems: { device: device.value } });
    draw(await api.engine.status());
  };
  el.append(row('processor', 'Processor', 'Use the CPU only if separating stems makes your games stutter while they run together.', device));

  const gpu = h('select.input', { 'aria-label': 'Graphics card' });
  for (const [v, l] of [
    ['full', 'Flat out (fastest)'],
    ['gentle', 'Gentle (leaves room for games)'],
  ])
    gpu.append(h('option', { value: v, text: l, selected: (s.stems.gpuLoad || 'full') === v ? true : null }));
  gpu.onchange = () => saveSettings({ stems: { gpuLoad: gpu.value } });
  el.append(row('graphics-card', 'Graphics card', 'How hard separation works your graphics card. “Flat out” gives it as much of the song at once as it has memory for. Either way it eases off while a song plays, so the highway stays smooth.', gpu));

  const load = h('select.input', { 'aria-label': 'CPU load' });
  for (const [v, l] of [
    ['full', 'All cores (fastest, runs hottest)'],
    ['half', 'Half the cores (cooler)'],
    ['low', 'A quarter of the cores (quietest, slowest)'],
  ])
    load.append(h('option', { value: v, text: l, selected: (s.stems.cpuLoad || 'full') === v ? true : null }));
  load.onchange = () => saveSettings({ stems: { cpuLoad: load.value } });
  el.append(row('cpu-load', 'CPU load', 'How hard separation works the CPU when it runs there. “All cores” uses every real core. Songs split in the background run at low priority and, while you play, on half the cores, so playing stays smooth; the song you’re waiting for gets full speed. On a GPU the CPU stays mostly idle either way.', load));
}

/** Saving and backups. */
function savingRows(el) {
  const s = state.settings;
  el.append(
    row(
      'how-saving',
      'How saving works',
      'When you save details, Stagehand writes a new copy of the .psarc beside the original, changing only the edited text inside the song manifests. It then reads the copy back and checks every file inside it against the original before swapping it in. If anything fails, your original is left exactly as it was.'
    )
  );
  el.append(row('keep-backup', 'Keep a backup before each save', 'Backups go to Stagehand’s own folder, not your Rocksmith folder, so the game never sees duplicates.', toggleCtl(s.backups.enabled, (v) => saveSettings({ backups: { enabled: v } }), 'Keep backups')));
  const keep = h('select.input', { 'aria-label': 'Backups to keep' });
  for (const n of [1, 3, 5, 10, 25]) keep.append(h('option', { value: String(n), text: `${n} per song`, selected: s.backups.keep === n ? true : null }));
  keep.onchange = () => saveSettings({ backups: { keep: Number(keep.value) } });
  el.append(row('backups-keep', 'Backups to keep', 'Older backups of the same file are removed automatically.', keep));
  const open = h('button.btn.small', { type: 'button', text: 'Open backup folder' });
  open.onclick = () => api.shell.openPath(state.info.dirs.backups);
  el.append(row('backup-folder', 'Backup folder', esc(state.info.dirs.backups), open));
}

/** What takes space, then the optional downloads. */
async function spaceRows(el) {
  el.append(h('p', { text: 'Measuring…', style: { color: 'var(--ink-3)' } }));
  const info = (await api.cache.info().catch(() => null)) || {};
  el.innerHTML = '';
  const space = mark(h('div'), 'space');
  el.append(space);
  const s = state.settings;
  const sizeRow = (title, desc, size, which) => {
    const ctl = [h('span', { text: fmtBytes(size), style: { color: 'var(--ink-2)', fontVariantNumeric: 'tabular-nums' } })];
    if (which) {
      const b = h('button.btn.small.ghost', { type: 'button', text: 'Clear' });
      b.onclick = async () => {
        if (which === 'stems' && !(await confirmDialog({ title: 'Delete all stems?', message: 'Every separated song will need to be split again.', confirm: 'Delete stems', danger: true }))) return;
        await api.cache.clear(which);
        if (which === 'stems') {
          state.stems.clear();
          await loadLibrary();
          emit('stems');
        }
        if (which === 'pianoparts') (await import('./piano-saved.js')).forgetAll();
        spaceRows((el.innerHTML = '', el));
      };
      ctl.push(b);
    }
    space.append(setting(title, desc, ...ctl));
  };
  sizeRow('Stems', 'Separated instruments for each song. These take time to make, so they are never removed automatically.', info.stems || 0, 'stems');
  sizeRow('Piano and drum parts', 'The parts Stagehand has written, so each song opens straight away. Clear them and each is written again when you next play it. Drum charts found online stay on this PC.', info.pianoparts || 0, 'pianoparts');
  sizeRow('Decoded audio', 'Playable copies of song audio. Rebuilt quickly when needed.', info.audio || 0, 'audio');
  sizeRow('Album art', 'Cover images converted for display.', info.art || 0, 'art');
  sizeRow('Backups', 'Copies of songs from before you edited them.', info.backups || 0, null);
  sizeRow('Your own parts', 'Your recorded takes and the charts made from them. Delete one from its song.', info.parts || 0, null);
  const lim = h('select.input', { 'aria-label': 'Decoded audio limit' });
  for (const n of [2, 4, 8, 16]) lim.append(h('option', { value: String(n), text: `${n} GB`, selected: s.cache.audioLimitGB === n ? true : null }));
  lim.onchange = () => saveSettings({ cache: { audioLimitGB: Number(lim.value) } });
  el.append(row('audio-limit', 'Decoded audio limit', 'The least recently played songs are removed first.', lim));
  // Add-ons: every optional download, with Get and Delete (extras.js)
  const { EXTRAS, removeExtra } = await import('./extras.js');
  el.append(sub('addons', 'Add-ons'));
  for (const x of EXTRAS) {
    const st = (await x.status().catch(() => null)) || { installed: false };
    const ctl = [h('span', { class: `status-pill ${st.installed ? 'ok' : 'warn'}`, text: st.installed ? 'Installed' : 'Not installed' })];
    if (st.installed) {
      ctl.push(h('span', { text: fmtBytes(info[x.sizeKey] || 0), style: { color: 'var(--ink-2)', fontVariantNumeric: 'tabular-nums' } }));
      const del = h('button.btn.small.ghost', { type: 'button', text: 'Delete' });
      del.onclick = async () => {
        if (await removeExtra(x.id)) spaceRows((el.innerHTML = '', el));
      };
      ctl.push(del);
    } else {
      const get = h('button.btn.small.primary', { type: 'button', text: `Get · ${x.size}` });
      get.onclick = async () => {
        await x.get();
        spaceRows((el.innerHTML = '', el));
      };
      ctl.push(get);
    }
    el.append(setting(x.title, x.what, ...ctl));
  }
}

async function aboutPage(el, close) {
  const vg = (await api.tools.vgmstream().catch(() => null)) || {};
  el.append(
    mark(h('div.about-brand', null, h('img', { src: 'splash/logo-256.png', alt: 'Noisewater Labs', title: 'Noisewater Labs', width: '44', height: '44' }), h('div', { style: { lineHeight: '1.5' } }, h('div', { style: { fontSize: '20px', fontWeight: '750', fontStretch: '118%', color: 'var(--ink)' }, text: 'Stagehand' }), aboutVersion())), 'version')
  );
  const ups = await (await import('./updates.js')).aboutRows(setting, toggleCtl, saveSettings);
  mark(ups[0], 'updates');
  el.append(...ups);
  el.append(row('decoder', 'Audio decoder', vg.path ? esc(vg.path) : 'Not installed yet. It installs the first time you play a song.', h('span', { class: `status-pill ${vg.path ? 'ok' : 'warn'}`, text: vg.path ? 'Installed' : 'Missing' })));
  el.append(row('credits', 'Credits', 'Audio decoding by vgmstream. Stem separation by Demucs (Meta AI). Sheet music from PDMX (CC BY 4.0), written out by the MuseScore community. Guitar in tone demos from Guitar-TECHS by Pedroza, Abreu, Corey, Roman and Taheri (CC BY 4.0, trimmed and levelled); bass from Karoryfer Samples (CC0). Riffs are heard with Xavier Riley’s guitar model (MIT) and Spotify’s Basic Pitch (Apache-2.0), and placed on the neck with what GuitarSet’s players do (Xi, Bittner, Pauwels, Ye and Bello, CC BY 4.0). Artist and album data from MusicBrainz; album covers from the Cover Art Archive. Interface set in Archivo by Omnibus-Type.'));
  const logBtn = h('button.btn.small', { type: 'button', text: 'Show log' });
  logBtn.onclick = async () => {
    const lines = await api.app.log();
    const box = h('div.logbox', { style: { height: '320px' } });
    box.textContent = lines.join('\n') || 'Nothing logged yet.';
    modal({ title: 'Activity log', body: box, wide: true });
  };
  el.append(row('log', 'Troubleshooting', 'Recent errors and saves, useful when something does not work.', logBtn));
  el.append(sub('sec-help', 'Help'));
  el.append(row('getting-started', 'Getting started', 'How everything works, a page at a time.', btn('Open', () => (close(), import('./guide.js').then((g) => g.openGuide())))));
  el.append(row('app-tour', 'App tour', 'Encore walks you round the app.', btn('Start', () => (close(), import('./tour.js').then((t) => t.startTour())))));
}

const PANES = {
  async sound(el) {
    await (await import('./guitarsettings.js')).soundPane(part(el), setting);
  },
  async instruments(el, close) {
    const guitar = await import('./guitarsettings.js');
    el.append(sub('sec-guitar', 'Guitar and bass'));
    await guitar.guitarPane(part(el), setting);
    el.append(row('smart-pick', 'Switch to what you pick up', 'With a song stopped, start playing your piano, drums or guitar and the song is on that one.', (await import('./smartpick.js')).smartPickSwitch()));
    el.append(sub('sec-amps', 'Real amps'));
    await (await import('./realamps.js')).pane(part(el), setting);
    el.append(sub('sec-piano', 'Piano'), ...guitar.pianoRows(setting));
    el.append(sub('sec-singing', 'Singing'), ...guitar.singingRows(setting));
    el.append(sub('sec-drums', 'Drums'));
    el.append(row('drum-kit', 'Drum kit', 'Plug your kit in and show Stagehand which pad is which.', btn('Set up your kit', () => (close(), setPage('drums')))));
  },
  async songs(el) {
    const s = state.settings;
    el.append(sub('sec-folders', 'Your folders'));
    folderBlock(el);
    el.append(sub('sec-playing', 'Opening and playing'));
    el.append(row('hear-on-click', 'Hear a song when you click it', 'In Songs, clicking a song plays a short clip of it. It stops when you play a song, click another, or leave Songs. It never plays while a song is playing.', toggleCtl(s.playback.preview !== false, (v) => {
      saveSettings({ playback: { preview: v } });
      if (!v) import('./preview.js').then((p) => p.stopPreview());
    }, 'Hear a song when you click it')));
    el.append(row('autoplay', 'Start playing when a song opens', 'When this is off, double-clicking a song loads it paused so you can set up the mix first. The play buttons on covers always play.', toggleCtl(s.playback.autoplay, (v) => saveSettings({ playback: { autoplay: v } }), 'Autoplay')));
    el.append(row('song-end', 'When a song ends', 'Looping a section keeps playing that section regardless of this setting.', select('When a song ends', [['stop', 'Stop'], ['next', 'Play the next song']], s.playback.endAction, (v) => saveSettings({ playback: { endAction: v } }))));
    el.append(sub('sec-stems', 'Separate instruments'));
    stemRows(el);
    el.append(sub('sec-tidy', 'Tidy up'));
    el.append(row('rename', 'Rename files', 'Name your song files from their details.', btn('Rename…', () => organize())));
    el.append(row('duplicates', 'Find duplicate songs', 'Songs you have more than once.', btn('Look…', () => duplicates())));
  },
  async highway(el) {
    el.append((await import('./hwlooks-pane.js')).lookSection(setting, await highwayRows()));
  },
  async look(el) {
    el.append(sub('sec-look', 'Look'));
    (await import('./identity.js')).appearancePane(part(el));
    el.append(sub('sec-screen', 'Screen'));
    await (await import('./displaysettings.js')).pane(part(el));
    el.append(mark((await import('./encore.js')).settingsSection(), 'encore'));
  },
  async storage(el) {
    el.append(sub('sec-space', 'What takes space'));
    // (measuring takes a while: the rest of the page doesn't wait for it)
    const space = spaceRows(part(el)).catch((err) => console.warn('Settings storage', err));
    el.append(sub('sec-saving', 'Saving and backups'));
    savingRows(el);
    const fold = mark(h('details.set-fold', null, h('summary', { text: 'How songs are split' })), 'sec-split');
    el.append(fold);
    await splitRows(part(fold));
    await space;
  },
  async quest(el) {
    await (await import('./questsettings.js')).pane(part(el), setting);
  },
  about: aboutPage,
};

// ------------------------------------------------------------- the window --
/** Scrolls to a row (or a part of a page) once it's there, and lights it for a moment. */
function reveal(section, id) {
  let lit = null;
  const go = () => {
    const el = section.querySelector(`[data-set="${id}"]`);
    if (!el) return;
    for (let d = el.closest('details'); d; d = d.parentElement && d.parentElement.closest('details')) d.open = true;
    const heading = el.matches('h3, details');
    if (el !== lit && !heading) el.classList.add('set-flash');
    lit = el;
    el.scrollIntoView({ block: heading ? 'start' : 'center' });
  };
  // parts above may still be loading: hold the place until you touch it
  const watch = new MutationObserver(go);
  const stop = () => watch.disconnect();
  watch.observe(section, { childList: true, subtree: true });
  for (const t of ['wheel', 'mousedown', 'keydown']) section.addEventListener(t, stop, { once: true });
  setTimeout(stop, 2500);
  requestAnimationFrame(go);
}

/** The search box's results: the real rows, taken from their pages, each with the page's name. */
function results(section, query, setting, open, close) {
  const hits = find(query);
  const watchers = [];
  section.innerHTML = '';
  section.scrollTop = 0;
  section.append(h('div.set-count', { text: `${hits.length ? hits.length : 'No'} setting${hits.length === 1 ? '' : 's'} found for “${query}”` }));
  const stash = h('div', { hidden: true });
  const pages = new Map();
  for (const hit of hits) {
    const where = h('button.set-where', { type: 'button', text: hit.pageName, title: `Open ${hit.pageName}`, onclick: () => open(hit.page, hit.id) });
    const link = setting(hit.label, hit.say, h('button.btn.small', { type: 'button', text: 'Open', onclick: () => open(hit.page, hit.id) }));
    link.querySelector('.d').prepend(where);
    const slot = h('div.set-hit', null, link);
    section.append(slot);
    if (hit.big) continue;
    if (!pages.has(hit.page)) pages.set(hit.page, []);
    pages.get(hit.page).push({ hit, slot, where });
  }
  section.append(stash);
  for (const [page, list] of pages) {
    const box = stash.appendChild(h('div'));
    const place = () => {
      for (const { hit, slot, where } of list) {
        const el = box.querySelector(`[data-set="${hit.id}"]`);
        if (!el || el.hidden) continue;
        (el.querySelector('.d') || el).prepend(where);
        slot.replaceChildren(el);
      }
    };
    const watch = new MutationObserver(() => {
      place();
      // a row that rewrites its own words gets its tag back
      for (const { slot, where } of list) if (!slot.contains(where)) (slot.querySelector('.d') || slot.firstElementChild || slot).prepend(where);
    });
    watch.observe(box, { childList: true, subtree: true, attributes: true, attributeFilter: ['hidden'] });
    for (const { slot } of list) watch.observe(slot, { childList: true, subtree: true });
    watchers.push(watch);
    PANES[page](box, close).then(place).catch((err) => console.warn('Settings search', err));
  }
  return () => watchers.forEach((w) => w.disconnect());
}

let shownSettings = null;
/** Opens Settings. tab: a page, an old page name or one setting's id; focus: a part of the page to show. */
export async function settings(tab = 'sound', focus = null) {
  state.settings = await api.settings.get();
  if (shownSettings) shownSettings.close();
  const nav = h('nav');
  const section = h('section');
  const wrap = h('div.settings', null, nav, section);
  const search = h('input.input.set-search', { type: 'search', placeholder: 'Search all settings', 'aria-label': 'Search all settings', spellcheck: 'false' });
  let current = 'sound';
  let drop = null; // lets go of the search's pages
  const leave = () => (drop && drop(), (drop = null));
  const m = modal({ title: 'Settings', body: wrap, wide: true, onClose: () => (leave(), (shownSettings = null)) });
  shownSettings = m;
  m.body.style.padding = '0';
  m.el.classList.add('panel-modal', 'settings-modal'); // 4.5: one steady size for every section
  const head = m.el.querySelector('header');
  head.insertBefore(search, head.querySelector('.icon-btn'));
  setTimeout(() => document.activeElement === search && search.blur(), 60);
  const lightTab = (key) => nav.querySelectorAll('.nav-item').forEach((b) => b.setAttribute('aria-current', String(b.dataset.tab === key)));
  let turn = 0;
  const show = async (key, at = null) => {
    leave();
    search.value = '';
    current = key;
    lightTab(key);
    const box = h('div');
    section.replaceChildren(box);
    section.scrollTop = 0;
    const mine = ++turn;
    if (at) reveal(section, at);
    await PANES[key](box, m.close).catch((err) => mine === turn && console.warn('Settings', err));
  };
  search.oninput = () => {
    const q = search.value.trim();
    if (!q) return show(current);
    leave();
    turn++;
    lightTab('');
    drop = results(section, q, setting, show, m.close);
  };
  search.onkeydown = (e) => {
    if (e.key !== 'Escape' || !search.value) return;
    e.preventDefault();
    e.stopPropagation();
    show(current);
  };
  for (const [k, label] of PAGES) {
    const b = h('button.nav-item', { type: 'button', text: label });
    b.dataset.tab = k;
    b.onclick = () => show(k);
    nav.append(b);
  }
  nav.append(decorativeImage('settings', 'roadshow-settings-art', {next:true}),
    h('p.roadshow-caption', {text:'The roadie handles the details.'}));
  const to = resolve(tab, focus);
  show(to.page, to.at);
}

// ---------------------------------------------------------------- organize --
const PRESETS = ['{artist} - {title}', '{artist} - {title}_v{version}', '{artist}_{title}', '{title} ({artist})'];

export async function organize(songIds) {
  const ids = songIds && songIds.length ? songIds : [...state.songs.keys()];
  const s = state.settings || (await api.settings.get());
  const body = h('div');
  body.append(h('p', { text: `Rename ${ids.length === state.songs.size ? 'every' : ids.length} song file${ids.length === 1 ? '' : 's'} from their details. The _p or _m ending that Rocksmith uses is kept automatically. Nothing inside the files changes.` }));
  const pattern = h('input.input', { value: (s.ui && s.ui.renamePattern) || PRESETS[0], spellcheck: 'false', 'aria-label': 'Name pattern' });
  body.append(h('label.field', null, h('span', { text: 'File name pattern' }), pattern));
  const tokens = h('div.token-row');
  for (const t of ['artist', 'title', 'album', 'year', 'author', 'version', 'tuning']) {
    const b = h('button', { type: 'button', text: `{${t}}` });
    b.onclick = () => {
      const pos = pattern.selectionStart ?? pattern.value.length;
      pattern.value = pattern.value.slice(0, pos) + `{${t}}` + pattern.value.slice(pattern.selectionEnd ?? pos);
      pattern.focus();
      refresh();
    };
    tokens.append(b);
  }
  for (const p of PRESETS) {
    const b = h('button', { type: 'button', text: p, title: 'Use this pattern', style: { borderStyle: 'dashed' } });
    b.onclick = () => {
      pattern.value = p;
      refresh();
    };
    tokens.append(b);
  }
  body.append(tokens);
  const mode = h('div.seg', { role: 'group', 'aria-label': 'Where files go', style: { marginBottom: '12px' } });
  const inPlace = h('button', { type: 'button', text: 'Rename in place', 'aria-pressed': 'true' });
  const folders = h('button', { type: 'button', text: 'Sort into artist folders', 'aria-pressed': 'false' });
  let modeVal = 'rename';
  inPlace.onclick = () => {
    modeVal = 'rename';
    inPlace.setAttribute('aria-pressed', 'true');
    folders.setAttribute('aria-pressed', 'false');
    refresh();
  };
  folders.onclick = () => {
    modeVal = 'folders';
    inPlace.setAttribute('aria-pressed', 'false');
    folders.setAttribute('aria-pressed', 'true');
    refresh();
  };
  mode.append(inPlace, folders);
  body.append(mode);
  const summary = h('div', { style: { margin: '0 0 8px', color: 'var(--ink-2)' } });
  const tableWrap = h('div.plan-wrap');
  body.append(summary, tableWrap);
  const apply = h('button.btn.primary', { type: 'button', text: 'Rename files' });
  const cancel = h('button.btn.ghost', { type: 'button', text: 'Cancel' });
  const undo = h('button.btn.ghost', { type: 'button', text: 'Undo last rename', hidden: true });
  const left = h('span.left');
  left.append(undo);
  const m = modal({ title: 'Rename files', body, footer: [left, cancel, apply], wide: true });
  cancel.onclick = () => m.close();
  api.organize.last().then((last) => {
    if (last) {
      undo.hidden = false;
      undo.title = `${last.moves.length} file${last.moves.length === 1 ? '' : 's'} on ${fmtDateTime(last.at)}`;
    }
  });
  undo.onclick = async () => {
    const r = await api.organize.undo();
    await loadLibrary();
    toast({ title: `Restored ${r.undone} file name${r.undone === 1 ? '' : 's'}`, message: r.failed.length ? `${r.failed.length} could not be restored.` : '', kind: r.failed.length ? 'err' : 'ok' });
    m.close();
  };
  let plan = [];
  const refresh = debounce(async () => {
    plan = await api.organize.preview({ songIds: ids, pattern: pattern.value, mode: modeVal });
    const ok = plan.filter((p) => p.status === 'ok').length;
    const conflicts = plan.filter((p) => p.status === 'conflict').length;
    summary.textContent = `${ok} file${ok === 1 ? '' : 's'} will be renamed${conflicts ? `, ${conflicts} skipped because of name clashes` : ''}.`;
    apply.disabled = !ok;
    apply.textContent = ok ? `Rename ${ok} file${ok === 1 ? '' : 's'}` : 'Rename files';
    const t = h('table.plan-table');
    t.innerHTML = '<thead><tr><th>Current name</th><th>New name</th></tr></thead>';
    const tb = h('tbody');
    const base = (p) => p.split(/[\\/]/).slice(modeVal === 'folders' ? -2 : -1).join('\\');
    for (const p of plan.slice(0, 500)) {
      const tr = h('tr', { class: p.status });
      tr.innerHTML = `<td>${esc(base(p.from))}</td><td class="to">${esc(base(p.to))}${p.reason && p.status !== 'ok' ? `<div style="color:var(--ink-3)">${esc(p.reason)}</div>` : ''}</td>`;
      tb.append(tr);
    }
    t.append(tb);
    tableWrap.innerHTML = '';
    tableWrap.append(t);
  }, 150);
  pattern.addEventListener('input', refresh);
  apply.onclick = async () => {
    apply.disabled = true;
    apply.innerHTML = '<span class="spin"></span><span>Renaming</span>';
    const results = await api.organize.apply(plan);
    await saveSettings({ ui: { renamePattern: pattern.value } });
    await loadLibrary();
    const done = results.filter((r) => r.status === 'done').length;
    const failed = results.filter((r) => r.status === 'error');
    m.close();
    toast({
      title: `Renamed ${done} file${done === 1 ? '' : 's'}`,
      message: failed.length ? `${failed.length} failed: ${failed[0].reason}` : '',
      kind: failed.length ? 'err' : 'ok',
      actions: done
        ? [
            {
              label: 'Undo',
              onClick: async () => {
                await api.organize.undo();
                await loadLibrary();
              },
            },
          ]
        : [],
    });
  };
  refresh();
}

// ----------------------------------------------------------------- backups --
export async function backups(song) {
  const list = await api.edit.backups(song.id);
  const body = h('div');
  if (!list.length) {
    body.append(h('p', { text: 'There are no backups of this file yet. Stagehand makes one every time you save details.' }));
    modal({ title: 'Backups', body });
    return;
  }
  body.append(h('p', { text: `Restoring replaces ${song.fileName} with the copy you pick. The current file is backed up first, so this can be undone too.` }));
  const t = h('table.plan-table');
  t.innerHTML = '<thead><tr><th>Saved</th><th>Size</th><th></th></tr></thead>';
  const tb = h('tbody');
  const m = modal({ title: 'Restore a backup', body, wide: false });
  for (const b of list) {
    const tr = h('tr');
    tr.innerHTML = `<td>${esc(fmtDateTime(b.at))}${b.beforeRestore ? ' <span style="color:var(--ink-3)">(before a restore)</span>' : ''}</td><td>${esc(fmtBytes(b.size))}</td>`;
    const td = h('td', { style: { textAlign: 'right' } });
    const r = h('button.btn.small', { type: 'button', text: 'Restore' });
    r.onclick = async () => {
      r.disabled = true;
      try {
        const fresh = await api.edit.restore(song.id, b.path);
        upsertSongs(fresh);
        toast({ title: 'Backup restored', message: song.fileName });
        m.close();
      } catch (err) {
        r.disabled = false;
        toast({ title: 'Could not restore', message: err.message, kind: 'err' });
      }
    };
    td.append(r);
    tr.append(td);
    tb.append(tr);
  }
  t.append(tb);
  body.append(t);
}

// ---------------------------------------------------------------- activity --
const pill = document.getElementById('activity');
let popover = null;
function renderActivity() {
  const scan = state.scan && state.scan.state !== 'done' ? state.scan : null;
  const busy = [...state.stems.entries()].filter(([, s]) => s.state === 'running' || s.state === 'queued');
  const running = busy.find(([, s]) => s.state === 'running');
  if (!scan && !busy.length) {
    pill.hidden = true;
    if (popover) closePopover();
    return;
  }
  pill.hidden = false;
  let text;
  if (scan) text = scan.total ? `Reading songs ${scan.done} of ${scan.total}` : 'Looking for songs';
  else if (running) {
    const song = state.songs.get(running[0]);
    const left = stemsLeft(running[1]);
    text = `Splitting ${song ? song.title : 'song'} ${Math.round((running[1].progress || 0) * 100)}%${left ? ` · ${left}` : ''}`;
  } else text = `${busy.length} waiting to split`;
  if (!scan && busy.length > 1) text += ` (+${busy.length - 1})`;
  const label = pill.querySelector('.act-text');
  if (label) label.textContent = text;
  else pill.innerHTML = `<span class="spin"></span><span class="act-text">${esc(text)}</span>`;
  if (popover) fillPopover();
}

/** What a stem row says under the song's name. */
function stemLine(st) {
  if (st.state !== 'running') return 'Waiting';
  const left = stemsLeft(st);
  return `${Math.round((st.progress || 0) * 100)}%${left ? `, ${left}` : ''}${st.message ? ` · ${st.message}` : ''}`;
}

/**
 * The activity menu. 4.4: rows are updated in place (they used to be rebuilt on every
 * update, which also swallowed clicks on Cancel); only a change in the list rebuilds it.
 */
function fillPopover() {
  const scanning = state.scan && state.scan.state !== 'done';
  const busy = [...state.stems.entries()].filter(([, s]) => s.state === 'running' || s.state === 'queued');
  busy.sort((a, b) => (a[1].state === 'running' ? -1 : b[1].state === 'running' ? 1 : 0));
  const shape = `${scanning ? 'scan' : ''}|${busy.map(([id, st]) => `${id}:${st.state}`).join(',')}`;
  if (popover.dataset.shape === shape) {
    if (scanning) {
      const s = state.scan;
      const it = popover.querySelector('.qitem.scan');
      if (it) {
        it.querySelector('.n').textContent = s.total ? `Reading ${s.done} of ${s.total} files` : 'Looking for songs';
        it.querySelector('.s').textContent = s.file || '';
        const p = it.querySelector('.progress');
        if (p && s.total) p.style.setProperty('--p', `${Math.round((s.done / s.total) * 100)}%`);
      }
    }
    for (const [id, st] of busy) {
      const it = popover.querySelector(`.qitem[data-song="${CSS.escape(id)}"]`);
      if (!it) continue;
      it.querySelector('.s').textContent = stemLine(st);
      const p = it.querySelector('.progress');
      if (p) p.style.setProperty('--p', `${Math.round((st.progress || 0) * 100)}%`);
    }
    return;
  }
  popover.dataset.shape = shape;
  popover.innerHTML = '';
  if (scanning) {
    popover.append(h('h4', { text: 'Library' }));
    const s = state.scan;
    const it = h('div.qitem.scan', null, h('div.n', { text: s.total ? `Reading ${s.done} of ${s.total} files` : 'Looking for songs' }), h('div.s', { text: s.file || '' }));
    if (s.total) it.append(h('div.progress', { style: { '--p': `${Math.round((s.done / s.total) * 100)}%` } }, h('i')));
    popover.append(it);
  }
  if (busy.length) {
    popover.append(h('h4', { text: 'Stem separation', style: { marginTop: '8px' } }));
    for (const [id, st] of busy) {
      const song = state.songs.get(id);
      const cancel = h('button.btn.small.ghost', { type: 'button', text: 'Cancel' });
      cancel.onclick = () => api.stems.cancel(id);
      const it = h('div.qitem', { dataset: { song: id } }, h('div.n', { text: song ? `${song.title}, ${song.artist}` : id }), cancel, h('div.s', { text: stemLine(st) }));
      if (st.state === 'running') it.append(h('div.progress', { style: { '--p': `${Math.round((st.progress || 0) * 100)}%` } }, h('i')));
      popover.append(it);
    }
  }
}

function closePopover() {
  if (popover) popover.remove();
  popover = null;
}

pill.addEventListener('click', (e) => {
  e.stopPropagation();
  if (popover) return closePopover();
  popover = h('div.popover');
  document.body.append(popover);
  fillPopover();
  const r = pill.getBoundingClientRect();
  popover.style.top = `${r.bottom + 6}px`;
  popover.style.left = `${Math.max(8, r.right - 360)}px`;
});
document.addEventListener('mousedown', (e) => {
  if (popover && !popover.contains(e.target) && e.target !== pill && !pill.contains(e.target)) closePopover();
});

on('scan', renderActivity);
on('stems', renderActivity);
on('stems-progress', renderActivity);
on('stems-tick', renderActivity);

// -------------------------------------------------------------- duplicates --
/**
 * 3.7: the same song in more than one file. Each group shows its copies with
 * what's in them; the copy kept (green) must have audio, then has the most
 * parts and the newest version. Click another copy to keep that one instead.
 * The others move to Stagehand's backups (Undo brings them back).
 */
export async function duplicates() {
  const body = h('div.dupes');
  const note = h('p.dupes-note', { text: 'Looking for songs you have more than once…' });
  body.append(note);
  const cancel = h('button.btn.soft', { type: 'button', text: 'Close' });
  const go = h('button.btn.primary', { type: 'button', text: 'Move extra copies', disabled: true });
  const m = modal({ title: 'Duplicate songs', body, footer: [cancel, go], wide: true });
  cancel.onclick = () => m.close();
  const stemIds = [...state.songs.values()].filter((s) => s.hasStems || (state.stems.get(s.id) || {}).state === 'ready').map((s) => s.id);
  let groups = [];
  try {
    groups = await api.library.findDuplicates(stemIds);
  } catch (err) {
    note.textContent = `Couldn’t check: ${err.message}`;
    return;
  }
  const count = () => groups.reduce((n, g) => n + g.items.filter((i) => i.remove).length, 0);
  const sync = () => {
    const n = count();
    go.disabled = !n;
    go.textContent = n ? `Move ${n} extra ${n === 1 ? 'copy' : 'copies'}` : 'Nothing to move';
  };
  if (!groups.length) {
    note.textContent = 'No duplicates: every song is in your library once.';
    sync();
    return;
  }
  note.innerHTML = `<b>${groups.length} song${groups.length === 1 ? '' : 's'}</b> ${groups.length === 1 ? 'is' : 'are'} in your library more than once. Stagehand always plays the full part (the hardest level), so a DD copy plays the same as a non-DD one. It keeps the copy with audio, the most parts and the newest version (green), and moves the others to its backups. Your favourites, plays and setlists move to the copy kept. Click a copy to keep that one instead.`;
  const list = h('div.dupes-list');
  body.append(list);
  const partLetter = { lead: 'L', rhythm: 'R', bass: 'B', combo: 'C', vocals: 'V' };
  const render = () => {
    list.innerHTML = '';
    for (const g of groups) {
      const card = h('div.dupe-group');
      card.append(h('div.dupe-head', null, h('b', { text: g.title }), h('span', { text: g.artist || '' })));
      for (const it of g.items) {
        const keep = it.id === g.keep;
        const row = h(`button.dupe-row${keep ? '.keep' : it.remove ? '.drop' : '.stay'}`, { type: 'button', title: it.path || it.fileName });
        const badge = keep ? 'Keep' : it.pack ? 'In a pack: stays' : it.remove ? 'Move aside' : 'Stays';
        row.innerHTML = `<span class="dupe-state">${esc(badge)}</span><span class="dupe-file">${esc(it.fileName || '')}</span>
          <span class="dupe-chips">${it.audio ? `<i class="ok" title="Has audio">${icon('volume')}</i>` : `<i class="bad" title="No audio inside">${icon('volumeOff')} no audio</i>`}
          ${['lead', 'rhythm', 'bass', 'vocals'].map((p) => `<i class="part${it.parts.includes(p) ? ' on' : ''}" title="${p}">${partLetter[p]}</i>`).join('')}
          ${it.version && it.version !== '0' ? `<i title="Version">v${esc(it.version)}</i>` : ''}${it.dd ? '<i title="Dynamic difficulty build">DD</i>' : ''}${it.stems ? `<i class="ok" title="Stems ready">${icon('split')}</i>` : ''}${it.plays ? `<i title="Times played">${it.plays}×</i>` : ''}<i class="size">${fmtBytes(it.size)}</i></span>`;
        row.onclick = () => {
          if (keep || it.pack) return;
          g.keep = it.id;
          for (const x of g.items) x.remove = x.id !== it.id && !x.pack;
          render();
          sync();
        };
        card.append(row);
      }
      list.append(card);
    }
  };
  render();
  sync();
  go.onclick = async () => {
    const pairs = [];
    for (const g of groups) for (const it of g.items) if (it.remove) pairs.push({ remove: it.id, keep: g.keep });
    go.disabled = true;
    go.textContent = 'Moving…';
    try {
      const r = await api.library.removeDuplicates(pairs);
      m.close();
      await loadLibrary();
      toast({
        title: `${r.moved} extra ${r.moved === 1 ? 'copy' : 'copies'} moved aside`,
        message: r.failed.length ? `${r.failed.length} couldn’t be moved (in use?).` : 'They’re in Stagehand’s backups, not deleted.',
        kind: 'ok',
        timeout: 12000,
        actions: [{ label: 'Undo', onClick: async () => { const u = await api.library.undoDuplicates(r.id); await loadLibrary(); toast({ title: `${u.restored} put back`, kind: 'info', timeout: 3000 }); } }],
      });
    } catch (err) {
      sync();
      toast({ title: 'Couldn’t move the copies', message: err.message, kind: 'err' });
    }
  };
}

/**
 * 4.5: the version line in Settings › About and help. Clicking it seven times turns developer mode on
 * (or off): the developer menu (Ctrl+Shift+F12) only works while it's on.
 */
function aboutVersion() {
  let clicks = 0;
  let timer = null;
  const el = h('div', { text: `Version ${state.info.version} · Noisewater Labs`, style: { cursor: 'default', userSelect: 'none' } });
  el.addEventListener('click', async () => {
    clicks++;
    clearTimeout(timer);
    timer = setTimeout(() => (clicks = 0), 1500);
    if (clicks < 7) return;
    clicks = 0;
    const cur = !!(state.settings && state.settings.developer);
    try {
      state.settings = await api.settings.set({ developer: !cur });
      toast({ title: cur ? 'Developer mode off' : 'Developer mode on', message: cur ? '' : 'Ctrl+Shift+F12 opens the developer menu.', kind: 'info' });
    } catch (_) {}
  });
  return el;
}
