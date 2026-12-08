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

**Agreed plan (2026-12-05), in this order:** (1) **Sounds:** a 128-instrument recorded set (GeneralUser GS, check licence) as an add-on for every voice in the picker, plus better dedicated sets where they exist (Salamander grand for Grand piano, real Rhodes/Wurlitzer, maybe VSCO 2 CE orchestra, all CC0/CC-BY: verify, credit makers); electric piano/synths stay electric because they're recorded from the real ones; fun sounds stay synthesized. Needs a soundfont reader and player in plain JS (no npm). (2) **MIDI import:** drop a MIDI file, name auto-filled and editable, saved in a **My songs** section of the songs list (apart from PSARCs; MIDI has no recording, so it isn't forced into PSARC), played with those sounds; piano tracks as falling notes, guitar/bass on the highway later. (3) **Piano screen complete rework** (the user: "it is trash, not easy to navigate in any way"): preview page first. One screen: find a song, pick part (Stagehand/Mix/Pop2Piano), level, hands, sound, play: everything one click away, no menus. Starting a song from the songs list must stay. Then carry that layout to the rest of the app for cohesion.

**Pop2Piano:** built as a test switch in the work after 4.50 (below). Idea still open: the singer's exact line (`singerLine`) on top of Pop2Piano's accompaniment.

**Planned next (asked 2026-12-03, nothing built yet):** (1) Record/transcribe and the edit screen: make them look professional, modern and clean; show a preview page first (as with the 4.41 backgrounds). (2) Much smarter fret placement for recorded riffs: plan the whole phrase at once (hand stays in a position, shifts only where a player would), tell open from fretted by how the note rings, know common chord shapes; maybe a guitar-tab model on the vendored onnxruntime (e.g. TabCNN; test on the user's recordings first, check licence). (3) Piano: the user wants any song turned into a piano part that's as accurate as possible and fun to play, like a top-difficulty song in PianoVision (falling notes, both hands busy); print-quality notation is NOT the goal. Falling notes, levels (`KEYS_LEVELS`) and the arranger (`piano-arrange.js`, from tabs/lyrics/vocal line) already exist: make the arrangement richer and truer to the recording. Candidates: Tonal (small MIT music-theory library: chord reading, voicings; the user said yes), an audio-to-piano model such as Pop2Piano (PyTorch, already installed for stems; check licence and quality). MMA (backing band from chords, GPL, runs beside the app) explained to the user, no decision. (4) Quest headset piano: the companion has no piano mode yet (`src/companion/app.js` only says "The PC is playing piano"). The user wants a glow-up like PianoVision: easy to pick your piano and start, falling notes onto the keyboard in the headset. (5) Play your piano through Stagehand: the user's piano is a Williams Allegro IV (USB-MIDI). `midi.js` only listens today ("the piano plays its own sound"). Wanted: Stagehand makes the sound, with a sound picker (piano, trumpet and other instruments, fun ones like fart noises). Ideas: a free General MIDI sound set (e.g. FluidR3, MIT) plus CC0 fun samples; play through the low-delay sound path the guitar rig uses; the user turns the piano's own speakers off.

**Clean-up (2026-12-02, not released yet):** removed the Rocksmith-list screens retired in 3.7.0 (Add to Rocksmith menu, Settings › Rocksmith page, the song-list view), Glimpse's sound line (the user no longer needs it), unused background calls (profile edits, setlist reorder, title bar, finder close), ~25 unused functions, unused imports (start-up load order checked identical), 4 broken old e2e scripts, scratch/trial/mockup files, 3.x release notes. README: no Development section, older What's new folded. Old working notes and the deleted GitHub branches' last commits are at the end of `docs/HISTORY.md`. GitHub: cloud sessions can't delete releases or branches or edit the page settings, so `.github/workflows/tidy.yml` (Actions › Tidy GitHub, run by hand after merging) keeps the newest 3 releases and deletes old tags and work branches (not main, open pull requests, or ones touched in the last 3 days). Kept on purpose: the Rocksmith profile writer (Discover › Imports adds new songs to an in-game list with it), the pre-4.5 levels move and old highway style names (they convert old saves).

**Open from 4.37.0 (the user hasn't tried any of it yet):** how the bends look, the Coach, Encore, the App tour, Lessons (real scoring with a guitar, and how strictly bends are judged), and the lessons' backing sound.

**Unreleased fixes (2026-12-08, branch claude/busy-euler-sxvawp; not tried):** song "sped up" for ~5 s after leaving a song: the song splicer (`native/host/host.c` `slip_pull`) caught up a stall's backlog in 30 ms skips; now one smooth jump when >100 ms behind (checked: 600 ms backlog back on target at once vs 5.3 s; slip_test ok; exe rebuilt). Spiral fractals spin/fall ~6x/3x slower (`scenes/hq.js`). All-caps lyrics put back in normal case (`core/lyriccase.js`, used in `services/tabs.js`). **Open:** the white flash / negative-looking highway on leaving a song (same hiccup; cause not found: maybe leaving fullscreen while the see-through 3D highway is on screen); asked the user which background and whether Settings › Display's flicker fix helps.

## Latest releases

### 4.52.0 — piano part switch (Stagehand / Mix / Pop2Piano), playable chords, tune in key (2026-12-05; not tried)

**Asked:** hard to tell Stagehand's piano part from Pop2Piano's (old song's notes stayed up while a cover was written); stray sharps/flats from the singer's small bends; chords needing 8–9 fingers; piano sounds too synthetic.
**Changed:** `keys.js`: `.pk-which` switch on the piano screen (Stagehand teal, Pop2Piano pink, pulses while writing; `setArranger`), `prepare()` clears the shown notes first. `piano-arrange.js`: `playable()` on every level (≤4 keys per hand within an octave; right keeps its top, left its lowest); covers split hands by reach, not at middle C; sung-line notes under 2 beats that are off the key and the chord move to the nearest key note. CSS in `v3.css`, Encore `4.52-pianoswitch`.
**Then:** **Mix** (third choice on the switch, amber; menu too): `mixArrangement()` in `piano-arrange.js`: Stagehand's tune (expert R melody) on top, Pop2Piano's notes 3+ below the tune within an octave, its left hand, and its right hand where Stagehand has no tune. Easy = Stagehand's Easy; Medium = tune + Pop2Piano's lowest left note on beats.
**Then:** `.pk-now` label top right of the piano screen, in the part's colour: part · writing… · level · app version (so the user can report what they tested); the old part clears and the new one appears by itself when written.
**Checked:** keys test 18 ok; `playable` on a 9-note chord; Mix on a made-up song.
**Not done / open:** realistic piano: the sounds are synthesized (`pianovoices.js`); a sampled grand as an add-on (e.g. Salamander, CC-BY) offered to the user, not built.
**Ask the user:** what each of the three (Stagehand, Mix, Pop2Piano) does well, to tune the Mix; can they tell them apart now; is the tune right or too smoothed; chords still too big.

### 4.51.0 — Pop2Piano test switch for the piano part (2026-12-05; not tried on the user's PC)

**Asked:** Pop2Piano with a switch to compare ("I don't think I like the current setup").
**Changed:** Pop2Piano: `engine/stagehand_pop2piano.py` (model `sweetcocoa/pop2piano` pinned to revision 142e8ed; chart beats replace its beat finder, which needs essentia, no Windows wheels), `services/pianocover.js` (installs transformers, pretty_midi, librosa, scipy, soundfile into the stem engine's Python with uv; covers kept in `PianoCover/covers/`), IPC `pianocover:*`, add-on `pop2piano` in `extras.js`, `coverArrangement()` in `piano-arrange.js` (Expert/Hard whole cover, Medium top note + left hand on beats, Easy top note; hands split at middle C), keys menu **Piano part › Stagehand / Pop2Piano (test)** (pref `arranger`).
**Then:** the user: Watch should work on the piano and you should hear it, to test faster. `keys.js` `autoPlay()`: with Watch on (highway's `prefs.watch`, passed as `watching`), each note is pressed for you (lit, judged as hit, never logged) and sounded through `pianoSound` (forced even when set to "From the piano"); pref `hear` (menu: In Watch, hear the piano part). Song volume: the Mix as usual.
**Checked:** the Python script with the real model here (20 s test song, 80 notes, ~10 s on CPU); `coverArrangement` on a few notes; keys test; syntax.
**Not done / open:** Pop2Piano's licence is unstated on its model page (fine for a personal test, ask before shipping widely). No pedal marks in covers.
Also tried an endless-zoom "inside the fractal" version of Spiral fractals; the user: "much worse than the one we had", so `hq.js` is back to 4.50's.
**Ask the user:** which piano part feels better per level; how long a cover takes on their PC.
