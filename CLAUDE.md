# Stagehand: notes for Claude

Windows desktop app (Electron 44) for Rocksmith 2014 `.psarc` songs: library, player, stem mixer, and a live guitar/bass rig with note detection. **Read `HANDOFF.md` first** (short: who the user is, standing rules, the two newest releases). Older history is in `docs/HISTORY.md`: search it, never read it whole. The user is a guitar and bass player, not a programmer: write to them in plain words with no code talk.

## Stagehand's style (the user, 2026-12-25; what "Stagehand's style" means from now on)

**Music is king.** Stagehand is the best place to play music, learn and practise new instruments, jam, and most of all enjoy what music is and how it makes you feel. It has its own personality; it's never just another app. The aim: more people playing more music, with reasons to keep playing and learning.

- **Keep it, and make it better.** Start from the look that's there (dark stage, brass and gold, torn paper, heavy type, the hand-drawn characters) and improve on it with every change. Don't replace it, and don't leave it as it was if it can be better.
- **Modern feel.** The character is old rock theatre; the way it works is today's: clean layouts, room to breathe, few words, sharp type, smooth quick movement, one clear thing to press. The worn textures are the seasoning, never in the way of reading or finding something.
- **Humour with love.** A satire of rock and of music, made by people who love it. Influences: Guitar Hero, Rock Band, Tenacious D, This Is Spinal Tap. Jokes are short and dry, never at the player's expense, and for every instrument and kind of music, not only guitar.
- **Real words.** Example text in the app (previews, demos) is a line in this voice or the last song played, never filler.

## Keep usage low (the user's top priority, 2026-11-29)

The user uses Claude a lot and wants each change to cost as little as possible while still being right.
- Read only what the task needs: search first (`git grep`), then read the parts that matter, not whole files.
- Don't re-check what's already established in the session, and don't build helpers for a small change you can make directly.
- Keep HANDOFF entries and replies short.

## Testing (read this before running anything)

The user tries every change on their own PC, and GitHub runs the whole test set on every pull request before anything can merge. That is the safety net, so:
- **Never run `npm test` (the full set, 10+ minutes) here** unless the user asks. It is no longer a step before committing.
- After a change, run **at most one small check** for the part you changed, if one exists and takes under a minute (e.g. `node test/tuning.test.mjs` after a tuning fix; find it with `git grep` under `test/`). Wording, colours, layout and other small changes: run nothing, and say the user will see it on their PC.
- Picture and end-to-end checks (`test/hwlook/shoot.js`, `test/e2e/*`): only when the user asks, or when a change can't be judged any other way. Then ask first, with a rough time. The full list with commands and times is in `docs/checks.md` (search it, don't read it whole).
- **Ask first whether to run a check** for the risky areas: the sound engine (`native/`), the installers (`windows/`), and anything that could lose saved songs, tones or settings.
- If the GitHub check fails on a pull request, read only the failing part and fix that.
- If you rebuild the sound engine (`native/`), commit the rebuilt `native/bin/stagehand-audio.exe` and `rig-dsp.wasm` (`bash native/build.sh`, see `docs/checks.md`).

## Start from the latest version (always)

A session once started from a copy several versions old (3.9 while GitHub had 4.0.9) and rebuilt video recording, which already existed. So:
- `.claude/hooks/session-start.sh` runs at every session start: it fetches GitHub and brings the checkout up to the latest `main` when that's safe, or prints a WARNING saying how far behind it is. Read that line before doing anything.
- Before building a feature, check it doesn't exist already: search the code (`git grep`). If the user says something already exists and you can't find it, you are on an old copy: fetch first, never rebuild it.
- New work branches start from `origin/main` (`git checkout -B <branch> origin/main`).

## Layout

- `src/main/`: Electron main process (CommonJS): `core/` (PSARC, SNG, saves, tones) and `services/` (library, stems, audio relay).
- `src/renderer/`: the UI (ES modules, no bundler, no build step). Main parts, all under `js/` unless shown:
  - `rig.js` the rig; `knobdrag.js` the one drag every knob uses (up or right is more); `detect.js` note detection; `instrument.js` guitar or bass.
  - `hdstyle.js` + `styles/<id>.js`: the highway styles with their own HD graphics (guide: `docs/hd-styles.md`).
  - Sing along (add-on, off until its chip is pressed): `sing.js` (levels, scoring), `singlane.js` (the lane, finding the part), `singpart.js` (the singer's line written as notes to sing; raise `SING_REV` when it writes better), `singhelp.js` (your key and your timing), `singwait.js` (the card while the part is found), `steady.js` (the one honest progress bar, for this and the piano part), `mic.js`, `vocal-melody.js` + `rmvpe.js` (the singer's pitch line read off the vocals stem).
  - Auto-tune and voice changer: `autotune.js` + `worklets/autotune-worklet.js`.
  - Record a riff: `takepart.js` (take → chart), `listening.js` + `workers/transcribe-worker.js` (hearing it: `transcribe.js`, `basicpitch.js`, `guitarear.js`; held notes kept whole: `sustain.js`), `riffs.js` (My riffs; they save themselves as you play, `riffname.js` names them), `tabfit.js` (where it goes on the neck) with `stiffness.js` (which string it was) and `ways.js` (how songs are played; the user's own are counted by `src/main/services/waysbook.js` + `core/ways.js`). The editor: `charteditor.js` (screen), `editview.js` (drawing), `editmodel.js` (the edits), `editgrid.js` (beats), `editsound.js` (sound), `css/editor.css`.
  - Hearing gear: `livedemo.js` (the demo riff, live through the gear as it's set) + `workers/demo-worker.js` + `worklets/demo-worklet.js`.
  - The headset on the PC's side: `companion-link.js`, `headsound.js` (the music follows you), `headsetcard.js` (its chip and card), `vrbutton.js`.
  - Getting started is `guide.js` (one screen, three lights); the App tour `tour.js` + `tourstops.js` (its words; pictures in `art/tour/`); the credits `credits.js` + `creditsbook.js` (a new model, sound, picture or font gets its line there; `tools/count-credits.js` counts the numbers before a release).
  - Discover: `discover.js`; hearing a song before getting it: `hearit.js` + `services/hearit.js` + `core/hearmatch.js` (is it really that song; in doubt it stays silent).
  - `activity.js` Activity; `stemcard.js` the stem splitting card (the user's Unmixer animation, `vendor/unmixer/`); `displaysettings.js` + `src/main/services/display.js` Settings › Look and screen.
  - What you play: `pick.js` (one choice for the whole app: instrument, and vocals on or off), its buttons in `playmodes.js`; `smartpick.js` switches to what you start playing. The play screen's mixer: `mixer.js`, speakers in `outputs.js`; late speakers and song/piano balance: `songsync.js` + `songlag.js`.
  - Coach: `coach.js` (page), `coach-math.js` (what to do next), `technique.js` (hears how you play), `lessons.js` + `lessonbook.js` (the lessons), `lessonmaker.js` (fresh drills, licks from songs), `lessonscope.js` (pitch pictures).
  - Finished piano parts are saved: `piano-saved.js` + `src/main/services/savedparts.js` (raise `PART` in the first when an arranger changes, or old parts stay). While one is written: `pianoghost.js` feeds the user's Ghost Piano (`vendor/ghostpiano/`, don't edit); `ghostplayer.js` has its hands play the finished part.
  - Piano (add-on): `piano-arrange.js`, `piano-pianist.js` + `piano-timing.js` (parts for songs), `piano-sheet.js`, `keys.js`, `midi.js`. Sheet music: `pianolibrary.js` (the Piano page), `pieces.js`, `piecelisten.js`, `core/piece.js` + `services/pieces.js`; the built-in pieces come from `tools/build-pieces.js`.
  - Ocarina: `ocarinapage.js` (page, opened from the Wind instruments page, `windpage.js`), `ocarina.js` (rules: fingering chart, hearing it, note by note, scoring), `ocarina-mic.js` + `worklets/ocarina-worklet.js` (fast listening), `ocarina-songs.js`, `ocarina-bar.js` + `ocarina-notes.js` (the music bar: sheet music, buttons, letters), `ocarina-stage.js` (3D scene, touching it), `ocarina-hand.js` (the hand), `ocarina-moves.js` (the fixed animation of each finger covering or leaving its hole), `ocarina-clay.js` (glaze, holes, shade and mirror between hands and clay), `ocarina-sleeve.js`, `ocarina-air.js` (the backdrop). The shape is `ocarina-shape.js`; after changing it run `node tools/pose-ocarina.mjs` (writes `ocarina-hands.js`). The hand's model and skin: `tools/ocarina-hand/`.
  - Drums: songs are played on the main highway like guitar and piano: `drumplay.js` (what's going on: the part, joining in, scoring, its menu), `drumroad.js` (the road, drawn with the highway's own R3, HX and look), `drumlevels.js` (levels, easy reading, hands, scoring), `kitpieces.js` (the pieces: order, colour, keys), `kitinput.js` (USB kits, game kits, keys), `drumsound.js`. The Drums page (`drumspage.js`): `kitsetup.js` and `drumjam.js` (freestyle, record a beat) + `looproad.js` (the loop as a small highway). Reading the part off the drums stem: `services/drumparts.js` → `engine/stagehand_drums.py` + `engine/drumsep/` (raise `REV` in `drumplay.js` when it reads better); training: `tools/drums/ear_train.py`. Online charts come first: `services/drumcharts.js`, `core/drumchart.js`, lined up by the sound alone in `core/drumlay.js` (`core/drumfit.js` lays one onto a part that was read). In the headset: `src/companion/drumsvr.js`, on your own drums `kitfind.js`. The plan: `docs/drums-plan.md`.
  - Songs with a capo: `capo.js` (what's counted from it, chord shapes, the pictures; shared by every view), `capocard.js` (the card, its chip, the chord boxes). Watch: `watchsign.js` (the sign, the ways to watch). While a song is split the highway rests: `rest`/`wake` in `highway.js`.
  - The song page (Tab and Waveform): `tab.js`, `stage.js` + `wave.js`, their tool row `songtools.js`, `markers.js`, `tabtext.js` (bars, copy as text), `css/songviews.css`.
  - On the highway: `strings3d.js` (the strings: thickness, waking up, fading out), `hitfx.js` (what a hit looks like), `lyricstage.js` + `lyric-lines.js` (the words), `evenpace.js` (late pictures in a fast song: what gives way so the notes stay smooth), `lyriclook.js` (their colours and lettering), `quickmenu.js` (the quick menu's four pages; it always leaves by itself, only its pin holds it open) coming in by `ghostmenu.js` (the mouse heading for the right edge), `clicktrack.js` (the metronome).
  - Getting around: `jumpbox.js` ("Go to", the brass key, Ctrl+K) + `jumpmatch.js`, `shortcuts.js` (every key, once), `settingsmap.js` (every setting: its page, words to find it, old addresses).
  - Encore: `encore.js` (him), `clues.js` + `cluerules.js` (when he grins out of the dark beside something, and why; `peek.js` is drawn from his own art: one eye, grin, moon earring, mane). He is out only when he knows something useful, never while a song plays.
  - Changing a tone: `rigedit.js` (add, swap, take off, undo, what changed, with no page code) is shared by the Tones page (`tonespage.js`, with `gearshelf.js`, the shelf that takes the lists' place) and The Lab (`rigroom.js`, the big room; the strange pedals are called Lab pedals). Nothing is saved until Save; a tone's earlier versions (`past`, `first`) are kept by `src/main/services/tones.js`.
  - The rig board: `rigboard.js` (gear, cables, dragging), `rigorder.js` (where each piece goes and why; it suggests, you decide), `myguitar.js` (your guitar at the start of it), on the Tones page (`tonespage.js`) and in the rig room (`rigroom.js`); the Tones and Gear layout is `css/sound.css`. Making gear pictures: `tools/gear/` (racks: `tools/gear/racks`).
  - Watch on real guitar: `neckview.js` (the four guitars, swapping them, the dots, the bouncing ball and chord card; it draws less by itself on a slow PC); its pictures in `art/neck/` are made by `tools/realneck/` (read its README first).
  - Naming a tone: `tonename.js` (the rules, 24 letters) + `toneask.js` (the box); every new tone goes through `saveNewTone` in `tonelib.js`.
- `src/companion/`: the Quest companion's page (served by `src/main/services/companion.js` over HTTPS on the home network, only when switched on in Settings › Quest headset; `core/ws.js` and `core/selfcert.js` are its WebSocket and certificate). Its piano: `pianofind.js` + `pianoroom.js` + `roomanchor.js` (where your piano is), `pianovr.js` (how it looks), `pianomark.js` (marking its two ends), `toolbar.js` (the bar at your waist: Pause, Move, Recalibrate), `headspace.js` (recentres), `pianohits.js` (hits on the keys), `comeback.js` (headset off and on), `leftoff.js` (where you were, kept); its search: `findsong.js` (the PC's `searchmatch.js`); the song in its speakers: `headaudio.js` + the PC’s `headsound.js`; how it stays smooth: `batch.js`, `glyphs.js`, `songflow.js` (the song's clock), `pace.js`; `wordlook.js` + `lyricfonts.js` (the PC's lyric look), `facehold.js` (hold to face forward), `touch.js` + `glow.js` + `saber.js` (pressing buttons); singing: `singvr.js` (the lane, and how far the tune or piano part is) + the PC's `companion-singnews.js`.
- `quest/`: the Quest app (4.64): the same VR code without a browser (`docs/quest-app.md`). `src/companion/quest.js` starts it, `findpc.js` finds the PC, `link.js` is the link (the browser page uses it too), `pictures.js` watches that pictures come and gives a broken copy up; labels get their dark edge from `outline.js` (the app can’t `strokeText`); `services/vrcode.js` hands the app newer VR code, `services/questapp.js` puts the app on by cable. Built only on GitHub (`quest.yml`). What `quest/www/boot.js` gives `quest.js` must stay the same. Changing what's packed in the app means raising `SHELL` (`docs/quest-app.md`).
- `engine/stagehand_stems.py`: stem splitting (Demucs/PyTorch, installed on the user's PC at runtime).
- `native/`: the sound engine in plain C. `dsp/` is the amp, cab, effects and NAM code, shared by the Windows helper (`host/io_wasapi.c` → `native/bin/stagehand-audio.exe`, **prebuilt and committed**) and the in-app WebAssembly engine (`src/renderer/worklets/rig-dsp.wasm`, **committed**).
- `windows/`: the installers: `install.ps1` + `Install Stagehand.bat` (zip install), and `setup/` (the Setup .exe, C, cross-compiled).
- `test/`: plain Node and Python test scripts, plus `test/e2e/` (Playwright + Chromium) and `test/hwlook/` (highway pictures). No `npm install` needed for tests.

## What Linux can't do

- **Run the app.** It is Windows-only (Electron, WASAPI audio through the Rocksmith cable). On Linux, the UI is checked with the Chromium scripts in `docs/checks.md`, which use a mock preload and a fake audio device.
- **Hear anything or use a real instrument.** Ask the user how it sounds and feels.
- **Run the Setup .exe or the .ps1 installers.** `windows/setup/test-wine.sh` exists for Wine.

## CI and releases (GitHub Actions, windows-latest)

- `.github/workflows/ci.yml` runs on every pull request: `npm test` (with `PYTHON=python`), compiles `stagehand-audio.exe` from source with llvm-mingw `20251104`, and builds the small Setup on Linux and runs it for real on Windows (install, second run, resumed downloads, uninstall). CI builds Setup from the pull request's head commit.
- `.github/workflows/release.yml` is manual (Actions → Release → Run workflow, version e.g. `3.9.1`). It fails unless the version is `X.Y.Z`, equals `"version"` in `package.json`, and tag `v<version>` doesn't exist yet. It builds `Stagehand-Setup-<version>.exe`, pushes tag `v<version>` and publishes the release.
- Pictures, clips, fonts and big data files (`.gz`, `.npz`, `.bin`; ≥ 8 KB) are not packed into Setup: `make-payload.py` lists them with a raw.githubusercontent.com address at the exact commit, so build Setup only from a pushed commit. Details in `docs/HISTORY.md` (4.27.0).
- `.github/workflows/tidy.yml` is manual too (Actions → Tidy GitHub): keeps the newest 3 releases, deletes older releases, tags and old work branches. Cloud sessions can't do this themselves.
- To release, bump `version` in `package.json` (and the HANDOFF heading) in a commit on the default branch, then run the Release workflow on that branch.

## Conventions

- Don't add npm dependencies to the app: everything is vendored or plain JS/C.
- Comments and UI text are plain, short sentences. User-facing text never mentions code.
- `README.md` is for players (it also ships inside the Windows zip): what Stagehand does, how to install it, short and plain. No file formats, internals or test details there. What's new is one line per release.
- New features get an entry in `FEATURES` in `src/renderer/js/encore.js`, so Encore (the app's guide) shows them off after the update.
- `HANDOFF.md` is this project's notes file: update it with each change (format at its "How to add an entry"), keeping it short.
