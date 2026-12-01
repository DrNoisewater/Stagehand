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
- **Add-ons (the user's rule, 2026-12-01):** every optional download is listed in Settings › Storage with Get and Delete, and anything that needs one asks for it (`extras.js`: an entry in `EXTRAS`, `needExtra(id, why)`), never fails silently. The chord transcriber and Rocksmith export tools go there too.
- **Don't tune note detection** (`detect.js`) unless the user asks.

## How to add an entry

Put the new release at the top of "Latest releases": a heading line, then **Asked**, **Changed** (a few bullets, the
files touched), **Checked**, **Not done / open**, **Ask the user**. Aim for 10–15 lines, not a page. Keep only the two
newest releases here: move the older one to the top of `docs/HISTORY.md` (under its header) in the same commit.

## Latest releases

### 4.37.0 — Your own parts: record a take, get a chart (single notes and chords) you can play (2026-12-01; nothing tried on the user's PC)

**Asked:** a chart editor, Jam recording that transcribes what you played into an accurate chart, and charts made for songs missing a guitar or bass part (from stems), then Rocksmith export (a long ChatGPT brief). Answers: build in steps; Basic Pitch yes (for chords and stems, step 2–3); Wwise is set up from inside Stagehand at first export (step 4).

**Changed:**
- `transcribe.js` (new): notes from the dry recording only (never the chart): attacks from the level over one full cycle of the lowest note (so a re-pick on a ringing string counts, a low note's own wave doesn't), pitch per note from YIN windows inside the note, pitch movement kept and flagged ("a bend, slide or vibrato", never guessed), legato steps split, ghosts kept for review but not charted. `songTimeMap` maps recording time to song time (mid-song starts, pauses, speed, input delay applied once).
- `tabfit.js` (new): strings and frets over the whole phrase (Viterbi: four-fret box, shifts, open strings, low positions), anchors, and the chart in the normal tab shape. Drop: chart tuning = your strings − Drop, frets as played.
- `services/parts.js` (new, `Parts/<song>/<id>.json` + `.wav` dry 32-bit float): saved before charting; `tab:list` adds ready parts after the song's own (bonus, `mine:<id>`), `tab:load` reads them. Song files never touched.
- Add-ons in Settings › Storage (`extras.js`, `dialogs.js` storage pane): Get/Delete for each optional download (stem engine now), and Your own parts' size.
- Chords (step 2a): `basicpitch.js` (Basic Pitch 0.4.0 ported: resample, windows, decode; output matches the Python package to 0.01), model `vendor/basic-pitch/nmp.onnx` (230 KB, Apache 2.0) on `vendor/onnxruntime` (1.20.1 wasm, 11 MB, MIT), built in: no add-on. Basic Pitch alone adds octave ghosts and splits single notes, so `chordmerge.js` keeps the detector's picks and single notes and takes only the other chord notes from Basic Pitch: no overtone notes unless heard clearly (≥ 0.42, `OVERTONE_AMP`; else "maybe"), no ringing notes (`polyphony.struckNow`), no shadows under a note, slow strums and late last strings joined, out-of-range dropped. `tabfit.js` `fitShapes`: chord shapes (one note per string, hand-sized; leaves out the weakest note if a chord can't be fingered), Viterbi across chords and notes, chord names (`polyphony.chordName`). `transcribe.js`: picks found at the start of a strum, one per rise, pinned to the pick's click. `polyphony.js` `pitchesIn` (own chord finder) is kept but unused: it lost to Basic Pitch on octaves.
- Take card (asked: "extremely well made and professional, Stagehand style", "does our shadow friends show up?"): Stop opens `takecard.js` + `css/takecard.css` (prefix `tkc-`): the take's waveform with a sweep while it listens, then the notes dropping onto a 4/6-lane tab in string colours (unsure dashed amber, sustains as tails), chips (notes, chords, chord names, to check), Listen (the take through your tone, playhead), Play my part; failures keep the recording with Try again. Cameos: new pools `event-take-bass` (skeleton/kraken bassists…) and `event-take-guitar` (riff manuscript, whammy wizard…) in `tools/art/placements.json` (rebuilt with `tools/art/build_js.py`), masking tape on the waveform. Record take shows a blinking light, m:ss and a live input meter (`nowpanel.js`); your parts' chips on the highway carry a red record mark (`data-mine`). Checked by rendering the card in Chromium (bass notes, guitar chords).
- **Watch** (asked: "sit back and watch it play"): a Watch chip on the highway's top bar (`highway.js` `prefs.watch`, `scoreOn()` replaces the scoring checks): every note lands as a hit with the full hit light, your part isn't muted, nothing is scored; the timing check still scores. Not in the Classic 2D highway (`highway-classic.js`).
- `takepart.js` (new) + `workers/transcribe-worker.js`: Record take (Now playing) keeps the dry part at Stop, charts it in a worker, toast "My bass part: N notes" → **Play my part** (`stage.openPart`, highway `openPart`). `looper.js` DiRecorder keeps timing marks. Failure keeps the recording, with Try again.

**Checked:** `test/chord-transcribe.test.mjs` (new, in npm test, ~10 s): set B (not used to set rules): 44/52 notes, 0 extra, 0 stray, 8 left out (6 offered as maybe, all octave doublings), timing 0 ms except 12 ms for a quiet pick under a ringing note; set A: 43/52, 1 extra, 1 stray. Worker run in Chromium: open E chord all 6 strings + F. `test/transcribe.test.mjs` (synthetic plucked strings: bass riff 8/8, 0 extra, onsets within 0–1 ms, 1.6 s sustain read 1.64 s; wrong note F heard as F; silent hissy input → no notes; guitar line 7/7; drop tuning; fingering; song-time map) and `test/parts.test.js`, both added to npm test. Not run: the app, e2e.

**Not done / open:** unsure notes are still scored (the brief wants them left out until checked: do it with the editor); synthetic sounds only (no pick click, no fret noise), real DI recordings unmeasured; Setup grows ~4 MB (the wasm is packed, not fetched). Strum spread kept only as `sep`; chord bends not kept. The review/edit screen (with maybe notes to tick) with hear-the-chart, loop passes, free Jam takes (drums/metronome/silence, no song), stems for missing parts (step 3), PSARC export + Wwise (step 4). The physical tuning is assumed (standard with the Drop, else the song's).

**Next up (agreed 2026-12-01, build in a fresh session, in this order):**
1. **Jam riffs: the main feature** (the user, 2026-12-01: a new part for an existing song is rare, "I have only encountered it a couple times"; recording your own riff and playing it back on a highway is the exciting part, so riffs get the polish first; the user: "the option to create a part for a song, but also the ability to jam and write a riff that it can reproduce on its own highway, kept in a separate list"). Record take in Jam with no song (drum groove, metronome or silence) → charted the same way → saved as a riff, its own little song on its own highway. Behind it plays whatever you jammed over (the groove or metronome at the take's tempo; a soft click for silence); your recording muted, with a switch to hear it to learn by ear. **My riffs** in two places: a shelf on the Jam page and a separate section on the Songs page, never mixed with library songs. Parts for songs stay as they are. Likely: riffs as pseudo-songs (`riff:<id>`) answered in main by `audio:prepare`/`tab:list`/`tab:load`, stored beside `Parts/` (e.g. `Riffs/`), beats from the groove tempo (free time keeps no grid). Check first how `stage.load` and `requireSong` take a song with no .psarc.
2. **The edit screen** (Review chart): hear the take / the chart played back / both, loop, slow down, add/delete/move notes, change string, tick "maybe" notes; unsure notes left out of scoring until checked.
3. Loop passes, stems for songs missing a part, Rocksmith export (Wwise asked for at first export).

**Ask the user:** record a bass riff over a song (Now playing → Record take), Stop: does the toast count the right notes? Does Play my part show what you played, in time? Try the E-shown, F-played test.

### 4.36.0 — Five new pedals, the MX-50 multi-effects unit, calmer HD styles, no lag picking backgrounds (2026-11-29; nothing tried on the user's PC)

**Asked:** a video of lag and flicker when picking items in the highway's side menu. New pedals from the "Seven Pedal Pack" (talk box, slicer, feedback, rotary, parallel mixer) "that actually function the way they're supposed to", plus a new picture for the loop switcher. HD styles "a hair too much": calm them, fewer bubbles in Deep Ocean, Frozen Lake more like ice. "Stagehand CAN hear the microphone": the talk box uses it. Floor textures and five backdrops supplied. Then the "floorboard" became a DigiTech-style multi-effects unit: factory presets in the style of bands and genres, 50 user presets, set up like a real unit, Jam and Tones only, the user's MX-50 picture; Create a tone asks "build your own or use the MX-50", "highest quality".

**Changed:**
- Background switching (`visuals.js` `ready()`, parallel shader compile; `highway.js` `drawBackdrop` keeps the old background until the new one is ready; `fluidbg.js`, `fluid/fluid.html`, `highway3d.js` `img.decode()`; `hwlooks-pane.js` updates in place). The video's freezes were background switches only (Liquid chrome 140 ms; Fluid showed a stand-in photo, a blank, a 330 ms freeze). `BGSWITCH=1` in shoot.js: 6/14 failing → 14/14 passing.
- Pedals (`native/dsp/sh_lab*.h`, rebuilt exe and wasm; `gear2014.json`, `gearspec.js`, `labshow.js`; details in `docs/lab-pedals.md`): **Mouthpiece** talk box (the mic through `mic.start('mouth')`, `talkbox.js`, `worklets/mouth-tap-worklet.js`; follows the voice within ~10 ms), **Chop Shop** slicer (within 0.2 ms of the beat), **Howlback** feedback (blooms on the right overtone, never runs away), **Carousel** rotary (real horn and drum speeds and ramps), **Junction** parallel mixer (real parallel paths; gear gets Path Main/A/B/C like the loop switcher; `junction.js`, `junctionui.js`). Switchback picture for the loop switcher. Four famous tones: Talking guitar, Talk box solo, Spinning speaker, Leslie blues.
- HD styles (`styles/*.js`, `hdstyle.js`, `art/hwtex/*.webp`, `docs/hd-styles.md`): particle caps halved, bursts ~−35%, ambient ~−30%; Ocean bubbles 180 → 80; the user's floor textures and panoramic backdrops (`floor.textures`, `sky.textures`, `hdPano()`); Frozen Lake on real ice.
- MX-50 (`multifx.js`, `css/multifx.css`, `art/multifx.avif`, `services/multifx.js` storing `multifx.json`): 50 factory places (48 filled; the new tones in a last bank "Voices and spin"), 50 user presets, BANK ▲▼, five switches, EDIT/STORE/TAP/MODE, an LCD, eight effect buttons (talk box → WAH, rotary → MOD), five knobs. Jam and Tones only. Create a tone asks Build your own / Use the MX-50 (opens it big on F1). "Save as a tone" puts the sound in Your tones. PageUp/PageDown change bank, Escape closes. A bank can be browsed while the playing preset stays on, like a real unit.
- Fixed on the way: `rig.js` set a read-only `playing`, so every tone build threw a warning.

**Checked:** npm test; BGSWITCH=1; `test/wacky-pedals.cjs` for the new pedals (OWN_ONLY); `test/e2e/multifx-audit.js` (screenshots at 1366 and 1920, a save as a tone). Not run: ui3-chromium (~20 min), FLICKER for Neon/Synthwave/Inferno after the calming, THEMES=1, the full wacky-pedals run.

**Not done / open:** delays don't follow the song tempo (TAP sets them); Chop Shop and Howlback have no Mix knob; the MX-50 has no tuner screen; F49–F50 empty; parallel shader compile is assumed on Windows (falls back to the old way); the talk box not tried with a real mic.

**Ask the user:** does the talk box speak with your mic? Do Chop Shop and Carousel sound right? Is the MX-50 easy to use and are the presets close to the bands? Are the styles calm enough, Deep Ocean's bubbles, Frozen Lake's ice, Inferno (dark, sparse lava)? Any lag left picking backgrounds?
