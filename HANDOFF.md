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

### Not released yet (2026-12-04): backgrounds overhaul, smarter Discover search, Encore goes by himself

**Asked:** Swarm was better before; Valhalla, Light show, Liquid chrome, Northern lights "trash", need a major overhaul and much more reaction to the music; Strings should look like a real fretboard; Light tunnel (favourite) has odd warping, level it up. Discover: search bar not obvious, "guns and roses" not found / error, no animation while searching, songs listed before artists, can't reorder. Encore's lines should go by themselves.

**Changed:** `scenes/hq.js` + `visuals.js`: pre-4.41 Swarm back (2D smoke flow, trails; 60% dimmer, scheme colours); Strings a real neck (rosewood, nut, narrowing frets, dots, wound strings, body); Valhalla, Chrome, Northern lights, Light show rebuilt around kick/snare/bands; tunnel warping fixed (vanishing-point pinch, roll on the travel clock, shape morph now via round, angle seam, unshifted last-frame ghost) plus beat rings, wall flashes, speed lines. Discover: `musicbrainz.js` (alias + word-by-word + typo search, stale searches dropped from the queue, `searchArtistSongs`), `discog.js` `looseArtist` (search only, never saved keys), `discover.js` service (best match = artist's own songs, "artist song" split, partial results), renderer `discover.js` (hero field typing into the top box, Reliquary while searching, library matches at once, song sort `stagehand.dvSongSort`), `searchbox.js` flash, `discover.css`. `encore.js` `say()`: bubble goes after a reading pause, he leaves 3 s later; hover keeps him; App tour exempt. Encore `4.45-discover`.

**Checked:** `test/discover.test.js` 19/19; ~6 min of scene pictures by the helper (all seven draw and react). MusicBrainz not reachable here: no live search tried.

**Not done / open:** tunnel shape change not seen in pictures (past 4 s); Strings body mostly a red glow at the edge; Chrome is heavy (up to 56 steps per pixel). No version bump.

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

### 4.43.0 — Smarter fret placement; piano Expert level, Quest piano, piano sounds (2026-12-03; not tried on the user's PC)

**Asked:** parts 2–5 of the five-part plan (fret placement; piano parts like PianoVision's top level; Quest headset piano; play your piano through Stagehand with a sound picker).

**Changed:**
- `tabfit.js` `fitShapes`: follows an explicit hand position (index finger's fret, four-fret box, five up the neck) through the phrase; open strings carry the hand over; a shift costs more than a stretch and less with time to spare. Hammer-ons/pull-offs stay on their string; a bent note is never open; notes you placed by hand anchor their neighbours. `knownShape`: open chords, barre shapes and power chords get a small bonus (any tuning, it's about the hand). Neck set to a fret now keeps open strings out too.
- `transcribe.js`: each note gets `ring { wob (cents), fade (dB/s) }`; dead-steady, slow-fading notes lean open, wobbly ones lean fretted. Thresholds are guesses (wob ≤ 2, fade ≤ 25 open; wob ≥ 6 fretted), a gentle nudge only. Old takes have no ring and work as before.
- Encore `4.43-frets` (dropped `4.37-settings`). Test 6 in `test/transcribe.test.mjs` extended.
- Piano Expert (`piano-arrange.js` `levels.expert`, `KEYS_LEVELS.expert`): 2–3 chord notes under the tune on every strum and sung beat, the rest-filling chords, left hand the bass line doubled in octaves on strong beats with root–fifth–octave eighths through long notes. Tonal not needed (voicing was already here); Pop2Piano not tried (big model, quality and licence unchecked). Test in `keys.test.mjs`.
- Quest piano: `keys.part()` → `__shHighway.piano()` → `companion-link.js` sends `{ aside, piano: { lo, hi, level, notes: [[t,d,midi,hand]] } }`. Headset: `pianolay.js` (real key sizes, `fromTips` lines up from both index fingertips on the end keys, scale 0.8–1.25), `pianovr.js` (keyboard, falling bars, lit keys; right teal, left orange), `vr.js` hides the highway and guitar outline then; menu Place › Piano (height, distance, left/right, Line it up with my piano, Start over); `place.js` `piano`. Test `companion-piano.test.mjs` (added to npm test).
- Piano sound: `pianosound.js`, ten voices made with Web Audio (grand, electric piano, organ, strings, trumpet, synth, 8-bit, fart, cat, laser), sustain pedal, 40 voices, small room + limiter, through the extra-sounds bus (`engine.extraOut()`, the sound-route rule; delay is the song player's, ask the user if it feels late). Settings › Guitar & bass › Piano sound (from the piano / Stagehand, sound, volume, Hear it) and the Piano chip's Sound menu. Keeps the keyboard open while on (`keyboard.start('sound')`). Encore `4.43-pianosound`, `4.43-expert`, `4.43-questpiano`.

**Checked:** `transcribe`, `editmodel`, `chord-transcribe`, `keys`, companion tests pass; the headset piano draws in a Node run with three.js; all ten sounds play without errors in Chromium. Made-up riffs: 45,47,50,52 with Neck 5 → E5 E7 A5 A7; C chord → open C shape; a run at fret 12 moves one fret.

**Not done / open:** the ring thresholds need the user's own recording (a riff played open and the same riff fretted). No guitar-tab model (TabCNN etc.): not needed yet; revisit if the rules still miss.

**Ask the user:** record one riff twice, open and up the neck: does Auto tell them apart? Is Expert fun and playable? In the headset, does Line it up with my piano land on the keys? How do the sounds feel (delay, the grand piano's tone)?

### 4.42.0 — New look for record, take card and edit screen; 4.41 missing-pieces fix (2026-12-03; not tried on the user's PC)

**Asked:** part 1 of the five-part plan (record/transcribe and edit screens professional and clean, preview first, following Settings › Appearance); highway settings opened behind the highway.

**Changed:**
- the record/take/edit look from `docs/previews/record-edit-preview.html` (approved). Edit screen (`charteditor.js`) now mounts inside `#app` so every appearance styles it, uses `.btn/.gseg/.chip/.card/.round-play` and theme colours (canvas reads them from `.ced`; `--ced-acc` = the look's primary button colour): top bar, highway + To check rail (ring, list, prev/next), note bubble (fret ↓↑, it's right, delete), bottom dock (time, loop chip, volume icons), key caps. Take card: three steps (`card.step(n)`, fed by `chartPart` `onStep`) and stat tiles; "Check the N". New `recbar.js`: floating recording bar for takes (`nowpanel.js`) and riffs (`jam.js`), on `body` (above the highway) with colours copied from `#app`; shows a scrolling level strip, not live notes (no live note feed exists). Encore `4.42-editlook`. Also fixed: dialogs opened while the highway is up (More highway settings) showed behind it: `v3.css` raises `.modal-backdrop` to 320 then. **4.41.0 bug found by the riff check:** the 2026-12-02 clean-up removed imports still used after `...` (spread), so 11 names were undefined in released 4.41.0: `SCENES` (venues.js, jam.js: backgrounds list and Jam broke), `MICS` (gearabout), `VENUES` (highway-classic), `ambient` (jam), `labStrip` (pedalboard, tonespage), `myTuning` (rig), `GOALS` (speedpop), `wavChannels` (stemformat), `TONES` (tab), `CHARACTERS` (tonespage). All restored; a sweep over that commit's removed names finds no more. Release soon. Checked: `riff-audit.js` (updated for two record buttons, the tiles, the icon Close) passes: recording bar, take card, edit screen drawn.

**Not done / open:** live notes in the recording bar (no live note feed; it shows a level strip). Volume sliders look plain in some looks.

**Ask the user:** do Jam and the backgrounds work again? Does the edit screen look right in Chalkboard? Does More highway settings open on top?
