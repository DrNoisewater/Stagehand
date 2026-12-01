/**
 * Export for Rocksmith: asks where, writes what DLC Builder needs (services/rsexport.js),
 * then a card with the steps: DLC Builder, Wwise (found or how to get it, the first time
 * it's needed), Build, and Stagehand picks the finished song up.
 */
import { api } from './api.js';
import { h, icon, modal, toast } from './ui.js';
import { cameo } from './cameo.js';

export async function exportForRocksmith(songId, partId) {
  let r;
  try {
    r = await api.exporter.rocksmith(songId, partId);
  } catch (err) {
    return toast({ title: 'Couldn’t export it', message: err.message, kind: 'err' });
  }
  if (!r) return; // you didn't pick a folder
  const link = (text, url) => {
    const b = h('button.btn.small', { type: 'button', html: `${icon('external')}<span>${text}</span>` });
    b.onclick = () => api.shell.openExternal(url);
    return b;
  };
  const step = (n, done, title, body, ...actions) =>
    h(`div.rx-step${done ? '.rx-done' : ''}`, null, h('span.rx-num', { html: done ? icon('check') : String(n) }), h('div', null, h('b', { text: title }), h('p', { text: body }), actions.length ? h('div.rx-acts', null, ...actions) : ''));
  const open = h('button.btn', { type: 'button', html: `${icon('folder')}<span>Open the folder</span>` });
  open.onclick = () => api.shell.openPath(r.dir);
  const body = h('div.rxp', null,
    cameo('event-milestone', { cls: 'rx-cameo', enter: 'rise' }) || '',
    h('p.rx-lead', { text: `Ready for DLC Builder, the free tool that makes Rocksmith 2014 songs: ${r.files.filter((f) => f.endsWith('.xml')).length} part${r.files.filter((f) => f.endsWith('.xml')).length === 1 ? '' : 's'}, the audio${r.files.includes('cover.png') ? ' and the cover' : ''}.` }),
    step(1, true, 'Exported', r.dir, open),
    step(2, false, 'Get DLC Builder', 'Free, from its makers’ page.', link('DLC Builder', 'https://github.com/iminashi/Rocksmith2014.NET/releases')),
    r.wwise
      ? step(3, true, 'Wwise is installed', `DLC Builder uses it for Rocksmith’s audio. Found: ${r.wwise}. In DLC Builder, Configuration › Wwise console path, if it doesn’t find it.`)
      : step(3, false, 'Get Wwise (once)', 'DLC Builder needs it to make Rocksmith’s audio: Wwise 2021, free with an Audiokinetic account (about 2 GB). Then in DLC Builder: Configuration › Wwise console path.', link('Wwise', 'https://www.audiokinetic.com/download/')),
    step(4, false, 'Build it', 'In DLC Builder: New project, Add arrangement (the .xml files), Audio: audio.wav, Album art: cover.png. Generate DD, then Build › Release (PC).'),
    step(5, false, 'Play it', 'Put the _p.psarc in Rocksmith’s dlc folder. Stagehand shows it in your library, like any song.'),
    h('p.rx-note', { text: 'These steps are also in “How to build it.txt” in the folder.' })
  );
  const done = h('button.btn.primary', { type: 'button', text: 'Done' });
  const m = modal({ title: 'Exported for Rocksmith', body, footer: [done], wide: true });
  done.onclick = () => m.close();
}
