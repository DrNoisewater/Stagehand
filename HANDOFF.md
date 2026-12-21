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

**Open from 4.37.0 (the user hasn't tried any of it yet):** how the bends look, the Coach, Encore, the App tour, Lessons (real scoring with a guitar, and how strictly bends are judged), and the lessons' backing sound.

## Latest releases

### 4.58.0 — Pianist, a real grand, real funny sounds, the VR piano redone (2026-12-21; not tried)

**Asked:** any PSARC into a realistic piano part like PianoVision’s: right bass notes, the chords, some vocals mixed in; no random sharps/flats when the singer slides; never five-finger chords; piano sounds like a real piano; funny sounds much more realistic. Then: a major overhaul of the piano in VR (PianoVision’s new tracking: finds your piano, hardly drifts), and the music through the computer’s or the headset’s speakers, picked in the app or in VR.
**Why the old parts sounded hollow:** in 1,700 human piano covers a full chord rings on 69% of beats; ours had 0% while someone sang.
**Changed:**
- `piano-harmony.js` reads the song’s chords per half beat (thirds of power chords worked out from the rest of the song, the singer and the key; keys may change). `piano-voice.js` turns the sung line into keys (steady part of each word counts, slides and drops don’t; bends to key and chord). `piano-pianist.js` writes the part (`LEVELS[..].keys`: 2/3/3/4 keys a hand at most, an octave of reach, held keys included), with loudness per note and its own pedal. First in the switch, default once for everyone (`pianistFirst`); older parts still there.
- `pianogrand.js` + `sounds/grand/`: Salamander Grand (Yamaha C5), 30 notes × 4 strengths, 9 MB, past the squeezing (`clean` bus in `pianosound.js`). Honky-tonk uses it detuned.
- `pianofunny.js` + `sounds/funny/`: real cats, dogs, a mallard, farts, drops, a sproing (Freesound, credits in the folder), tuned to the key. Kazoo and laser are still made on the fly, better.
- **VR piano, where it is:** `companion/pianofind.js` matches every key press (USB, sent live by the PC) with the ten fingertips: ~5 notes find the piano, every note after corrects it. `roomanchor.js` hangs it on a WebXR persistent anchor (survives recentring and restarts); `pianoroom.js` joins the two and keeps the user’s own 2 mm / 0.25° adjustments. A web page can’t read the headset’s cameras, so finding it by sight (PianoVision’s way) isn’t possible here.
- **VR piano, how it looks:** `pianovr.js` redone: a leaning note board, note names, keys that glow before their note, white-hot/red on your presses, a sign with chord, words and score, a window onto your real piano (`roomwindow.js`). A Piano page in the headset’s menu (level, hands, part, wait, names, board, music from). The old VR piano never drew at all (`sectionAt` threw on a chart without sections).
- **Your real piano and hands, never drawn ones** (the user’s ask, same day): whenever the session can show the room (`immersive-ar`, or passthrough), no keys or hands are drawn, from the first moment. Until the piano is found the window is wide and low; then it sits on the piano. Hands are cut out of everything else (`hands.js` `real`), so yours show in front of the notes and the menu. Drawn ones stay only where the browser can’t show the room. Also fixed: the window shared the floor’s drawing step (−10) and the floor could cover it, for the guitar’s window too; it’s at −9 now. Seen in pictures with a stand-in room, not on a Quest.
- **Pianist is the only piano part now** (the user, 2026-12-21: hide the others until they’ve tested, don’t remove them). Melody, Stagehand, Solo, Mix and Pop2Piano are all still there: set `MORE_PARTS = true` in `src/renderer/js/pianoparts.js` and they’re back everywhere (piano screen, its menu, the headset’s menu, the Pop2Piano add-on). A saved choice of a hidden one plays Pianist. The add-on is only listed while installed, to delete it. A song with only a lead, a rhythm or a bass still gets both hands (test added).
- **Wait for me** (piano menu and headset): the song stops at each chord until its keys are down; such a run isn’t scored.
- **Music from computer or headset:** `headsound.js` + `companion/headaudio.js`, `headring.js`: the song is sent 0.16 s ahead (up to 0.4 on bad Wi-Fi) and that delay is in the player’s own clock, so notes and scoring follow what’s heard. Piano notes made by Stagehand are made in the headset. The guitar stays on the PC. Falls back to the PC when the headset can’t be heard.
**Checked:** `piano-pianist`, `keys`, `piano-melody`, `piano-solo` tests; 53 known songs against their real chords and tunes (chords right on 87% of the band’s sound, wrong thirds 1%, bass right 97–99%, tune kept 94–99% from Medium up, false sharps/flats 1.1% with a made-up wobbly singer). Sounds render without errors in Chromium. Not run on Windows, nor on the user’s own songs. VR: `companion-pianofind` and `companion-sound` tests; pictures and a tone through the real page in Chromium with a pretend headset; song sent vs notes on screen within 3 ms; Wait for me in `PIANO=tune shoot.js`. Never run in a real Quest.
**Not done / open:** no kazoo recording found; Taylor Swift not among the test songs.
**Ask the user:** a few PSARCs to test on (one Taylor Swift); does Pianist sound like a pianist; is the grand loud enough next to the song? In the headset: does it find the piano after a few notes, does it stay put, does your playing feel late with the music in the headset?

### 4.57.2 — Smoother and tidier all round (2026-12-20; not tried)

**Asked:** comb through the whole project: clean up, run smoother, polish what can be.
**Changed:** four read-only reviewers (background, screens, highway, rig), then fixes checked one by one:
- Background (`main.js`, `files.js`, `library.js`, `stems.js`, `finder.js`, `audiofind.js`): saves of one file go in order (`writeJsonAtomic`/`writeTextAtomic` queue); quitting lets every save finish (`allSettled`); the `stagehand://` handler looks at files without blocking; the library checks song files 32 at a time; a folder watch that stopped (drive gone) is logged and started again on the next scan; the stems index is read without blocking at start; Song finder's Updated CDLC check never overlaps itself.
- Screens: search, Discover search, and song updates (`'library'`) redraw once a frame (`perFrame` in `ui.js`); best scores are asked for alongside the songs at start; Progress ignores an older answer; a failed drop onto a setlist says so.
- Play: Watch on real guitar reshapes its strings in place (`shapeTube`, checked against three.js's tube: same shape) instead of a new tube per ringing string per picture; the classic highway's controls-hide check 4×/s; mixer meters only write when they move; only the last 4 venue photos are kept (`highway3d.js`).
- Sound: keys and pedals still down are let up when the keyboard goes (`midi.js` `_letGo`); the in-app raw tap's silent gain is disconnected.
- Removed: ~370 unused style selectors (Chromium check: every remaining rule identical) and 4 unused animations, 5 unused functions/constants. `piano-solo` and `sing-feedback` tests added to `npm test` (they pass).
**Checked:** syntax of every script; audiofind, core, finder, stems-queue, piano-melody, sing, piano-solo, sing-feedback tests pass. Not run on Windows.
**Not done / open (judged not worth the risk):** opening the window before every store loads; the neck view's shadow map each picture (quality); Mouthpiece's tap sends each piece at once (that's for low delay); loading rarely used pages later.
**Ask the user:** does start-up, searching a big library and Watch on real guitar with chords feel smoother?
