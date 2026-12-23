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

**Agreed plan (2026-12-05), in this order:** (1) **Sounds:** a 128-instrument recorded set (GeneralUser GS, check licence) as an add-on for every voice in the picker, plus better dedicated sets where they exist (Salamander grand for Grand piano (done in 4.58), real Rhodes/Wurlitzer, maybe VSCO 2 CE orchestra, all CC0/CC-BY: verify, credit makers); electric piano/synths stay electric because they're recorded from the real ones; fun sounds are real recordings since 4.58 (the user asked for realistic). Needs a soundfont reader and player in plain JS (no npm). (2) **MIDI import:** drop a MIDI file, name auto-filled and editable, saved in a **My songs** section of the songs list (apart from PSARCs; MIDI has no recording, so it isn't forced into PSARC), played with those sounds; piano tracks as falling notes, guitar/bass on the highway later. (3) **Piano screen complete rework** (the user: "it is trash, not easy to navigate in any way"): preview page first. One screen: find a song, pick part (Stagehand/Mix/Pop2Piano), level, hands, sound, play: everything one click away, no menus. Starting a song from the songs list must stay. Then carry that layout to the rest of the app for cohesion.

**Pop2Piano:** built as a test switch in the work after 4.50 (below). Idea still open: the singer's exact line (`singerLine`) on top of Pop2Piano's accompaniment.

**Planned next (asked 2026-12-03, nothing built yet):** (1) Record/transcribe and the edit screen: make them look professional, modern and clean; show a preview page first (as with the 4.41 backgrounds). (2) Much smarter fret placement for recorded riffs: plan the whole phrase at once (hand stays in a position, shifts only where a player would), tell open from fretted by how the note rings, know common chord shapes; maybe a guitar-tab model on the vendored onnxruntime (e.g. TabCNN; test on the user's recordings first, check licence). (3) Piano: the user wants any song turned into a piano part that's as accurate as possible and fun to play, like a top-difficulty song in PianoVision (falling notes, both hands busy); print-quality notation is NOT the goal. Falling notes, levels (`KEYS_LEVELS`) and the arranger (`piano-arrange.js`, from tabs/lyrics/vocal line) already exist: make the arrangement richer and truer to the recording. Candidates: Tonal (small MIT music-theory library: chord reading, voicings; the user said yes), an audio-to-piano model such as Pop2Piano (PyTorch, already installed for stems; check licence and quality). MMA (backing band from chords, GPL, runs beside the app) explained to the user, no decision. (4) Quest headset piano: the companion has no piano mode yet (`src/companion/app.js` only says "The PC is playing piano"). The user wants a glow-up like PianoVision: easy to pick your piano and start, falling notes onto the keyboard in the headset. (5) Play your piano through Stagehand: the user's piano is a Williams Allegro IV (USB-MIDI). `midi.js` only listens today ("the piano plays its own sound"). Wanted: Stagehand makes the sound, with a sound picker (piano, trumpet and other instruments, fun ones like fart noises). Ideas: a free General MIDI sound set (e.g. FluidR3, MIT) plus CC0 fun samples; play through the low-delay sound path the guitar rig uses; the user turns the piano's own speakers off.

**Clean-up (2026-12-02, not released yet):** removed the Rocksmith-list screens retired in 3.7.0 (Add to Rocksmith menu, Settings › Rocksmith page, the song-list view), Glimpse's sound line (the user no longer needs it), unused background calls (profile edits, setlist reorder, title bar, finder close), ~25 unused functions, unused imports (start-up load order checked identical), 4 broken old e2e scripts, scratch/trial/mockup files, 3.x release notes. README: no Development section, older What's new folded. Old working notes and the deleted GitHub branches' last commits are at the end of `docs/HISTORY.md`. GitHub: cloud sessions can't delete releases or branches or edit the page settings, so `.github/workflows/tidy.yml` (Actions › Tidy GitHub, run by hand after merging) keeps the newest 3 releases and deletes old tags and work branches (not main, open pull requests, or ones touched in the last 3 days). Kept on purpose: the Rocksmith profile writer (Discover › Imports adds new songs to an in-game list with it), the pre-4.5 levels move and old highway style names (they convert old saves).

**Open from 4.37.0 (the user hasn't tried any of it yet):** Encore, the App tour, and the lessons' backing sound.

## Latest releases

### 4.65.0 — One wait before a song, a flick list, a dark and lighter headset, one Sound panel (2026-12-23; not tried)

**Asked:** no sign in VR that a part is being made (progress, wait or cancel); scroll with a flick, pick by touching; no song that starts after the split and stops again for the piano part; VR darker, and “extremely laggy”; faster arrangements, or say more; far fewer, never conflicting volume controls.
**Found:** the song started at “stems ready” and `keys.js` paused it again; the part was begun from the unsplit song and thrown away. A song picked in the headset never waited for its split. About 7 s of silent sums came before the bar moved, and only then the 345 MB singer reader loaded.
**Changed:**
- **One gate** for every start (`setGate`, `go`, `cancelWait` in `stage.js`; the piano's side is `holds()` in `keys.js`). `prep.js` (pure) puts the split and the part into one list of steps; the PC's card and the headset's (`prepCard` in `menu.js`) both show it. Cancel, Play now, Try again work from either.
- **Faster:** the singer reader's own sums 6.8 s → 0.7 s for 4 minutes (measured here), the same results; quiet stretches of a vocals stem are skipped (`heard` in `rmvpe.js`); the model loads while the split ends.
- **Headset list:** `flick.js` (pure) + a pool of rows in `vr.js`; ▲▼ gone.
- **Headset picture:** stage lights down, View › Around you: Dark, Stage, Your room (dimmed; your piano and guitar aren't). The words were painted 40 times a second, now once a line (`dress` in `lyricpane.js`); only what's in use goes to the graphics chip; the guitar highway isn't worked out at the piano; 90 a second, not 120, then softer edges and 72 if it can't keep up (`keepUp` in `vr.js`).
- **Piano you can read at a glance** (then asked: “nice and dark with the notes lit up”; they read PianoVision easily, ours badly). **Found:** 88 grey lanes and every note equally bright. `ahead()` in `pianovr.js` works out the next notes: full light, a strip down to the key, the key lit with its name, a frame closing on it until it's due; later notes fall to 45%. On time bursts gold, early or late is smaller with a bar above or below the line (`way` in `pianohits.js`), a wrong key shows the one that was meant, the line turns gold with a run. No more draw calls than one.
- **Sound panel** (`mixer.js`, shared levels in `soundlevels.js`): Song, You, Song parts, Speakers, In time, the same on the play screen and in Now playing. Gone: the piano's second volume and balance buttons on the PC, the drawer's sliders, the tab's Play along switch (it did nothing since 3.0). At the piano, note timing in VR is only on the waist bar.
**Checked:** `rmvpe`, `prep`, `companion-vr`, `-flick`, `-toolbar`, `-playing` tests; the pretend Quest (`companion-grab` 33, `companion-back` 25, `quest-app` 15, all pass; `companion-grab` again after the piano's new look); pictures of the piano before and after. **Not run:** the check scripts in `test/e2e` that were changed for the new controls (`highway`, `ui3-chromium`, `stems-audit`, `mixer-audit`, `tab`, `companion-audit`, `companion-vr-shot`); a real Quest.
**Ask the user:** is it smooth now, and is Stage dark enough or Dark better; does a flick feel right and never pick a song; does a song with no stems and no part wait once and start once; is any volume missing; at the piano, can they tell what to play next at a glance, and is it closer to PianoVision.

### 4.64.0 — An app for the Quest 3 (2026-12-23; not tried on a headset)

**Asked:** an app to sideload, to stop walking to the computer: it should work whenever Stagehand is open, say “open Stagehand on your computer” when it isn't, and connect by itself. Wirelessly (they don't keep the Quest plugged in).
**Changed:**
- **The app** (`quest/`): our same VR code, run without a browser by webxr-to-native (MIT, one pinned commit). `quest.js` starts it; `findpc.js` finds the PC (the cable, where it was last, then the home network); `link.js` is the link, now shared with the browser page; `handshake.js` proves both sides without sending the key. Card `pc`/`code` in `menu.js`, `waitNow` in `vr.js`.
- **Always up to date:** the PC sends the app its newer VR code over Wi-Fi, signed (`vrcode.js`, `_sendCode`); `quest/www/boot.js` keeps it and goes back to its own copy if one doesn't start. So the app is only put on again when `quest/` itself changes.
- **Settings › Quest headset › Put it on my Quest** (`questapp.js`): gets Google's adb and the app, waits for the headset on the cable, puts it on, opens it; the first one in by cable needs no code. Cleans up after itself.
- **No worklets in the app**, so the song in the headset's speakers is laid out 0.1 s ahead (`Ahead` in `headaudio.js`) and sent that much sooner (`early`).
- **GitHub builds it** (`quest/build.sh`, `quest.yml`) and adds `Stagehand-Quest.apk` to each release about 15 min after it's out. Signed with a key made for that build: putting a newer one on takes the old one off first, and the piano's place with it.
**Checked:** `test/companion-app.test.mjs`, `test/questapp.test.mjs`; `test/e2e/quest-app.js` (the app in a pretend Quest: closed, opened, code, song, closed mid-song, opened again), `companion-back.js`, `companion-grab.js`. **Never run:** the build itself, and the app on a real Quest.
**Ask the user:** does it open and stay smooth; do hands and passthrough work; how is the sound in the headset; is the lettering right.
