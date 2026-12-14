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

## Latest releases

### 4.56.1 — Piano waits with progress on screen, then plays (2026-12-14; not tried)

**Asked:** Melody works; move the part/level/version label off the mixer to the middle; while the piano part is written show progress on the piano screen (only Activity had it, and that showed nothing for ~30 s); start playing by itself when ready, every time (had to back out and come back).
**Changed:** `keys.js`: a wait card in the middle (`.pk-wait`: what it's doing, step, % bar, "Play now"), fed by plain badge messages while loading and by Activity jobs for this song (`activity.js` `watchJobs`); the song is paused while the part is written (`S.hold`/`S.held` in `frame`) and played when it's ready or fails (`release`). `singlane.js` `singerTrack`: Activity job shows at once ("Opening the song", "Starting the singer reader", then %), and ends on failure. CSS: `.pk-now` centred, `.pk-badge` moved below it.
**Checked:** syntax only. No app run.
**Ask the user:** does the card show the steps and %, and does the song start by itself every time.

### 4.56.0 — Melody piano part (2026-12-14; not tried)

**Asked:** after a week of four piano methods, still wrong notes ("like the guitar playing on top of the vocals"). Wanted: while someone sings, play their tune with the bass; between lines, the guitar riff or solo. The user sent 12 songs and a real "Intermediate Piano" cover of Life of a Showgirl.
**Found:** (1) Solo slipped guitar notes (lead *and* rhythm) into every small gap between sung words: on the user's songs 97 to 300 guitar notes per song in the right hand while singing. (2) Official songs' lyric "notes" are not the sung tune (Footloose's stored notes wander; the singer sings an A-major line), yet Stagehand/Solo trusted them. (3) Reading the tune off the whole mix agrees with the clean vocals on only 65% of words in Footloose (rock); clean vocals are needed for truth.
**Changed:** new part `melody` (now the default, everyone switched to it once via `melodyFirst`): `piano-tune.js` reads one key per sung word at the chart's word time, extra keys for held runs, the pitch where the voice rests (`dwell`), in-between pitches toward the band's notes then the key; `piano-melody.js` arranges: tune only inside sung lines (`singingSpans`), lead guitar only outside, chords where nothing else plays, bass chart (or bass stem) left. `singlane.js` `singerTrack` + worker `wantTrack`: the whole RMVPE line from the vocals stem, or the song itself until split (badge offers Split). No words charted: only a split vocals track counts (`vocalOnly` drops guitar leaking into it). Solo's helpers exported for reuse. Encore entry, README line.
**Checked:** `test/piano-melody.test.mjs` (4), keys and piano-solo tests pass. Offline on the user's songs (RMVPE + the singer model run here): 0 guitar notes in the right hand while singing (Solo: 97 to 300); Showgirl: 78% of sung notes match the human Intermediate cover's right hand (most misses are the arranger playing a chord note where the singer clearly sings another). Pink (no words charted, bass-only chart): Solo played the bass line as the tune (449 of 487 right-hand notes); Melody plays the 643 sung notes off the vocals. Scratch kit used here (not in the repo): vgmstream + the singer model on CPU (~17 min a song) + RMVPE via onnxruntime-node.
**Not done / open:** gaps with no guitar chart (e.g. ABBA's piano intro) only get chords; could transcribe the piano/guitar stem there. Duets keep one octave shift for the whole song.
**Ask the user:** try Melody on Footloose, Grease and a Taylor Swift song after splitting them; which notes still sound wrong (song + time).
