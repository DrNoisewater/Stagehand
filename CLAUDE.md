# Stagehand: notes for Claude

Windows desktop app (Electron 44) for Rocksmith 2014 `.psarc` songs: library, player, stem mixer, and a live guitar/bass rig with note detection. **Read `HANDOFF.md` first**: it has the history, the design decisions, and who the user is (a guitar and bass player, not a programmer: write to them in plain words with no code talk).

## Start from the latest version (always)

A session once started from a copy several versions old (3.9 while GitHub had 4.0.9) and rebuilt video recording, which already existed. So:
- `.claude/hooks/session-start.sh` runs at every session start: it fetches GitHub and brings the checkout up to the latest `main` when that's safe, or prints a WARNING saying how far behind it is. Read that line before doing anything.
- Before building a feature, check it doesn't exist already: `git fetch origin main`, compare `package.json`'s version with `origin/main`'s, and search the code (`git grep`) for it. If the user says something already exists and you can't find it, you are on an old copy: fetch first, never rebuild it.
- New work branches start from `origin/main` (`git checkout -B <branch> origin/main`).

## Layout

- `src/main/`: Electron main process (CommonJS): `core/` (PSARC, SNG, saves, tones) and `services/` (library, stems, audio relay).
- `src/renderer/`: the UI (ES modules, no bundler, no build step): `js/rig.js` (the rig), `js/hdstyle.js` + `js/styles/<id>.js` (4.34: the highway styles with their own HD graphics, guide in `docs/hd-styles.md`), `js/knobdrag.js` (4.19: the one drag every knob uses: up or right is more, the pointer held in place, a guide over the knob), `js/detect.js` (note detection), `js/instrument.js` (guitar or bass), `js/sing.js` + `js/singlane.js` + `js/mic.js` + `js/vocal-melody.js` (Sing along, an add-on: off until its chip is pressed; 4.19: the singer's pitch line read off the vocals stem and every chart note checked against it), `js/autotune.js` + `worklets/autotune-worklet.js` (4.17 auto-tune and voice changer: the microphone moved onto the song's notes and played with the song; off until a style or voice is picked), `js/playmodes.js` (4.23: a song's Lead/Rhythm/Bass/Sing & play/Karaoke buttons; Karaoke is a list under Songs), `js/activity.js` (4.23: Activity at the bottom of the menu), `js/stemcard.js` (the stem splitting card: the user's Unmixer animation, `vendor/unmixer/`), `js/displaysettings.js` + `src/main/services/display.js` (4.23: Settings › Display), `js/piano-arrange.js` + `js/piano-sheet.js` + `js/keys.js` + `js/midi.js` (Piano, an add-on: a part written from the song, sheet music and falling notes, a USB keyboard).
- `src/companion/`: the Quest companion's page (4.16, plain JS, served by `src/main/services/companion.js` over HTTPS on the home network, only when switched on in Settings › Quest headset; `core/ws.js` and `core/selfcert.js` are its WebSocket and certificate).
- `engine/stagehand_stems.py`: stem splitting (Demucs/PyTorch, installed on the user's PC at runtime).
- `native/`: the sound engine in plain C. `dsp/` is the amp, cab, effects and NAM code, shared by the Windows helper (`host/io_wasapi.c` → `native/bin/stagehand-audio.exe`, **prebuilt and committed**) and the in-app WebAssembly engine (`src/renderer/worklets/rig-dsp.wasm`, **committed**).
- `windows/`: the installers: `install.ps1` + `Install Stagehand.bat` (zip install), and `setup/` (the Setup .exe, C, cross-compiled).
- `test/`: plain Node and Python test scripts (no framework except `node:test` in a few), plus `test/e2e/` (Playwright + Chromium).

## Commands (verified on Linux in a cloud session, 2026-11-01)

No `npm install` is needed for tests: there is no lockfile, and no test uses `node_modules`.

```sh
# test dependencies: Node 20+ (22 used), Python 3 with cryptography
python3 -m pip install cryptography

npm test                        # the whole suite (~1 min); must pass before committing
node test/detect.test.mjs       # note detection on synthesised playing (~20 s); NOT in npm test: a few assertions can be flaky
node test/chords.test.mjs       # chord scoring: wrong chords miss, messy right strums count (~40 s); NOT in npm test
node --test test/instrument.test.mjs   # guitar-or-bass sensing (also in npm test)
node --no-warnings test/autotune.test.mjs   # auto-tune and voice changer on a made-up voice (also in npm test)

# Linux helper with a fake audio device, needed by the e2e rig/UI tests (native/build/ is git-ignored)
cd native && mkdir -p build && cc -O3 -ffp-contract=fast -fno-math-errno -Wno-unused-function -pthread \
  -o build/stagehand-audio-fake host/host.c host/io_fake.c \
  dsp/sh_util.c dsp/sh_amp.c dsp/sh_cab.c dsp/sh_fx.c dsp/sh_drive.c dsp/sh_pitch.c dsp/sh_rev.c dsp/sh_engine.c dsp/sh_nam.c -lm && cd ..

# the rig end to end in Chromium (real rig.js + WebAssembly + relay + fake helper); ends with "all passed"
node test/e2e/rig-chromium.js native/build/stagehand-audio-fake <outDir>

# the moving backgrounds on a made-up song, Jam and behind the highway; writes sheet.png
node test/visuals/shoot.js <outDir> [fluid nebula swarm mandala strings]

# highway stills on made-up charts (scene T = techniques: bends, vibrato, held-on bends)
PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:17.2 T:19.1
# the play-along timing check with a pretend guitar 80 ms late (expects about +30 ms)
PLAYCAL=80 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:3
# the tuning check card (every string, A425, a string ticked by a pretend guitar); writes tcheck-1/2.png
TCHECK=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:3
# the real app in Electron: crash the window mid-recording; it must reload with a note and save the clip
# (electron 44 installed outside the project, e.g. npm install electron@44 in a scratch folder)
ELECTRON=<electron> xvfb-run -a node test/e2e/crash-electron.js <outDir>
# the song finder in the real app on a pretend song site: Discover's Find opens it, Find searches, downloads land in the library,
# also ones a file host starts in a new empty window (Drive)
ELECTRON=<electron> xvfb-run -a node test/e2e/finder-electron.js <outDir>
# Tones in the real app: one tone used for guitar and bass (each row picks itself), an empty key
ELECTRON=<electron> xvfb-run -a node test/e2e/tones-electron.js <outDir>
# Sing along with a pretend microphone: the chart's notes (1), notes read off a made-up vocals stem (stem), timing only (words, karaoke (karaoke))
SING=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:1.5
# the chart checked against the singer: half the chart made up, a singer who slides, a second voice (4.19)
SING=check PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:1.5
node --no-warnings test/melody.test.mjs   # the singer's pitch line read off made-up voices (also in npm test, ~15 s)
python3 test/singer_stems_test.py   # the cleaner singer's engine: download, resume, the two-pass split (also in npm test; the PyTorch checks skip without PyTorch)
node --no-warnings test/scorecard.test.mjs   # the practice log's counting: each note once (also in npm test)
# auto-tune: a pretend singer 40 cents flat hears their voice put on the note (robot, pop or natural)
TUNE=robot SING=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:1.5
# the tuned voice through the sound engine's own voice line (fake helper): whole, no gaps, the song beside it
node test/voice-native.js native/build/stagehand-audio-fake
# the same with an unsteady pretend voice (vibrato, drift, cracks, breaths): SING_WOBBLE=1 SING=1 …
# Piano with a pretend USB keyboard and pianist: a made-up song with a singer (tune), or a real chart (real, file sugar.json)
PIANO=tune PIANO_END=46 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:0.5
PIANO=real PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> R:0.5:::sugar.json
# the highway's top bar fits (nothing off the edges, the title readable), Piano off and on, at a window width
TOPBAR=1 VW=1366 VH=768 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:3
# 4.31: do the highway settings change the picture? Brightness and Effects per style, Low/Medium/Ultra vs High, room vs venue, the 15 styles against each other (~20 min, run alone; exits 1 when a setting shows nothing; GFXCHECK_ONLY=classic,room limits it)
GFXCHECK=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> C:7.0
# getting around: Sing, Karaoke and Piano chips stay put, side menus, 61/88 keys, the tuning card waits for the guitar
MODES=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:3
# (PORT=8771 before any shoot.js command picks another port, to run two at once)
# 4.34: one HD style's stills (HWTHEME=neon|synthwave|inferno|frozen|ocean); HWGFX=high (Auto drops to Low in software GL), HWWAIT=120000 when the machine is busy;
# a scene ending in :p:h (e.g. A:2.5:p:h) plays with pretend hits and stops the clock just after them, to see the sparks
HWGFX=high HWWAIT=120000 HWTHEME=frozen PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:19.1 A:2.5:p:h
# Famous tones in Create a Tone: the tab, search, a build and a save, the bass room; writes famous-*.png
SH_AUDIT=test/e2e/famous-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# Piano in the full page: the keyboard in Settings, Piano on a real library song, a key scored
SH_AUDIT=test/e2e/piano-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# Sing along's settings in the full page (the microphone picker, the look) and the Karaoke page
SH_AUDIT=test/e2e/sing-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# Getting started in the full page: every page opens and stays short, every Show me circles its control
SH_AUDIT=test/e2e/guide-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# Discover's look on made-up results, artist, gaps and Wanted; writes discover-*.png
SH_AUDIT=test/e2e/discover-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# 4.23: Settings › Display on a pretend screen and the TV safe area round the app and the highway
SH_AUDIT=test/e2e/display-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# 4.24: what gets torn down and rebuilt (blinks) while sitting still, moving between pages, a split, a menu
SH_AUDIT=test/e2e/flicker-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# 4.24: the Gear page and Create a tone keep the pedal big (pictures: gear-quack.png, rig-quack-inspect.png)
SH_AUDIT=test/e2e/gear-look-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# Backstage with two pretend Stagehands: a clip, a loop (4.24), Shared tones, messages
node test/e2e/greenroom-chromium.js <outDir>
# the Gear page's spec sheet (real gear, words, every knob) on an EQ, a cabinet and an amp
SH_AUDIT=test/e2e/gear-about-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# the sheet under the controls (what every knob and footswitch does, Hear it working, lines light as you use them) (4.22)
SH_AUDIT=test/e2e/sheet-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# The Lab's fifty-four pedals in the full page, in their eight sections: every picture control, footswitches, the rig, a saved tone, bass (docs/lab-pedals.md)
SH_AUDIT=test/e2e/wacky-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# switching tones in Create a tone (famous tones fast and slow, a pedal swapped, back to an old tone): what plays is always the board, started fresh (4.21)
SH_AUDIT=test/e2e/switch-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
node test/wacky-pedals.cjs   # The Lab's sound through the WebAssembly engine, each brief's checks (also in npm test, ~9 min; OWN_ONLY=1 and pedal names for just their own checks)
# the stem splitting card is the user's Unmixer animation, on a page and on the highway, no sticker; Play now; it goes when the stems are in
SH_AUDIT=test/e2e/unmixer-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# 4.27.1: one click on a song plays its preview and splits nothing (automatic splitting on); a double-click splits
SH_AUDIT=test/e2e/click-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# 4.27.1: the click preview in the real app (Electron): real song files, the app's own file server, a stand-in decoder; the sound must arrive
ELECTRON=<electron> xvfb-run -a node test/e2e/preview-electron.js <outDir>
# stem splitting: a song in line names the one split first; a split moving along rebuilds nothing
SH_AUDIT=test/e2e/stems-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# the Quest companion: the real server and page with a pretend Quest browser (pair, library, pick, play/seek both ways, clock); writes q-*.png
SH_AUDIT=test/e2e/companion-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# the headset's highway on a made-up part, no app needed (quick pictures of its look); writes vr-<t>.png
node test/e2e/companion-vr-shot.js <outDir> 3.2 6.6
# Setup's header art, cut from the app's own banner (commit the results); then pack it for the build
SH_AUDIT=windows/setup/make-art.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir> && python3 windows/setup/make-art.py
# 4.33: what freezes the highway: label uploads, shader builds, heap, frame gaps (writes stutter-<scene>.json); STUTTER_WHOLE=1 for the old whole uploads
STUTTER=1 HWTHEME=ember HWGFX=ultra VW=960 VH=540 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> A:0
# 4.33: the labels the graphics card holds equal a whole upload (ATLAS_BREAK=1 must fail)
ATLAS=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:3
# 4.33: a song start in the full page, profiled (stutter-app.json)
SH_AUDIT=test/e2e/stutter-audit.js node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>
# 4.33: the highway menu: picking a style or flipping a switch moves nothing
HWMENU=1 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:3
# 4.35: do the notes flicker? moves the song 2 ms a frame and counts note pixels that jump and jump back (~6 min; exits 1 above 0.5%)
FLICKER=1 FLICKER_N=12 HWGFX=high HWTHEME=neon VW=960 VH=540 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> A:2.4
# 4.35.1: click backgrounds and styles while the song plays: no frame held up, no stand-in photo or blank in between (~2 min, run alone)
BGSWITCH=1 VW=960 VH=540 PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> A:2:p
# a moving background must rebuild itself after the graphics card drops it
LOSE_CONTEXT=1 VENUE=nebula PLAYWRIGHT=playwright node test/hwlook/shoot.js <outDir> T:17:p
```

Timing in this container: the SING and PIANO checks fail when anything else is running (the picture drops to ~7 a second; untouched code fails too), so run them alone. Also: `ui3-chromium.js` takes ~20 min (run timing-sensitive checks such as SING/PIANO/TCHECK/rig on their own, not beside it); in `rig-chromium.js` tone builds can take 5–8 s under load, so its "Keep my tone", "bass heard" and "speakers got the song" checks fail now and then (also before 3.13).

Also documented in HANDOFF.md but not re-run on 2026-11-01:
- `bash scripts/session-setup.sh` fetches llvm-mingw (the Windows cross compiler) and the Setup payload zips, and builds the fake helper.
- `PLAYWRIGHT=/opt/npm-tools/node_modules/playwright node test/e2e/ui3-chromium.js native/build/stagehand-audio-fake <outDir>` visits every page and takes screenshots. Without `PLAYWRIGHT`, `require('playwright')` resolves to the preinstalled one.
- `bash native/build.sh` rebuilds the .exe (needs llvm-mingw), the .wasm (needs clang with wasm32) and the native tests. **Only run it when `native/` changes**, and commit the rebuilt `native/bin/stagehand-audio.exe` and `rig-dsp.wasm`.
- `sh scripts/package.sh <outDir>` builds `Stagehand-Windows.zip` and `stagehand-source.zip`. With `SETUP_DEPS=…` it also builds `Stagehand-Setup-<version>.exe`.

## What Linux can't do

- **Run the app.** It is Windows-only (Electron, WASAPI audio through the Rocksmith cable). `npm start`, `npm run dist` (electron-builder NSIS) and the WASAPI helper only work on Windows. On Linux, check the UI with the Chromium e2e scripts, which use a mock preload and a fake audio device.
- **Hear anything or use a real instrument.** Detection and tone changes are tested on synthesised audio only, so ask the user how they feel.
- **Run the Setup .exe or the .ps1 installers.** `windows/setup/test-wine.sh` exists for Wine.

## CI and releases (GitHub Actions, windows-latest)

- `.github/workflows/ci.yml` runs on every pull request: `npm test` (with `PYTHON=python`, because Windows has no `python3`), then compiles `stagehand-audio.exe` from source with llvm-mingw `20251104` and the same flags as `native/build.sh`.
- `ci.yml` also (4.0.1) builds the small Setup on Linux and runs it for real on windows-latest (`windows/setup/test-windows.ps1`: install from GitHub, quick second run, cut-off downloads that must resume, uninstall).
- `.github/workflows/release.yml` is manual (Actions → Release → Run workflow, version e.g. `3.9.1`). It fails unless the version is `X.Y.Z`, equals `"version"` in `package.json`, and tag `v<version>` doesn't exist yet. Windows job: tests and the sound engine .exe. Linux job: builds `Stagehand-Setup-<version>.exe` (~4 MB; it downloads the runtime, decoder and uv when missing, pinned in `windows/setup/components.sh`, SHA-256 checked), then pushes tag `v<version>` and publishes the release with that one file and short notes.
- 4.27: the pictures, clips and fonts (≥ 8 KB) are **not** packed into Setup. `make-payload.py` writes `app/art-files.txt` instead (SHA-256, size, path, and a raw.githubusercontent.com address at the exact commit built from), and stops if any art file differs from that commit: build Setup only from a commit that is pushed. Setup (`setup.c`, the `art` section) keeps what the installed copy has, takes the rest from `%LOCALAPPDATA%\Stagehand\Downloads\art` or GitHub (6 at once, checked), all before changing anything. `STAGEHAND_ART_MIRROR` points it elsewhere (tests); `ART_BASE` / `ART_REF` / `ART_REPO` steer `make-payload.py`. CI builds Setup from the pull request's head commit for this reason. On Linux, `windows/setup/core_test.c` checks the art list reader.
- To release, bump `version` in `package.json` (and the HANDOFF heading) in a commit on the default branch, then run the Release workflow on that branch.

## Conventions

- Don't add npm dependencies to the app: everything is vendored or plain JS/C.
- Comments and UI text are plain, short sentences. User-facing text never mentions code.
- `README.md` is for players (it also ships inside the Windows zip): what Stagehand does, how to install it, short and plain. No file formats, internals or test details there; those go in this file or `HANDOFF.md`. What's new is one line per release.
- Keep `HANDOFF.md` up to date with each change: what the user asked for, what changed, where it lives, and what to ask them next.
