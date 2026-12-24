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
- **All four instruments in the headset too (2026-12-24):** guitar, bass, piano and (when built) drums must work flawlessly in the Quest app as well as on the PC. A change to a shared part is checked in both.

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

### 4.65.0, still being built — Drums (2026-12-24; not tried with a real kit, nor heard on the user's PC)

**Asked:** drums, as good as the guitar highway and with the same looks; the part read from the drum stem, accurately and fast; easy to sight-read before looking like Guitar Hero; learning help (slow down, levels); all of it in the headset too. Songs are played on the **main highway**, picked with the instrument button and a drum icon on each song; the **Drums** item on the left is like the Piano page (kit, USB, freestyle, own beats). **Wind instruments** gets its own item, the ocarina is in it. Then: make the reading as accurate as the piano parts, look for a real chart online first, and check that every core and the whole graphics card are used (heat is solved).
**In:**
- **Playing** (`drumplay.js`, `drumroad.js`, `drumlevels.js`): the song waits while its part is read (once, then saved). Until your first hit the song's drummer plays and the notes light by themselves; your first hit makes it yours: the song's drums step aside (`engine.setAside`), Stagehand's kit plays what your level leaves out, and you're scored from there (0.1 s either way, in real time, so slowing down isn't easier on your hands; a ride played on the hi-hat counts). 8 s without a hit gives it back. Corner: score, streak, each hit on an early/late line. Menu: levels, hands only / kick only, Practise the hard part (two bars, 60%, faster each time), reading aids, which hand.
- **Space** is the kick while the song plays and starts it while it's stopped; P always plays or pauses. With a USB kit the keys are free again.
- **Reading** (`engine/stagehand_drums.py`): the drum stem split into kick, snare, toms, hi-hat, ride and crash (DrumSep, 437 MB the first time), then a learned pick of the real hits (`engine/drumsep/hits.json`). On 23 hand-marked songs it hadn't seen: 0.81 (kick .94, snare .81, hats .81, toms .58, cymbals .38).
- Scores are kept apart from the guitar's, like the piano's (part `drums`).
- **Online charts** (`services/drumcharts.js`, `core/drumchart.js`, `core/drumfit.js`): while a song is read, Chorus Encore is asked for a drum chart (song name, artist and length only; can be switched off in the drums menu). `drumfit` finds its speed and shift from the kicks, snares, toms and crashes, follows drift, keeps what was read where the two disagree, and refuses a chart that isn't this recording. Notes › "Notes from" switches between the chart and the reading. **Never tried on the real site yet** (this environment didn't allow it).
- **Headset** (`src/companion/drumsvr.js`, `drumhit.js`): the same road, its lanes bending onto pads in the air; controllers or fingers are the sticks, a trigger is the kick, and hits sound in the headset itself (`drumsound.js`). Not tried on a real Quest. The headset has no highway styles, for guitar either.
**Checks:** `test/drumlevels.test.mjs`, `kitinput`, `drumjam`; in the page: `SH_AUDIT=test/e2e/drums-audit.js` (docs/checks.md). Never run: the reading on a real Windows PC with a graphics card.

### 4.65.0 — An Ocarina page (2026-12-24; not tried with a real ocarina)

**Asked:** a page for learning the ocarina like the others: a picture of it with detailed hands, live from what the microphone hears; basic songs, Zelda first; slowly, waiting for each note; then the whole song, scored. Whatever the layout, a music bar at the bottom like the one in the Zelda games. Theirs has **12 holes**.
**Changed:**
- **Hearing** (`ocarina.js`): its own ear for a nearly pure tone (voices, strings and hiss are turned away). The first time you cover the ten big holes and blow: that finds its key and how far out of tune it is. Fingers are worked out from the note: it can't see them, so two fingerings of one note look the same.
- **Fingering** (`CHART`): the Asian 12-hole system; two charts on the web agreed, note for note.
- **Hands** (`ocarina-hand.js`, `ocarina-stage.js`): the user wants them to look and move like real ones, and to answer at once. Shape and skin colours from MakeHuman (CC0); folds, veins, pores and nails baked on it (`tools/ocarina-hand/`, needs downloads, see its README). Three skin tones. A finger lifts from the big knuckle, its end follows, the pad presses in. How they hold it: `tools/pose-ocarina.mjs`. Click a finger or hole and it sounds: any fingers do (`soundOf`: how much hole is open; it gives the chart's sharps too, so the chart is right). Drag to look round, wheel closer.
- **Hearing it fast** (`ocarina-mic.js` + `worklets/ocarina-worklet.js` + `QuickEar`): on the sound thread, seen about 11 ms after a note starts, counted after 24 (made-up ocarina; the microphone and screen add their own). `quick` is for what you see, `note` for judging. In the page here, with a pretend microphone and no graphics card, 41–73 ms from the sound to the page. `ClockMatch` puts the sound's clock on the page's.
- **Second pass: looks and movement** (asked: “improve realism and animation”, then “fixed animations of each hole being covered, and switch between them”).
  - Each finger now plays one fixed little animation, cover or lift, from wherever it is (`ocarina-moves.js`: drop, touch, squash, settle; the pad is down 76 ms after it starts). Listen starts them that much early, so a pad lands on its note; a note you play joins it 34 ms in, so it's still at once. The finger beside it comes along a little, and the ocarina gives under each pad and rises with your breath.
  - Real glaze (crackle, freckles, bare clay round holes you look down into), fingers mirrored in it and shading it (`ocarina-clay.js`), linen sleeves and leather cuffs, blurred scenes behind for each song's mood, calmer nails, blotchier skin.
  - Every fingertip now closes its hole all round (`seat` in `tools/pose-ocarina.mjs` presses the real skin on until no gap is left); the two small holes sit a little closer to their big ones, so one finger covers both.
  - **Fixed:** after turning or zooming the view, every frame was drawn twice, then four times, and so on. It also draws finer now, and by itself less fine on a computer that can't keep up.
- **Songs** (`ocarina-songs.js`): the games' own short tunes (6 to 8 notes), old tunes, and all twelve in a row. **Full Zelda pieces aren't built in** (they're Nintendo's music, and Stagehand is public): open a MIDI file instead (`tuneFrom`).
- New sound “Ocarina” (`pianovoices.js`), on the piano too.
- **The page** (`ocarinapage.js`): Just play, Listen, 1 Note by note, 2 Slowly, 3 Play it (stars). Its banner is slim, so the hands get most of the page; Encore stays off them.
- **Where it is:** not on the left (the user: “a sub menu for now, maybe the one instrument button on the highway”). It's last in the list every instrument button opens (`ocarinaItem` in `pick.js`): Songs, a song's details, the play screen. The song pauses, and Back, top left, returns you to it (paused where you left it) or to the page you were on.
- **Then asked:** “when playing guitar, the song randomly pauses”. Found by reading and proved with the real code, not yet confirmed by the user: a headset on the desk with the Quest app open wakes up, links up, said it was in the song, fell asleep, and the PC paused (`_gone` in `companion.js`). Now a headset only says so when it's on a head (`Worn` in `comeback.js`: awake and moving a little), and only then pauses by itself. The PC says “Paused by your Quest headset”: if songs still pause without that note, it's something else (other ways in: the media key, `MediaPlayPause` in `main.js`).
**Checked:** `test/ocarina.test.mjs` (in `npm test`), `test/e2e/ocarina-audit.js` (`OC_PART=1` and `2` side by side, about 80 s). By hand in the test page: clicking fingers, microphone out and in, light look, 1100×650. Not: a real ocarina, a real graphics card (speed of the second pass there), adding a tune.
**Ask the user:** does it hear every note, low and high; do the picture's fingers match theirs on high D, E and F (some makers swap the thumbs); is any song's rhythm off (the notes are the games', the lengths are from memory); do the hands help.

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
