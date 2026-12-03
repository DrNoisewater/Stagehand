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

**Part 1 built (2026-12-03, not released, not tried on the user's PC):** the record/take/edit look from `docs/previews/record-edit-preview.html` (approved). Edit screen (`charteditor.js`) now mounts inside `#app` so every appearance styles it, uses `.btn/.gseg/.chip/.card/.round-play` and theme colours (canvas reads them from `.ced`; `--ced-acc` = the look's primary button colour): top bar, highway + To check rail (ring, list, prev/next), note bubble (fret ↓↑, it's right, delete), bottom dock (time, loop chip, volume icons), key caps. Take card: three steps (`card.step(n)`, fed by `chartPart` `onStep`) and stat tiles; "Check the N". New `recbar.js`: floating recording bar for takes (`nowpanel.js`) and riffs (`jam.js`), on `body` (above the highway) with colours copied from `#app`; shows a scrolling level strip, not live notes (no live note feed exists). Encore `4.42-editlook`. Also fixed: dialogs opened while the highway is up (More highway settings) showed behind it: `v3.css` raises `.modal-backdrop` to 320 then. **4.41.0 bug found by the riff check:** the 2026-12-02 clean-up removed imports still used after `...` (spread), so 11 names were undefined in released 4.41.0: `SCENES` (venues.js, jam.js: backgrounds list and Jam broke), `MICS` (gearabout), `VENUES` (highway-classic), `ambient` (jam), `labStrip` (pedalboard, tonespage), `myTuning` (rig), `GOALS` (speedpop), `wavChannels` (stemformat), `TONES` (tab), `CHARACTERS` (tonespage). All restored; a sweep over that commit's removed names finds no more. Release soon. Checked: `riff-audit.js` (updated for two record buttons, the tiles, the icon Close) passes: recording bar, take card, edit screen drawn.

**Planned next (asked 2026-12-03, nothing built yet):** (1) Record/transcribe and the edit screen: make them look professional, modern and clean; show a preview page first (as with the 4.41 backgrounds). (2) Much smarter fret placement for recorded riffs: plan the whole phrase at once (hand stays in a position, shifts only where a player would), tell open from fretted by how the note rings, know common chord shapes; maybe a guitar-tab model on the vendored onnxruntime (e.g. TabCNN; test on the user's recordings first, check licence). (3) Piano: the user wants any song turned into a piano part that's as accurate as possible and fun to play, like a top-difficulty song in PianoVision (falling notes, both hands busy); print-quality notation is NOT the goal. Falling notes, levels (`KEYS_LEVELS`) and the arranger (`piano-arrange.js`, from tabs/lyrics/vocal line) already exist: make the arrangement richer and truer to the recording. Candidates: Tonal (small MIT music-theory library: chord reading, voicings; the user said yes), an audio-to-piano model such as Pop2Piano (PyTorch, already installed for stems; check licence and quality). MMA (backing band from chords, GPL, runs beside the app) explained to the user, no decision. (4) Quest headset piano: the companion has no piano mode yet (`src/companion/app.js` only says "The PC is playing piano"). The user wants a glow-up like PianoVision: easy to pick your piano and start, falling notes onto the keyboard in the headset. (5) Play your piano through Stagehand: the user's piano is a Williams Allegro IV (USB-MIDI). `midi.js` only listens today ("the piano plays its own sound"). Wanted: Stagehand makes the sound, with a sound picker (piano, trumpet and other instruments, fun ones like fart noises). Ideas: a free General MIDI sound set (e.g. FluidR3, MIT) plus CC0 fun samples; play through the low-delay sound path the guitar rig uses; the user turns the piano's own speakers off.

**Clean-up (2026-12-02, not released yet):** removed the Rocksmith-list screens retired in 3.7.0 (Add to Rocksmith menu, Settings › Rocksmith page, the song-list view), Glimpse's sound line (the user no longer needs it), unused background calls (profile edits, setlist reorder, title bar, finder close), ~25 unused functions, unused imports (start-up load order checked identical), 4 broken old e2e scripts, scratch/trial/mockup files, 3.x release notes. README: no Development section, older What's new folded. Old working notes and the deleted GitHub branches' last commits are at the end of `docs/HISTORY.md`. GitHub: cloud sessions can't delete releases or branches or edit the page settings, so `.github/workflows/tidy.yml` (Actions › Tidy GitHub, run by hand after merging) keeps the newest 3 releases and deletes old tags and work branches (not main, open pull requests, or ones touched in the last 3 days). Kept on purpose: the Rocksmith profile writer (Discover › Imports adds new songs to an in-game list with it), the pre-4.5 levels move and old highway style names (they convert old saves).

**Open from 4.37.0 (the user hasn't tried any of it yet):** how the bends look, the Coach, Encore, the App tour, Lessons (real scoring with a guitar, and how strictly bends are judged), and the lessons' backing sound.

## Latest releases

### 4.41.0 — All ten moving backgrounds rebuilt (2026-12-03; not tried on the user's PC)

**Asked:** overhaul every animated background (Light show was underwhelming); shown first as a preview page, then palms in Sunset drive and the lit strings in Strings fixed.

**Changed:**
- `scenes/hq.js` rewritten: all ten scenes (Nebula, Swarm, Mandala, Strings, Valhalla, Chrome, Warp, Sunset drive, Northern lights, Light show) in 3D with shared helpers (smooth 3D noise texture, light cones through haze, colour schemes that change every 16 beats, shapes every 8). Light show is a real arena: moving heads, lasers, truss, crowd. Swarm: 65,536 sparks that form sphere/torus/helix/galaxy.
- `visuals.js` rewritten: one drawing path for every scene (old separate shaders gone), two-size glow, Swarm sparks on the card (falls back to Nebula without float pictures). Kept: building shaders without stalling the highway, rebuild after a lost picture, calm mode.
- Strings light at the fret you played (same fret mapping as the app's notes).

**Checked:** every scene drawn in Chromium (software graphics), behind the highway and full screen.

**Not done / open:** speed on a real graphics card (scene shares in `SCENE_LIST` `scale` can be lowered if any stutters).

**Ask the user:** do all ten look good and run smoothly on your PC, especially Nebula and Swarm?

### 4.40.0 — Recordings no longer choppy, tell the edit screen where your hand was, calmer Encore (2026-12-02; not tried on the user's PC)

**Asked:** a recorded riff came out choppy and bitty; it was played at frets 5–7 on the low strings but charted as open strings and 2nd frets one string over (same notes); Encore swaps animations too much.

**Changed:**
- Choppy: timing marks are stamped when each piece of sound arrives, which wobbles by milliseconds; the edit screen placed each piece by its own mark, leaving silent holes (1.3 s of holes in a 15 s riff, simulated). `transcribe.js` `steadyMarks` fits one straight line per steady stretch (used by `songTimeMap` and `takepart.js` `thinMarks`, so note timing steadies too); `charteditor.js` `placeByMarks` fills every sample (0 holes). Old riffs are fixed when opened.
- Fingering: pitch alone can't tell open A from low E fret 5. `tabfit.js` takes `hand` (a fret; open strings and notes outside the four-fret box cost more); the edit screen's **Neck** button (Auto, Open, around fret 3/5/7/9/12), saved as `part.hand` and remembered per instrument (`neckHabit`, localStorage) so new takes start there. Encore entry `4.40-neck`. Next: hear open vs fretted from the recording (open strings ring steadier and longer); waiting for the user's riff recording to tune it.
- `encore.js`: idle moves every 60–120 s (was 9–21 s), only nod/wink/think/wave; whole-body poses only for real moments.

**Checked:** the amp render gives the same sound at any chunk size (not the cause); simulated jittery marks: 64k silent samples before, 0 after; the riff 45,47,50,52… fits E5/E7/A5/A7 with Neck at 5 (Auto unchanged). Modules parse.

**Ask the user:** does the riff sound smooth in the edit screen now? Does Neck › Around fret 5 chart it right? Is Encore calm enough?

