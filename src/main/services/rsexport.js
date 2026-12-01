'use strict';
/**
 * Export for Rocksmith: one of your riffs, or a song with your own part added,
 * as what DLC Builder (the free community tool that makes Rocksmith 2014 songs)
 * builds a song from: arrangement XML for every part, the audio and the cover.
 * DLC Builder converts the audio with Wwise and packs the .psarc; Stagehand
 * then reads the finished song like any other. Nothing in your library changes.
 */
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { toXml } = require('../core/xmlwrite');

const safe = (s) => String(s || '').replace(/[<>:"/\\|?*\x00-\x1f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 80) || 'Song';

/** Wwise is what DLC Builder needs to make Rocksmith's audio. Where it is, if it's here. */
function findWwise() {
  if (process.env.WWISEROOT && fs.existsSync(process.env.WWISEROOT)) return process.env.WWISEROOT;
  for (const base of [process.env['ProgramFiles(x86)'], process.env.ProgramFiles, 'C:\\Program Files (x86)', 'C:\\Program Files'].filter(Boolean)) {
    const dir = path.join(base, 'Audiokinetic');
    try {
      const found = fs.readdirSync(dir).filter((n) => /^Wwise/i.test(n)).sort().pop();
      if (found) return path.join(dir, found);
    } catch (_) {}
  }
  return null;
}

const HOW = (title, wwise) => `How to turn this into a Rocksmith song (${title})
==============================================

1. Get DLC Builder (free): https://github.com/iminashi/Rocksmith2014.NET/releases
2. DLC Builder needs Wwise to make Rocksmith's audio.${wwise ? ` Stagehand found it here: ${wwise}` : ' Get Wwise 2021 (free, with an Audiokinetic account): https://www.audiokinetic.com/download/  then in DLC Builder: Configuration > Wwise console path.'}
3. In DLC Builder: New project. Add arrangement: pick the .xml files in this folder.
   Audio file: audio.wav. Album art: cover.png (if there is one). Check the artist and title.
4. Arrangements > Generate DD (the easier levels), then Build > Release (PC).
5. Put the _p.psarc it makes in Rocksmith's dlc folder. Stagehand shows it in your library.
`;

class RsExport {
  constructor({ parts, RIFFS, library, tabs, audio, art, log = () => {} }) {
    Object.assign(this, { parts, RIFFS, library, tabs, audio, art, log });
  }

  /** Writes the export into `destDir` (a folder made inside it). Returns { dir, files, wwise }. */
  async write(songId, partId, destDir) {
    const part = await this.parts.get(songId, partId);
    if (!part.tab) throw new Error('This part hasn’t been charted yet.');
    const riff = songId === this.RIFFS;
    const song = riff ? null : this.library.get(songId);
    if (!riff && !song) throw new Error('That song is no longer in the library');
    const meta = riff
      ? { title: part.name, artist: 'My riffs', album: 'Stagehand', year: String(new Date(part.created || Date.now()).getFullYear()) }
      : { title: song.title, artist: song.artist, album: song.album || '', year: song.year ? String(song.year) : '' };
    const dir = path.join(destDir, safe(`${meta.artist} - ${meta.title}${riff ? '' : ` (with ${part.name})`}`));
    await fsp.mkdir(dir, { recursive: true });
    const files = [];
    const put = async (name, text) => {
      await fsp.writeFile(path.join(dir, name), text);
      files.push(name);
    };
    const arrName = (t) => (t === 'bass' ? 'Bass' : t === 'rhythm' ? 'Rhythm' : 'Lead');
    // the song's own parts first, kept as they are
    if (!riff) {
      for (const a of this.tabs.list(song)) {
        try {
          const tab = await this.tabs.load(song, a.id, { withLyrics: false });
          await put(`${safe(a.name)}.xml`, toXml(tab, { ...meta, arrangement: arrName(a.type) }));
        } catch (err) {
          this.log(`Export: ${a.name} skipped: ${err.message}`);
        }
      }
    }
    await put(`${safe(part.name)}.xml`, toXml(part.tab, { ...meta, arrangement: arrName(part.tab.type) }));
    // the audio: a riff's groove, or the song
    const wav = riff ? this.parts.audioPath(this.RIFFS, partId, 'play') : this.audio.wavPath((await this.audio.prepare(song)).key);
    await fsp.copyFile(wav, path.join(dir, 'audio.wav'));
    files.push('audio.wav');
    if (song) {
      try {
        await fsp.copyFile(await this.art.file(song, 512), path.join(dir, 'cover.png'));
        files.push('cover.png');
      } catch (_) {}
    }
    const wwise = findWwise();
    await put('How to build it.txt', HOW(meta.title, wwise));
    return { dir, files, wwise };
  }
}

module.exports = { RsExport, findWwise };
