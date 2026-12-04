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

**Not released yet (2026-12-04): piano sound quicker, sustain pedal clean.** The user played PianoVision with Stagehand making the piano's sound: "worked great", wanted less delay; the far-right (sustain) pedal "really messed up the sound". `pianosound.js`: with no song playing, notes go through a quick path of its own (`AudioContext({ latencyHint: 'interactive' })`, the song's speakers via `engine.sinkId`, closed when Stagehand's sound is switched off); while a song plays, the song's bus as before (`paths.song` / `paths.live`, each voice keeps its own ctx). Pedal: the 4.46 half-pedal fades are gone (notes faded for seconds after the pedal was up); now down past 60%, up below 35%, lifting damps cleanly. Soft and middle pedals unchanged. `keys.test.mjs` ok; not heard.

### 4.48.0 — Enter VR on the highway, VR menu fix, Play on piano in the headset, the window always shows (2026-12-04; not tried on the user's PC)

**Window never showing** (user on 4.47.0: "the app does not show up, I hear the speaker click"; a PC restart fixed it, so likely a stuck earlier launch). Cause not found: 4.45→4.47 renderer files all parse and every named import resolves; main window code unchanged. Safety nets in `main.js`: window shown after 6 s even if `ready-to-show` never fires (logged), page reloaded if its process dies, opening Stagehand again shows a hidden window and centres one that's off every screen. 

**Enter VR on the highway.** Asked: a button with Sing & play, Karaoke, Piano and Watch that says Enter VR and, if not connected, shows what page to open, seamlessly. `vrbutton.js` (`vrChip`, after Watch in `highway.js`; glows when a headset is online): switches the companion on if off; headset online → `companion:askVr` (`companion.js askVr()`) → the headset page shows a full-screen pulsing Enter VR (`#askVr`, `app.js` `ask-vr`; the one tap WebXR needs) + Passthrough; not connected → "Connect your Quest" window with the address and code big, closes by itself when a headset joins and asks it. CSS `v3.css` end, `companion/app.css` end. Encore `4.48-entervr`. Checked: files parse, `css-names` ok; not run on screen or with a headset.
**Then (same day): VR fixes.** "Playing guitar keeps bringing up the menu": the wrist button showed over the fretting hand (palm faces you on the neck) and any pinch there (fretting) toggled it. While a song plays: hand must be higher (−0.25 m from the eyes, was −0.42) and turned further (0.85, was 0.6), pinches never toggle, the other fingertip must rest 0.5 s (`vr.js` pointing). "No easy way to play a piano song from VR": Play page has **Play on piano** (`menu.js`, `vr.js` act → `{type:'mode', mode:'piano', id}` → `companion.js` → `companion-link.js` `runMode(id,'piano')`). Companion tests pass. Open: "I can't see" (asked the user what exactly).

### 4.47.0 — Song finder: red box on Mac files, presses the file host's Download (2026-12-04; not tried on the user's PC)

**Asked:** a red box and warning on files that aren't the PC version (_m and others) on Drive and the like; click downloads automatically where allowed; MediaFire is common; check CustomsForge's updated rules.

**Changed:** `finder/filewarn.js` (run on every page of the finder window and its pop-ups, `finder.js` guard, dom-ready): names ending _m or a console ending (_ps3, _xbox360…) get a pulsing red box and "get the one ending in _p (PC)"; _p a green tick. `finder/autoget.js`: on file hosts only (never CustomsForge) Download is pressed: Drive file pages (→ drive.usercontent, confirm=t; the virus-warning form), Dropbox (dl=1), MediaFire (button link, plain or `data-scrambled-url`, up to three looks), Pixeldrain; Mac/console names skipped; once per page (`autoTried`), `wc.downloadURL`. Drive folders and Mega stay manual. Encore `4.47-filewarn`.

**CustomsForge rules (read 2026-12-04, "last updated Jun 13 2026"):** no bots/scrapers on CustomsForge or Ignition without staff approval ("unauthorized desktop apps", permanent ban). Told the user the finder's Ignition search, update checks and ad hiding fall under it; **the user's decision: keep every feature; change things only if problems come up.** Don't remove or re-ask. The file-host part is outside CustomsForge.

**Checked:** both scripts in a Chromium test page; `test/finder.test.js` ok. Not tried on real hosts.

**Ask the user:** do the boxes show on real Drive/MediaFire pages, and do downloads start by themselves.
