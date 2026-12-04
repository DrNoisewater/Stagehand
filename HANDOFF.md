# Stagehand handoff

Read this file whole at the start of a session; it is kept short on purpose. Older releases and notes are in
`docs/HISTORY.md`: search it for a version or file name when you need one, never read it whole.

## The user

The user plays guitar and bass, is good at Rocksmith, and is not a programmer. Write to them in plain words: what
changed and what to do, with no code talk. They install updates by unzipping `Stagehand-Windows.zip` and running
`Install Stagehand.bat`. They try every change on their own PC, so "how does it feel/sound/look" questions go to them.
They use Claude a lot and want usage kept low (2026-11-29): small checks, no full test runs here, short notes.

## Standing rules for what we build

- **Visual first (the user's standing rule for everything we make):** "why read when you can see immediately?" Convey state with colour, icons, glow, motion and position before words; keep text short and secondary. Example: a volume at 0 shows as a red, pulsing, crossed-out speaker, not a paragraph.
- **Key controls always in reach:** song volume is in the bottom bar, your guitar's volume on the guitar card (bottom left); a short toast with "Turn it up" appears if you press play with either at 0 (the user lost time hunting for a 0 volume).
- **UI copy:** plain and friendly, typographic apostrophes (’), no jargon.
- **CSS class names:** check for collisions before adding.
- **Menus and toasts:** z-index 300 so they show above the highway (z 200).
- **Renderer:** no frameworks, `h()` / `icon()` / `showMenu()` / `toast()` from `ui.js`.
- **Stems are kept as FLAC (the user's choice, Settings › Stems › storage format; `settings.stems.format`):** never change that default or convert their stems another way. Anything that reads stems (e.g. `stempart.js`) goes through `loadTrackData`, which decodes FLAC.
- **Add-ons (the user's rule, 2026-12-01):** every optional download is listed in Settings › Storage with Get and Delete, and anything that needs one asks for it (`extras.js`: an entry in `EXTRAS`, `needExtra(id, why)`), never fails silently. The chord transcriber and Rocksmith export tools go there too.
- **Don't tune note detection** (`detect.js`) unless the user asks.
- **Encore shows off every new feature** (the user, 2026-12-01): with each release that adds something, add an entry to `FEATURES` in `encore.js` (what to point at, his line, a move, optional Show me page) and drop entries older than a release or two.

## How to add an entry

Put the new release at the top of "Latest releases": a heading line, then **Asked**, **Changed** (a few bullets, the
files touched), **Checked**, **Not done / open**, **Ask the user**. Aim for 10–15 lines, not a page. Keep only the two
newest releases here: move the older one to the top of `docs/HISTORY.md` (under its header) in the same commit.

## Next session

The chart editor and parts from stems planned here for after 4.37.0 were built in 4.38.0 (below): edits are kept beside the song (your own parts, `Parts/`), the editor is `charteditor.js`, parts from stems `stempart.js`, polyphony by Basic Pitch with Stagehand's detector for timing. Not done from that plan: editing a song's *own* parts (the editor edits your riffs and parts; a fix to an official part would need its overlay on `tab:load`), and snapping to beats while editing.

**Next:** 4.44.0 released (Piano tab, 33 sounds, Move to fret, Enter VR at the top); waiting on the user's tries: piano loudness next to the song, how the new sounds (fart, cat) sound, the Piano tab on screen. Open: a downloaded real-instrument sound set (e.g. FluidR3) as an add-on, an audio-to-piano model (Pop2Piano), a guitar-tab model.

**Planned next (asked 2026-12-03, nothing built yet):** (1) Record/transcribe and the edit screen: make them look professional, modern and clean; show a preview page first (as with the 4.41 backgrounds). (2) Much smarter fret placement for recorded riffs: plan the whole phrase at once (hand stays in a position, shifts only where a player would), tell open from fretted by how the note rings, know common chord shapes; maybe a guitar-tab model on the vendored onnxruntime (e.g. TabCNN; test on the user's recordings first, check licence). (3) Piano: the user wants any song turned into a piano part that's as accurate as possible and fun to play, like a top-difficulty song in PianoVision (falling notes, both hands busy); print-quality notation is NOT the goal. Falling notes, levels (`KEYS_LEVELS`) and the arranger (`piano-arrange.js`, from tabs/lyrics/vocal line) already exist: make the arrangement richer and truer to the recording. Candidates: Tonal (small MIT music-theory library: chord reading, voicings; the user said yes), an audio-to-piano model such as Pop2Piano (PyTorch, already installed for stems; check licence and quality). MMA (backing band from chords, GPL, runs beside the app) explained to the user, no decision. (4) Quest headset piano: the companion has no piano mode yet (`src/companion/app.js` only says "The PC is playing piano"). The user wants a glow-up like PianoVision: easy to pick your piano and start, falling notes onto the keyboard in the headset. (5) Play your piano through Stagehand: the user's piano is a Williams Allegro IV (USB-MIDI). `midi.js` only listens today ("the piano plays its own sound"). Wanted: Stagehand makes the sound, with a sound picker (piano, trumpet and other instruments, fun ones like fart noises). Ideas: a free General MIDI sound set (e.g. FluidR3, MIT) plus CC0 fun samples; play through the low-delay sound path the guitar rig uses; the user turns the piano's own speakers off.

**Clean-up (2026-12-02, not released yet):** removed the Rocksmith-list screens retired in 3.7.0 (Add to Rocksmith menu, Settings › Rocksmith page, the song-list view), Glimpse's sound line (the user no longer needs it), unused background calls (profile edits, setlist reorder, title bar, finder close), ~25 unused functions, unused imports (start-up load order checked identical), 4 broken old e2e scripts, scratch/trial/mockup files, 3.x release notes. README: no Development section, older What's new folded. Old working notes and the deleted GitHub branches' last commits are at the end of `docs/HISTORY.md`. GitHub: cloud sessions can't delete releases or branches or edit the page settings, so `.github/workflows/tidy.yml` (Actions › Tidy GitHub, run by hand after merging) keeps the newest 3 releases and deletes old tags and work branches (not main, open pull requests, or ones touched in the last 3 days). Kept on purpose: the Rocksmith profile writer (Discover › Imports adds new songs to an in-game list with it), the pre-4.5 levels move and old highway style names (they convert old saves).

**Open from 4.37.0 (the user hasn't tried any of it yet):** how the bends look, the Coach, Encore, the App tour, Lessons (real scoring with a guitar, and how strictly bends are judged), and the lessons' backing sound.

## Latest releases

**Not released yet (2026-12-04):** song finder: file names ending _m (Mac) or a console ending (_ps3, _xbox360…) get a red box and "get the one ending in _p (PC)"; _p files a green tick. `finder/filewarn.js`, run on every page of the finder window and its pop-ups (`finder.js` guard, dom-ready). Checked in a test page in Chromium; not on real Drive or CustomsForge pages. Encore `4.46-filewarn`. Then (asked: "downloading could be clicked automatically"): on file hosts only (never CustomsForge), `finder/autoget.js` presses Download: Drive file pages (→ drive.usercontent download, confirm=t; the virus-warning form), Dropbox (dl=1), MediaFire's button, Pixeldrain; Mac/console names skipped; once per page (`autoTried`), `wc.downloadURL`. Drive folders and Mega stay manual. `test/finder.test.js` ok; not tried on real hosts.
**CustomsForge rules (read 2026-12-04, "last updated Jun 13 2026"):** no bots/scrapers on CustomsForge or Ignition without staff approval ("unauthorized desktop apps", permanent ban). Told the user the finder's Ignition search, update checks and ad hiding fall under it; **the user's decision: keep every feature as it is** (they like how search works). Don't remove or re-ask; the file-host auto-download is outside CustomsForge and fine.

### 4.45.0 — Backgrounds overhaul, smarter Discover search, Encore goes by himself (2026-12-04; not tried on the user's PC)

**Asked:** Swarm was better before; Valhalla, Light show, Liquid chrome, Northern lights "trash", need a major overhaul and much more reaction to the music; Strings should look like a real fretboard; Light tunnel (favourite) has odd warping, level it up. Discover: search bar not obvious, "guns and roses" not found / error, no animation while searching, songs listed before artists, can't reorder. Encore's lines should go by themselves.

**Changed:** `scenes/hq.js` + `visuals.js`: pre-4.41 Swarm back (2D smoke flow, trails; 60% dimmer, scheme colours); Strings a real neck (rosewood, nut, narrowing frets, dots, wound strings, body); Valhalla, Chrome, Northern lights, Light show rebuilt around kick/snare/bands; tunnel warping fixed (vanishing-point pinch, roll on the travel clock, shape morph now via round, angle seam, unshifted last-frame ghost) plus beat rings, wall flashes, speed lines. Discover: `musicbrainz.js` (alias + word-by-word + typo search, stale searches dropped from the queue, `searchArtistSongs`), `discog.js` `looseArtist` (search only, never saved keys), `discover.js` service (best match = artist's own songs, "artist song" split, partial results), renderer `discover.js` (hero field typing into the top box, Reliquary while searching, library matches at once, song sort `stagehand.dvSongSort`), `searchbox.js` flash, `discover.css`. `encore.js` `say()`: bubble goes after a reading pause, he leaves 3 s later; hover keeps him; App tour exempt. Encore `4.45-discover`.

**Checked:** `test/discover.test.js` 19/19; ~6 min of scene pictures by the helper (all seven draw and react). MusicBrainz not reachable here: no live search tried.

**Not done / open:** tunnel shape change not seen in pictures (past 4 s); Strings body mostly a red glow at the edge; Chrome is heavy (up to 56 steps per pixel). 

**Ask the user:** how each background looks and reacts, Chrome's smoothness, "guns and roses" in Discover, Encore's timing.

### 4.44.0 — Piano tab, 33 piano sounds, Move to fret, Enter VR at the top (2026-12-04; not tried on the user's PC)

**Asked:** all piano things in their own tab, a full piano you can size, live notes from the real piano, plus quality-of-life ideas; keep the highway's Piano switch.

**Changed:** `pianopage.js` + `css/piano.css`, page `piano` (wiring: `index.html`, `v3.css`, `shell.js` PAGES, `sidebar.js`, `main.js`, `identity.js` lines and pictures). Sections: Your piano (live keys lit by velocity in the highway colours, rising-notes trail, chord name via `bestChord`, pedal light, how-hard meter; keys shown 25/37/49/61/76/88 or "Find mine" = press lowest and highest; names C only/all/off; click or slide to play; computer keys A–K, Z/X octave; All notes off), Sound (from piano/Stagehand, sound cards that sound when picked, volume, Touch light/normal/heavy = `pianoSound.touched`), Record (play back, Save as MIDI via `midiFile`, last take kept in localStorage), Play a song on piano (recent or search → `runMode(id,'piano')`), On the highway (level, hands, show, colours, glow, backdrop, size, names: `keys.js` now exports its prefs). `pianosound.js`: `noteOn(…, force)`, `ready()`, `touch`. Old places unchanged (Settings, Piano chip). Encore `4.44-piano`.

**Checked:** files parse. Not run on screen (no quick check for a page); the user tries it.

**Sounds (same branch):** the user said the fart sounded horrible and the cat at low notes sounded like "yeah". Voices moved to `pianovoices.js` (no imports, so it renders in a plain page) and grown to 33 in six groups (`SOUND_GROUPS`; Settings list, Piano chip submenus, Piano tab cards). Fart: made sample by sample (puffs with wobbling timing through two body resonances, sputters out), moved into 55–130 Hz. Cat: kept in a cat's range (430–860 Hz), m → ee → ow formants, breath. Dog, duck, kazoo, boing, bubbles new; plucked sounds (harp, guitar, bass) by Karplus–Strong, tuned by playback rate. One-shot sounds (fart, cat, dog, duck, bubbles) play to the end even if the key is let go. Levels evened to about −21 dB each (rendered in Chromium, OfflineAudioContext); a demo of all 33 (C E G C each) went to the user as a WAV.

**Then:** piano too quiet: `pianosound.js` lifts its bus about 10 dB (gain 3.2) with a brick-wall limiter at −3 dB after it. Headset: "Enter VR" / "Passthrough" now also at the top of the companion's main screen (`topVr`) and of the highway preview (`stageVr`), so one tap goes straight into the headset (asked: "a button to go immediately into the app on the headset"). Highway top bar: a gap and a thin line before Sing & play (v3.css end), so the parts sit apart from the ways to play.

#### (also in 4.44.0) Edit screen: move to fret, clear dragging, pick several (2026-12-03)

**Asked:** the user's riff (played at frets 5–7) charted in open position; they moved every note by hand, couldn't tell if drags did anything, and didn't find the Neck button (it was in the bottom dock, and did nothing after any edit because the first edit pins every note).

**Changed:** `editmodel.js` op `place` (re-places all or some picks around a fret, pins cleared) and `handOf` (habit saved from your placements when Neck is auto). `charteditor.js`: a "Move to fret" bar above the tab (Open/3/5/7/9/12/Auto; acts on the picked notes when several are picked); dragging locks to one direction (up/down = string, sideways = time), lights the target string, leaves a faint ring where the note was and shows a tag "D string · fret 7" (red ✕ with the reason if it can't go there); drag a box or Shift/Ctrl-click to pick several, then drag, Shift+↑↓, ↑↓, ←→, Del, C act on all; `apply(...ops)` is one undo. Keys hint moved into the bar row. Encore `4.44-movefret`. Test in `editmodel.test.mjs`.

**Checked:** `editmodel` test passes. Not seen on screen yet.
